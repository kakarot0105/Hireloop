// AI router Postgres wiring against a real database (migrations 001-005).
// Run:
//   DATABASE_URL=postgresql://... API_KEY_ENCRYPTION_KEY=... \
//   node --experimental-strip-types --import ./tests/helpers/register-alias.mjs \
//     --test tests/integration/ai-router-db.itest.ts
// Uses a random user id per run, deletes its own rows at the end, and never
// drops or truncates tables. fetch is faked: no provider is called.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const hasDb = !!process.env.DATABASE_URL
if (!hasDb) {
  console.log('# skipping ai-router-db integration tests: DATABASE_URL is not set')
}

const userId = `itest-ai-router-${randomUUID()}`
const ownerId = `itest-ai-owner-${randomUUID()}`
const day = new Date().toISOString().slice(0, 10)

async function load() {
  const db = await import('../../lib/ai-router-db.ts')
  const { getPool } = await import('../../lib/db.ts')
  return { db, pool: getPool() }
}

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; auth: string | null }[] = []
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const headers = (init?.headers || {}) as Record<string, string>
    calls.push({ url: String(input), auth: headers.Authorization ?? null })
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { impl, calls }
}

const okReply = { choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }], usage: { total_tokens: 7 } }

after(async () => {
  if (!hasDb) return
  const { db, pool } = await load()
  db.setFetchForTests(null)
  await pool.query('DELETE FROM ai_usage_daily WHERE owner = ANY($1::text[])', [[userId, ownerId]])
  await pool.query('DELETE FROM user_ai_keys WHERE user_id = ANY($1::text[])', [[userId, ownerId]])
  await pool.query('DELETE FROM auto_applications WHERE user_id = ANY($1::text[])', [[userId, ownerId]])
  await pool.query('DELETE FROM autopilot_settings WHERE user_id = ANY($1::text[])', [[userId, ownerId]])
  await pool.query('DELETE FROM "user" WHERE id = $1', [ownerId])
  await pool.end()
})

test('usage upsert adds up across calls and markExhausted sticks for the day', { skip: !hasDb }, async () => {
  const { db, pool } = await load()
  const s = db.pgRouterStore
  await s.recordUsage(userId, 'groq', day, 1, 100)
  await s.recordUsage(userId, 'groq', day, 1, 250)
  await s.recordUsage(userId, 'openrouter', day, 1, 0)
  let rows = await s.getUsageToday([userId], day)
  const groq = rows.find((r) => r.provider === 'groq')
  assert.deepEqual(groq, { owner: userId, provider: 'groq', requests: 2, tokens: 350, exhausted: false })

  await s.markExhausted(userId, 'groq', day)
  await s.recordUsage(userId, 'groq', day, 1, 10)
  await s.markExhausted(userId, 'nvidia', day)
  rows = await s.getUsageToday([userId], day)
  assert.deepEqual(rows.find((r) => r.provider === 'groq'), { owner: userId, provider: 'groq', requests: 3, tokens: 360, exhausted: true })
  assert.deepEqual(rows.find((r) => r.provider === 'nvidia'), { owner: userId, provider: 'nvidia', requests: 0, tokens: 0, exhausted: true })

  // Another day is separate.
  assert.deepEqual(await s.getUsageToday([userId], '2000-01-01'), [])
  const { rows: count } = await pool.query('SELECT count(*)::int AS n FROM ai_usage_daily WHERE owner = $1', [userId])
  assert.equal(count[0].n, 3)
  await pool.query('DELETE FROM ai_usage_daily WHERE owner = $1', [userId])
})

test('daily shared limits: countUserSharedTailoredToday, countSiteSharedTailoredToday and getRouterState', { skip: !hasDb }, async () => {
  const { db, pool } = await load()
  const saved = {
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    OMNIROUTE_URL: process.env.OMNIROUTE_URL,
    OLLAMA_URL: process.env.OLLAMA_URL,
    AUTOPILOT_SHARED_KEYLESS: process.env.AUTOPILOT_SHARED_KEYLESS,
    HIRELOOP_SHARED_APPS_PER_DAY: process.env.HIRELOOP_SHARED_APPS_PER_DAY,
    HIRELOOP_SHARED_DAILY_CAP: process.env.HIRELOOP_SHARED_DAILY_CAP,
  }
  delete process.env.OMNIROUTE_URL
  delete process.env.OLLAMA_URL
  delete process.env.AUTOPILOT_SHARED_KEYLESS
  process.env.GROQ_API_KEY = 'server-key-for-test'
  process.env.HIRELOOP_SHARED_APPS_PER_DAY = '2'
  process.env.HIRELOOP_SHARED_DAILY_CAP = '3'
  const otherUser = `${userId}-other`
  try {
    assert.equal(await db.countUserSharedTailoredToday(userId), 0)
    let st = await db.getRouterState(userId)
    assert.deepEqual(st, {
      hasOwnKeys: false,
      tailoredCount: 0,
      sharedAppsPerDay: 2,
      freeApplicationsLeft: 2,
      sharedLimitReason: null,
      needsKeys: false,
      usingSharedPool: true,
    })

    const insert = (uid: string, n: number, tailoredAt: string | null, shared: boolean) =>
      pool.query(
        'INSERT INTO auto_applications (user_id, company, title, url, resume_md, tailored_at, tailored_shared) VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7)',
        [uid, 'Acme', 'Engineer', `https://example.com/job/${uid}/${n}`, tailoredAt ? '# resume' : null, tailoredAt, shared]
      )

    const nowIso = new Date().toISOString()
    const yesterdayIso = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()

    // Yesterday's shared row, queued row, and own-key row do NOT count toward today's shared limits.
    await insert(userId, 1, yesterdayIso, true)
    await insert(userId, 2, null, false)
    await insert(otherUser, 1, nowIso, false)
    assert.equal(await db.countUserSharedTailoredToday(userId), 0)

    await insert(userId, 3, nowIso, true)
    assert.equal(await db.countUserSharedTailoredToday(userId), 1)
    st = await db.getRouterState(userId)
    assert.equal(st.freeApplicationsLeft, 1)
    assert.equal(st.usingSharedPool, true)
    assert.equal(st.needsKeys, false)
    assert.equal(st.sharedLimitReason, null)
    const shared = await db.loadSources(userId)
    assert.deepEqual(shared.map((s) => `${s.owner}:${s.provider}`), ['__shared__:groq', '__shared__:llm7'])

    // Reaching user's daily allowance (2) stops shared pool with user_daily_limit.
    await insert(userId, 4, nowIso, true)
    st = await db.getRouterState(userId)
    assert.deepEqual(st, {
      hasOwnKeys: false,
      tailoredCount: 2,
      sharedAppsPerDay: 2,
      freeApplicationsLeft: 0,
      sharedLimitReason: 'user_daily_limit',
      needsKeys: true,
      usingSharedPool: false,
    })
    assert.deepEqual(await db.loadSources(userId), [])
    await assert.rejects(
      db.routeChat({ userId, task: 'tailor', system: 's', user: 'u', maxTokens: 50 }),
      (e: unknown) => (e as { reason?: string }).reason === 'user_daily_limit' && /00:00 UTC/.test(String(e))
    )

    // Another user with 0 used today is still blocked if site cap (3) is reached.
    await insert(`${otherUser}-b`, 1, nowIso, true)
    const stOther = await db.getRouterState(otherUser)
    assert.equal(stOther.sharedLimitReason, 'site_daily_cap')
    assert.equal(stOther.freeApplicationsLeft, 0)
    assert.equal(stOther.needsKeys, true)
    await assert.rejects(
      db.routeChat({ userId: otherUser, task: 'tailor', system: 's', user: 'u', maxTokens: 50 }),
      (e: unknown) => (e as { reason?: string }).reason === 'site_daily_cap' && /00:00 UTC/.test(String(e))
    )

    // Gemini key without opt-in does not count; with opt-in it lifts the limit.
    const { impl } = fakeFetch(200, okReply)
    db.setFetchForTests(impl)
    assert.deepEqual(await db.saveUserKey(userId, 'gemini', 'gemini-test-key'), { ok: true })
    st = await db.getRouterState(userId)
    assert.equal(st.hasOwnKeys, false)
    assert.equal(st.needsKeys, true)
    await pool.query(
      `INSERT INTO autopilot_settings (user_id, gemini_opt_in) VALUES ($1, true)
       ON CONFLICT (user_id) DO UPDATE SET gemini_opt_in = true`,
      [userId]
    )
    st = await db.getRouterState(userId)
    assert.deepEqual(st, {
      hasOwnKeys: true,
      tailoredCount: 2,
      sharedAppsPerDay: 2,
      freeApplicationsLeft: 0,
      sharedLimitReason: null,
      needsKeys: false,
      usingSharedPool: false,
    })
    const own = await db.loadSources(userId)
    assert.deepEqual(own.map((s) => `${s.owner}:${s.provider}`), [`${userId}:gemini`])
    assert.equal(own[0].apiKey, 'gemini-test-key')
    assert.equal(await db.deleteUserKey(userId, 'gemini'), true)
  } finally {
    db.setFetchForTests(null)
    await pool.query('DELETE FROM auto_applications WHERE user_id = ANY($1::text[])', [[otherUser, `${otherUser}-b`]])
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
})

test('saving a key tests it first, stores ciphertext, listKeyStatus hides it, delete works', { skip: !hasDb }, async () => {
  const { db, pool } = await load()
  const plain = 'gsk_integration_PLAINTEXT_key_123456'

  // A failing test call stores nothing.
  const bad = fakeFetch(401, { error: { message: `Invalid API Key ${plain}` } })
  db.setFetchForTests(bad.impl)
  const refused = await db.saveUserKey(userId, 'groq', plain)
  assert.equal(refused.ok, false)
  assert.equal(String(refused.error).includes(plain), false)
  assert.match(String(refused.error), /^HTTP 401/)
  let { rows } = await pool.query('SELECT * FROM user_ai_keys WHERE user_id = $1', [userId])
  assert.equal(rows.length, 0)

  // Shape checks happen before any call.
  const none = fakeFetch(200, okReply)
  db.setFetchForTests(none.impl)
  assert.equal((await db.saveUserKey(userId, 'cloudflare', 'no-colon')).ok, false)
  assert.equal((await db.saveUserKey(userId, 'nope', 'x')).ok, false)
  assert.equal((await db.saveUserKey(userId, 'llm7', 'x')).ok, false)
  assert.equal((await db.saveUserKey(userId, 'custom', 'x', { baseUrl: 'http://localhost:1234/v1', model: 'm' })).ok, false)
  assert.equal((await db.saveUserKey(userId, 'groq', '   ')).ok, false)
  assert.equal(none.calls.length, 0)

  // A passing test call stores the key encrypted and clears today's exhausted mark.
  await db.pgRouterStore.markExhausted(userId, 'groq', day)
  const good = fakeFetch(200, okReply)
  db.setFetchForTests(good.impl)
  assert.deepEqual(await db.saveUserKey(userId, 'groq', plain), { ok: true })
  assert.equal(good.calls.length, 1)
  assert.equal(good.calls[0].url, 'https://api.groq.com/openai/v1/chat/completions')
  assert.equal(good.calls[0].auth, `Bearer ${plain}`)
  ;({ rows } = await pool.query('SELECT key_encrypted, last_ok_at, last_error FROM user_ai_keys WHERE user_id = $1 AND provider = $2', [userId, 'groq']))
  assert.equal(rows.length, 1)
  assert.notEqual(rows[0].key_encrypted, plain)
  assert.equal(String(rows[0].key_encrypted).includes(plain), false)
  assert.match(rows[0].key_encrypted, /^[0-9a-f]{32}:[0-9a-f]+$/)
  assert.ok(rows[0].last_ok_at instanceof Date)
  assert.equal(rows[0].last_error, null)
  const usage = await db.pgRouterStore.getUsageToday([userId], day)
  assert.equal(usage.find((u) => u.provider === 'groq')?.exhausted, false)

  // Saving again upserts (still one row).
  assert.deepEqual(await db.saveUserKey(userId, 'groq', plain + 'x'), { ok: true })
  ;({ rows } = await pool.query('SELECT count(*)::int AS n FROM user_ai_keys WHERE user_id = $1', [userId]))
  assert.equal(rows[0].n, 1)

  // noteKeyResult records an error without touching last_ok_at.
  await db.pgRouterStore.noteKeyResult!(userId, 'groq', false, 'Key rejected (HTTP 401)')
  const status = await db.listKeyStatus(userId)
  assert.deepEqual(status.map((s) => s.provider), ['groq', 'nvidia', 'openrouter', 'gemini', 'cloudflare', 'cerebras', 'mistral', 'llm7', 'custom'])
  const g = status.find((s) => s.provider === 'groq')!
  assert.equal(g.hasKey, true)
  assert.equal(g.lastError, 'Key rejected (HTTP 401)')
  assert.ok(g.lastOkAt instanceof Date)
  assert.ok(g.createdAt instanceof Date)
  assert.equal(status.filter((s) => s.hasKey).length, 1)
  const json = JSON.stringify(status)
  assert.equal(json.includes(plain), false)
  assert.equal(json.includes('key_encrypted'), false)
  assert.equal(json.includes('apiKey'), false)

  // routeChat uses the stored key via the fake fetch and records usage.
  const chat = fakeFetch(200, { choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }], usage: { total_tokens: 42 } })
  db.setFetchForTests(chat.impl)
  const r = await db.routeChat({ userId, task: 'tailor', system: 's', user: 'u', maxTokens: 50 })
  assert.equal(r.text, 'hello')
  assert.equal(r.provider, 'groq')
  assert.equal(chat.calls[0].auth, `Bearer ${plain}x`)
  const after = await db.pgRouterStore.getUsageToday([userId], day)
  assert.deepEqual(after.find((u) => u.provider === 'groq'), { owner: userId, provider: 'groq', requests: 1, tokens: 42, exhausted: false })

  // An unreadable stored key is skipped, not fatal.
  await pool.query(
    `INSERT INTO user_ai_keys (user_id, provider, key_encrypted) VALUES ($1, 'openrouter', 'zz:zz')`,
    [userId]
  )
  const sources = await db.loadSources(userId)
  assert.deepEqual(sources.map((s) => s.provider), ['groq'])

  assert.equal(await db.deleteUserKey(userId, 'groq'), true)
  assert.equal(await db.deleteUserKey(userId, 'groq'), false)
  assert.equal(await db.deleteUserKey(userId, 'openrouter'), true)
  ;({ rows } = await pool.query('SELECT count(*)::int AS n FROM user_ai_keys WHERE user_id = $1', [userId]))
  assert.equal(rows[0].n, 0)
  db.setFetchForTests(null)
})

test('owner pool: HIRELOOP_OWNER_EMAIL shares owner keys (respecting Gemini opt-in) with testers', { skip: !hasDb }, async () => {
  const { db, pool } = await load()
  const saved = {
    HIRELOOP_OWNER_EMAIL: process.env.HIRELOOP_OWNER_EMAIL,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    OMNIROUTE_URL: process.env.OMNIROUTE_URL,
    OLLAMA_URL: process.env.OLLAMA_URL,
    AUTOPILOT_SHARED_KEYLESS: process.env.AUTOPILOT_SHARED_KEYLESS,
  }
  delete process.env.OMNIROUTE_URL
  delete process.env.OLLAMA_URL
  delete process.env.AUTOPILOT_SHARED_KEYLESS
  delete process.env.HIRELOOP_OWNER_EMAIL
  process.env.GROQ_API_KEY = 'server-groq-key'

  const ownerEmail = `Owner-${ownerId}@Example.Test`
  const testerId = `${userId}-tester`
  const ownerCerebrasKey = 'csk_owner_secret_test_key_999'
  const ownerGeminiKey = 'AIza_owner_gemini_test_key_888'
  try {
    await pool.query('INSERT INTO "user" (id, name, email) VALUES ($1, $2, $3)', [ownerId, 'Owner', ownerEmail])
    // Unset HIRELOOP_OWNER_EMAIL means no owner pool.
    assert.equal(await db.loadOwnerPool(), null)

    const { impl, calls } = fakeFetch(200, okReply)
    db.setFetchForTests(impl)
    assert.deepEqual(await db.saveUserKey(ownerId, 'cerebras', ownerCerebrasKey), { ok: true })
    assert.deepEqual(await db.saveUserKey(ownerId, 'gemini', ownerGeminiKey), { ok: true })

    // Case-insensitive match against "user".email.
    process.env.HIRELOOP_OWNER_EMAIL = `  ${ownerEmail.toLowerCase()}  `
    assert.equal(db.isOwnerEmail(ownerEmail.toUpperCase()), true)
    assert.equal(db.isOwnerEmail('tester@example.test'), false)

    // Owner Gemini opt-in is false: Gemini is excluded from shared pool.
    let sources = await db.loadSources(testerId)
    assert.deepEqual(
      sources.map((s) => `${s.owner}:${s.provider}`),
      [`${ownerId}:cerebras`, '__shared__:groq', '__shared__:llm7']
    )

    // Enabling owner Gemini opt-in adds owner's Gemini key in PROVIDERS order.
    await pool.query(
      `INSERT INTO autopilot_settings (user_id, gemini_opt_in) VALUES ($1, true)
       ON CONFLICT (user_id) DO UPDATE SET gemini_opt_in = true`,
      [ownerId]
    )
    sources = await db.loadSources(testerId)
    assert.deepEqual(
      sources.map((s) => `${s.owner}:${s.provider}`),
      [`${ownerId}:gemini`, `${ownerId}:cerebras`, '__shared__:groq', '__shared__:llm7']
    )

    // Tester run uses owner's first eligible key (Gemini -> Cerebras fallback).
    calls.length = 0
    const r = await db.routeChat({ userId: testerId, task: 'tailor', system: 's', user: 'u', maxTokens: 50 })
    assert.equal(r.provider, 'gemini')
    assert.equal(calls[calls.length - 1].auth, `Bearer ${ownerGeminiKey}`)
    const usage = await db.pgRouterStore.getUsageToday([ownerId], day)
    assert.equal(usage.find((u) => u.provider === 'gemini')?.requests, 1)
  } finally {
    db.setFetchForTests(null)
    await pool.query('DELETE FROM ai_usage_daily WHERE owner = ANY($1::text[])', [[ownerId, testerId]])
    await pool.query('DELETE FROM user_ai_keys WHERE user_id = ANY($1::text[])', [[ownerId, testerId]])
    await pool.query('DELETE FROM autopilot_settings WHERE user_id = ANY($1::text[])', [[ownerId, testerId]])
    await pool.query('DELETE FROM "user" WHERE id = $1', [ownerId])
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
})
