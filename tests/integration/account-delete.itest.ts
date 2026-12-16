// "Delete my account" against a real Postgres (migrations 001-007).
// Run:
//   DATABASE_URL=postgresql://... API_KEY_ENCRYPTION_KEY=... \
//   node --experimental-strip-types --import ./tests/helpers/register-alias.mjs \
//     --test tests/integration/account-delete.itest.ts
// Uses random user ids, deletes its own rows and temp files at the end, and
// never drops or truncates tables.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const hasDb = !!process.env.DATABASE_URL
if (!hasDb) console.log('# skipping account-delete integration tests: DATABASE_URL is not set')

const gone = `itest-account-gone-${randomUUID()}`
const kept = `itest-account-kept-${randomUUID()}`
const failed = `itest-account-failed-${randomUUID()}`
const busy = `itest-account-busy-${randomUUID()}`
const careerOps = fs.mkdtempSync(path.join(os.tmpdir(), 'hireloop-account-'))

async function load() {
  const lib = await import('../../lib/account-delete.ts')
  const { getPool } = await import('../../lib/db.ts')
  return { lib, pool: getPool() }
}

/** One or more rows for the user in every table that holds user data. */
async function seed(userId: string) {
  const { pool } = await load()
  const q = (sql: string, params: unknown[] = []) => pool.query(sql, [userId, ...params])
  await q(`INSERT INTO "user" (id, name, email) VALUES ($1, 'Test User', $2)`, [`${userId}@example.test`])
  await q(`INSERT INTO session (id, "expiresAt", token, "updatedAt", "userId")
           VALUES ($2, now() + interval '1 day', $3, now(), $1)`, [`s-${userId}`, `t-${userId}`])
  await q(`INSERT INTO account (id, "accountId", "providerId", "userId", password, "updatedAt")
           VALUES ($2, $1, 'credential', $1, 'hash', now())`, [`a-${userId}`])
  await q(`INSERT INTO verification (id, identifier, value, "expiresAt")
           VALUES ($2, $3, $1, now() + interval '1 hour')`, [`v-${userId}`, `reset-password:${userId}`])
  await q(`INSERT INTO profiles (user_id, resume_text) VALUES ($1, 'Resume text')`)
  await q(`INSERT INTO applications (user_id, company) VALUES ($1, 'Acme')`)
  await q(`INSERT INTO scraped_jobs (user_id, title, url) VALUES ($1, 'Engineer', 'https://example.test/job')`)
  await q(`INSERT INTO scraped_jobs_removed_duplicates (user_id, job_id, kept_job_id, job) VALUES ($1, 'a', 'b', '{}')`)
  await q(`INSERT INTO scheduled_searches (user_id, role, frequency) VALUES ($1, 'Engineer', 'daily')`)
  await q(`INSERT INTO job_schedules (user_id, role, frequency) VALUES ($1, 'Engineer', 'daily')`)
  await q(`INSERT INTO notifications (user_id, message) VALUES ($1, 'Hello')`)
  await q(`INSERT INTO user_settings (user_id) VALUES ($1)`)
  await q(`INSERT INTO user_usage (user_id) VALUES ($1)`)
  await q(`INSERT INTO user_ai_keys (user_id, provider, key_encrypted) VALUES ($1, 'groq', 'enc')`)
  await q(`INSERT INTO ai_usage_daily (owner, provider, day) VALUES ($1, 'groq', CURRENT_DATE)`)
  await q(`INSERT INTO autopilot_settings (user_id, onboarded_at) VALUES ($1, now())`)
  await q(`INSERT INTO company_boards (user_id, ats, token, company) VALUES ($1, 'greenhouse', $1, 'Acme')`)
  await q(`INSERT INTO auto_applications (user_id, company, title, url) VALUES ($1, 'Acme', 'Engineer', 'https://example.test/a')`)
  await q(`INSERT INTO form_answer_cache (user_id, question_hash, question, answer) VALUES ($1, 'h', 'Why?', 'Because')`)

  const dir = path.join(careerOps, 'output', 'autopilot', userId)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'app.pdf'), 'pdf')
  fs.writeFileSync(path.join(dir, 'app.png'), 'png')
}

/** Row count per table for the user, plus the user, verification and folder. */
async function footprint(userId: string): Promise<Record<string, number>> {
  const { lib, pool } = await load()
  const out: Record<string, number> = {}
  for (const [table, column] of lib.USER_TABLES) {
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM "${table}" WHERE "${column}" = $1`, [userId])
    out[table] = rows[0].n
  }
  out.user = (await pool.query('SELECT count(*)::int AS n FROM "user" WHERE id = $1', [userId])).rows[0].n
  out.verification = (await pool.query('SELECT count(*)::int AS n FROM verification WHERE value = $1', [userId])).rows[0].n
  out.files = fs.existsSync(path.join(careerOps, 'output', 'autopilot', userId)) ? 1 : 0
  return out
}

async function sharedCounts() {
  const { pool } = await load()
  const boards = (await pool.query('SELECT count(*)::int AS n FROM company_boards WHERE user_id IS NULL')).rows[0].n
  const usage = (await pool.query(`SELECT count(*)::int AS n FROM ai_usage_daily WHERE owner = '__shared__'`)).rows[0].n
  return { boards, usage }
}

after(async () => {
  if (hasDb) {
    const { lib, pool } = await load()
    for (const u of [gone, kept, failed, busy]) await lib.deleteAccount(pool, u)
    await pool.end()
  }
  fs.rmSync(careerOps, { recursive: true, force: true })
})

test('USER_TABLES covers every table with a user_id, "userId" or owner column', { skip: !hasDb }, async () => {
  const { lib, pool } = await load()
  const listed = new Set(lib.USER_TABLES.map(([t, c]) => `${t}.${c}`))
  const { rows } = await pool.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND column_name IN ('user_id', 'userId', 'owner')
      ORDER BY table_name`,
  )
  assert.ok(rows.length > 0)
  const missing = rows.map((r) => `${r.table_name}.${r.column_name}`).filter((k) => !listed.has(k))
  assert.deepEqual(missing, [], 'add these to USER_TABLES in lib/account-delete.ts')
  const present = new Set(rows.map((r) => `${r.table_name}.${r.column_name}`))
  assert.deepEqual([...listed].filter((k) => !present.has(k)), [], 'USER_TABLES names a column the database does not have')
})

test('deleteAccount removes every row and file of one user and leaves others alone', { skip: !hasDb }, async () => {
  const { lib, pool } = await load()
  await seed(gone)
  await seed(kept)
  const before = await footprint(kept)
  const shared = await sharedCounts()
  // The seed reaches every table, so the checks below cover all of them.
  for (const [k, n] of Object.entries(await footprint(gone))) assert.ok(n > 0, `seed left ${k} empty`)

  const deleted = await lib.deleteAccount(pool, gone, { beforeCommit: () => lib.removeUserFiles(careerOps, gone) })
  assert.equal(deleted, true)

  const after = await footprint(gone)
  for (const [k, n] of Object.entries(after)) assert.equal(n, 0, `${k} still has rows for the deleted user`)
  assert.deepEqual(await footprint(kept), before)
  assert.deepEqual(await sharedCounts(), shared)
  assert.equal(await lib.deleteAccount(pool, gone), false)
})

test('nothing is deleted when the file step fails', { skip: !hasDb }, async () => {
  const { lib, pool } = await load()
  await seed(failed)
  const before = await footprint(failed)
  await assert.rejects(
    lib.deleteAccount(pool, failed, {
      beforeCommit: () => {
        throw new Error('disk says no')
      },
    }),
    /disk says no/,
  )
  assert.deepEqual(await footprint(failed), before)
})

test('nothing is deleted while an Autopilot run holds the user lock', { skip: !hasDb }, async () => {
  const { lib, pool } = await load()
  await seed(busy)
  const before = await footprint(busy)
  // The lock a run takes in lib/autopilot-server.ts withUserLock.
  const run = await pool.connect()
  try {
    await run.query('SELECT pg_advisory_lock($1, hashtext($2))', [0x41505431, busy])
    await assert.rejects(lib.deleteAccount(pool, busy), lib.AccountBusyError)
    assert.deepEqual(await footprint(busy), before)
  } finally {
    await run.query('SELECT pg_advisory_unlock($1, hashtext($2))', [0x41505431, busy])
    run.release()
  }
  assert.equal(await lib.deleteAccount(pool, busy), true)
})

test('removeUserFiles only touches one folder under output/autopilot', async () => {
  const { removeUserFiles } = await import('../../lib/account-delete.ts')
  for (const bad of ['', '..', '.', 'a/b', '../other', '/etc', 'x\u0000y']) {
    assert.throws(() => removeUserFiles(careerOps, bad), /unsafe user id/, JSON.stringify(bad))
  }
  const dir = path.join(careerOps, 'output', 'autopilot', 'solo')
  fs.mkdirSync(dir, { recursive: true })
  removeUserFiles(careerOps, 'solo')
  assert.equal(fs.existsSync(dir), false)
  assert.ok(fs.existsSync(path.join(careerOps, 'output', 'autopilot')))
  removeUserFiles(careerOps, 'never-had-files')
})
