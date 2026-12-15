// Static checks on the Autopilot migration. The deploy script re-runs every
// migration on each deploy, so each statement has to be safe to run twice.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const sql = readFileSync(path.join(here, '..', 'migrations', '005_autopilot.sql'), 'utf8')

// Comments can contain words like "create", so check statements only.
const statements = sql
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean)

const TABLES = [
  'user_ai_keys',
  'ai_usage_daily',
  'autopilot_settings',
  'company_boards',
  'auto_applications',
  'form_answer_cache',
]

test('creates all six Autopilot tables', () => {
  for (const table of TABLES) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`), `missing table ${table}`)
  }
})

test('every statement is idempotent', () => {
  for (const statement of statements) {
    assert.match(
      statement,
      /^CREATE (TABLE|INDEX|UNIQUE INDEX) IF NOT EXISTS /,
      `not idempotent: ${statement.slice(0, 60)}`
    )
  }
})

test('declares the unique keys the code relies on for upserts', () => {
  const uniqueIndexes = statements.filter((s) => s.startsWith('CREATE UNIQUE INDEX'))
  const has = (table: string, columns: string) =>
    uniqueIndexes.some((s) => s.replace(/\s+/g, ' ').includes(`ON ${table} (${columns})`))

  assert.ok(has('user_ai_keys', 'user_id, provider'))
  assert.ok(has('ai_usage_daily', 'owner, provider, day'))
  assert.ok(has('company_boards', "ats, token, (COALESCE(user_id, ''))"))
  assert.ok(has('auto_applications', 'user_id, url'))
  assert.ok(has('form_answer_cache', 'user_id, question_hash'))
  assert.match(sql, /user_id TEXT NOT NULL UNIQUE,\s+enabled BOOLEAN NOT NULL DEFAULT false/)
})

test('guardrail defaults match the brief and Autopilot starts off', () => {
  assert.match(sql, /enabled BOOLEAN NOT NULL DEFAULT false/)
  assert.match(sql, /daily_cap INTEGER NOT NULL DEFAULT 20/)
  assert.match(sql, /min_ats INTEGER NOT NULL DEFAULT 80/)
  assert.match(sql, /min_match INTEGER NOT NULL DEFAULT 60/)
  assert.match(sql, /gemini_opt_in BOOLEAN NOT NULL DEFAULT false/)
})

test('application status is limited to the six known values', () => {
  const match = sql.match(/CHECK \(status IN \(([^)]+)\)\)/)
  assert.ok(match, 'status check constraint missing')
  const values = match[1].split(',').map((v) => v.trim().replace(/'/g, ''))
  assert.deepEqual(values, ['queued', 'tailored', 'applied', 'needs_user', 'skipped', 'failed'])
})
