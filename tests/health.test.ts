import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildHealthReport, checkDatabaseReachable } from '../lib/health.ts'

const baseCareerOps = {
  exists: true,
  template: true,
  generatePdf: true,
  playwright: false,
}

test('checkDatabaseReachable runs SELECT 1 and reads "user" table', async () => {
  const queries: string[] = []
  const db = {
    async query(sql: string) {
      queries.push(sql)
      return { rows: [] }
    },
  }

  const ok = await checkDatabaseReachable(db, 500)
  assert.equal(ok, true)
  assert.deepEqual(queries, ['SELECT 1', 'SELECT 1 FROM "user" LIMIT 1'])
})

test('checkDatabaseReachable returns false when db is missing', async () => {
  assert.equal(await checkDatabaseReachable(null, 100), false)
  assert.equal(await checkDatabaseReachable(undefined, 100), false)
})

test('checkDatabaseReachable returns false when SELECT 1 fails', async () => {
  const queries: string[] = []
  const db = {
    async query(sql: string) {
      queries.push(sql)
      throw new Error('password authentication failed for user "hireloop"')
    },
  }

  assert.equal(await checkDatabaseReachable(db, 500), false)
  assert.deepEqual(queries, ['SELECT 1'])
})

test('checkDatabaseReachable returns false when reading "user" table fails', async () => {
  const queries: string[] = []
  const db = {
    async query(sql: string) {
      queries.push(sql)
      if (sql.includes('"user"')) {
        throw new Error('permission denied for table user')
      }
      return { rows: [{ '?column?': 1 }] }
    },
  }

  assert.equal(await checkDatabaseReachable(db, 500), false)
  assert.deepEqual(queries, ['SELECT 1', 'SELECT 1 FROM "user" LIMIT 1'])
})

test('checkDatabaseReachable returns false quickly on timeout without unhandled rejections', async () => {
  let rejectLate: ((err: Error) => void) | undefined
  const db = {
    query() {
      return new Promise((_, reject) => {
        rejectLate = reject
      })
    },
  }

  const start = Date.now()
  const ok = await checkDatabaseReachable(db, 40)
  const elapsed = Date.now() - start

  assert.equal(ok, false)
  assert.ok(elapsed < 400, `expected fast timeout, got ${elapsed}ms`)

  // Trigger late rejection to ensure no unhandledRejection occurs.
  rejectLate?.(new Error('late socket timeout'))
  await new Promise((r) => setTimeout(r, 10))
})

test('buildHealthReport skips getDb when DATABASE_URL is not configured', async () => {
  let getDbCalled = false
  const res = await buildHealthReport({
    env: {},
    getDb: () => {
      getDbCalled = true
      return { async query() { return { rows: [] } } }
    },
    careerOps: baseCareerOps,
    now: () => new Date('2026-01-01T00:00:00.000Z'),
  })

  assert.equal(getDbCalled, false)
  assert.equal(res.status, 503)
  assert.deepEqual(res.body, {
    ok: false,
    timestamp: '2026-01-01T00:00:00.000Z',
    databaseConfigured: false,
    databaseReachable: false,
    authConfigured: false,
    groqConfigured: false,
    careerOps: baseCareerOps,
    careerOpsReady: true,
    pdfReady: false,
  })
})

test('buildHealthReport returns 200 and ok=true when database is reachable', async () => {
  const res = await buildHealthReport({
    env: {
      DATABASE_URL: 'postgresql://hireloop:secret@localhost:5432/hireloop',
      BETTER_AUTH_SECRET: 'a'.repeat(32),
      GROQ_API_KEY: 'gsk_dummy',
    },
    db: { async query() { return { rows: [] } } },
    careerOps: { ...baseCareerOps, playwright: true },
    now: () => new Date('2026-01-01T00:00:00.000Z'),
  })

  assert.equal(res.status, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.databaseConfigured, true)
  assert.equal(res.body.databaseReachable, true)
  assert.equal(res.body.authConfigured, true)
  assert.equal(res.body.groqConfigured, true)
  assert.equal(res.body.pdfReady, true)
})

test('buildHealthReport never leaks error text, paths, or connection strings on failure', async () => {
  const secretUrl = 'postgresql://hireloop:supersecretpass@10.0.0.5:5432/hireloop'
  const secretPath = '/var/www/hireloop/.db_password'
  const rawError = `connect failed for ${secretUrl} reading ${secretPath}`

  const res = await buildHealthReport({
    env: { DATABASE_URL: secretUrl },
    getDb: () => {
      throw new Error(rawError)
    },
    careerOps: baseCareerOps,
  })

  assert.equal(res.status, 503)
  assert.equal(res.body.ok, false)
  assert.equal(res.body.databaseConfigured, true)
  assert.equal(res.body.databaseReachable, false)

  const serialized = JSON.stringify(res.body)
  assert.equal(serialized.includes('supersecretpass'), false)
  assert.equal(serialized.includes('postgresql://'), false)
  assert.equal(serialized.includes('/var/www/hireloop'), false)
  assert.equal(serialized.includes('connect failed'), false)
})
