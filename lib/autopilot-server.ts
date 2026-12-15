// Server wiring for Autopilot: the Postgres Store, the real dependencies and
// the two entry points used by /api/autopilot/run. The orchestration itself
// is pure and lives in lib/autopilot.ts.
import dns from 'node:dns'
import fs from 'node:fs'
import path from 'node:path'
import { Resend } from 'resend'
import { getPool } from '@/lib/db'
import { getCareerOpsPath } from '@/lib/career-ops'
import { renderResumePdf } from '@/lib/resume-pdf'
import { fetchBoards, matchScore, type Ats, type Board } from '@/lib/job-sources'
import {
  achievableScore,
  extractKeywords,
  findUnsupportedClaims,
  findDroppedNumbers,
  findMovedClaims,
  findUnsupportedNumbers,
  requirementsExcerpt,
  restoreFigureSpelling,
  restoreKeywordCase,
  scoreResume,
  splitSupported,
} from '@/lib/ats'
import { tailorForJob } from '@/lib/tailor'
import { detectJobSignals } from '@/lib/job-signals'
import { asContractFilter } from '@/lib/autopilot-validate'
import { planAnswers, questionHash, type StoredAnswers } from '@/lib/form-fill'
import { runAutoSubmit } from '@/lib/auto-submit'
import { routeChat } from '@/lib/ai-router-db'
import { AiUnavailableError, QuotaExhaustedError, isPrivateAddress } from '@/lib/ai-router'
import {
  isLoopbackHost,
  runForUserWith,
  runTickWith,
  type AiErrorKind,
  type AppRow,
  type AppStatus,
  type Deps,
  type DigestData,
  type RowPatch,
  type RunSummary,
  type Settings,
  type Store,
  type TickSummary,
} from '@/lib/autopilot'
import { renderDigest } from '@/lib/digest'

// ---------------------------------------------------------------------------
// Postgres store

// First key of the two-int advisory lock ("APT1"); the second is hashtext(user_id).
const LOCK_NAMESPACE = 0x41505431

const ROW_COLUMNS = `id::text AS id, user_id, job_id, company, title, location, url, apply_url, ats, description,
  status, reason, match_score, ats_score, tries, resume_md, cover_note, pdf_path, screenshot_path,
  tokens_used, created_at, updated_at, applied_at, attempted_at, dry_run, tailored_at, tailored_shared`

const PATCHABLE: (keyof RowPatch)[] = [
  'status', 'reason', 'ats_score', 'tries', 'resume_md', 'cover_note', 'pdf_path',
  'screenshot_path', 'tokens_used', 'applied_at', 'attempted_at', 'dry_run', 'tailored_at', 'tailored_shared',
]

function parseJson(v: unknown): unknown {
  if (typeof v !== 'string') return v
  try {
    return JSON.parse(v)
  } catch {
    return null
  }
}

function stringList(v: unknown): string[] {
  const x = parseJson(v)
  return Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && s.trim() !== '') : []
}

function answersOf(v: unknown): StoredAnswers {
  const x = parseJson(v)
  return x && typeof x === 'object' && !Array.isArray(x) ? (x as StoredAnswers) : {}
}

function num(v: unknown, def: number): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : def
}

function toRow(r: Record<string, unknown>): AppRow {
  return {
    id: String(r.id),
    user_id: String(r.user_id),
    job_id: (r.job_id as string | null) ?? null,
    company: String(r.company ?? ''),
    title: String(r.title ?? ''),
    location: (r.location as string | null) ?? null,
    url: String(r.url ?? ''),
    apply_url: (r.apply_url as string | null) ?? null,
    ats: (r.ats as string | null) ?? null,
    description: (r.description as string | null) ?? null,
    status: r.status as AppStatus,
    reason: (r.reason as string | null) ?? null,
    match_score: r.match_score == null ? null : num(r.match_score, 0),
    ats_score: r.ats_score == null ? null : num(r.ats_score, 0),
    tries: num(r.tries, 0),
    resume_md: (r.resume_md as string | null) ?? null,
    cover_note: (r.cover_note as string | null) ?? null,
    pdf_path: (r.pdf_path as string | null) ?? null,
    screenshot_path: (r.screenshot_path as string | null) ?? null,
    tokens_used: num(r.tokens_used, 0),
    created_at: new Date(r.created_at as string | Date),
    updated_at: new Date(r.updated_at as string | Date),
    applied_at: r.applied_at ? new Date(r.applied_at as string | Date) : null,
    attempted_at: r.attempted_at ? new Date(r.attempted_at as string | Date) : null,
    dry_run: r.dry_run === true,
    tailored_at: r.tailored_at ? new Date(r.tailored_at as string | Date) : null,
    tailored_shared: r.tailored_shared === true,
  }
}

export const pgStore: Store = {
  async getSettings(userId) {
    const { rows } = await getPool().query(
      `SELECT user_id, enabled, consent_at, daily_cap, min_ats, min_match, blocklist, answers,
              last_digest_on::text AS last_digest_on, remote_ok, exclude_seniority,
              skip_no_sponsorship, contract_filter, prefer_cap_exempt
         FROM autopilot_settings WHERE user_id = $1`,
      [userId],
    )
    const r = rows[0]
    if (!r) return null
    const s: Settings = {
      user_id: String(r.user_id),
      enabled: r.enabled === true,
      consent_at: r.consent_at ? new Date(r.consent_at) : null,
      daily_cap: num(r.daily_cap, 20),
      min_ats: num(r.min_ats, 60),
      min_match: num(r.min_match, 60),
      blocklist: stringList(r.blocklist),
      answers: answersOf(r.answers),
      last_digest_on: r.last_digest_on ?? null,
      remote_ok: r.remote_ok !== false,
      exclude_seniority: stringList(r.exclude_seniority),
      skip_no_sponsorship: r.skip_no_sponsorship !== false,
      contract_filter: asContractFilter(r.contract_filter) ?? 'include_all',
      prefer_cap_exempt: r.prefer_cap_exempt === true,
    }
    return s
  },

  async getProfile(userId) {
    const { rows } = await getPool().query(
      'SELECT resume_text, target_role, preferred_locations FROM profiles WHERE user_id = $1',
      [userId],
    )
    return rows[0] ?? null
  },

  async withUserLock(userId, fn) {
    // Session-level advisory lock on ONE dedicated client, held for the run.
    const client = await getPool().connect()
    let locked = false
    let unlockFailed = false
    try {
      const { rows } = await client.query('SELECT pg_try_advisory_lock($1, hashtext($2)) AS ok', [LOCK_NAMESPACE, userId])
      locked = rows[0]?.ok === true
      if (!locked) return { ok: false as const }
      return { ok: true as const, value: await fn() }
    } finally {
      if (locked) {
        try {
          await client.query('SELECT pg_advisory_unlock($1, hashtext($2))', [LOCK_NAMESPACE, userId])
        } catch {
          unlockFailed = true
        }
      }
      // Destroy the connection if the unlock failed, which also drops the lock.
      client.release(unlockFailed ? true : undefined)
    }
  },

  async countUsedToday(userId, start, end) {
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM auto_applications
        WHERE user_id = $1
          AND ((applied_at >= $2 AND applied_at < $3)
               OR (dry_run AND attempted_at >= $2 AND attempted_at < $3))`,
      [userId, start, end],
    )
    return num(rows[0]?.n, 0)
  },

  async listBoards(userId) {
    const { rows } = await getPool().query(
      `SELECT ats, token, company FROM company_boards
        WHERE user_id IS NULL OR user_id = $1
        ORDER BY user_id NULLS FIRST, created_at`,
      [userId],
    )
    const seen = new Set<string>()
    const out: Board[] = []
    for (const r of rows) {
      const key = `${r.ats}:${r.token}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ ats: r.ats as Ats, token: String(r.token), company: r.company ? String(r.company) : undefined })
    }
    return out
  },

  async recentAppliedCompanies(userId, since) {
    const { rows } = await getPool().query(
      'SELECT DISTINCT company FROM auto_applications WHERE user_id = $1 AND applied_at >= $2',
      [userId, since],
    )
    return rows.map((r) => String(r.company))
  },

  async activeCompanies(userId) {
    const { rows } = await getPool().query(
      `SELECT DISTINCT company FROM auto_applications WHERE user_id = $1 AND status IN ('queued', 'tailored')`,
      [userId],
    )
    return rows.map((r) => String(r.company))
  },

  async countActive(userId) {
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM auto_applications WHERE user_id = $1 AND status IN ('queued', 'tailored')`,
      [userId],
    )
    return num(rows[0]?.n, 0)
  },

  async knownUrls(userId, urls) {
    if (!urls.length) return []
    const { rows } = await getPool().query(
      'SELECT url FROM auto_applications WHERE user_id = $1 AND url = ANY($2::text[])',
      [userId, urls],
    )
    return rows.map((r) => String(r.url))
  },

  async insertQueued(userId, rows) {
    let n = 0
    for (const r of rows) {
      const res = await getPool().query(
        `INSERT INTO auto_applications
           (user_id, job_id, company, title, location, url, apply_url, ats, description, match_score, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'queued')
         ON CONFLICT (user_id, url) DO NOTHING RETURNING id`,
        [userId, r.job_id, r.company, r.title, r.location, r.url, r.apply_url, r.ats, r.description, r.match_score],
      )
      n += res.rowCount ?? 0
    }
    return n
  },

  async listWork(userId, limit) {
    const { rows } = await getPool().query(
      `SELECT ${ROW_COLUMNS} FROM auto_applications
        WHERE user_id = $1 AND status IN ('tailored', 'queued')
        ORDER BY CASE status WHEN 'tailored' THEN 0 ELSE 1 END, match_score DESC NULLS LAST, created_at ASC, id
        LIMIT $2`,
      [userId, limit],
    )
    return rows.map(toRow)
  },

  async updateRow(userId, id, patch) {
    const sets: string[] = []
    const values: unknown[] = [id, userId]
    for (const key of PATCHABLE) {
      if (!(key in patch)) continue
      values.push(patch[key] ?? null)
      sets.push(`${key} = $${values.length}`)
    }
    sets.push('updated_at = now()')
    await getPool().query(`UPDATE auto_applications SET ${sets.join(', ')} WHERE id = $1::uuid AND user_id = $2`, values)
  },

  async getCachedAnswers(userId, hashes) {
    if (!hashes.length) return {}
    const { rows } = await getPool().query(
      'SELECT question_hash, answer FROM form_answer_cache WHERE user_id = $1 AND question_hash = ANY($2::text[])',
      [userId, hashes],
    )
    const out: Record<string, string> = {}
    for (const r of rows) out[String(r.question_hash)] = String(r.answer)
    return out
  },

  async saveCachedAnswers(userId, entries) {
    for (const e of entries) {
      await getPool().query(
        `INSERT INTO form_answer_cache (user_id, question_hash, question, answer) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, question_hash) DO UPDATE SET question = EXCLUDED.question, answer = EXCLUDED.answer`,
        [userId, e.hash, e.question.slice(0, 1000), e.answer],
      )
    }
  },

  async listDay(userId, start, end) {
    const { rows } = await getPool().query(
      `SELECT ${ROW_COLUMNS} FROM auto_applications
        WHERE user_id = $1
          AND ((updated_at >= $2 AND updated_at < $3) OR (applied_at >= $2 AND applied_at < $3))
        ORDER BY updated_at`,
      [userId, start, end],
    )
    return rows.map(toRow)
  },

  async setLastDigest(userId, day) {
    await getPool().query(
      'UPDATE autopilot_settings SET last_digest_on = $2::date, updated_at = now() WHERE user_id = $1',
      [userId, day],
    )
  },

  async getContact(userId) {
    // Better Auth's "user" table; guarded because it may not exist everywhere.
    try {
      const { rows } = await getPool().query('SELECT name, email FROM "user" WHERE id = $1', [userId])
      return { name: rows[0]?.name ?? null, email: rows[0]?.email ?? null }
    } catch {
      return { name: null, email: null }
    }
  },

  async listEnabledUserIds() {
    const { rows } = await getPool().query(
      'SELECT user_id FROM autopilot_settings WHERE enabled AND consent_at IS NOT NULL ORDER BY user_id',
    )
    return rows.map((r) => String(r.user_id))
  },
}

// ---------------------------------------------------------------------------
// Dependencies

const SAFE_SEGMENT = /^[A-Za-z0-9_-]{1,128}$/

export function autopilotPaths(careerOpsPath: string, row: Pick<AppRow, 'id' | 'user_id'>) {
  if (!SAFE_SEGMENT.test(row.user_id) || !SAFE_SEGMENT.test(row.id)) {
    throw new Error('unsafe id for a file path')
  }
  const dir = path.join(careerOpsPath, 'output', 'autopilot', row.user_id)
  return { pdfPath: path.join(dir, `${row.id}.pdf`), screenshotPath: path.join(dir, `${row.id}.png`) }
}

export function classifyAiError(e: unknown): AiErrorKind {
  if (e instanceof QuotaExhaustedError) {
    if (e.reason === 'needs_keys') return 'needs_keys'
    if (e.reason === 'user_daily_limit') return 'user_daily_limit'
    if (e.reason === 'site_daily_cap') return 'site_daily_cap'
    if (e.reason === 'busy') return 'busy'
    if (e.reason === 'key_rejected') return 'key_rejected'
    return 'quota'
  }
  if (e instanceof AiUnavailableError) return 'unavailable'
  return 'other'
}

function isLoopbackAddress(ip: string): boolean {
  const a = ip.toLowerCase()
  return isLoopbackHost(a) || /^::ffff:127\./.test(a)
}

/** Refuses a host that resolves to any private address (loopback allowed outside production). */
export async function checkApplyHostDns(host: string, opts: { production: boolean }): Promise<string | null> {
  const h = host.replace(/^\[|\]$/g, '')
  let addrs: { address: string }[]
  try {
    addrs = await dns.promises.lookup(h, { all: true })
  } catch {
    return 'The application site could not be reached; open the job page to apply'
  }
  if (!addrs.length) return 'The application site could not be reached; open the job page to apply'
  for (const a of addrs) {
    if (!isPrivateAddress(a.address)) continue
    if (!opts.production && isLoopbackAddress(a.address)) continue
    return "The application form's address is not public; open the job page to apply"
  }
  return null
}

// ---- Digest email (Phase 5: rendered by lib/digest.ts). ----
let warnedNoEmail = false

export async function sendDigestEmail(data: DigestData): Promise<boolean> {
  const key = process.env.RESEND_API_KEY
  const from = process.env.HIRELOOP_EMAIL_FROM
  if (!key || key === 're_placeholder' || !from) {
    if (!warnedNoEmail) {
      console.warn('autopilot: RESEND_API_KEY or HIRELOOP_EMAIL_FROM is not set; digest emails are off')
      warnedNoEmail = true
    }
    return false
  }
  const { subject, html, text } = renderDigest(data)
  await new Resend(key).emails.send({
    from,
    to: data.email,
    subject,
    html,
    text,
  })
  return true
}
// ---- end of the digest email ----

export function buildDeps(overrides: Partial<Deps> = {}): Deps {
  const careerOpsPath = getCareerOpsPath()
  const scriptPath = path.join(careerOpsPath, 'auto-submit.cjs')
  const env = overrides.env ?? process.env
  const deps: Deps = {
    store: pgStore,
    now: () => new Date(),
    env,
    fetchJobs: (boards) => fetchBoards(boards),
    matchScore,
    jobSignals: detectJobSignals,
    ats: {
      achievableScore,
      extractKeywords,
      scoreResume,
      splitSupported,
      findUnsupportedClaims,
      findUnsupportedNumbers,
      findDroppedNumbers,
      restoreKeywordCase,
      restoreFigureSpelling,
      findMovedClaims,
      requirementsExcerpt,
    },
    tailor: tailorForJob,
    chat: async (userId, req) => {
      const r = await routeChat({ userId, task: req.task, system: req.system, user: req.user, maxTokens: req.maxTokens })
      return { text: r.text, tokens: r.tokens, shared: r.shared }
    },
    classifyAiError,
    renderPdf: ({ resumeMd, name, outputPath }) =>
      renderResumePdf({ careerOpsPath, resumeText: resumeMd, name, outputPath }),
    submit: (input) => runAutoSubmit({ ...input, scriptPath, env }),
    planAnswers,
    questionHash,
    pathsFor: (row) => autopilotPaths(careerOpsPath, row),
    fileExists: (p) => fs.existsSync(p),
    checkApplyHost: checkApplyHostDns,
    sendDigest: sendDigestEmail,
    log: (msg) => console.log(msg),
  }
  return { ...deps, ...overrides }
}

export function runForUser(userId: string): Promise<RunSummary> {
  return runForUserWith(buildDeps(), userId)
}

export function runTick(): Promise<TickSummary> {
  return runTickWith(buildDeps())
}

/** True while a run holds this user's lock (Run now or the 15-minute job). */
export async function isRunInProgress(userId: string): Promise<boolean> {
  // A two-int advisory lock shows in pg_locks as classid = key1, objid = key2
  // (as unsigned 32-bit), objsubid = 2.
  const { rows } = await getPool().query(
    `SELECT EXISTS (
       SELECT 1 FROM pg_locks
        WHERE locktype = 'advisory' AND granted AND objsubid = 2
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND classid::bigint = $1::bigint
          AND objid::bigint = (hashtext($2)::bigint + 4294967296) % 4294967296
     ) AS running`,
    [LOCK_NAMESPACE, userId],
  )
  return rows[0]?.running === true
}
