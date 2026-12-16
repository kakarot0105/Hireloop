// "Delete my account": removes every row one user owns, their files, and
// the Better Auth user, in one database transaction.
import fs from 'node:fs'
import path from 'node:path'
import type { Pool } from 'pg'
import { resolveInside } from '@/lib/autopilot-validate'

/**
 * Every table holding rows that belong to one user, with the column that
 * holds the user id (from migrations/*.sql). tests/integration/account-delete
 * fails when a table with a user_id, "userId" or owner column is missing here.
 * company_boards: NULL user_id is the shared starter list and never matches.
 * ai_usage_daily: owner is a user id or '__shared__'.
 */
export const USER_TABLES: ReadonlyArray<readonly [table: string, column: string]> = [
  ['auto_applications', 'user_id'],
  ['form_answer_cache', 'user_id'],
  ['autopilot_settings', 'user_id'],
  ['company_boards', 'user_id'],
  ['user_ai_keys', 'user_id'],
  ['ai_usage_daily', 'owner'],
  ['applications', 'user_id'],
  ['scraped_jobs', 'user_id'],
  ['scraped_jobs_removed_duplicates', 'user_id'],
  ['scheduled_searches', 'user_id'],
  ['job_schedules', 'user_id'],
  ['notifications', 'user_id'],
  ['profiles', 'user_id'],
  ['user_settings', 'user_id'],
  ['user_usage', 'user_id'],
  // Better Auth. These also cascade from "user", but say so explicitly.
  ['session', 'userId'],
  ['account', 'userId'],
]

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`

/** Same advisory lock key as an Autopilot run (LOCK_NAMESPACE in lib/autopilot-server.ts). */
const RUN_LOCK_NAMESPACE = 0x41505431

/** A run holds the user's lock; deleting now would race the rows and files it writes. */
export class AccountBusyError extends Error {}

/**
 * Deletes the user's rows from every table in USER_TABLES, their password
 * reset tokens, then the Better Auth user, in one transaction.
 * beforeCommit runs inside it (used to delete files): if it throws, nothing
 * is deleted. Throws AccountBusyError while an Autopilot run holds the user's
 * lock; holding it here also stops a new run from starting meanwhile.
 * Returns false when there was no such user.
 */
export async function deleteAccount(
  pool: Pool,
  userId: string,
  opts: { beforeCommit?: () => void | Promise<void> } = {},
): Promise<boolean> {
  if (!userId) throw new Error('deleteAccount: no user id')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const lock = await client.query('SELECT pg_try_advisory_xact_lock($1, hashtext($2)) AS ok', [RUN_LOCK_NAMESPACE, userId])
    if (lock.rows[0]?.ok !== true) throw new AccountBusyError('An Autopilot run is in progress for this user')
    // Tables an older database may not have yet are skipped.
    const { rows } = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_name = ANY($1::text[])`,
      [USER_TABLES.map(([t]) => t)],
    )
    const present = new Set(rows.map((r) => r.table_name))
    for (const [table, column] of USER_TABLES) {
      if (!present.has(table)) continue
      await client.query(`DELETE FROM ${ident(table)} WHERE ${ident(column)} = $1`, [userId])
    }
    // Better Auth keeps password reset and delete tokens with the user id as the value.
    await client.query('DELETE FROM verification WHERE value = $1', [userId])
    const user = await client.query('DELETE FROM "user" WHERE id = $1', [userId])
    if (opts.beforeCommit) await opts.beforeCommit()
    await client.query('COMMIT')
    return (user.rowCount ?? 0) > 0
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

/**
 * Deletes career-ops/output/autopilot/<userId> (tailored PDFs, form
 * screenshots). Only a folder strictly inside output/autopilot is touched.
 */
export function removeUserFiles(careerOpsPath: string, userId: string): void {
  const base = path.join(careerOpsPath, 'output', 'autopilot')
  const dir = resolveInside(base, userId)
  // The id must name one folder directly under base ("a/b" or ".." do not).
  if (!dir || path.dirname(dir) !== path.resolve(base)) throw new Error('removeUserFiles: unsafe user id')
  fs.rmSync(dir, { recursive: true, force: true })
}
