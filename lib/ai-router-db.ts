// Postgres wiring for the AI router: loads a user's keys and usage, records
// usage, and stores keys encrypted. The routing logic itself is in
// lib/ai-router.ts (pure, unit tested).
import dns from 'dns'
import { getPool } from '@/lib/db'
import { encryptKey, decryptKey } from '@/lib/ai'
import { PROVIDERS, SHARED_OWNER, type ProviderInfo } from '@/lib/ai-providers'
import {
  applyEnvOverrides,
  buildSources,
  checkSharedLimit,
  isPrivateAddress,
  routeChatWith,
  sharedAppsPerDay,
  sharedDailyCap,
  sourceForKey,
  splitCloudflareKey,
  testKeyWith,
  utcDay,
  validateCustomBaseUrl,
  type ChatResult,
  type OwnerPool,
  type RouterStore,
  type Source,
  type Task,
  type UsageRow,
  type UserKey,
} from '@/lib/ai-router'

const MAX_KEY_LENGTH = 1000
const MAX_MODEL_LENGTH = 200

// Throttle cooldowns live for the life of the server process.
const COOLDOWNS = new Map<string, number>()

let fetchOverride: typeof fetch | null = null

/** Tests only: replace fetch for routeChat / testKey / saveUserKey. Pass null to restore. */
export function setFetchForTests(f: typeof fetch | null): void {
  fetchOverride = f
}

function currentFetch(): typeof fetch {
  return fetchOverride ?? fetch
}

function env(): Record<string, string | undefined> {
  return process.env
}

function providers(): ProviderInfo[] {
  return applyEnvOverrides(PROVIDERS, env())
}

/** Resolves a hostname and rejects when any of its addresses is private. */
export async function checkHost(hostname: string): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, '')
  const addrs = await dns.promises.lookup(host, { all: true })
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) {
    throw new Error('Host resolves to a private address')
  }
}

export const pgRouterStore: RouterStore = {
  async getUsageToday(owners: string[], day: string): Promise<UsageRow[]> {
    if (owners.length === 0) return []
    const { rows } = await getPool().query(
      `SELECT owner, provider, requests, tokens, exhausted
         FROM ai_usage_daily
        WHERE owner = ANY($1::text[]) AND day = $2::date`,
      [owners, day]
    )
    return rows.map((r) => ({
      owner: r.owner,
      provider: r.provider,
      requests: Number(r.requests),
      tokens: Number(r.tokens),
      exhausted: !!r.exhausted,
    }))
  },
  async recordUsage(owner, provider, day, requests, tokens): Promise<void> {
    await getPool().query(
      `INSERT INTO ai_usage_daily (owner, provider, day, requests, tokens)
       VALUES ($1, $2, $3::date, $4, $5)
       ON CONFLICT (owner, provider, day) DO UPDATE
         SET requests = ai_usage_daily.requests + EXCLUDED.requests,
             tokens = ai_usage_daily.tokens + EXCLUDED.tokens`,
      [owner, provider, day, requests, tokens]
    )
  },
  async markExhausted(owner, provider, day): Promise<void> {
    await getPool().query(
      `INSERT INTO ai_usage_daily (owner, provider, day, exhausted)
       VALUES ($1, $2, $3::date, true)
       ON CONFLICT (owner, provider, day) DO UPDATE SET exhausted = true`,
      [owner, provider, day]
    )
  },
  async noteKeyResult(owner, provider, ok, error): Promise<void> {
    if (owner === SHARED_OWNER) return
    await getPool().query(
      `UPDATE user_ai_keys
          SET last_ok_at = CASE WHEN $3::boolean THEN now() ELSE last_ok_at END,
              last_error = $4
        WHERE user_id = $1 AND provider = $2`,
      [owner, provider, ok, ok ? null : error]
    )
  },
}

function utcDayBounds(now = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) }
}

/** Rows in auto_applications tailored on the shared pool today (UTC) for one user. */
export async function countUserSharedTailoredToday(userId: string, now = new Date()): Promise<number> {
  const { start, end } = utcDayBounds(now)
  const { rows } = await getPool().query(
    `SELECT count(*)::int AS n
       FROM auto_applications
      WHERE user_id = $1
        AND tailored_shared = true
        AND tailored_at >= $2
        AND tailored_at < $3`,
    [userId, start, end]
  )
  return Number(rows[0]?.n ?? 0)
}

/** Rows in auto_applications tailored on the shared pool today (UTC) across the whole site. */
export async function countSiteSharedTailoredToday(now = new Date()): Promise<number> {
  const { start, end } = utcDayBounds(now)
  const { rows } = await getPool().query(
    `SELECT count(*)::int AS n
       FROM auto_applications
      WHERE tailored_shared = true
        AND tailored_at >= $1
        AND tailored_at < $2`,
    [start, end]
  )
  return Number(rows[0]?.n ?? 0)
}

async function geminiOptIn(userId: string): Promise<boolean> {
  const { rows } = await getPool().query(
    'SELECT gemini_opt_in FROM autopilot_settings WHERE user_id = $1',
    [userId]
  )
  return !!rows[0]?.gemini_opt_in
}

/** The user's stored keys, decrypted. A key that fails to decrypt is skipped. */
async function loadUserKeys(userId: string): Promise<UserKey[]> {
  const { rows } = await getPool().query(
    'SELECT provider, key_encrypted, base_url, model FROM user_ai_keys WHERE user_id = $1',
    [userId]
  )
  const keys: UserKey[] = []
  for (const r of rows) {
    try {
      keys.push({ provider: r.provider, apiKey: decryptKey(r.key_encrypted), baseUrl: r.base_url, model: r.model })
    } catch {
      // unreadable (for example the encryption secret changed): ignore this key
    }
  }
  return keys
}

export function getOwnerEmail(envObj: Record<string, string | undefined> = env()): string | null {
  const raw = envObj.HIRELOOP_OWNER_EMAIL?.trim().toLowerCase()
  return raw || null
}

export function isOwnerEmail(
  email: string | null | undefined,
  envObj: Record<string, string | undefined> = env()
): boolean {
  const owner = getOwnerEmail(envObj)
  if (!owner || !email) return false
  return email.trim().toLowerCase() === owner
}

/** Loads the owner's saved keys and Gemini opt-in when HIRELOOP_OWNER_EMAIL matches a user. */
export async function loadOwnerPool(alreadyLoaded?: {
  userId: string
  userKeys: UserKey[]
  geminiOptIn: boolean
}): Promise<OwnerPool | null> {
  const ownerEmail = getOwnerEmail()
  if (!ownerEmail) return null
  const { rows } = await getPool().query('SELECT id FROM "user" WHERE lower(email) = $1 LIMIT 1', [ownerEmail])
  const ownerId = rows[0]?.id as string | undefined
  if (!ownerId) return null
  if (alreadyLoaded && alreadyLoaded.userId === ownerId) {
    return { ownerId, keys: alreadyLoaded.userKeys, geminiOptIn: alreadyLoaded.geminiOptIn }
  }
  const [keys, optIn] = await Promise.all([loadUserKeys(ownerId), geminiOptIn(ownerId)])
  return { ownerId, keys, geminiOptIn: optIn }
}

async function loadInputs(userId: string) {
  const now = new Date()
  const [userKeys, userSharedToday, siteSharedToday, optIn] = await Promise.all([
    loadUserKeys(userId),
    countUserSharedTailoredToday(userId, now),
    countSiteSharedTailoredToday(now),
    geminiOptIn(userId),
  ])
  const ownerPool = await loadOwnerPool({ userId, userKeys, geminiOptIn: optIn })
  return { userKeys, userSharedToday, siteSharedToday, geminiOptIn: optIn, ownerPool }
}

export async function loadSources(userId: string): Promise<Source[]> {
  const inputs = await loadInputs(userId)
  return buildSources({ providers: PROVIDERS, userId, env: env(), ...inputs })
}

export async function routeChat(input: {
  userId: string
  task: Task
  system: string
  user: string
  maxTokens: number
}): Promise<ChatResult> {
  const inputs = await loadInputs(input.userId)
  const e = env()
  const sources = buildSources({ providers: PROVIDERS, userId: input.userId, env: e, ...inputs })
  const ownOnly = buildSources({
    providers: PROVIDERS,
    userId: input.userId,
    userKeys: inputs.userKeys,
    userSharedToday: sharedAppsPerDay(e),
    siteSharedToday: sharedDailyCap(e),
    geminiOptIn: inputs.geminiOptIn,
    env: { ...e, OMNIROUTE_URL: undefined, OLLAMA_URL: undefined },
  })
  const sharedLimit = ownOnly.length === 0 ? checkSharedLimit({ ...inputs, env: e }) : null
  return routeChatWith(
    {
      sources,
      store: pgRouterStore,
      fetchImpl: currentFetch(),
      cooldowns: COOLDOWNS,
      checkHost,
      sharedLimit,
    },
    { task: input.task, system: input.system, user: input.user, maxTokens: input.maxTokens }
  )
}

type KeyOpts = { baseUrl?: string; model?: string }
type Outcome = { ok: true } | { ok: false; error: string }

/** Checks the shape of a key (and the custom URL) without calling the provider. */
async function prepareKey(
  providerId: string,
  key: string,
  opts?: KeyOpts
): Promise<{ ok: true; provider: ProviderInfo; source: Source; userKey: UserKey } | { ok: false; error: string }> {
  const provider = providers().find((p) => p.id === providerId)
  if (!provider) return { ok: false, error: 'Unknown provider.' }
  if (provider.keyless) return { ok: false, error: 'This provider does not use a key.' }
  const apiKey = (key || '').trim()
  if (!apiKey) return { ok: false, error: 'Paste a key first.' }
  if (apiKey.length > MAX_KEY_LENGTH) return { ok: false, error: 'That key is too long.' }

  let baseUrl: string | null = null
  let model: string | null = null
  if (provider.keyFormat === 'accountId:token' && !splitCloudflareKey(apiKey)) {
    return { ok: false, error: 'Enter the Cloudflare key as accountId:token (account id, a colon, then the token).' }
  }
  if (provider.keyFormat === 'custom') {
    const v = validateCustomBaseUrl(opts?.baseUrl || '')
    if (!v.ok) return { ok: false, error: v.error }
    model = (opts?.model || '').trim()
    if (!model) return { ok: false, error: 'Enter a model id.' }
    if (model.length > MAX_MODEL_LENGTH) return { ok: false, error: 'That model id is too long.' }
    try {
      await checkHost(new URL(v.url).hostname)
    } catch {
      return { ok: false, error: 'That host could not be resolved to a public address.' }
    }
    baseUrl = v.url
  }
  const userKey: UserKey = { provider: provider.id, apiKey, baseUrl, model }
  const source = sourceForKey(provider, 'key-test', userKey)
  if (!source) return { ok: false, error: 'That key cannot be used with this provider.' }
  return { ok: true, provider, source, userKey }
}

/** One 5-token call with the key. Never returns the key. */
export async function testKey(providerId: string, key: string, opts?: KeyOpts): Promise<Outcome> {
  const prepared = await prepareKey(providerId, key, opts)
  if (!prepared.ok) return prepared
  return testKeyWith(currentFetch(), prepared.source)
}

/** Tests the key first and only stores it (encrypted) when the test passes. */
export async function saveUserKey(
  userId: string,
  providerId: string,
  key: string,
  opts?: KeyOpts
): Promise<{ ok: boolean; error?: string }> {
  const prepared = await prepareKey(providerId, key, opts)
  if (!prepared.ok) return prepared
  const tested = await testKeyWith(currentFetch(), prepared.source)
  if (!tested.ok) return tested
  const { userKey } = prepared
  const pool = getPool()
  await pool.query(
    `INSERT INTO user_ai_keys (user_id, provider, key_encrypted, base_url, model, last_ok_at, last_error)
     VALUES ($1, $2, $3, $4, $5, now(), NULL)
     ON CONFLICT (user_id, provider) DO UPDATE
       SET key_encrypted = EXCLUDED.key_encrypted,
           base_url = EXCLUDED.base_url,
           model = EXCLUDED.model,
           last_ok_at = now(),
           last_error = NULL`,
    [userId, userKey.provider, encryptKey(userKey.apiKey), userKey.baseUrl, userKey.model]
  )
  // A new working key replaces one that may have been marked used up today.
  await pool.query(
    'UPDATE ai_usage_daily SET exhausted = false WHERE owner = $1 AND provider = $2 AND day = $3::date',
    [userId, userKey.provider, utcDay(new Date())]
  )
  return { ok: true }
}

export async function deleteUserKey(userId: string, providerId: string): Promise<boolean> {
  const res = await getPool().query('DELETE FROM user_ai_keys WHERE user_id = $1 AND provider = $2', [
    userId,
    providerId,
  ])
  return (res.rowCount ?? 0) > 0
}

export interface KeyStatus {
  provider: string
  hasKey: boolean
  lastOkAt: Date | null
  lastError: string | null
  createdAt: Date | null
}

/** One entry per provider in PROVIDERS. Never includes the key. */
export async function listKeyStatus(userId: string): Promise<KeyStatus[]> {
  const { rows } = await getPool().query(
    'SELECT provider, last_ok_at, last_error, created_at FROM user_ai_keys WHERE user_id = $1',
    [userId]
  )
  return PROVIDERS.map((p) => {
    const r = rows.find((row) => row.provider === p.id)
    return {
      provider: p.id,
      hasKey: !!r,
      lastOkAt: r?.last_ok_at ?? null,
      lastError: r?.last_error ?? null,
      createdAt: r?.created_at ?? null,
    }
  })
}

export interface RouterState {
  hasOwnKeys: boolean
  tailoredCount: number
  sharedAppsPerDay: number
  freeApplicationsLeft: number
  sharedLimitReason: 'user_daily_limit' | 'site_daily_cap' | null
  needsKeys: boolean
  usingSharedPool: boolean
}

export async function getRouterState(userId: string): Promise<RouterState> {
  const inputs = await loadInputs(userId)
  const e = env()
  const perDay = sharedAppsPerDay(e)
  const siteCap = sharedDailyCap(e)
  // Own keys only: shared counts at the limits and no env or owner sources.
  const own = buildSources({
    providers: PROVIDERS,
    userId,
    userKeys: inputs.userKeys,
    userSharedToday: perDay,
    siteSharedToday: siteCap,
    geminiOptIn: inputs.geminiOptIn,
    env: { ...e, OMNIROUTE_URL: undefined, OLLAMA_URL: undefined },
  })
  const all = buildSources({ providers: PROVIDERS, userId, env: e, ...inputs })
  const hasOwnKeys = own.length > 0
  const limitHit = hasOwnKeys ? null : checkSharedLimit({ ...inputs, env: e })
  const userLeft = Math.max(0, perDay - inputs.userSharedToday)
  const siteLeft = Math.max(0, siteCap - inputs.siteSharedToday)
  const freeApplicationsLeft = Math.min(userLeft, siteLeft)
  return {
    hasOwnKeys,
    tailoredCount: inputs.userSharedToday,
    sharedAppsPerDay: perDay,
    freeApplicationsLeft,
    sharedLimitReason: limitHit ? limitHit.reason : null,
    needsKeys: all.length === 0,
    usingSharedPool: !hasOwnKeys && limitHit === null && all.length > 0,
  }
}
