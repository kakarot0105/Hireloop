// AI router core: picks which free provider serves each AI call and falls
// through to the next one on quota errors. Pure: no `@/` imports and no
// runtime imports of other project files, so plain Node can load it
// (node --experimental-strip-types). Everything stateful (sources, usage
// store, fetch, clock, cooldowns) comes in as arguments; the Postgres wiring
// lives in lib/ai-router-db.ts.
import type { ProviderInfo, Tier } from './ai-providers'

export type { Tier } from './ai-providers'

/** Same value as SHARED_OWNER in ai-providers.ts (no runtime import allowed here). */
const SHARED = '__shared__'
const DEFAULT_TIMEOUT_MS = 60_000
const DEFAULT_COOLDOWN_MS = 60_000
/** Models on the operator's own hardware (OmniRoute, Ollama, LookAtMyQuant) are much slower than cloud APIs. */
const DEFAULT_LOCAL_TIMEOUT_MS = 300_000

export function localTimeoutMs(env: Record<string, string | undefined>): number {
  const n = Number(env.AI_LOCAL_TIMEOUT_MS)
  return Number.isFinite(n) && n >= 10_000 && n <= 1_800_000 ? Math.round(n) : DEFAULT_LOCAL_TIMEOUT_MS
}

export type Task = 'tailor' | 'rewrite' | 'parse' | 'form_answer'

export interface Source {
  owner: string
  provider: string
  baseUrl: string
  apiKey: string | null
  models: { strong: string | null; fast: string | null }
  dailyRequests: number
  dailyTokens: number
  extraBody?: Record<string, string | number | boolean>
  /** True when the base URL was typed by the user (custom slot): checked with checkHost before each call. */
  userSupplied: boolean
  /** Per-request time limit for this source; defaults to the router's (60 s). Self-hosted models get longer. */
  timeoutMs?: number
  /** True when this source belongs to the shared pool (owner keys lent to testers, server key, keyless). */
  shared?: boolean
}

export interface UsageRow {
  owner: string
  provider: string
  requests: number
  tokens: number
  exhausted: boolean
}

export interface Candidate {
  source: Source
  model: string
  tier: Tier
}

export type QuotaReason =
  | 'needs_keys'
  | 'user_daily_limit'
  | 'site_daily_cap'
  | 'all_exhausted'
  | 'busy'
  | 'key_rejected'

export function sharedLimitMessage(reason: 'user_daily_limit' | 'site_daily_cap', limit: number): string {
  if (reason === 'user_daily_limit') {
    return `You have used today's free allowance of ${limit} tailored ${limit === 1 ? 'application' : 'applications'} on the shared AI services. It resets at 00:00 UTC; add a free AI key to lift the limit.`
  }
  return `Today's shared free AI allowance across Hireloop (${limit} applications) is full. It resets at 00:00 UTC; add your own free AI key to lift the limit.`
}

export class QuotaExhaustedError extends Error {
  reason: QuotaReason
  constructor(reason: QuotaReason, message?: string) {
    super(
      message ||
        (reason === 'needs_keys'
          ? 'No AI keys available: add a free API key to keep going.'
          : reason === 'user_daily_limit'
          ? "You have used today's free allowance on the shared AI services. It resets at 00:00 UTC; add a free AI key to lift the limit."
          : reason === 'site_daily_cap'
          ? "Today's shared free AI allowance across Hireloop is full. It resets at 00:00 UTC; add your own free AI key to lift the limit."
          : reason === 'busy'
          ? 'AI services are busy right now; your request stays queued.'
          : reason === 'key_rejected'
          ? 'Your AI key was rejected. Check it on the AI keys page.'
          : 'Every AI source is out of quota for now.')
    )
    this.name = 'QuotaExhaustedError'
    this.reason = reason
  }
}

export class AiUnavailableError extends Error {
  constructor(message = 'AI providers are unavailable right now.') {
    super(message)
    this.name = 'AiUnavailableError'
  }
}

// ---------------------------------------------------------------------------
// Candidate selection

function overLimit(source: Source, row: UsageRow | undefined): boolean {
  if (!row) return false
  if (row.exhausted) return true
  if (source.dailyRequests > 0 && row.requests >= source.dailyRequests) return true
  if (source.dailyTokens > 0 && row.tokens >= source.dailyTokens) return true
  return false
}

/**
 * tailor, rewrite and parse use only sources with a strong model (never a
 * fast-only one). form_answer lists fast models first, then the remaining
 * sources' strong models. Source order is kept inside each group. Sources
 * exhausted or over their daily limit today are skipped.
 */
export function pickCandidates(task: Task, sources: Source[], usageToday: UsageRow[]): Candidate[] {
  const usable = sources.filter((s) => {
    const row = usageToday.find((u) => u.owner === s.owner && u.provider === s.provider)
    return !overLimit(s, row)
  })
  if (task !== 'form_answer') {
    return usable
      .filter((s) => !!s.models.strong)
      .map((s) => ({ source: s, model: s.models.strong as string, tier: 'strong' as Tier }))
  }
  const fast: Candidate[] = []
  const rest: Candidate[] = []
  for (const s of usable) {
    if (s.models.fast) fast.push({ source: s, model: s.models.fast, tier: 'fast' })
    else if (s.models.strong) rest.push({ source: s, model: s.models.strong, tier: 'strong' })
  }
  return fast.concat(rest)
}

// ---------------------------------------------------------------------------
// Sources

export interface UserKey {
  provider: string
  apiKey: string
  baseUrl: string | null
  model: string | null
}

export interface OwnerPool {
  ownerId: string
  keys: UserKey[]
  geminiOptIn: boolean
}

export const DEFAULT_SHARED_APPS_PER_DAY = 5
export const DEFAULT_SHARED_DAILY_CAP = 150

function intEnv(env: Record<string, string | undefined>, name: string, def: number): number {
  const raw = env[name]
  if (raw === undefined || raw.trim() === '') return def
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : def
}

export function sharedAppsPerDay(env: Record<string, string | undefined>): number {
  return intEnv(env, 'HIRELOOP_SHARED_APPS_PER_DAY', DEFAULT_SHARED_APPS_PER_DAY)
}

export function sharedDailyCap(env: Record<string, string | undefined>): number {
  return intEnv(env, 'HIRELOOP_SHARED_DAILY_CAP', DEFAULT_SHARED_DAILY_CAP)
}

export function checkSharedLimit(input: {
  userSharedToday: number
  siteSharedToday?: number
  env: Record<string, string | undefined>
}): { reason: 'user_daily_limit' | 'site_daily_cap'; limit: number; message: string } | null {
  const perDay = sharedAppsPerDay(input.env)
  const siteCap = sharedDailyCap(input.env)
  const siteUsed = input.siteSharedToday ?? 0
  if (input.userSharedToday >= perDay) {
    return {
      reason: 'user_daily_limit',
      limit: perDay,
      message: sharedLimitMessage('user_daily_limit', perDay),
    }
  }
  if (siteUsed >= siteCap) {
    return {
      reason: 'site_daily_cap',
      limit: siteCap,
      message: sharedLimitMessage('site_daily_cap', siteCap),
    }
  }
  return null
}

function envId(id: string): string {
  return id.toUpperCase().replace(/[^A-Z0-9]/g, '_')
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '')
}

/**
 * AI_BASEURL_<ID>, AI_MODEL_STRONG_<ID>, AI_MODEL_FAST_<ID> (ID upper-cased).
 * When a model id is overridden, the provider's extraBody is dropped because
 * it was written for the default model.
 */
export function applyEnvOverrides(
  providers: ProviderInfo[],
  env: Record<string, string | undefined>
): ProviderInfo[] {
  return providers.map((p) => {
    const id = envId(p.id)
    const baseUrl = env[`AI_BASEURL_${id}`]?.trim()
    const strong = env[`AI_MODEL_STRONG_${id}`]?.trim()
    const fast = env[`AI_MODEL_FAST_${id}`]?.trim()
    if (!baseUrl && !strong && !fast) return p
    const next: ProviderInfo = {
      ...p,
      baseUrl: baseUrl ? trimSlash(baseUrl) : p.baseUrl,
      models: { strong: strong || p.models.strong, fast: fast || p.models.fast },
    }
    if (strong || fast) delete next.extraBody
    return next
  })
}

const CF_ACCOUNT_ID = /^[A-Za-z0-9]{8,64}$/

/** Splits a Cloudflare key entered as accountId:token on the first colon. */
export function splitCloudflareKey(key: string): { accountId: string; token: string } | null {
  const i = key.indexOf(':')
  if (i <= 0) return null
  const accountId = key.slice(0, i).trim()
  const token = key.slice(i + 1).trim()
  if (!CF_ACCOUNT_ID.test(accountId) || !token) return null
  return { accountId, token }
}

/** One user key as a Source, or null when it cannot be used (malformed, keyless provider, bad custom URL). */
export function sourceForKey(provider: ProviderInfo, owner: string, key: UserKey): Source | null {
  if (provider.keyless || !key.apiKey) return null
  const base = {
    owner,
    provider: provider.id,
    dailyRequests: provider.dailyRequests,
    dailyTokens: provider.dailyTokens,
  }
  if (provider.keyFormat === 'custom') {
    const v = validateCustomBaseUrl(key.baseUrl || '')
    const model = (key.model || '').trim()
    if (!v.ok || !model) return null
    return { ...base, baseUrl: v.url, apiKey: key.apiKey, models: { strong: model, fast: model }, userSupplied: true }
  }
  let apiKey = key.apiKey
  let baseUrl = provider.baseUrl
  if (provider.keyFormat === 'accountId:token') {
    const parts = splitCloudflareKey(key.apiKey)
    if (!parts) return null
    apiKey = parts.token
    baseUrl = baseUrl.replace('{accountId}', encodeURIComponent(parts.accountId))
  }
  if (!baseUrl || baseUrl.includes('{')) return null
  return {
    ...base,
    baseUrl: trimSlash(baseUrl),
    apiKey,
    models: { ...provider.models },
    extraBody: provider.extraBody ? { ...provider.extraBody } : undefined,
    userSupplied: false,
  }
}

function sharedSource(p: ProviderInfo, apiKey: string | null): Source {
  return {
    owner: SHARED,
    provider: p.id,
    baseUrl: trimSlash(p.baseUrl),
    apiKey,
    models: { ...p.models },
    dailyRequests: p.dailyRequests,
    dailyTokens: p.dailyTokens,
    extraBody: p.extraBody ? { ...p.extraBody } : undefined,
    userSupplied: false,
    shared: true,
  }
}

function withV1(url: string): string {
  const u = trimSlash(url.trim())
  return u.endsWith('/v1') ? u : `${u}/v1`
}

/**
 * The source list for one user, in the order they are tried:
 * OmniRoute (when OMNIROUTE_URL is set), then either the user's own keys or,
 * while they have none and are within today's per-user and site-wide shared
 * limits, the shared pool (owner's saved keys, then the server GROQ_API_KEY,
 * then keyless providers last), then Ollama (when OLLAMA_URL is set).
 */
export function buildSources(input: {
  providers: ProviderInfo[]
  userId: string
  userKeys: UserKey[]
  userSharedToday: number
  siteSharedToday?: number
  geminiOptIn: boolean
  env: Record<string, string | undefined>
  ownerPool?: OwnerPool | null
}): Source[] {
  const { userId, userKeys, geminiOptIn, env, ownerPool } = input
  const providers = applyEnvOverrides(input.providers, env)
  const out: Source[] = []

  const omni = env.OMNIROUTE_URL?.trim()
  if (omni) {
    const model = env.OMNIROUTE_MODEL?.trim() || 'auto'
    out.push({
      owner: SHARED,
      provider: 'omniroute',
      baseUrl: withV1(omni),
      apiKey: env.OMNIROUTE_API_KEY?.trim() || null,
      models: { strong: model, fast: model },
      dailyRequests: 0,
      dailyTokens: 0,
      userSupplied: false,
      timeoutMs: localTimeoutMs(env),
      shared: true,
    })
  }

  const own: Source[] = []
  for (const p of providers) {
    if (p.optIn && !geminiOptIn) continue
    const key = userKeys.find((k) => k.provider === p.id)
    if (!key) continue
    const s = sourceForKey(p, userId, key)
    if (s) own.push(s)
  }

  const limitHit = own.length === 0 ? checkSharedLimit(input) : null
  if (own.length > 0) {
    out.push(...own)
  } else if (!limitHit) {
    if (ownerPool) {
      for (const p of providers) {
        if (p.optIn && !ownerPool.geminiOptIn) continue
        // A custom address typed by the owner is never lent to other users: their
        // resumes must only go to the named providers listed on the privacy page.
        if (p.keyFormat === 'custom') continue
        const key = ownerPool.keys.find((k) => k.provider === p.id)
        if (!key) continue
        const s = sourceForKey(p, ownerPool.ownerId, key)
        if (s) out.push({ ...s, shared: true })
      }
    }
    const groqKey = env.GROQ_API_KEY?.trim()
    const groq = providers.find((p) => p.id === 'groq')
    if (groqKey && groq) out.push(sharedSource(groq, groqKey))
    if (env.AUTOPILOT_SHARED_KEYLESS?.trim() !== '0') {
      for (const p of providers) if (p.keyless && p.baseUrl) out.push(sharedSource(p, null))
    }
  }

  const ollama = env.OLLAMA_URL?.trim()
  if (ollama) {
    const model = env.OLLAMA_MODEL?.trim() || 'llama3.3'
    out.push({
      owner: SHARED,
      provider: 'ollama',
      baseUrl: withV1(ollama),
      apiKey: null,
      models: { strong: model, fast: model },
      dailyRequests: 0,
      dailyTokens: 0,
      userSupplied: false,
      timeoutMs: localTimeoutMs(env),
      shared: true,
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// Failure classification

export type FailureKind = 'daily_quota' | 'throttled' | 'auth' | 'bad_request' | 'transient'

const DAILY_TEXT = /per[\s_-]?day|daily|\brpd\b|\btpd\b|"code"\s*:\s*3036\b|out of credits|insufficient credits/i
const MINUTE_TEXT = /per[\s_-]?min|\btpm\b|\brpm\b|"code"\s*:\s*3040\b|capacity temporarily exceeded/i
const BAD_KEY_TEXT = /api[_\s]?key[_\s]?invalid|api key not valid|invalid api key/i

function parseRetryAfter(headers: { get(name: string): string | null }, bodyText: string): number | null {
  const h = headers.get('retry-after')
  if (h) {
    const secs = Number(h.trim())
    if (Number.isFinite(secs) && secs >= 0) return Math.round(secs * 1000)
    const at = Date.parse(h)
    if (!Number.isNaN(at)) return Math.max(0, at - Date.now())
  }
  // Groq: "Please try again in 1m26.4s" / "in 7.5s"
  const m = /try again in (?:(\d+)m)?([\d.]+)s/i.exec(bodyText)
  if (m) {
    const ms = (Number(m[1] || 0) * 60 + Number(m[2])) * 1000
    if (Number.isFinite(ms)) return Math.round(ms)
  }
  return null
}

/** Status 0 means the request never got a response (network error or timeout). */
export function classifyFailure(
  status: number,
  headers: { get(name: string): string | null },
  bodyText: string
): { kind: FailureKind; retryAfterMs: number | null } {
  const text = bodyText || ''
  if (status === 402) return { kind: 'daily_quota', retryAfterMs: null }
  if (status === 401 || status === 403) return { kind: 'auth', retryAfterMs: null }
  if (status === 429) {
    const retryAfterMs = parseRetryAfter(headers, text)
    if (DAILY_TEXT.test(text)) return { kind: 'daily_quota', retryAfterMs }
    if (MINUTE_TEXT.test(text)) return { kind: 'throttled', retryAfterMs }
    if (retryAfterMs !== null && retryAfterMs <= 120_000) {
      return { kind: 'throttled', retryAfterMs }
    }
    // Nothing says it is short-lived: treat as used up for the day.
    return { kind: 'daily_quota', retryAfterMs }
  }
  if (status === 400 && BAD_KEY_TEXT.test(text)) return { kind: 'auth', retryAfterMs: null }
  if (status === 408 || status === 0 || status >= 500) return { kind: 'transient', retryAfterMs: null }
  if (status >= 400) return { kind: 'bad_request', retryAfterMs: null }
  return { kind: 'transient', retryAfterMs: null }
}

// ---------------------------------------------------------------------------
// Custom base URL checks

function parseIPv4(ip: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if (!m) return null
  const parts = m.slice(1).map(Number)
  return parts.every((n) => n <= 255) ? parts : null
}

function privateV4(p: number[]): boolean {
  const [a, b, c] = p
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 CGNAT
    (a === 169 && b === 254) || // 169.254.0.0/16 link-local
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
    (a === 192 && b === 0 && c === 0) || // 192.0.0.0/24 IANA special
    (a === 192 && b === 168) || // 192.168.0.0/16
    (a === 198 && (b === 18 || b === 19)) || // 198.18.0.0/15 benchmark
    a >= 224 // multicast, reserved, broadcast
  )
}

function parseIPv6(input: string): number[] | null {
  let ip = input
  const zone = ip.indexOf('%')
  if (zone >= 0) ip = ip.slice(0, zone)
  if (!/^[0-9a-f:.]+$/i.test(ip)) return null
  let tail: number[] = []
  if (ip.includes('.')) {
    // Embedded IPv4 tail, e.g. ::ffff:10.0.0.1
    const lastColon = ip.lastIndexOf(':')
    const v4 = parseIPv4(ip.slice(lastColon + 1))
    if (!v4) return null
    tail = [(v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]]
    ip = ip.slice(0, lastColon + 1)
    if (!ip.endsWith('::')) ip = ip.slice(0, -1)
  }
  const halves = ip.split('::')
  if (halves.length > 2) return null
  const toGroups = (s: string) => (s === '' ? [] : s.split(':'))
  const head = toGroups(halves[0])
  const back = halves.length === 2 ? toGroups(halves[1]) : []
  const want = 8 - tail.length
  if (halves.length === 1 && head.length !== want) return null
  if (halves.length === 2 && head.length + back.length > want - 1) return null
  const fill = halves.length === 2 ? new Array(want - head.length - back.length).fill('0') : []
  const groups = head.concat(fill, back)
  const nums: number[] = []
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null
    nums.push(parseInt(g, 16))
  }
  return nums.concat(tail)
}

/**
 * True for private, loopback, link-local, CGNAT, unspecified and other
 * non-public addresses (IPv4 and IPv6, including IPv4-mapped IPv6). Anything
 * that does not parse as an IP address is treated as private (fail closed).
 */
export function isPrivateAddress(ip: string): boolean {
  const s = ip.trim().replace(/^\[|\]$/g, '')
  const v4 = parseIPv4(s)
  if (v4) return privateV4(v4)
  const g = parseIPv6(s)
  if (!g || g.length !== 8) return true
  if (g.every((n) => n === 0)) return true // ::
  if (g.slice(0, 7).every((n) => n === 0) && g[7] === 1) return true // ::1
  if ((g[0] & 0xfe00) === 0xfc00) return true // fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return true // fe80::/10
  if ((g[0] & 0xffc0) === 0xfec0) return true // fec0::/10 (deprecated site-local)
  if ((g[0] & 0xff00) === 0xff00) return true // multicast
  // ::ffff:a.b.c.d (mapped) and ::a.b.c.d (compatible)
  if (g.slice(0, 5).every((n) => n === 0) && (g[5] === 0xffff || g[5] === 0)) {
    return privateV4([g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff])
  }
  // 2001:0000::/32 Teredo
  if (g[0] === 0x2001 && g[1] === 0) return true
  // 2002::/16 6to4 — embedded IPv4 in g[1] and g[2]
  if (g[0] === 0x2002) {
    return privateV4([g[1] >> 8, g[1] & 0xff, g[2] >> 8, g[2] & 0xff])
  }
  // 64:ff9b::/96 and 64:ff9b:1::/48 NAT64 — embedded IPv4 in g[6] and g[7]
  if (g[0] === 0x0064 && g[1] === 0xff9b && (g[2] === 0 || g[2] === 1)) {
    return privateV4([g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff])
  }
  return false
}

function isIpLiteral(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')
}

/**
 * A user-supplied base URL must be https on port 443, carry no credentials,
 * and name a public host (no private IP literal, localhost, .local,
 * .internal, .localhost, or single-label name). Returns it without a trailing
 * slash (and without a pasted /chat/completions suffix).
 */
export function validateCustomBaseUrl(url: string): { ok: true; url: string } | { ok: false; error: string } {
  let u: URL
  try {
    u = new URL(url.trim())
  } catch {
    return { ok: false, error: 'That is not a valid URL.' }
  }
  if (u.protocol !== 'https:') return { ok: false, error: 'The base URL must start with https://.' }
  if (u.username || u.password) return { ok: false, error: 'The base URL must not contain a username or password.' }
  if (u.port && u.port !== '443') return { ok: false, error: 'The base URL must use the standard https port.' }
  if (u.search || u.hash) return { ok: false, error: 'The base URL must not contain ? or #.' }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (isIpLiteral(host)) {
    if (isPrivateAddress(host)) return { ok: false, error: 'The base URL points to a private address.' }
  } else {
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      !host.includes('.')
    ) {
      return { ok: false, error: 'The base URL must be a public host name.' }
    }
  }
  let path = trimSlash(u.pathname).replace(/\/chat\/completions$/i, '')
  path = trimSlash(path)
  return { ok: true, url: `${u.protocol}//${u.host}${path}` }
}

// ---------------------------------------------------------------------------
// Calling providers

export interface RouterStore {
  getUsageToday(owners: string[], day: string): Promise<UsageRow[]>
  recordUsage(owner: string, provider: string, day: string, requests: number, tokens: number): Promise<void>
  markExhausted(owner: string, provider: string, day: string): Promise<void>
  noteKeyResult?(owner: string, provider: string, ok: boolean, error: string | null): Promise<void>
}

export interface ChatRequest {
  task: Task
  system: string
  user: string
  maxTokens: number
}

export interface ChatResult {
  text: string
  tokens: number
  provider: string
  model: string
  truncated: boolean
  shared: boolean
}

export interface RouterDeps {
  sources: Source[]
  store: RouterStore
  fetchImpl?: typeof fetch
  now?: () => Date
  timeoutMs?: number
  /** `owner:provider` -> epoch ms until which the source is skipped. */
  cooldowns?: Map<string, number>
  /** Called with the hostname of user-supplied URLs before each call; reject to block it. */
  checkHost?: (hostname: string) => Promise<void>
  /** Injectable sleep for testing; defaults to setTimeout-based delay. */
  sleep?: (ms: number) => Promise<void>
  /** Set when the shared pool was withheld because a daily allowance or cap was reached. */
  sharedLimit?: { reason: 'user_daily_limit' | 'site_daily_cap'; message: string } | null
}

/** YYYY-MM-DD in UTC. */
export function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function chatUrl(baseUrl: string): string {
  return `${trimSlash(baseUrl)}/chat/completions`
}

function headersFor(apiKey: string | null): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (apiKey) h.Authorization = `Bearer ${apiKey}`
  return h
}

// Store writes must not throw away an answer that was already paid for.
async function quietly(p: Promise<void> | undefined): Promise<void> {
  try {
    await p
  } catch {
    // ignore: usage bookkeeping is best effort
  }
}

interface ChatBody {
  choices?: { message?: { content?: unknown }; finish_reason?: unknown }[]
  usage?: { total_tokens?: unknown }
}

export async function routeChatWith(deps: RouterDeps, req: ChatRequest): Promise<ChatResult> {
  const fetchImpl = deps.fetchImpl ?? fetch
  const now = deps.now ?? (() => new Date())
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const cooldowns = deps.cooldowns ?? new Map<string, number>()
  const { store, sources } = deps

  if (sources.length === 0) {
    if (deps.sharedLimit) {
      throw new QuotaExhaustedError(deps.sharedLimit.reason, deps.sharedLimit.message)
    }
    throw new QuotaExhaustedError('needs_keys')
  }

  const day = utcDay(now())
  const owners = Array.from(new Set(sources.map((s) => s.owner)))
  const usage = await store.getUsageToday(owners, day)
  const candidates = pickCandidates(req.task, sources, usage)
  if (candidates.length === 0) throw new QuotaExhaustedError('all_exhausted')

  let quotaLike = 0
  let userAuthFails = 0
  let rateLimitOnly = 0
  const throttledWaits: (number | null)[] = []
  const retryQueue: { source: Source; model: string }[] = []
  const failures: string[] = []

  const isShared = (s: Source) => s.shared ?? s.owner === SHARED
  const labelForError = (s: Source) => (s.shared && s.owner !== SHARED ? 'shared' : s.provider)

  for (const { source, model } of candidates) {
    const key = `${source.owner}:${source.provider}`
    const until = cooldowns.get(key)
    if (until !== undefined) {
      if (until > now().getTime()) {
        quotaLike++
        rateLimitOnly++
        failures.push(`${labelForError(source)}: cooling down`)
        continue
      }
      cooldowns.delete(key)
    }

    if (source.userSupplied && deps.checkHost) {
      try {
        await deps.checkHost(new URL(source.baseUrl).hostname.replace(/^\[|\]$/g, ''))
      } catch {
        failures.push(`${labelForError(source)}: host blocked`)
        continue
      }
    }

    const body = {
      model,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
      max_tokens: req.maxTokens,
      temperature: 0.2,
      ...(source.extraBody || {}),
    }

    let status = 0
    let resHeaders: { get(name: string): string | null } = { get: () => null }
    let text = ''
    try {
      const res = await fetchImpl(chatUrl(source.baseUrl), {
        method: 'POST',
        headers: headersFor(source.apiKey),
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(source.timeoutMs ?? timeoutMs),
      })
      status = res.status
      resHeaders = res.headers
      text = await res.text()
    } catch {
      status = 0
    }

    if (status >= 200 && status < 300) {
      let data: ChatBody | null = null
      try {
        data = JSON.parse(text) as ChatBody
      } catch {
        data = null
      }
      const choice = data?.choices?.[0]
      const content = typeof choice?.message?.content === 'string' ? choice.message.content : ''
      const reported = Number(data?.usage?.total_tokens)
      const tokens =
        Number.isFinite(reported) && reported > 0
          ? Math.round(reported)
          : Math.ceil((req.system.length + req.user.length + content.length) / 4)
      await quietly(store.recordUsage(source.owner, source.provider, day, 1, tokens))
      if (content.trim()) {
        if (source.owner !== SHARED && store.noteKeyResult) {
          await quietly(store.noteKeyResult(source.owner, source.provider, true, null))
        }
        return {
          text: content,
          tokens,
          provider: source.provider,
          model,
          truncated: choice?.finish_reason === 'length',
          shared: isShared(source),
        }
      }
      failures.push(`${labelForError(source)}: empty reply`)
      continue
    }

    // Failed request: still counts as one request.
    await quietly(store.recordUsage(source.owner, source.provider, day, 1, 0))
    const { kind, retryAfterMs } = classifyFailure(status, resHeaders, text)
    failures.push(`${labelForError(source)}: ${kind}${status ? ` ${status}` : ''}`)
    if (kind === 'daily_quota' || kind === 'auth') {
      quotaLike++
      await quietly(store.markExhausted(source.owner, source.provider, day))
      if (kind === 'auth' && source.owner !== SHARED && store.noteKeyResult) {
        await quietly(
          store.noteKeyResult(source.owner, source.provider, false, `Key rejected (HTTP ${status})`)
        )
      }
      if (kind === 'auth' && !isShared(source)) {
        userAuthFails++
      }
    } else if (kind === 'throttled') {
      quotaLike++
      rateLimitOnly++
      cooldowns.set(key, now().getTime() + (retryAfterMs ?? DEFAULT_COOLDOWN_MS))
      throttledWaits.push(retryAfterMs)
      retryQueue.push({ source, model })
    }
  }

  const summary = failures.join('; ')

  // All failures were auth rejections on user-owned keys → key_rejected
  if (userAuthFails > 0 && userAuthFails === quotaLike) {
    throw new QuotaExhaustedError('key_rejected', `AI key rejected (${summary}).`)
  }

  // All failures were per-minute rate limits (no daily quota, no auth failures)
  if (rateLimitOnly > 0 && rateLimitOnly === quotaLike) {
    if (retryQueue.length > 0) {
      const shortWait = throttledWaits.reduce<number | null>((min, w) => {
        if (w === null) return min
        return min === null ? w : Math.min(min, w)
      }, null)
      if (shortWait !== null && shortWait <= 20_000) {
        const sleepFn = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
        await sleepFn(shortWait)
        for (const { source: s, model: m } of retryQueue) {
          const body2 = {
            model: m,
            messages: [
              { role: 'system', content: req.system },
              { role: 'user', content: req.user },
            ],
            max_tokens: req.maxTokens,
            temperature: 0.2,
            ...(s.extraBody || {}),
          }
          let status2 = 0
          let text2 = ''
          try {
            const res2 = await fetchImpl(chatUrl(s.baseUrl), {
              method: 'POST',
              headers: headersFor(s.apiKey),
              body: JSON.stringify(body2),
              redirect: 'error',
              signal: AbortSignal.timeout(s.timeoutMs ?? timeoutMs),
            })
            status2 = res2.status
            text2 = await res2.text()
          } catch {
            status2 = 0
          }
          if (status2 >= 200 && status2 < 300) {
            let data2: ChatBody | null = null
            try { data2 = JSON.parse(text2) as ChatBody } catch {}
            const choice2 = data2?.choices?.[0]
            const content2 = typeof choice2?.message?.content === 'string' ? choice2.message.content : ''
            const reported2 = Number(data2?.usage?.total_tokens)
            const tokens2 = Number.isFinite(reported2) && reported2 > 0
              ? Math.round(reported2)
              : Math.ceil((req.system.length + req.user.length + content2.length) / 4)
            await quietly(store.recordUsage(s.owner, s.provider, day, 1, tokens2))
            if (content2.trim()) {
              if (s.owner !== SHARED && store.noteKeyResult) {
                await quietly(store.noteKeyResult(s.owner, s.provider, true, null))
              }
              return {
                text: content2,
                tokens: tokens2,
                provider: s.provider,
                model: m,
                truncated: choice2?.finish_reason === 'length',
                shared: isShared(s),
              }
            }
            continue
          }
          await quietly(store.recordUsage(s.owner, s.provider, day, 1, 0))
        }
      }
    }
    throw new QuotaExhaustedError('busy', `AI services are busy right now (${summary}).`)
  }

  if (quotaLike > 0) throw new QuotaExhaustedError('all_exhausted', `Every AI source is out of quota for now (${summary}).`)
  throw new AiUnavailableError(`AI providers are unavailable right now (${summary}).`)
}

function providerMessage(text: string): string {
  try {
    const j = JSON.parse(text) as {
      error?: { message?: unknown } | string
      errors?: { message?: unknown }[]
      message?: unknown
    }
    const candidates = [
      typeof j.error === 'string' ? j.error : j.error?.message,
      j.errors?.[0]?.message,
      j.message,
    ]
    for (const c of candidates) if (typeof c === 'string' && c.trim()) return c.trim()
  } catch {
    // not JSON
  }
  return text.trim()
}

function scrub(message: string, secrets: (string | null)[]): string {
  let out = message
  for (const s of secrets) {
    if (s && s.length >= 4) out = out.split(s).join('[key]')
  }
  return out
}

/** One tiny request ("Say OK", max_tokens 5). The key never appears in the returned error. */
export async function testKeyWith(
  fetchImpl: typeof fetch,
  source: Source,
  timeoutMs = 30_000
): Promise<{ ok: true } | { ok: false; error: string }> {
  const model = source.models.strong || source.models.fast
  if (!model) return { ok: false, error: 'No model configured for this provider.' }
  let res: Response
  let text = ''
  try {
    res = await fetchImpl(chatUrl(source.baseUrl), {
      method: 'POST',
      headers: headersFor(source.apiKey),
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Say OK' }],
        max_tokens: 5,
        ...(source.extraBody || {}),
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    })
    text = await res.text()
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')
    return { ok: false, error: timedOut ? 'The provider did not answer in time.' : 'Could not reach the provider.' }
  }
  if (res.status === 200) {
    try {
      const data = JSON.parse(text) as ChatBody
      if (Array.isArray(data.choices) && data.choices.length > 0) return { ok: true }
    } catch {
      // fall through
    }
    return { ok: false, error: 'The provider answered, but not in the expected format.' }
  }
  const raw = providerMessage(text).replace(/\s+/g, ' ').slice(0, 200)
  const msg = scrub(raw, [source.apiKey])
  return { ok: false, error: `HTTP ${res.status}${msg ? `: ${msg}` : ''}` }
}
