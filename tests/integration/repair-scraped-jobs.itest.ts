// migrations/011 against a scraped_jobs table shaped like an old live database.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import pg from 'pg'

const url = process.env.DATABASE_URL
const sql = fs.readFileSync(new URL('../../migrations/011_repair_scraped_jobs.sql', import.meta.url), 'utf8')

async function withOldTable(fn: (c: pg.Client) => Promise<void>) {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  const schema = `repair_test_${process.pid}_${Date.now()}`
  try {
    await c.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}`)
    await c.query(`CREATE TABLE scraped_jobs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id TEXT NOT NULL, title TEXT NOT NULL,
      url TEXT NOT NULL, tailored_resume TEXT, scraped_at TIMESTAMPTZ DEFAULT now())`)
    await fn(c)
  } finally {
    await c.query('ROLLBACK').catch(() => {})
    await c.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
    await c.end()
  }
}

test('011 adds columns, keeps the most-used copy, backs up the rest, and can run twice', { skip: !url }, async () => {
  await withOldTable(async (c) => {
    await c.query(`INSERT INTO scraped_jobs (user_id, title, url, tailored_resume, scraped_at) VALUES
      ('u1', 'old tailored', 'https://example.test/a', '# CV', '2026-04-01'),
      ('u1', 'newer plain', 'https://example.test/a', NULL, '2026-05-01'),
      ('u1', 'newest plain', 'https://example.test/a', NULL, '2026-06-01'),
      ('u1', 'older', 'https://example.test/b', NULL, '2026-04-01'),
      ('u1', 'newer', 'https://example.test/b', NULL, '2026-05-01'),
      ('u2', 'other user', 'https://example.test/a', NULL, '2026-04-01')`)
    await c.query(sql)
    const left = await c.query('SELECT user_id, title, status FROM scraped_jobs ORDER BY user_id, title')
    assert.deepEqual(left.rows, [
      { user_id: 'u1', title: 'newer', status: 'new' },
      { user_id: 'u1', title: 'old tailored', status: 'new' },
      { user_id: 'u2', title: 'other user', status: 'new' },
    ])
    const saved = `SELECT job->>'title' AS title FROM scraped_jobs_removed_duplicates ORDER BY 1`
    const titles = ['newer plain', 'newest plain', 'older']
    assert.deepEqual((await c.query(saved)).rows.map((r) => r.title), titles)

    await c.query(sql)
    assert.equal((await c.query('SELECT 1 FROM scraped_jobs')).rowCount, 3)
    assert.deepEqual((await c.query(saved)).rows.map((r) => r.title), titles)

    // What Search does when it saves a job it already has.
    const again = await c.query(`INSERT INTO scraped_jobs (user_id, title, company, location, salary, job_type, url, description)
      VALUES ('u1','x','c','l','s','t','https://example.test/a','d') ON CONFLICT (user_id, url) DO NOTHING RETURNING id`)
    assert.equal(again.rowCount, 0)
  })
})

test('011 prefers a copy marked applied over a newer tailored one', { skip: !url }, async () => {
  await withOldTable(async (c) => {
    await c.query(`ALTER TABLE scraped_jobs ADD COLUMN status TEXT DEFAULT 'new'`)
    await c.query(`INSERT INTO scraped_jobs (user_id, title, url, tailored_resume, status, scraped_at) VALUES
      ('u1', 'applied', 'https://example.test/a', NULL, 'applied', '2026-04-01'),
      ('u1', 'tailored', 'https://example.test/a', '# CV', NULL, '2026-06-01')`)
    await c.query(sql)
    assert.deepEqual((await c.query('SELECT title FROM scraped_jobs')).rows, [{ title: 'applied' }])
  })
})
