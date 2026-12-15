// AI router core: candidate order per task, limits, the two-free-applications
// switch, env overrides, failure classification, routeChatWith fall-through
// and request shape, custom URL checks and testKeyWith. Uses a fake fetch and
// an in-memory store; no test touches the network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PROVIDERS, SHARED_OWNER } from '../lib/ai-providers.ts'
import {
  AiUnavailableError,
  DEFAULT_SHARED_APPS_PER_DAY,
  DEFAULT_SHARED_DAILY_CAP,
  QuotaExhaustedError,
  applyEnvOverrides,
  buildSources,
  checkSharedLimit,
  classifyFailure,
  isPrivateAddress,
  pickCandidates,
  routeChatWith,
  sharedAppsPerDay,
  sharedDailyCap,
  sharedLimitMessage,
  testKeyWith,
  utcDay,
  validateCustomBaseUrl,
} from '../lib/ai-router.ts'
import type { RouterStore, Source, UsageRow, UserKey } from '../lib/ai-router.ts'

// ---------------------------------------------------------------------------
// helpers

function src(provider: string, models: { strong: string | null; fast: string | null }, extra: Partial<Source> = {}): Source {
  return {
    owner: 'u1',
    provider,
    baseUrl: `https://${provider}.example.com/v1`,
    apiKey: `key-${provider}-secret`,
    models,
    dailyRequests: 0,
    dailyTokens: 0,
    userSupplied: false,
    ...extra,
  }
}

function memStore(rows: UsageRow[] = []) {
  const log = {
    recorded: [] as { owner: string; provider: string; day: string; requests: number; tokens: number }[],
    exhausted: [] as string[],
    notes: [] as { owner: string; provider: string; ok: boolean; error: string | null }[],
    days: [] as string[],
  }
  const find = (owner: string, provider: string) => {
    let r = rows.find((x) => x.owner === owner && x.provider === provider)
    if (!r) {
      r = { owner, provider, requests: 0, tokens: 0, exhausted: false }
      rows.push(r)
    }
    return r
  }
  const store: RouterStore = {
    async getUsageToday(owners, day) {
      log.days.push(day)
      return rows.filter((r) => owners.includes(r.owner)).map((r) => ({ ...r }))
    },
    async recordUsage(owner, provider, day, requests, tokens) {
      log.recorded.push({ owner, provider, day, requests, tokens })
      const r = find(owner, provider)
      r.requests += requests
      r.tokens += tokens
    },
    async markExhausted(owner, provider) {
      log.exhausted.push(`${owner}:${provider}`)
      find(owner, provider).exhausted = true
    },
    async noteKeyResult(owner, provider, ok, error) {
      log.notes.push({ owner, provider, ok, error })
    },
  }
  return { store, log, rows }
}

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | 'network-error'

function okBody(text: string, extra: Record<string, unknown> = {}) {
  return { choices: [{ message: { content: text }, finish_reason: 'stop' }], usage: { total_tokens: 123 }, ...extra }
}

/** Fake fetch: replies by host name; records every call. */
function fakeFetch(byHost: Record<string, Reply | Reply[]>) {
  const calls: { url: string; init: RequestInit; body: Record<string, unknown> }[] = []
  const counters: Record<string, number> = {}
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init: init || {}, body: init?.body ? JSON.parse(String(init.body)) : {} })
    const host = new URL(url).hostname
    let reply = byHost[host]
    if (Array.isArray(reply)) {
      const i = counters[host] ?? 0
      counters[host] = i + 1
      reply = reply[Math.min(i, reply.length - 1)]
    }
    if (!reply) throw new Error(`unexpected host ${host}`)
    if (reply === 'network-error') throw new TypeError('fetch failed')
    const body = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? {})
    return new Response(body, { status: reply.status, headers: reply.headers })
  }) as typeof fetch
  return { impl, calls }
}

const fixedNow = () => new Date('2026-12-14T10:00:00Z')
const REQ = { task: 'tailor' as const, system: 'sys', user: 'hello world', maxTokens: 500 }
const noHeaders = { get: () => null }
const hdrs = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null })

// ---------------------------------------------------------------------------
// pickCandidates

test('pickCandidates: strong tasks use strong models only, in source order', () => {
  const sources = [
    src('a', { strong: 'a-big', fast: 'a-small' }),
    src('b', { strong: null, fast: 'b-small' }),
    src('c', { strong: 'c-big', fast: null }),
  ]
  for (const task of ['tailor', 'rewrite', 'parse'] as const) {
    const c = pickCandidates(task, sources, [])
    assert.deepEqual(c.map((x) => `${x.source.provider}/${x.model}/${x.tier}`), ['a/a-big/strong', 'c/c-big/strong'])
  }
})

test('pickCandidates: form_answer lists fast models first, then the rest with strong', () => {
  const sources = [
    src('c', { strong: 'c-big', fast: null }),
    src('a', { strong: 'a-big', fast: 'a-small' }),
    src('b', { strong: null, fast: 'b-small' }),
  ]
  const c = pickCandidates('form_answer', sources, [])
  assert.deepEqual(c.map((x) => `${x.source.provider}/${x.model}`), ['a/a-small', 'b/b-small', 'c/c-big'])
})

test('pickCandidates: strong-only tasks never fall back to a fast-only source', () => {
  const sources = [src('b', { strong: null, fast: 'b-small' })]
  assert.deepEqual(pickCandidates('tailor', sources, []), [])
  assert.equal(pickCandidates('form_answer', sources, []).length, 1)
})

test('pickCandidates: skips exhausted and over-limit sources; matches usage on owner and provider', () => {
  const sources = [
    src('ex', { strong: 'm', fast: null }),
    src('req', { strong: 'm', fast: null }, { dailyRequests: 10 }),
    src('tok', { strong: 'm', fast: null }, { dailyTokens: 1000 }),
    src('nolimit', { strong: 'm', fast: null }),
    src('under', { strong: 'm', fast: null }, { dailyRequests: 10, dailyTokens: 1000 }),
    src('other', { strong: 'm', fast: null }),
  ]
  const usage: UsageRow[] = [
    { owner: 'u1', provider: 'ex', requests: 0, tokens: 0, exhausted: true },
    { owner: 'u1', provider: 'req', requests: 10, tokens: 0, exhausted: false },
    { owner: 'u1', provider: 'tok', requests: 1, tokens: 1000, exhausted: false },
    { owner: 'u1', provider: 'nolimit', requests: 99999, tokens: 9999999, exhausted: false },
    { owner: 'u1', provider: 'under', requests: 9, tokens: 999, exhausted: false },
    { owner: 'someone-else', provider: 'other', requests: 0, tokens: 0, exhausted: true },
  ]
  const c = pickCandidates('tailor', sources, usage)
  assert.deepEqual(c.map((x) => x.source.provider), ['nolimit', 'under', 'other'])
})

// ---------------------------------------------------------------------------
// buildSources: the two-free-applications switch

const GROQ_ENV = { GROQ_API_KEY: 'server-groq-key' }

function build(
  userKeys: UserKey[],
  userSharedToday: number,
  env: Record<string, string | undefined> = GROQ_ENV,
  geminiOptIn = false,
  ownerPool: { ownerId: string; keys: UserKey[]; geminiOptIn: boolean } | null = null,
  siteSharedToday = 0
) {
  return buildSources({
    providers: PROVIDERS,
    userId: 'u1',
    userKeys,
    userSharedToday,
    siteSharedToday,
    geminiOptIn,
    env,
    ownerPool,
  })
}

const ids = (s: Source[]) => s.map((x) => `${x.owner}:${x.provider}`)

test('buildSources: no keys and under daily shared limit = shared pool, server Groq before keyless last', () => {
  assert.equal(DEFAULT_SHARED_APPS_PER_DAY, 5)
  assert.equal(DEFAULT_SHARED_DAILY_CAP, 150)
  for (const n of [0, 1, 4]) {
    const s = build([], n)
    assert.deepEqual(ids(s), [`${SHARED_OWNER}:groq`, `${SHARED_OWNER}:llm7`])
    assert.equal(s[0].apiKey, 'server-groq-key')
    assert.equal(s[1].apiKey, null)
  }
  assert.deepEqual(ids(build([], 0, {})), [`${SHARED_OWNER}:llm7`])
})

test('buildSources: no keys at daily allowance or site cap = nothing, routeChatWith reports limit & reset', async () => {
  assert.equal(sharedAppsPerDay({}), 5)
  assert.equal(sharedDailyCap({}), 150)
  const sUser = build([], 5)
  assert.deepEqual(sUser, [])
  const userLimit = checkSharedLimit({ userSharedToday: 5, siteSharedToday: 0, env: GROQ_ENV })
  assert.ok(userLimit)
  assert.equal(userLimit.reason, 'user_daily_limit')
  assert.match(userLimit.message, /00:00 UTC/)
  assert.match(userLimit.message, /free AI key/i)

  const { store } = memStore()
  const { impl, calls } = fakeFetch({})
  await assert.rejects(
    routeChatWith({ sources: sUser, store, fetchImpl: impl, now: fixedNow, sharedLimit: userLimit }, REQ),
    (e: unknown) =>
      e instanceof QuotaExhaustedError &&
      e.reason === 'user_daily_limit' &&
      /00:00 UTC/.test(e.message) &&
      /free AI key/i.test(e.message)
  )

  const sSite = build([], 0, GROQ_ENV, false, null, 150)
  assert.deepEqual(sSite, [])
  const siteLimit = checkSharedLimit({ userSharedToday: 0, siteSharedToday: 150, env: GROQ_ENV })
  assert.ok(siteLimit)
  assert.equal(siteLimit.reason, 'site_daily_cap')
  assert.match(siteLimit.message, /00:00 UTC/)
  await assert.rejects(
    routeChatWith({ sources: sSite, store, fetchImpl: impl, now: fixedNow, sharedLimit: siteLimit }, REQ),
    (e: unknown) => e instanceof QuotaExhaustedError && e.reason === 'site_daily_cap' && /00:00 UTC/.test(e.message)
  )
  assert.equal(calls.length, 0)
})

test('buildSources: own keys = own keys only, in PROVIDERS order, never the shared pool', () => {
  const keys: UserKey[] = [
    { provider: 'openrouter', apiKey: 'or-key', baseUrl: null, model: null },
    { provider: 'groq', apiKey: 'my-groq', baseUrl: null, model: null },
  ]
  for (const n of [0, 1, 5, 10]) {
    const s = build(keys, n, GROQ_ENV, false, null, 200)
    assert.deepEqual(ids(s), ['u1:groq', 'u1:openrouter'])
    assert.equal(s[0].apiKey, 'my-groq')
    assert.deepEqual(s[0].extraBody, { reasoning_effort: 'low' })
  }
})

test('buildSources: Gemini key used only with the opt-in', () => {
  const keys: UserKey[] = [{ provider: 'gemini', apiKey: 'g-key', baseUrl: null, model: null }]
  // Without opt-in the key is not usable, so the user is still on the shared pool.
  assert.deepEqual(ids(build(keys, 0)), [`${SHARED_OWNER}:groq`, `${SHARED_OWNER}:llm7`])
  assert.deepEqual(build(keys, 5), [])
  assert.deepEqual(ids(build(keys, 5, GROQ_ENV, true)), ['u1:gemini'])
})

test('buildSources: OmniRoute first and Ollama last when set', () => {
  const env = {
    ...GROQ_ENV,
    OMNIROUTE_URL: 'http://omni.lan:20128/',
    OMNIROUTE_API_KEY: 'omni-key',
    OLLAMA_URL: 'http://127.0.0.1:11434/v1',
  }
  const s = build([], 0, env)
  assert.deepEqual(ids(s), [
    `${SHARED_OWNER}:omniroute`,
    `${SHARED_OWNER}:groq`,
    `${SHARED_OWNER}:llm7`,
    `${SHARED_OWNER}:ollama`,
  ])
  assert.equal(s[0].baseUrl, 'http://omni.lan:20128/v1')
  assert.equal(s[0].apiKey, 'omni-key')
  assert.deepEqual(s[0].models, { strong: 'auto', fast: 'auto' })
  assert.equal(s[3].baseUrl, 'http://127.0.0.1:11434/v1')
  assert.equal(s[3].apiKey, null)
  assert.deepEqual(s[3].models, { strong: 'llama3.3', fast: 'llama3.3' })

  // They bracket own keys too, and stay after the shared daily allowance.
  const own = build([{ provider: 'groq', apiKey: 'k', baseUrl: null, model: null }], 5, { ...env, OMNIROUTE_MODEL: 'm1', OLLAMA_MODEL: 'qwen' })
  assert.deepEqual(ids(own), [`${SHARED_OWNER}:omniroute`, 'u1:groq', `${SHARED_OWNER}:ollama`])
  assert.equal(own[0].models.strong, 'm1')
  assert.equal(own[2].models.fast, 'qwen')
  assert.deepEqual(ids(build([], 5, env)), [`${SHARED_OWNER}:omniroute`, `${SHARED_OWNER}:ollama`])
})

test('buildSources: owner pool precedes server Groq and LLM7; respects owner Gemini opt-in', () => {
  const ownerPool = {
    ownerId: 'owner-1',
    geminiOptIn: false,
    keys: [
      { provider: 'mistral', apiKey: 'owner-ms', baseUrl: null, model: null },
      { provider: 'gemini', apiKey: 'owner-gem', baseUrl: null, model: null },
      { provider: 'cerebras', apiKey: 'owner-cb', baseUrl: null, model: null },
      { provider: 'groq', apiKey: 'owner-groq', baseUrl: null, model: null },
    ],
  }
  // Even if tester opted into Gemini, owner's Gemini key stays gated on owner's opt-in.
  const withoutOptIn = build([], 0, GROQ_ENV, true, ownerPool)
  assert.deepEqual(ids(withoutOptIn), [
    'owner-1:groq',
    'owner-1:cerebras',
    'owner-1:mistral',
    `${SHARED_OWNER}:groq`,
    `${SHARED_OWNER}:llm7`,
  ])
  assert.equal(withoutOptIn[0].apiKey, 'owner-groq')
  assert.equal(withoutOptIn[0].shared, true)
  assert.equal(withoutOptIn[3].apiKey, 'server-groq-key')
  assert.equal(withoutOptIn[4].apiKey, null)

  // With owner Gemini opt-in, owner's Gemini key joins in PROVIDERS order.
  const withOptIn = build([], 0, GROQ_ENV, false, { ...ownerPool, geminiOptIn: true })
  assert.deepEqual(ids(withOptIn), [
    'owner-1:groq',
    'owner-1:gemini',
    'owner-1:cerebras',
    'owner-1:mistral',
    `${SHARED_OWNER}:groq`,
    `${SHARED_OWNER}:llm7`,
  ])

  // User with own keys never touches owner pool, server Groq, or LLM7.
  const own = build([{ provider: 'openrouter', apiKey: 'user-or', baseUrl: null, model: null }], 0, GROQ_ENV, false, {
    ...ownerPool,
    geminiOptIn: true,
  })
  assert.deepEqual(ids(own), ['u1:openrouter'])
  assert.equal(own[0].shared, undefined)
})

test('buildSources: skips providers without server or owner key and malformed owner keys', () => {
  const withoutServerGroq = build([], 0, { GROQ_API_KEY: '   ' })
  assert.deepEqual(ids(withoutServerGroq), [`${SHARED_OWNER}:llm7`])

  const ownerWithBadAndGood = build([], 0, {}, false, {
    ownerId: 'owner-1',
    geminiOptIn: false,
    keys: [
      { provider: 'cloudflare', apiKey: 'not-valid-format', baseUrl: null, model: null },
      { provider: 'cerebras', apiKey: 'cb-owner-key', baseUrl: null, model: null },
      { provider: 'llm7', apiKey: 'should-ignore', baseUrl: null, model: null },
    ],
  })
  assert.deepEqual(ids(ownerWithBadAndGood), ['owner-1:cerebras', `${SHARED_OWNER}:llm7`])
})

test('buildSources: owner custom address is never lent to other users', () => {
  const sources = build([], 0, GROQ_ENV, false, {
    ownerId: 'owner-1',
    geminiOptIn: false,
    keys: [
      { provider: 'custom', apiKey: 'owner-custom', baseUrl: 'https://llm.example.com/v1', model: 'm' },
      { provider: 'cerebras', apiKey: 'owner-cb', baseUrl: null, model: null },
    ],
  })
  assert.deepEqual(ids(sources), ['owner-1:cerebras', `${SHARED_OWNER}:groq`, `${SHARED_OWNER}:llm7`])
  assert.ok(sources.every((s) => !s.userSupplied))
})

test('routeChatWith: shared pool rotates through owner keys, then server Groq, then LLM7 last', async () => {
  const ownerPool = {
    ownerId: 'owner-1',
    geminiOptIn: false,
    keys: [
      { provider: 'cerebras', apiKey: 'owner-cb', baseUrl: null, model: null },
      { provider: 'mistral', apiKey: 'owner-ms', baseUrl: null, model: null },
    ],
  }
  const sources = build([], 0, GROQ_ENV, false, ownerPool)
  assert.deepEqual(ids(sources), [
    'owner-1:cerebras',
    'owner-1:mistral',
    `${SHARED_OWNER}:groq`,
    `${SHARED_OWNER}:llm7`,
  ])

  const { store } = memStore()
  const { impl, calls } = fakeFetch({
    'api.cerebras.ai': { status: 429, body: { error: { message: 'requests per day (RPD)' } } },
    'api.mistral.ai': { status: 402, body: {} },
    'api.groq.com': { status: 429, body: { error: { message: 'daily limit' } } },
    'api.llm7.io': { status: 200, body: okBody('from llm7') },
  })
  const res = await routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ)
  assert.equal(res.provider, 'llm7')
  assert.equal(res.text, 'from llm7')
  assert.equal(res.shared, true)
  assert.deepEqual(
    calls.map((c) => new URL(c.url).hostname),
    ['api.cerebras.ai', 'api.mistral.ai', 'api.groq.com', 'api.llm7.io']
  )
})

test('sharedAppsPerDay, sharedDailyCap, checkSharedLimit, and stop messages', () => {
  assert.equal(sharedAppsPerDay({ HIRELOOP_SHARED_APPS_PER_DAY: '3' }), 3)
  assert.equal(sharedAppsPerDay({ HIRELOOP_SHARED_APPS_PER_DAY: '0' }), 0)
  assert.equal(sharedAppsPerDay({ HIRELOOP_SHARED_APPS_PER_DAY: 'bad' }), 5)
  assert.equal(sharedAppsPerDay({ HIRELOOP_SHARED_APPS_PER_DAY: '-2' }), 5)

  assert.equal(sharedDailyCap({ HIRELOOP_SHARED_DAILY_CAP: '20' }), 20)
  assert.equal(sharedDailyCap({ HIRELOOP_SHARED_DAILY_CAP: '0' }), 0)
  assert.equal(sharedDailyCap({ HIRELOOP_SHARED_DAILY_CAP: 'nope' }), 150)
  assert.equal(sharedDailyCap({ HIRELOOP_SHARED_DAILY_CAP: '-1' }), 150)

  const env = { HIRELOOP_SHARED_APPS_PER_DAY: '3', HIRELOOP_SHARED_DAILY_CAP: '10' }
  assert.equal(checkSharedLimit({ userSharedToday: 2, siteSharedToday: 9, env }), null)

  const userHit = checkSharedLimit({ userSharedToday: 3, siteSharedToday: 10, env })
  assert.equal(userHit?.reason, 'user_daily_limit')
  assert.equal(userHit?.limit, 3)

  const siteHit = checkSharedLimit({ userSharedToday: 2, siteSharedToday: 10, env })
  assert.equal(siteHit?.reason, 'site_daily_cap')
  assert.equal(siteHit?.limit, 10)
  assert.match(siteHit?.message ?? '', /10 applications/)
  assert.match(siteHit?.message ?? '', /00:00 UTC/)
  assert.match(siteHit?.message ?? '', /free AI key/i)

  const singular = sharedLimitMessage('user_daily_limit', 1)
  assert.match(singular, /1 tailored application\b/)
  assert.match(singular, /00:00 UTC/)
  assert.match(singular, /free AI key/i)

  const defaultUserErr = new QuotaExhaustedError('user_daily_limit')
  assert.match(defaultUserErr.message, /00:00 UTC/)
  assert.match(defaultUserErr.message, /free AI key/i)
  const defaultSiteErr = new QuotaExhaustedError('site_daily_cap')
  assert.match(defaultSiteErr.message, /00:00 UTC/)
  assert.match(defaultSiteErr.message, /free AI key/i)
})

test('buildSources: self-hosted sources get the longer local time limit, cloud ones the default', () => {
  const env = { ...GROQ_ENV, OMNIROUTE_URL: 'http://omni.lan:20128', OLLAMA_URL: 'http://127.0.0.1:8080' }
  const s = build([], 0, env)
  const by = (p: string) => s.find((x) => x.provider === p)!
  assert.equal(by('omniroute').timeoutMs, 300_000)
  assert.equal(by('ollama').timeoutMs, 300_000)
  assert.equal(by('groq').timeoutMs, undefined)
  assert.equal(by('llm7').timeoutMs, undefined)
  assert.equal(build([], 0, { ...env, AI_LOCAL_TIMEOUT_MS: '120000' }).find((x) => x.provider === 'ollama')!.timeoutMs, 120_000)
  for (const bad of ['abc', '5', '-1', '99999999']) {
    assert.equal(build([], 0, { ...env, AI_LOCAL_TIMEOUT_MS: bad }).find((x) => x.provider === 'ollama')!.timeoutMs, 300_000, bad)
  }
})

test('routeChatWith: a source time limit overrides the router default', async () => {
  const seen: (AbortSignal | undefined)[] = []
  const slow: Source = { owner: SHARED_OWNER, provider: 'ollama', baseUrl: 'http://127.0.0.1:8080/v1', apiKey: null, models: { strong: 'm', fast: 'm' }, dailyRequests: 0, dailyTokens: 0, userSupplied: false, timeoutMs: 300_000 }
  const store: RouterStore = { getUsageToday: async () => [], recordUsage: async () => {}, markExhausted: async () => {} }
  const fetchImpl = (async (_u: string, init?: RequestInit) => {
    const signal = init?.signal ?? undefined
    seen.push(signal)
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, 60)
      signal?.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason) })
    })
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { total_tokens: 3 } }), { status: 200 })
  }) as unknown as typeof fetch
  // Router default 20 ms would abort a 60 ms reply; the source's 300 s limit lets it finish.
  const r = await routeChatWith({ sources: [slow], store, fetchImpl, timeoutMs: 20 }, { userId: 'u1', task: 'tailor', system: 's', user: 'u', maxTokens: 10 })
  assert.equal(r.text, 'ok')
  assert.equal(seen.length, 1)
})

test('buildSources: AUTOPILOT_SHARED_KEYLESS=0 drops keyless providers from the shared pool', () => {
  assert.deepEqual(ids(build([], 0, { ...GROQ_ENV, AUTOPILOT_SHARED_KEYLESS: '0' })), [`${SHARED_OWNER}:groq`])
  assert.deepEqual(build([], 0, { AUTOPILOT_SHARED_KEYLESS: '0' }), [])
})

test('buildSources: Cloudflare key split into account id and token; malformed skipped', () => {
  const acct = '0123456789abcdef0123456789abcdef'
  const s = build([{ provider: 'cloudflare', apiKey: `${acct}:tok:with:colons`, baseUrl: null, model: null }], 5)
  assert.equal(s.length, 1)
  assert.equal(s[0].baseUrl, `https://api.cloudflare.com/client/v4/accounts/${acct}/ai/v1`)
  assert.equal(s[0].apiKey, 'tok:with:colons')
  assert.deepEqual(build([{ provider: 'cloudflare', apiKey: 'no-colon-here', baseUrl: null, model: null }], 5), [])
  assert.deepEqual(build([{ provider: 'cloudflare', apiKey: 'bad/id:tok', baseUrl: null, model: null }], 5), [])
})

test('buildSources: custom key uses its own URL and model; invalid URL skipped; keyless ignored', () => {
  const s = build([{ provider: 'custom', apiKey: 'ck', baseUrl: 'https://ai.example.com/v1/', model: 'my-model' }], 5)
  assert.equal(s.length, 1)
  assert.equal(s[0].baseUrl, 'https://ai.example.com/v1')
  assert.deepEqual(s[0].models, { strong: 'my-model', fast: 'my-model' })
  assert.equal(s[0].userSupplied, true)
  assert.deepEqual(build([{ provider: 'custom', apiKey: 'ck', baseUrl: 'http://ai.example.com/v1', model: 'm' }], 5), [])
  assert.deepEqual(build([{ provider: 'custom', apiKey: 'ck', baseUrl: 'https://ai.example.com/v1', model: '' }], 5), [])
  assert.deepEqual(build([{ provider: 'llm7', apiKey: 'x', baseUrl: null, model: null }], 5), [])
})

// ---------------------------------------------------------------------------
// env overrides

test('applyEnvOverrides: base URL and model ids per provider; model override drops extraBody', () => {
  const out = applyEnvOverrides(PROVIDERS, {
    AI_BASEURL_GROQ: 'https://proxy.example.com/groq/v1/',
    AI_MODEL_STRONG_GROQ: 'groq-new-big',
    AI_MODEL_FAST_OPENROUTER: 'some/free:free',
  })
  const groq = out.find((p) => p.id === 'groq')!
  assert.equal(groq.baseUrl, 'https://proxy.example.com/groq/v1')
  assert.deepEqual(groq.models, { strong: 'groq-new-big', fast: 'openai/gpt-oss-20b' })
  assert.equal(groq.extraBody, undefined)
  const or = out.find((p) => p.id === 'openrouter')!
  assert.equal(or.models.fast, 'some/free:free')
  // Untouched providers and the original table stay as they were.
  assert.equal(out.find((p) => p.id === 'nvidia'), PROVIDERS.find((p) => p.id === 'nvidia'))
  assert.deepEqual(PROVIDERS.find((p) => p.id === 'groq')!.extraBody, { reasoning_effort: 'low' })

  const onlyUrl = applyEnvOverrides(PROVIDERS, { AI_BASEURL_GROQ: 'https://x.example.com/v1' })
  assert.deepEqual(onlyUrl.find((p) => p.id === 'groq')!.extraBody, { reasoning_effort: 'low' })

  const s = buildSources({ providers: PROVIDERS, userId: 'u1', userKeys: [], tailoredCount: 0, geminiOptIn: false, env: { GROQ_API_KEY: 'k', AI_MODEL_FAST_GROQ: 'f' } })
  const shared = s.find((x) => x.provider === 'groq')!
  assert.equal(shared.models.fast, 'f')
  assert.equal(shared.extraBody, undefined)
})

test('providers table: appsPerDay follows the formula where limits are published', () => {
  for (const p of PROVIDERS) {
    if (p.id === 'gemini') continue // estimate, capped at 50
    const parts: number[] = []
    if (p.dailyRequests > 0) parts.push(p.dailyRequests / 2)
    if (p.dailyTokens > 0) parts.push(p.dailyTokens / 7000)
    if (parts.length) assert.equal(p.appsPerDay, Math.floor(Math.min(...parts)), p.id)
    assert.ok(!p.baseUrl.endsWith('/'), p.id)
  }
  assert.equal(PROVIDERS.find((p) => p.id === 'groq')!.appsPerDay, 28)
  assert.equal(PROVIDERS.find((p) => p.id === 'openrouter')!.appsPerDay, 25)
  assert.equal(PROVIDERS.find((p) => p.id === 'cerebras')!.appsPerDay, 142)
  assert.equal(PROVIDERS.find((p) => p.id === 'cerebras')!.trainsOnPrompts, false)
  assert.equal(PROVIDERS.find((p) => p.id === 'mistral')!.appsPerDay, 0)
  assert.equal(PROVIDERS.find((p) => p.id === 'mistral')!.trainsOnPrompts, true)
  assert.equal(PROVIDERS.find((p) => p.id === 'gemini')!.optIn, true)
  assert.equal(PROVIDERS.some((p) => p.id === 'kilo'), false)

  const overridden = applyEnvOverrides(PROVIDERS, {
    AI_BASEURL_CEREBRAS: 'https://proxy.example.com/cerebras/v1/',
    AI_MODEL_STRONG_CEREBRAS: 'cb-strong',
    AI_MODEL_FAST_CEREBRAS: 'cb-fast',
    AI_BASEURL_MISTRAL: 'https://proxy.example.com/mistral/v1/',
    AI_MODEL_STRONG_MISTRAL: 'ms-strong',
    AI_MODEL_FAST_MISTRAL: 'ms-fast',
  })
  const cb = overridden.find((p) => p.id === 'cerebras')!
  assert.equal(cb.baseUrl, 'https://proxy.example.com/cerebras/v1')
  assert.deepEqual(cb.models, { strong: 'cb-strong', fast: 'cb-fast' })
  const ms = overridden.find((p) => p.id === 'mistral')!
  assert.equal(ms.baseUrl, 'https://proxy.example.com/mistral/v1')
  assert.deepEqual(ms.models, { strong: 'ms-strong', fast: 'ms-fast' })
})

// ---------------------------------------------------------------------------
// classifyFailure

test('classifyFailure: table', () => {
  const groqMinute =
    'Rate limit reached for model `openai/gpt-oss-120b` in organization `org_x` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Used 7000, Requested 3036. Please try again in 7.5s.'
  const groqDay =
    'Rate limit reached for model `openai/gpt-oss-120b` in organization `org_x` service tier `on_demand` on requests per day (RPD): Limit 1000, Used 1000, Requested 1. Please try again in 1m26.4s.'
  const cases: [number, Record<string, string>, string, string, number | null][] = [
    [429, {}, JSON.stringify({ error: { message: groqMinute } }), 'throttled', 7500],
    [429, {}, JSON.stringify({ error: { message: groqDay } }), 'daily_quota', 86400],
    [429, {}, JSON.stringify({ errors: [{ code: 3036, message: 'account limited' }] }), 'daily_quota', null],
    [429, {}, JSON.stringify({ errors: [{ code: 3040, message: 'Capacity temporarily exceeded' }] }), 'throttled', null],
    [429, {}, JSON.stringify({ error: { message: 'Rate limit exceeded: free-models-per-day' } }), 'daily_quota', null],
    [429, {}, JSON.stringify({ error: { message: 'Rate limit exceeded: free-models-per-min.' } }), 'throttled', null],
    [429, { 'retry-after': '30' }, '{}', 'throttled', 30000],
    [429, { 'retry-after': '3600' }, '{}', 'daily_quota', 3600000],
    [429, {}, '', 'daily_quota', null],
    [429, {}, JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for quota metric GenerateRequestsPerDayPerProjectPerModel-FreeTier' } }), 'daily_quota', null],
    [402, {}, JSON.stringify({ error: { message: 'Insufficient credits' } }), 'daily_quota', null],
    [401, {}, 'Unauthorized', 'auth', null],
    [403, {}, JSON.stringify({ errors: [{ code: 5035 }] }), 'auth', null],
    [400, {}, JSON.stringify({ error: { message: 'API key not valid. Please pass a valid API key.' } }), 'auth', null],
    [400, {}, 'bad', 'bad_request', null],
    [404, {}, 'model not found', 'bad_request', null],
    [422, {}, '', 'bad_request', null],
    [500, {}, '', 'transient', null],
    [503, {}, '', 'transient', null],
    [0, {}, '', 'transient', null],
  ]
  for (const [status, h, body, kind, retry] of cases) {
    const r = classifyFailure(status, hdrs(h), body)
    assert.equal(r.kind, kind, `${status} ${body.slice(0, 60)}`)
    if (retry !== null) assert.equal(r.retryAfterMs, retry, `${status} retry`)
  }
})

// ---------------------------------------------------------------------------
// routeChatWith

test('routeChatWith: falls through a 429 to the next source, marks the first exhausted, records usage', async () => {
  const sources = [src('a', { strong: 'a-big', fast: null }), src('b', { strong: 'b-big', fast: null })]
  const { store, log } = memStore()
  const { impl, calls } = fakeFetch({
    'a.example.com': { status: 429, body: { error: { message: 'too many requests per day' } } },
    'b.example.com': { status: 200, body: okBody('tailored resume') },
  })
  const r = await routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ)
  assert.deepEqual(r, { text: 'tailored resume', tokens: 123, provider: 'b', model: 'b-big', truncated: false, shared: false })
  assert.equal(calls.length, 2)
  assert.deepEqual(log.exhausted, ['u1:a'])
  assert.deepEqual(log.recorded, [
    { owner: 'u1', provider: 'a', day: '2026-12-14', requests: 1, tokens: 0 },
    { owner: 'u1', provider: 'b', day: '2026-12-14', requests: 1, tokens: 123 },
  ])
  assert.deepEqual(log.days, ['2026-12-14'])
  assert.deepEqual(log.notes, [{ owner: 'u1', provider: 'b', ok: true, error: null }])

  // Next call: a is exhausted for today, so only b is tried.
  calls.length = 0
  await routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ)
  assert.deepEqual(calls.map((c) => new URL(c.url).hostname), ['b.example.com'])
})

test('routeChatWith: a throttled source cools down, then is tried again', async () => {
  const sources = [src('a', { strong: 'a-big', fast: null }), src('b', { strong: 'b-big', fast: null })]
  const { store, log } = memStore()
  const cooldowns = new Map<string, number>()
  let t = Date.parse('2026-12-14T10:00:00Z')
  const now = () => new Date(t)
  const { impl, calls } = fakeFetch({
    'a.example.com': [
      { status: 429, body: { error: { message: 'tokens per minute (TPM) limit' } }, headers: { 'retry-after': '20' } },
      { status: 200, body: okBody('from a') },
    ],
    'b.example.com': { status: 200, body: okBody('from b') },
  })
  const deps = { sources, store, fetchImpl: impl, now, cooldowns }
  assert.equal((await routeChatWith(deps, REQ)).provider, 'b')
  assert.equal(cooldowns.get('u1:a'), t + 20000)
  assert.deepEqual(log.exhausted, [])

  calls.length = 0
  t += 10_000
  assert.equal((await routeChatWith(deps, REQ)).provider, 'b')
  assert.deepEqual(calls.map((c) => new URL(c.url).hostname), ['b.example.com'])

  calls.length = 0
  t += 15_000
  assert.equal((await routeChatWith(deps, REQ)).text, 'from a')
  assert.equal(cooldowns.has('u1:a'), false)
})

test('routeChatWith: default cooldown is 60 s when no retry time is given', async () => {
  const sources = [src('a', { strong: 'a-big', fast: null })]
  const { store } = memStore()
  const cooldowns = new Map<string, number>()
  const { impl } = fakeFetch({ 'a.example.com': { status: 429, body: { errors: [{ code: 3040 }] } } })
  await assert.rejects(
    routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow, cooldowns }, REQ),
    (e: unknown) => e instanceof QuotaExhaustedError && e.reason === 'busy'
  )
  assert.equal(cooldowns.get('u1:a'), fixedNow().getTime() + 60_000)
  // While cooling down there is nothing left to try.
  await assert.rejects(
    routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow, cooldowns }, REQ),
    (e: unknown) => e instanceof QuotaExhaustedError && e.reason === 'busy'
  )
})

test('routeChatWith: estimates tokens when usage is missing; truncated on finish_reason length', async () => {
  const sources = [src('a', { strong: 'a-big', fast: null })]
  const { store, log } = memStore()
  const reply = 'x'.repeat(40)
  const { impl } = fakeFetch({
    'a.example.com': { status: 200, body: { choices: [{ message: { content: reply }, finish_reason: 'length' }] } },
  })
  const r = await routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ)
  const expected = Math.ceil((REQ.system.length + REQ.user.length + reply.length) / 4)
  assert.equal(r.tokens, expected)
  assert.equal(r.truncated, true)
  assert.equal(log.recorded[0].tokens, expected)
})

test('routeChatWith: end states throw the right error class', async () => {
  const one = [src('a', { strong: 'a-big', fast: null }), src('b', { strong: 'b-big', fast: null })]

  // All sources exhausted before the call: no request at all.
  {
    const { store } = memStore([
      { owner: 'u1', provider: 'a', requests: 0, tokens: 0, exhausted: true },
      { owner: 'u1', provider: 'b', requests: 0, tokens: 0, exhausted: true },
    ])
    const { impl, calls } = fakeFetch({})
    await assert.rejects(
      routeChatWith({ sources: one, store, fetchImpl: impl, now: fixedNow }, REQ),
      (e: unknown) => e instanceof QuotaExhaustedError && e.reason === 'all_exhausted'
    )
    assert.equal(calls.length, 0)
  }
  // Only fast-only sources for a strong task.
  {
    const { store } = memStore()
    await assert.rejects(
      routeChatWith({ sources: [src('f', { strong: null, fast: 'tiny' })], store, fetchImpl: fakeFetch({}).impl, now: fixedNow }, REQ),
      QuotaExhaustedError
    )
  }
  // Every candidate failed with server errors / network errors -> AiUnavailableError.
  {
    const { store, log } = memStore()
    const { impl } = fakeFetch({ 'a.example.com': { status: 503 }, 'b.example.com': 'network-error' })
    await assert.rejects(
      routeChatWith({ sources: one, store, fetchImpl: impl, now: fixedNow }, REQ),
      (e: unknown) => e instanceof AiUnavailableError && !(e instanceof QuotaExhaustedError)
    )
    assert.equal(log.exhausted.length, 0)
    assert.equal(log.recorded.length, 2)
  }
  // One transient and one quota failure -> QuotaExhaustedError('all_exhausted').
  {
    const { store } = memStore()
    const { impl } = fakeFetch({ 'a.example.com': { status: 500 }, 'b.example.com': { status: 402, body: {} } })
    await assert.rejects(
      routeChatWith({ sources: one, store, fetchImpl: impl, now: fixedNow }, REQ),
      (e: unknown) => e instanceof QuotaExhaustedError && e.reason === 'all_exhausted'
    )
  }
  // 200 with empty text is transient and moves on.
  {
    const { store } = memStore()
    const { impl } = fakeFetch({
      'a.example.com': { status: 200, body: okBody('   ') },
      'b.example.com': { status: 200, body: okBody('real') },
    })
    assert.equal((await routeChatWith({ sources: one, store, fetchImpl: impl, now: fixedNow }, REQ)).text, 'real')
  }
})

test('routeChatWith: auth failure marks exhausted, reports the key result, and never leaks the key', async () => {
  const secret = 'gsk_SUPERSECRET_1234567890'
  const sources = [src('a', { strong: 'a-big', fast: null }, { apiKey: secret })]
  const { store, log } = memStore()
  const { impl } = fakeFetch({
    'a.example.com': { status: 401, body: { error: { message: `Invalid API Key ${secret}` } } },
  })
  let caught: unknown
  try {
    await routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ)
  } catch (e) {
    caught = e
  }
  assert.ok(caught instanceof QuotaExhaustedError)
  assert.equal((caught as Error).message.includes(secret), false)
  assert.equal(String((caught as Error).stack).includes(secret), false)
  assert.deepEqual(log.exhausted, ['u1:a'])
  assert.equal(log.notes.length, 1)
  assert.equal(log.notes[0].ok, false)
  assert.equal(String(log.notes[0].error).includes(secret), false)
})

test('routeChatWith: shared sources do not report key results', async () => {
  const sources = [src('a', { strong: 'a-big', fast: null }, { owner: SHARED_OWNER })]
  const { store, log } = memStore()
  const { impl } = fakeFetch({ 'a.example.com': { status: 401 } })
  await assert.rejects(routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ), QuotaExhaustedError)
  assert.equal(log.notes.length, 0)
  assert.deepEqual(log.exhausted, [`${SHARED_OWNER}:a`])
})

test('routeChatWith: request URL, headers and body', async () => {
  const acct = '0123456789abcdef0123456789abcdef'
  const sources = buildSources({
    providers: PROVIDERS,
    userId: 'u1',
    userKeys: [
      { provider: 'groq', apiKey: 'groq-key', baseUrl: null, model: null },
      { provider: 'cloudflare', apiKey: `${acct}:cf-token`, baseUrl: null, model: null },
    ],
    userSharedToday: 0,
    geminiOptIn: false,
    env: {},
  })
  const { store } = memStore()
  const { impl, calls } = fakeFetch({
    'api.groq.com': { status: 429, body: { error: { message: 'requests per day (RPD)' } } },
    'api.cloudflare.com': { status: 200, body: okBody('ok') },
  })
  await routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, { task: 'parse', system: 'S', user: 'U', maxTokens: 321 })

  assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/chat/completions')
  const h0 = calls[0].init.headers as Record<string, string>
  assert.equal(h0.Authorization, 'Bearer groq-key')
  assert.equal(h0['Content-Type'], 'application/json')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.redirect, 'error')
  assert.ok(calls[0].init.signal instanceof AbortSignal)
  assert.deepEqual(calls[0].body, {
    model: 'openai/gpt-oss-120b',
    messages: [
      { role: 'system', content: 'S' },
      { role: 'user', content: 'U' },
    ],
    max_tokens: 321,
    temperature: 0.2,
    reasoning_effort: 'low',
  })

  assert.equal(calls[1].url, `https://api.cloudflare.com/client/v4/accounts/${acct}/ai/v1/chat/completions`)
  assert.equal((calls[1].init.headers as Record<string, string>).Authorization, 'Bearer cf-token')
  assert.equal(calls[1].body.model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast')
  assert.equal('reasoning_effort' in calls[1].body, false)
})

test('routeChatWith: keyless source sends no Authorization header; trailing slashes not doubled', async () => {
  const sources = [src('k', { strong: 'default', fast: 'fast' }, { apiKey: null, baseUrl: 'https://k.example.com/v1/' })]
  const { store } = memStore()
  const { impl, calls } = fakeFetch({ 'k.example.com': { status: 200, body: okBody('hi') } })
  const r = await routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, { ...REQ, task: 'form_answer' })
  assert.equal(r.model, 'fast')
  assert.equal(calls[0].url, 'https://k.example.com/v1/chat/completions')
  assert.equal('Authorization' in (calls[0].init.headers as Record<string, string>), false)
})

test('routeChatWith: user-supplied hosts go through checkHost; a rejection moves on', async () => {
  const sources = [
    src('custom', { strong: 'm', fast: 'm' }, { userSupplied: true, baseUrl: 'https://bad.example.com/v1' }),
    src('b', { strong: 'b-big', fast: null }),
  ]
  const { store, log } = memStore()
  const checked: string[] = []
  const { impl, calls } = fakeFetch({ 'b.example.com': { status: 200, body: okBody('fine') } })
  const r = await routeChatWith(
    {
      sources,
      store,
      fetchImpl: impl,
      now: fixedNow,
      checkHost: async (h) => {
        checked.push(h)
        throw new Error('private')
      },
    },
    REQ
  )
  assert.equal(r.provider, 'b')
  assert.deepEqual(checked, ['bad.example.com'])
  assert.deepEqual(calls.map((c) => new URL(c.url).hostname), ['b.example.com'])
  assert.equal(log.exhausted.length, 0)
})

test('utcDay', () => {
  assert.equal(utcDay(new Date('2026-12-14T23:59:59-05:00')), '2026-12-15')
  assert.equal(utcDay(new Date('2026-01-02T00:00:00Z')), '2026-01-02')
})

// ---------------------------------------------------------------------------
// custom URL checks

test('validateCustomBaseUrl', () => {
  const good: [string, string][] = [
    ['https://ai-gateway.kilo.ai/api/v1', 'https://ai-gateway.kilo.ai/api/v1'],
    ['https://ai.example.com/v1/', 'https://ai.example.com/v1'],
    ['https://ai.example.com:443/v1', 'https://ai.example.com/v1'],
    ['https://ai.example.com/v1/chat/completions', 'https://ai.example.com/v1'],
    ['  https://8.8.8.8/v1 ', 'https://8.8.8.8/v1'],
  ]
  for (const [input, out] of good) {
    const r = validateCustomBaseUrl(input)
    assert.deepEqual(r, { ok: true, url: out }, input)
  }
  const bad = [
    'not a url',
    'http://ai.example.com/v1',
    'https://user:pass@ai.example.com/v1',
    'https://ai.example.com:8443/v1',
    'https://localhost/v1',
    'https://foo.localhost/v1',
    'https://printer.local/v1',
    'https://metadata.google.internal/v1',
    'https://intranet/v1',
    'https://127.0.0.1/v1',
    'https://10.1.2.3/v1',
    'https://192.168.0.5/v1',
    'https://172.20.0.1/v1',
    'https://169.254.169.254/v1',
    'https://100.64.0.1/v1',
    'https://0.0.0.0/v1',
    'https://2130706433/v1', // 127.0.0.1 as a number
    'https://[::1]/v1',
    'https://[fd00::1]/v1',
    'https://[fe80::1]/v1',
    'https://[::ffff:10.0.0.1]/v1',
    'https://ai.example.com/v1?x=1',
    'ftp://ai.example.com/v1',
  ]
  for (const input of bad) {
    const r = validateCustomBaseUrl(input)
    assert.equal(r.ok, false, input)
    if (!r.ok) assert.ok(r.error.length > 0)
  }
})

test('isPrivateAddress', () => {
  const priv = [
    '10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.1.1', '127.0.0.1', '169.254.169.254',
    '100.64.0.1', '100.127.255.255', '0.0.0.0', '255.255.255.255',
    '::1', '::', 'fc00::1', 'fdff:ffff::1', 'fe80::1', 'febf::1', '[::1]', 'fe80::1%en0',
    '::ffff:10.0.0.1', '::ffff:127.0.0.1', '::ffff:a00:1', '::ffff:c0a8:101', 'nonsense',
  ]
  const pub = [
    '8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '100.63.255.255', '100.128.0.1', '192.169.0.1',
    '2606:4700:4700::1111', '2001:4860:4860::8888', '::ffff:8.8.8.8', 'fbff::1',
  ]
  assert.equal(isPrivateAddress('fec0::1'), true, 'deprecated site-local fec0::/10')
  assert.equal(isPrivateAddress('feff::1'), true, 'fec0::/10 upper end')
  for (const ip of priv) assert.equal(isPrivateAddress(ip), true, ip)
  for (const ip of pub) assert.equal(isPrivateAddress(ip), false, ip)
})

// ---------------------------------------------------------------------------
// testKeyWith

test('testKeyWith: ok on 200 with choices; sends a 5-token Say OK', async () => {
  const s = src('a', { strong: 'a-big', fast: 'a-small' })
  const { impl, calls } = fakeFetch({ 'a.example.com': { status: 200, body: okBody('OK') } })
  assert.deepEqual(await testKeyWith(impl, s), { ok: true })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://a.example.com/v1/chat/completions')
  assert.equal(calls[0].body.max_tokens, 5)
  assert.equal(calls[0].body.model, 'a-big')
  assert.deepEqual(calls[0].body.messages, [{ role: 'user', content: 'Say OK' }])
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, 'Bearer key-a-secret')
})

test('testKeyWith: errors are short, human, and never contain the key', async () => {
  const secret = 'sk-or-v1-THISISTHEKEY0987654321'
  const s = src('a', { strong: 'a-big', fast: null }, { apiKey: secret })
  {
    const { impl } = fakeFetch({ 'a.example.com': { status: 401, body: { error: { message: `No auth credentials found for ${secret}` } } } })
    const r = await testKeyWith(impl, s)
    assert.equal(r.ok, false)
    if (!r.ok) {
      assert.match(r.error, /^HTTP 401: No auth credentials found/)
      assert.equal(r.error.includes(secret), false)
    }
  }
  {
    const { impl } = fakeFetch({ 'a.example.com': { status: 403, body: { errors: [{ code: 5035, message: 'model requires paid plan' }] } } })
    const r = await testKeyWith(impl, s)
    assert.deepEqual(r, { ok: false, error: 'HTTP 403: model requires paid plan' })
  }
  {
    const { impl } = fakeFetch({ 'a.example.com': 'network-error' })
    const r = await testKeyWith(impl, s)
    assert.deepEqual(r, { ok: false, error: 'Could not reach the provider.' })
  }
  {
    const { impl } = fakeFetch({ 'a.example.com': { status: 200, body: { nope: true } } })
    const r = await testKeyWith(impl, s)
    assert.equal(r.ok, false)
  }
})

// ---------------------------------------------------------------------------
// classifyFailure: body-only retry hint (bug 1)

test('classifyFailure: 429 with try-again hint only in body is throttled', () => {
  // No Retry-After header, body says "try again in 7.5s" (Groq style)
  const body = 'Rate limit reached. Please try again in 7.5s.'
  const r = classifyFailure(429, noHeaders, body)
  assert.equal(r.kind, 'throttled')
  assert.equal(r.retryAfterMs, 7500)
})

// ---------------------------------------------------------------------------
// routeChatWith: 'busy' and 'key_rejected' outcomes (bugs 1 & 2)

test('routeChatWith: all-throttled gives busy and does not mark exhausted', async () => {
  const sources = [src('a', { strong: 'a-big', fast: null }), src('b', { strong: 'b-big', fast: null })]
  const { store, log } = memStore()
  const { impl } = fakeFetch({
    'a.example.com': { status: 429, body: { error: { message: 'tokens per minute (TPM) exceeded' } } },
    'b.example.com': { status: 429, body: { error: { message: 'tokens per minute (TPM) exceeded' } } },
  })
  await assert.rejects(
    routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ),
    (e: unknown) => e instanceof QuotaExhaustedError && e.reason === 'busy'
  )
  assert.deepEqual(log.exhausted, [], 'throttled sources must not be marked exhausted')
})

test('routeChatWith: throttled with short retry-after retries and succeeds', async () => {
  const sources = [src('a', { strong: 'a-big', fast: null })]
  const { store, log } = memStore()
  const slept: number[] = []
  const { impl, calls } = fakeFetch({
    'a.example.com': [
      { status: 429, body: { error: { message: 'tokens per minute (TPM)' } }, headers: { 'retry-after': '5' } },
      { status: 200, body: okBody('retried ok') },
    ],
  })
  const r = await routeChatWith(
    { sources, store, fetchImpl: impl, now: fixedNow, sleep: (ms) => { slept.push(ms); return Promise.resolve() } },
    REQ
  )
  assert.equal(r.text, 'retried ok')
  assert.equal(calls.length, 2)
  assert.equal(slept.length, 1)
  assert.equal(slept[0], 5000)
  assert.deepEqual(log.exhausted, [], 'throttled source must not be marked exhausted after retry')
})

test('routeChatWith: throttled with retry-after > 20s does not retry, gives busy', async () => {
  const sources = [src('a', { strong: 'a-big', fast: null })]
  const { store } = memStore()
  const slept: number[] = []
  const { impl, calls } = fakeFetch({
    'a.example.com': { status: 429, body: { error: { message: 'rpm exceeded' } }, headers: { 'retry-after': '30' } },
  })
  await assert.rejects(
    routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow, sleep: (ms) => { slept.push(ms); return Promise.resolve() } }, REQ),
    (e: unknown) => e instanceof QuotaExhaustedError && e.reason === 'busy'
  )
  assert.equal(calls.length, 1, 'retry-after > 20 s: no retry attempt')
  assert.equal(slept.length, 0)
})

test('routeChatWith: user-owned key auth failure gives key_rejected', async () => {
  const sources = [src('a', { strong: 'a-big', fast: null })]
  const { store, log } = memStore()
  const { impl } = fakeFetch({ 'a.example.com': { status: 401, body: { error: { message: 'Invalid API Key' } } } })
  await assert.rejects(
    routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ),
    (e: unknown) => e instanceof QuotaExhaustedError && e.reason === 'key_rejected'
  )
  assert.equal(log.notes.length, 1)
  assert.equal(log.notes[0].ok, false)
})

test('routeChatWith: shared source auth failure is all_exhausted not key_rejected', async () => {
  const sources = [src('a', { strong: 'a-big', fast: null }, { owner: SHARED_OWNER })]
  const { store } = memStore()
  const { impl } = fakeFetch({ 'a.example.com': { status: 401 } })
  await assert.rejects(
    routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ),
    (e: unknown) => e instanceof QuotaExhaustedError && e.reason === 'all_exhausted'
  )
})

test('routeChatWith: shared owner key auth failure gives all_exhausted (not key_rejected) and hides provider name', async () => {
  const sources = [src('cerebras', { strong: 'c-big', fast: null }, { owner: 'owner-1', shared: true })]
  const { store, log } = memStore()
  const { impl } = fakeFetch({ 'cerebras.example.com': { status: 401 } })
  let caught: unknown
  try {
    await routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ)
  } catch (e) {
    caught = e
  }
  assert.ok(caught instanceof QuotaExhaustedError)
  assert.equal(caught.reason, 'all_exhausted')
  assert.equal(caught.message.includes('cerebras'), false)
  assert.deepEqual(log.exhausted, ['owner-1:cerebras'])
  assert.equal(log.notes.length, 1)
  assert.equal(log.notes[0].owner, 'owner-1')
  assert.equal(log.notes[0].ok, false)
})

test('routeChatWith: mixed auth and daily quota gives all_exhausted not key_rejected', async () => {
  // user-owned auth fail + shared daily quota → all_exhausted
  const userSrc = src('a', { strong: 'a-big', fast: null })
  const sharedSrc = src('b', { strong: 'b-big', fast: null }, { owner: SHARED_OWNER })
  const sources = [userSrc, sharedSrc]
  const { store } = memStore()
  const { impl } = fakeFetch({
    'a.example.com': { status: 401 },
    'b.example.com': { status: 402, body: {} },
  })
  await assert.rejects(
    routeChatWith({ sources, store, fetchImpl: impl, now: fixedNow }, REQ),
    (e: unknown) => e instanceof QuotaExhaustedError && e.reason === 'all_exhausted'
  )
})

// ---------------------------------------------------------------------------
// New private address ranges (bug 5)

test('isPrivateAddress: 198.18.0.0/15 benchmark range', () => {
  assert.equal(isPrivateAddress('198.18.0.0'), true)
  assert.equal(isPrivateAddress('198.18.0.1'), true)
  assert.equal(isPrivateAddress('198.19.255.255'), true)
  assert.equal(isPrivateAddress('198.17.255.255'), false)
  assert.equal(isPrivateAddress('198.20.0.0'), false)
})

test('isPrivateAddress: 192.0.0.0/24 IANA special', () => {
  assert.equal(isPrivateAddress('192.0.0.0'), true)
  assert.equal(isPrivateAddress('192.0.0.170'), true)
  assert.equal(isPrivateAddress('192.0.0.255'), true)
  assert.equal(isPrivateAddress('192.0.1.0'), false)
})

test('isPrivateAddress: 2002::/16 6to4 with private embedded IPv4', () => {
  // 2002:a9fe:a9fe::1 = 6to4 of 169.254.169.254 (link-local → private)
  assert.equal(isPrivateAddress('2002:a9fe:a9fe::1'), true, '6to4 link-local')
  // 2002:c0a8:0101:: = 6to4 of 192.168.1.1 (private)
  assert.equal(isPrivateAddress('2002:c0a8:0101::'), true, '6to4 private 192.168.x.x')
  // 2002:8080:8080:: = 6to4 of 128.128.128.128 (public → not private)
  assert.equal(isPrivateAddress('2002:8080:8080::'), false, '6to4 public')
})

test('isPrivateAddress: 64:ff9b::/96 NAT64 with private embedded IPv4', () => {
  // 64:ff9b::a9fe:a9fe = NAT64 of 169.254.169.254 (link-local → private)
  assert.equal(isPrivateAddress('64:ff9b::a9fe:a9fe'), true, 'NAT64 link-local')
  // 64:ff9b::808:808 = NAT64 of 8.8.8.8 (public → not private)
  assert.equal(isPrivateAddress('64:ff9b::808:808'), false, 'NAT64 public')
})

test('isPrivateAddress: 64:ff9b:1::/48 NAT64 variant', () => {
  // 64:ff9b:1::a9fe:a9fe = NAT64 /48 of 169.254.169.254
  assert.equal(isPrivateAddress('64:ff9b:1::a9fe:a9fe'), true, 'NAT64/48 link-local')
  // 64:ff9b:1::808:808 = NAT64 /48 of 8.8.8.8
  assert.equal(isPrivateAddress('64:ff9b:1::808:808'), false, 'NAT64/48 public')
})

test('isPrivateAddress: 2001:0000::/32 Teredo', () => {
  assert.equal(isPrivateAddress('2001::1'), true, 'Teredo 2001:0000::1')
  assert.equal(isPrivateAddress('2001:0:a9fe:a9fe::1'), true, 'Teredo 2001:0000:...')
  // 2001:4860::  g[1] = 0x4860 ≠ 0 → NOT Teredo → not blocked by this check
  assert.equal(isPrivateAddress('2001:4860:4860::8888'), false, 'Google DNS is not Teredo')
})

test('validateCustomBaseUrl: rejects new IANA special ranges', () => {
  const shouldBePrivate = [
    'https://[64:ff9b::a9fe:a9fe]/v1',
    'https://[2002:a9fe:a9fe::1]/v1',
    'https://198.18.0.1/v1',
    'https://192.0.0.170/v1',
  ]
  for (const url of shouldBePrivate) {
    const r = validateCustomBaseUrl(url)
    assert.equal(r.ok, false, `expected ${url} to be rejected as private`)
  }
})
