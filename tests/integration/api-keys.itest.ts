// API route integration tests for /api/autopilot/keys, /activity, and /settings:
// verifies HIRELOOP_OWNER_EMAIL owner flag visibility and proves no API route
// ever returns the owner's key, trailing characters, or owner provider status to
// another user.
// Run:
//   DATABASE_URL=postgresql://... API_KEY_ENCRYPTION_KEY=... \
//   node --experimental-strip-types --import ./tests/helpers/register-alias.mjs \
//     --test tests/integration/api-keys.itest.ts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'

const hasDb = !!process.env.DATABASE_URL
if (!hasDb) {
  console.log('# skipping api-keys integration tests: DATABASE_URL is not set')
}

const runId = randomUUID()
const ownerId = `itest-api-owner-${runId}`
const testerId = `itest-api-tester-${runId}`
const ownerEmail = `Owner-${runId}@Example.Test`
const testerEmail = `Tester-${runId}@Example.Test`

async function load() {
  const keysRoute = await import('../../app/api/autopilot/keys/route.ts')
  const activityRoute = await import('../../app/api/autopilot/activity/route.ts')
  const settingsRoute = await import('../../app/api/autopilot/settings/route.ts')
  const api = await import('../../lib/autopilot-api.ts')
  const db = await import('../../lib/ai-router-db.ts')
  const { getPool } = await import('../../lib/db.ts')
  return { keysRoute, activityRoute, settingsRoute, api, db, pool: getPool() }
}

const okReply = { choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }], usage: { total_tokens: 7 } }

after(async () => {
  if (!hasDb) return
  const { api, db, pool } = await load()
  api.setSessionUserForTests(null)
  db.setFetchForTests(null)
  await pool.query('DELETE FROM ai_usage_daily WHERE owner = ANY($1::text[])', [[ownerId, testerId]])
  await pool.query('DELETE FROM user_ai_keys WHERE user_id = ANY($1::text[])', [[ownerId, testerId]])
  await pool.query('DELETE FROM auto_applications WHERE user_id = ANY($1::text[])', [[ownerId, testerId]])
  await pool.query('DELETE FROM autopilot_settings WHERE user_id = ANY($1::text[])', [[ownerId, testerId]])
  await pool.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [[ownerId, testerId]])
  await pool.end()
})

function assertNoOwnerLeak(payload: unknown, secrets: string[]) {
  const text = JSON.stringify(payload)
  for (const s of secrets) {
    assert.equal(text.includes(s), false, `response leaked secret fragment: ${s}`)
  }
}

test('API routes show isOwner only to owner and never leak owner keys, trailing chars, or status to testers', { skip: !hasDb }, async () => {
  const { keysRoute, activityRoute, settingsRoute, api, db, pool } = await load()
  const savedEnv = {
    HIRELOOP_OWNER_EMAIL: process.env.HIRELOOP_OWNER_EMAIL,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    OMNIROUTE_URL: process.env.OMNIROUTE_URL,
    OLLAMA_URL: process.env.OLLAMA_URL,
  }
  delete process.env.OMNIROUTE_URL
  delete process.env.OLLAMA_URL
  delete process.env.GROQ_API_KEY

  const cerebrasKey = 'csk_owner_secret_value_TAIL_9182'
  const groqKey = 'gsk_owner_secret_value_TAIL_7364'
  const geminiKey = 'AIza_owner_secret_value_TAIL_5501'
  const secretFragments = [
    cerebrasKey,
    groqKey,
    geminiKey,
    'TAIL_9182',
    'TAIL_7364',
    'TAIL_5501',
    '9182',
    '7364',
    '5501',
    'csk_owner',
    'gsk_owner',
    'AIza_owner',
  ]

  try {
    await pool.query('INSERT INTO "user" (id, name, email) VALUES ($1, $2, $3), ($4, $5, $6)', [
      ownerId,
      'Owner',
      ownerEmail,
      testerId,
      'Tester',
      testerEmail,
    ])

    // Unauthenticated requests fail with 401.
    api.setSessionUserForTests(() => null)
    assert.equal((await keysRoute.GET()).status, 401)
    assert.equal((await activityRoute.GET(new NextRequest('http://localhost/api/autopilot/activity'))).status, 401)
    assert.equal((await settingsRoute.GET()).status, 401)

    // Case-insensitive + trimmed match for HIRELOOP_OWNER_EMAIL.
    process.env.HIRELOOP_OWNER_EMAIL = `  ${ownerEmail.toLowerCase()}  `

    // Owner enables Gemini opt-in and saves keys through the API route.
    api.setSessionUserForTests(() => ({ id: ownerId, name: 'Owner', email: ownerEmail }))
    db.setFetchForTests(async () => new Response(JSON.stringify(okReply), { status: 200, headers: { 'content-type': 'application/json' } }))

    const putRes = await keysRoute.PUT(
      new NextRequest('http://localhost/api/autopilot/keys', {
        method: 'PUT',
        body: JSON.stringify({ geminiOptIn: true }),
      }),
    )
    assert.equal(putRes.status, 200)
    const putBody = await putRes.json()
    assert.equal(putBody.isOwner, true)
    assert.equal(putBody.geminiOptIn, true)

    for (const [provider, key] of [
      ['cerebras', cerebrasKey],
      ['groq', groqKey],
      ['gemini', geminiKey],
    ] as const) {
      const postRes = await keysRoute.POST(
        new NextRequest('http://localhost/api/autopilot/keys', {
          method: 'POST',
          body: JSON.stringify({ provider, key }),
        }),
      )
      assert.equal(postRes.status, 200)
      const postBody = await postRes.json()
      assert.equal(postBody.isOwner, true)
      assertNoOwnerLeak(postBody, secretFragments)
    }

    const ownerGetRes = await keysRoute.GET()
    assert.equal(ownerGetRes.status, 200)
    const ownerGetBody = await ownerGetRes.json()
    assert.equal(ownerGetBody.isOwner, true)
    assert.equal(ownerGetBody.keys.find((k: { provider: string }) => k.provider === 'cerebras')?.saved, true)
    assert.equal(ownerGetBody.keys.find((k: { provider: string }) => k.provider === 'groq')?.saved, true)
    assert.equal(ownerGetBody.keys.find((k: { provider: string }) => k.provider === 'gemini')?.saved, true)
    assertNoOwnerLeak(ownerGetBody, secretFragments)

    // Simulate a tester run where owner's gemini key fails 401 (recording last_error on owner's row)
    // and falls back to owner's groq key.
    db.setFetchForTests(async (input) => {
      const url = String(input)
      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({ error: { message: `bad ${geminiKey}` } }), { status: 401 })
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: 'tailored' }, finish_reason: 'stop' }], usage: { total_tokens: 10 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })
    const chatRes = await db.routeChat({ userId: testerId, task: 'tailor', system: 's', user: 'u', maxTokens: 50 })
    assert.equal(chatRes.provider, 'groq')

    // Switch session to tester: must see isOwner: false, zero saved keys, zero errors, zero owner leaks.
    api.setSessionUserForTests(() => ({ id: testerId, name: 'Tester', email: testerEmail }))

    const testerKeysRes = await keysRoute.GET()
    assert.equal(testerKeysRes.status, 200)
    const testerKeysBody = await testerKeysRes.json()
    assert.equal(testerKeysBody.isOwner, false)
    assert.equal(testerKeysBody.geminiOptIn, false)
    assert.equal(testerKeysBody.router.hasOwnKeys, false)
    for (const k of testerKeysBody.keys) {
      assert.equal(k.saved, false, `tester should not see saved=true for ${k.provider}`)
      assert.equal(k.lastOkAt, null, `tester should not see lastOkAt for ${k.provider}`)
      assert.equal(k.lastError, null, `tester should not see lastError for ${k.provider}`)
    }
    assertNoOwnerLeak(testerKeysBody, secretFragments)

    // Tester cannot delete or see owner's keys via DELETE/PUT/POST.
    const testerDelRes = await keysRoute.DELETE(
      new NextRequest('http://localhost/api/autopilot/keys?provider=cerebras', { method: 'DELETE' }),
    )
    assert.equal(testerDelRes.status, 200)
    const testerDelBody = await testerDelRes.json()
    assert.equal(testerDelBody.removed, false)
    assert.equal(testerDelBody.isOwner, false)
    assertNoOwnerLeak(testerDelBody, secretFragments)

    const { rows: ownerKeyCount } = await pool.query('SELECT count(*)::int AS n FROM user_ai_keys WHERE user_id = $1', [ownerId])
    assert.equal(ownerKeyCount[0].n, 3)

    // /api/autopilot/activity and /api/autopilot/settings must also never leak owner keys, trailing chars, or provider status.
    const actRes = await activityRoute.GET(new NextRequest('http://localhost/api/autopilot/activity'))
    assert.equal(actRes.status, 200)
    const actBody = await actRes.json()
    assertNoOwnerLeak(actBody, [...secretFragments, 'cerebras', 'gemini', 'isOwner'])

    const setRes = await settingsRoute.GET()
    assert.equal(setRes.status, 200)
    const setBody = await setRes.json()
    assert.equal(setBody.settings.geminiOptIn, false)
    assertNoOwnerLeak(setBody, [...secretFragments, 'cerebras', 'isOwner'])

    // When HIRELOOP_OWNER_EMAIL is unset, even the owner account gets isOwner: false.
    delete process.env.HIRELOOP_OWNER_EMAIL
    api.setSessionUserForTests(() => ({ id: ownerId, name: 'Owner', email: ownerEmail }))
    const noOwnerRes = await keysRoute.GET()
    assert.equal(noOwnerRes.status, 200)
    assert.equal((await noOwnerRes.json()).isOwner, false)
  } finally {
    api.setSessionUserForTests(null)
    db.setFetchForTests(null)
    await pool.query('DELETE FROM ai_usage_daily WHERE owner = ANY($1::text[])', [[ownerId, testerId]])
    await pool.query('DELETE FROM user_ai_keys WHERE user_id = ANY($1::text[])', [[ownerId, testerId]])
    await pool.query('DELETE FROM auto_applications WHERE user_id = ANY($1::text[])', [[ownerId, testerId]])
    await pool.query('DELETE FROM autopilot_settings WHERE user_id = ANY($1::text[])', [[ownerId, testerId]])
    await pool.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [[ownerId, testerId]])
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
})
