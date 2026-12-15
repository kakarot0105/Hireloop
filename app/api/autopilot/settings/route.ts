import { NextRequest, NextResponse } from 'next/server'
import { getPool } from '@/lib/db'
import { loadSettings, serverDryRun, sessionUser } from '@/lib/autopilot-api'
import { parseSettingsInput, planConsent } from '@/lib/autopilot-validate'
import { QUEUE_STALE_DAYS } from '@/lib/autopilot'

export const dynamic = 'force-dynamic'

async function view(userId: string, user: { name: string; email: string }) {
  const [settings, profile] = await Promise.all([
    loadSettings(userId),
    getPool().query(
      'SELECT target_role, preferred_locations, length(coalesce(resume_text, \'\'))::int AS resume_length FROM profiles WHERE user_id = $1',
      [userId],
    ),
  ])
  const p = profile.rows[0]
  return {
    settings,
    profile: {
      targetRole: p?.target_role || '',
      locations: p?.preferred_locations || '',
      hasResume: Number(p?.resume_length || 0) > 0,
    },
    account: { name: user.name, email: user.email },
    dryRun: serverDryRun(),
  }
}

export async function GET() {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json(await view(user.id, user))
}

export async function PUT(req: NextRequest) {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Send JSON.' }, { status: 400 })
  }
  const parsed = parseSettingsInput(body)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const input = parsed.value

  const pool = getPool()
  const { rows } = await pool.query(
    'SELECT consent_at, min_ats, answers = $2::jsonb AS same_answers FROM autopilot_settings WHERE user_id = $1',
    [user.id, JSON.stringify(input.answers ?? {})],
  )
  const plan = planConsent(input, !!rows[0]?.consent_at)
  if (!plan.ok) return NextResponse.json({ error: plan.error }, { status: 400 })

  // Column = parameter pairs for autopilot_settings; fixed names only.
  const cols: string[] = []
  const vals: unknown[] = []
  const add = (col: string, v: unknown) => {
    cols.push(col)
    vals.push(v)
  }
  if (input.dailyCap !== undefined) add('daily_cap', input.dailyCap)
  if (input.minAts !== undefined) add('min_ats', input.minAts)
  if (input.minMatch !== undefined) add('min_match', input.minMatch)
  if (input.blocklist !== undefined) add('blocklist', JSON.stringify(input.blocklist))
  if (input.answers !== undefined) add('answers', JSON.stringify(input.answers))
  if (input.remoteOk !== undefined) add('remote_ok', input.remoteOk)
  if (input.excludeSeniority !== undefined) add('exclude_seniority', JSON.stringify(input.excludeSeniority))
  if (input.skipNoSponsorship !== undefined) add('skip_no_sponsorship', input.skipNoSponsorship)
  if (input.contractFilter !== undefined) add('contract_filter', input.contractFilter)
  if (input.preferCapExempt !== undefined) add('prefer_cap_exempt', input.preferCapExempt)
  if (plan.enabled !== undefined) add('enabled', plan.enabled)

  const insertCols = ['user_id', ...cols]
  const params = [user.id, ...vals]
  const placeholders = insertCols.map((c, i) =>
    ['blocklist', 'answers', 'exclude_seniority'].includes(c) ? `$${i + 1}::jsonb` : `$${i + 1}`,
  )
  const sets = cols.map((c) => `${c} = EXCLUDED.${c}`)
  // consent_at and onboarded_at use now() on the database side.
  if (plan.consent === 'set') {
    insertCols.push('consent_at')
    placeholders.push('now()')
    sets.push('consent_at = COALESCE(autopilot_settings.consent_at, now())')
  } else if (plan.consent === 'clear') {
    sets.push('consent_at = NULL')
  }
  if (input.onboarded === true) {
    insertCols.push('onboarded_at')
    placeholders.push('now()')
    sets.push('onboarded_at = COALESCE(autopilot_settings.onboarded_at, now())')
  }
  sets.push('updated_at = now()')

  await pool.query(
    `INSERT INTO autopilot_settings (${insertCols.join(', ')}) VALUES (${placeholders.join(', ')})
     ON CONFLICT (user_id) DO UPDATE SET ${sets.join(', ')}`,
    params,
  )

  // Bring back jobs that stopped only because of these settings. None was submitted.
  const old = rows[0]
  if (old && input.minAts !== undefined && input.minAts < Number(old.min_ats)) {
    await pool.query(
      `UPDATE auto_applications SET status = 'queued', reason = NULL, updated_at = now()
        WHERE user_id = $1 AND status = 'skipped' AND reason LIKE 'Best possible ATS score %'
          AND created_at > now() - make_interval(days => $3::int)
          AND substring(reason from 'Best possible ATS score ([0-9]+)')::int >= $2`,
      [user.id, input.minAts, QUEUE_STALE_DAYS],
    )
  }
  if (old && input.answers !== undefined && !old.same_answers) {
    await pool.query(
      `UPDATE auto_applications
          SET status = CASE WHEN resume_md IS NOT NULL AND pdf_path IS NOT NULL THEN 'tailored' ELSE 'queued' END,
              reason = NULL, updated_at = now()
        WHERE user_id = $1 AND status = 'needs_user' AND reason LIKE 'Needs your answer:%'
          AND NOT dry_run AND applied_at IS NULL
          AND created_at > now() - make_interval(days => $2::int)`,
      [user.id, QUEUE_STALE_DAYS],
    )
  }

  if (input.targetRole !== undefined || input.locations !== undefined) {
    await pool.query(
      `INSERT INTO profiles (user_id, target_role, preferred_locations) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET
         target_role = CASE WHEN $4::boolean THEN EXCLUDED.target_role ELSE profiles.target_role END,
         preferred_locations = CASE WHEN $5::boolean THEN EXCLUDED.preferred_locations ELSE profiles.preferred_locations END,
         updated_at = now()`,
      [user.id, input.targetRole ?? null, input.locations ?? null, input.targetRole !== undefined, input.locations !== undefined],
    )
  }

  return NextResponse.json(await view(user.id, user))
}
