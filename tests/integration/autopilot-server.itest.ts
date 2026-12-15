// Autopilot server wiring against a real Postgres (migrations 001-007).
// Run:
//   DATABASE_URL=postgresql://... API_KEY_ENCRYPTION_KEY=... \
//   node --experimental-strip-types --import ./tests/helpers/register-alias.mjs \
//     --test tests/integration/autopilot-server.itest.ts
// Uses a random user id, deletes its own rows and files at the end, and never
// drops or truncates tables. No network: global fetch throws, the job feed and
// the AI are fakes, and the only browser run is a DRY RUN against a local
// fixture form served from 127.0.0.1.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import type { AddressInfo } from 'node:net'

const hasDb = !!process.env.DATABASE_URL
if (!hasDb) console.log('# skipping autopilot-server integration tests: DATABASE_URL is not set')

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..', '..')
const RESUME = fs.readFileSync(path.join(root, 'tests', 'fixtures', 'ats', 'resume-backend.md'), 'utf8')
const JOB = fs.readFileSync(path.join(root, 'tests', 'fixtures', 'ats', 'job-backend.txt'), 'utf8')
const hasBrowser =
  fs.existsSync(path.join(root, 'career-ops', 'node_modules', 'playwright')) &&
  fs.existsSync(path.join(root, 'career-ops', 'auto-submit.cjs'))
const E2E_SKIP = !hasDb
  ? 'DATABASE_URL is not set'
  : hasBrowser
    ? false
    : 'career-ops/node_modules/playwright or career-ops/auto-submit.cjs is missing; run npm run setup:career-ops'

const userId = `itest-autopilot-${randomUUID()}`
const otherUser = `itest-autopilot-other-${randomUUID()}`
const outDir = path.join(root, 'career-ops', 'output', 'autopilot', userId)

// No real network request may leave this process.
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: string | URL | Request) => {
  throw new Error(`unexpected fetch in test: ${String(input instanceof Request ? input.url : input)}`)
}) as typeof fetch

async function load() {
  const server = await import('../../lib/autopilot-server.ts')
  const autopilot = await import('../../lib/autopilot.ts')
  const { getPool } = await import('../../lib/db.ts')
  return { server, autopilot, pool: getPool() }
}

async function cleanup() {
  const { pool } = await load()
  for (const u of [userId, otherUser]) {
    await pool.query('DELETE FROM auto_applications WHERE user_id = $1', [u])
    await pool.query('DELETE FROM form_answer_cache WHERE user_id = $1', [u])
    await pool.query('DELETE FROM autopilot_settings WHERE user_id = $1', [u])
    await pool.query('DELETE FROM profiles WHERE user_id = $1', [u])
  }
  fs.rmSync(outDir, { recursive: true, force: true })
}

// ---- local fixture server ----
const requests: { method: string; url: string }[] = []
let fixture: http.Server | null = null
let base = ''

before(async () => {
  if (!hasDb) return
  await cleanup()
  fixture = http.createServer((req, res) => {
    requests.push({ method: req.method || '', url: req.url || '' })
    req.resume()
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method !== 'GET') {
      res.writeHead(405, { 'content-type': 'text/plain' })
      return res.end('fixtures accept no submissions')
    }
    if (u.pathname !== '/greenhouse') {
      res.writeHead(404, { 'content-type': 'text/plain' })
      return res.end('not found')
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(fs.readFileSync(path.join(root, 'tests', 'fixtures', 'forms', 'greenhouse.html')))
  })
  await new Promise<void>((resolve) => fixture!.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(fixture.address() as AddressInfo).port}`
})

after(async () => {
  if (fixture) {
    fixture.closeAllConnections()
    await new Promise<void>((resolve) => fixture!.close(() => resolve()))
  }
  globalThis.fetch = realFetch
  if (!hasDb) return
  await cleanup()
  const { pool } = await load()
  await pool.end()
})

function dayBounds() {
  const now = new Date()
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  return { start, end: new Date(start.getTime() + 86400000) }
}

const newRow = (over: Record<string, unknown> = {}) => ({
  job_id: 'j1',
  company: 'Acme',
  title: 'Backend Engineer',
  location: 'Remote',
  url: `https://boards.greenhouse.io/acme/jobs/${randomUUID()}`,
  apply_url: 'https://boards.greenhouse.io/acme/jobs/1',
  ats: 'greenhouse',
  description: 'desc',
  match_score: 70,
  ...over,
})

test('store: queued insert is de-duplicated on (user_id, url); work ordering', { skip: !hasDb }, async () => {
  const { server, pool } = await load()
  const s = server.pgStore
  const a = newRow({ company: 'A', match_score: 70 })
  assert.equal(await s.insertQueued(otherUser, [a, newRow({ company: 'B', match_score: 90 })]), 2)
  assert.equal(await s.insertQueued(otherUser, [a]), 0)
  const c = newRow({ company: 'C', match_score: 50 })
  assert.equal(await s.insertQueued(otherUser, [c]), 1)
  assert.equal(await s.countActive(otherUser), 3)
  assert.deepEqual((await s.knownUrls(otherUser, [a.url, 'https://nope.example/x'])), [a.url])

  // Make C tailored: it comes first despite the lowest score.
  const { rows } = await pool.query('SELECT id::text AS id, company FROM auto_applications WHERE user_id = $1', [otherUser])
  const idOf = (co: string) => rows.find((r) => r.company === co)!.id
  await s.updateRow(otherUser, idOf('C'), { status: 'tailored', resume_md: '# x', tries: 1 })
  const work = await s.listWork(otherUser, 10)
  assert.deepEqual(work.map((w) => w.company), ['C', 'B', 'A'])
  assert.equal(work[0].status, 'tailored')
  assert.equal(work[0].resume_md, '# x')
  assert.equal(work[0].dry_run, false)
  assert.ok(work[0].created_at instanceof Date)
  assert.deepEqual((await s.listWork(otherUser, 1)).map((w) => w.company), ['C'])
  assert.deepEqual((await s.activeCompanies(otherUser)).sort(), ['A', 'B', 'C'])
})

test('store: cap-used and cooldown queries', { skip: !hasDb }, async () => {
  const { server, pool } = await load()
  const s = server.pgStore
  await pool.query('DELETE FROM auto_applications WHERE user_id = $1', [otherUser])
  await s.insertQueued(otherUser, [
    newRow({ company: 'Applied today' }),
    newRow({ company: 'Dry today' }),
    newRow({ company: 'Applied 29d' }),
    newRow({ company: 'Applied 31d' }),
    newRow({ company: 'Dry yesterday' }),
  ])
  const { rows } = await pool.query('SELECT id::text AS id, company FROM auto_applications WHERE user_id = $1', [otherUser])
  const idOf = (co: string) => rows.find((r) => r.company === co)!.id
  const now = new Date()
  const days = (n: number) => new Date(now.getTime() - n * 86400000)
  await s.updateRow(otherUser, idOf('Applied today'), { status: 'applied', applied_at: now, attempted_at: now })
  await s.updateRow(otherUser, idOf('Dry today'), { status: 'needs_user', dry_run: true, attempted_at: now })
  await s.updateRow(otherUser, idOf('Applied 29d'), { status: 'applied', applied_at: days(29) })
  await s.updateRow(otherUser, idOf('Applied 31d'), { status: 'applied', applied_at: days(31) })
  await s.updateRow(otherUser, idOf('Dry yesterday'), { status: 'needs_user', dry_run: true, attempted_at: days(1.5) })
  const { start, end } = dayBounds()
  assert.equal(await s.countUsedToday(otherUser, start, end), 2)
  const recent = await s.recentAppliedCompanies(otherUser, days(30))
  assert.deepEqual(recent.sort(), ['Applied 29d', 'Applied today'])
  assert.equal(await s.countActive(otherUser), 0)
})

test('store: settings, profile, cache, digest marker and enabled users', { skip: !hasDb }, async () => {
  const { server, pool } = await load()
  const s = server.pgStore
  await pool.query(
    `INSERT INTO autopilot_settings (user_id, enabled, consent_at, blocklist, answers, exclude_seniority)
     VALUES ($1, true, now(), '["Globex"]'::jsonb, '{"fullName":"Other Person"}'::jsonb, '["intern"]'::jsonb)`,
    [otherUser],
  )
  const st = await s.getSettings(otherUser)
  assert.ok(st)
  assert.deepEqual(st.blocklist, ['Globex'])
  assert.deepEqual(st.exclude_seniority, ['intern'])
  assert.equal(st.answers.fullName, 'Other Person')
  assert.equal(st.remote_ok, true)
  assert.equal(st.daily_cap, 20)
  // Visa filter defaults (migration 010).
  assert.equal(st.skip_no_sponsorship, true)
  assert.equal(st.contract_filter, 'include_all')
  assert.equal(st.prefer_cap_exempt, false)
  assert.equal(st.last_digest_on, null)
  await s.setLastDigest(otherUser, '2026-12-14')
  assert.equal((await s.getSettings(otherUser))!.last_digest_on, '2026-12-14')
  assert.ok((await s.listEnabledUserIds()).includes(otherUser))
  assert.equal(await s.getProfile(otherUser), null)

  await s.saveCachedAnswers(otherUser, [{ hash: 'h1', question: 'Q1', answer: 'A1' }])
  await s.saveCachedAnswers(otherUser, [{ hash: 'h1', question: 'Q1', answer: 'A2' }])
  assert.deepEqual(await s.getCachedAnswers(otherUser, ['h1', 'h2']), { h1: 'A2' })
  assert.deepEqual(await s.getCachedAnswers(otherUser, []), {})
  assert.deepEqual(await s.getContact(otherUser), { name: null, email: null })
  assert.ok((await s.listBoards(otherUser)).length > 0, 'shared starter boards are listed')
})

test('store: the advisory lock refuses a second holder and is released afterwards', { skip: !hasDb }, async () => {
  const { server, pool } = await load()
  const s = server.pgStore
  const inner = await s.withUserLock(otherUser, async () => {
    const second = await s.withUserLock(otherUser, async () => 'should not run')
    return second
  })
  assert.deepEqual(inner, { ok: true, value: { ok: false } })
  // Released: it can be taken again, and also after fn throws.
  assert.deepEqual(await s.withUserLock(otherUser, async () => 1), { ok: true, value: 1 })
  await assert.rejects(s.withUserLock(otherUser, async () => {
    throw new Error('boom')
  }), /boom/)
  assert.deepEqual(await s.withUserLock(otherUser, async () => 2), { ok: true, value: 2 })
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND classid = $1 AND objid = hashtext($2)::oid`,
    [0x41505431, otherUser],
  )
  assert.equal(rows[0].n, 0)
})

test('end to end: one dry-run application against a local fixture, no network', { skip: E2E_SKIP }, async () => {
  const { server, autopilot, pool } = await load()
  await pool.query(
    `INSERT INTO autopilot_settings (user_id, enabled, consent_at, answers)
     VALUES ($1, true, now(), $2::jsonb)`,
    [
      userId,
      JSON.stringify({
        fullName: 'Priya Raman',
        email: 'priya@example.com',
        phone: '+1 555 010 2233',
        linkedin: 'https://linkedin.com/in/priyaraman',
        workAuthorization: 'yes',
        sponsorship: 'no',
      }),
    ],
  )
  await pool.query(
    `INSERT INTO profiles (user_id, resume_text, target_role, preferred_locations) VALUES ($1, $2, $3, $4)`,
    [userId, RESUME, 'Backend Engineer', 'Austin, TX'],
  )

  const jobUrl = `${base}/jobs/${randomUUID()}`
  const chatCalls: string[] = []
  const digests: unknown[] = []
  const deps = server.buildDeps({
    env: { ...process.env, NODE_ENV: 'test', AUTOPILOT_DRY_RUN: '1', AUTOPILOT_DIGEST_HOUR_UTC: '24' },
    fetchJobs: async () => ({
      jobs: [
        {
          ats: 'greenhouse',
          externalId: 'e2e-1',
          title: 'Senior Backend Engineer',
          company: 'Northwind Labs',
          location: 'Remote (US)',
          url: jobUrl,
          applyUrl: `${base}/greenhouse`,
          description: JOB,
          postedAt: new Date().toISOString(),
        },
      ],
      errors: [],
    }),
    chat: async (_u, req) => {
      chatCalls.push(req.task)
      if (req.task === 'form_answer') {
        return { text: JSON.stringify(['I enjoy building reliable payment services in TypeScript and Node.js.']), tokens: 10 }
      }
      return { text: `${RESUME}\n---COVER NOTE---\nI build backend services in TypeScript on Node.js and run them on AWS.`, tokens: 100 }
    },
    sendDigest: async (d) => {
      digests.push(d)
      return true
    },
    log: () => {},
  })

  const r = await autopilot.runForUserWith(deps, userId)
  assert.equal(r.ran, true, JSON.stringify(r))
  assert.equal(r.discovered, 1, JSON.stringify(r))
  const { rows } = await pool.query(
    'SELECT id::text AS id, status, reason, dry_run, attempted_at, applied_at, pdf_path, screenshot_path FROM auto_applications WHERE user_id = $1',
    [userId],
  )
  assert.equal(rows.length, 1)
  const row = rows[0]
  assert.equal(row.status, 'needs_user', String(row.reason))
  assert.equal(row.reason, autopilot.DRY_RUN_REASON)
  assert.equal(row.dry_run, true)
  assert.ok(row.attempted_at instanceof Date)
  assert.equal(row.applied_at, null)
  assert.equal(row.pdf_path, path.join(outDir, `${row.id}.pdf`))
  assert.equal(row.screenshot_path, path.join(outDir, `${row.id}.png`))
  assert.ok(fs.statSync(row.pdf_path).size > 0, 'PDF written')
  assert.ok(fs.statSync(row.screenshot_path).size > 0, 'screenshot written')
  assert.deepEqual(chatCalls, ['tailor', 'form_answer'])
  assert.deepEqual(requests.filter((q) => q.method !== 'GET'), [], 'no non-GET request reached the fixture server')
  assert.ok(requests.some((q) => q.url === '/greenhouse'), 'the browser opened the fixture form')
  const { start, end } = dayBounds()
  assert.equal(await server.pgStore.countUsedToday(userId, start, end), 1)
  assert.equal(r.usedToday, 1)
  assert.equal(digests.length, 0)

  // Second run: zero AI calls, no browser for that row.
  const seen = requests.length
  const r2 = await autopilot.runForUserWith(deps, userId)
  assert.equal(r2.ran, true)
  assert.equal(r2.processed, 0)
  assert.deepEqual(chatCalls, ['tailor', 'form_answer'])
  assert.equal(requests.length, seen)
})
