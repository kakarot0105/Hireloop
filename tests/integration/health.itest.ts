// Health route integration test against a real Postgres (migrations 001-007).
// Run:
//   DATABASE_URL=postgresql://... node --experimental-strip-types \
//     --import ./tests/helpers/register-alias.mjs --test tests/integration/health.itest.ts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'

const hasDb = !!process.env.DATABASE_URL
if (!hasDb) {
  console.log('# skipping health integration tests: DATABASE_URL is not set')
}

async function load() {
  const healthRoute = await import('../../app/api/health/route.ts')
  const { getPool } = await import('../../lib/db.ts')
  return { healthRoute, pool: getPool() }
}

after(async () => {
  if (!hasDb) return
  const { pool } = await load()
  await pool.end()
})

test('GET /api/health verifies real database connectivity and user table access', { skip: !hasDb }, async () => {
  const { healthRoute } = await load()
  const res = await healthRoute.GET()
  const body = await res.json()

  assert.equal(res.status, 200)
  assert.equal(body.ok, true)
  assert.equal(body.databaseConfigured, true)
  assert.equal(body.databaseReachable, true)
})
