import { NextRequest, NextResponse } from 'next/server'
import { getPool } from '@/lib/db'
import { getRouterState } from '@/lib/ai-router-db'
import { isRunInProgress, pgStore } from '@/lib/autopilot-server'
import { remainingCap, utcDay } from '@/lib/autopilot'
import { loadSettings, serverDryRun, sessionUser } from '@/lib/autopilot-api'
import { UUID_RE, dayRange, isValidDay } from '@/lib/autopilot-validate'
import { attachSignals } from '@/lib/job-signals'
import { lookupH1b } from '@/lib/h1b-lookup'

export const dynamic = 'force-dynamic'

// Never file paths: only whether each file exists. The description is read
// only to work out the visa and contract chips (attachSignals drops it), so
// the listing text itself is never sent.
const LIST_COLUMNS = `id::text AS id, company, title, location, url, apply_url, ats, status, reason,
  match_score, ats_score, dry_run, created_at, updated_at, applied_at, attempted_at,
  (resume_md IS NOT NULL) AS has_resume, (pdf_path IS NOT NULL) AS has_pdf,
  (screenshot_path IS NOT NULL) AS has_screenshot, description`

export async function GET(req: NextRequest) {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const pool = getPool()

  // One row, with the resume that was sent.
  const id = req.nextUrl.searchParams.get('id')
  if (id !== null) {
    if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const { rows } = await pool.query(
      `SELECT ${LIST_COLUMNS}, resume_md, cover_note FROM auto_applications WHERE id = $1::uuid AND user_id = $2`,
      [id, user.id],
    )
    if (!rows[0]) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json({ row: attachSignals(rows[0], { h1b: lookupH1b }) })
  }

  const now = new Date()
  const today = utcDay(now)
  const day = req.nextUrl.searchParams.get('day') ?? today
  if (!isValidDay(day)) return NextResponse.json({ error: 'day must be YYYY-MM-DD' }, { status: 400 })
  const { start, end } = dayRange(day)
  const isToday = day === today

  const [rowsRes, settings, router, running] = await Promise.all([
    // Same window as the run loop's listDay: rows touched or applied that day.
    pool.query(
      `SELECT ${LIST_COLUMNS} FROM auto_applications
        WHERE user_id = $1
          AND ((updated_at >= $2 AND updated_at < $3) OR (applied_at >= $2 AND applied_at < $3))
        ORDER BY updated_at DESC
        LIMIT 500`,
      [user.id, start, end],
    ),
    loadSettings(user.id),
    getRouterState(user.id),
    isRunInProgress(user.id).catch(() => false),
  ])
  const rows = rowsRes.rows.map((r) => attachSignals(r, { h1b: lookupH1b }))

  const by = (s: string) => rows.filter((r) => r.status === s).length
  // Today the queue is everything still waiting; for a past day, rows that were waiting then.
  const queued = isToday ? await pgStore.countActive(user.id) : by('queued') + by('tailored')
  const used = await pgStore.countUsedToday(user.id, start, end)

  return NextResponse.json({
    day,
    today,
    isToday,
    counts: {
      applied: rows.filter((r) => r.status === 'applied' && r.applied_at && new Date(r.applied_at) >= start && new Date(r.applied_at) < end).length,
      needsUser: by('needs_user'),
      failed: by('failed'),
      skipped: by('skipped'),
      queued,
      used,
    },
    capacityLeft: isToday ? remainingCap(settings.dailyCap, used) : null,
    dailyCap: settings.dailyCap,
    rows,
    // Rows only show "Sponsorship not stated" to people who need sponsorship.
    needsSponsorship: settings.answers.sponsorship === 'yes',
    router,
    enabled: settings.enabled,
    hasConsent: !!settings.consentAt,
    onboarded: !!settings.onboardedAt,
    dryRun: serverDryRun(),
    running,
  })
}
