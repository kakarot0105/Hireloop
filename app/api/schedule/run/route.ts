import { NextRequest, NextResponse } from 'next/server'
import { getPool } from '@/lib/db'
import { Resend } from 'resend'
import { secretMatches } from '@/lib/api-input'

function calcNextRun(frequency: string, hour: number): Date {
  const next = new Date()
  next.setHours(hour, 0, 0, 0)
  const days = frequency === 'weekly' ? 7 : frequency === 'bi-weekly' ? 14 : 1
  next.setDate(next.getDate() + days)
  return next
}

interface ParsedJob {
  title: string
  company: string
  location: string
  url: string
}

async function scrapeLinkedInWithApify(role: string, location: string, apiKey: string): Promise<ParsedJob[]> {
  try {
    const url = `https://api.apify.com/v2/acts/curious_coder~linkedin-jobs-search-scraper/run-sync-get-dataset-items?token=${apiKey}&timeout=60&memory=128&format=json&clean=1`
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queries: [`${role} ${location || 'United States'}`], maxPages: 1 }),
      signal: AbortSignal.timeout(70000),
    })
    if (!res.ok) {
      console.error(`Apify LinkedIn HTTP ${res.status}:`, await res.text().catch(() => ''))
      return []
    }
    const items: any[] = await res.json()
    const jobs: ParsedJob[] = []
    for (const item of items) {
      const title = String(item.title || item.jobTitle || '').trim()
      const jobUrl = String(item.url || item.jobUrl || '').trim()
      if (!title || !jobUrl) continue
      jobs.push({
        title: title.substring(0, 200),
        company: String(item.companyName || item.company || '').substring(0, 100),
        location: String(item.location || location || 'Remote').substring(0, 100),
        url: jobUrl.substring(0, 500),
      })
    }
    console.log(`Apify LinkedIn (schedule): found ${jobs.length} jobs for "${role}"`)
    return jobs
  } catch (e: any) {
    console.error('Apify LinkedIn schedule scrape failed:', e?.message)
    return []
  }
}

export async function GET(req: NextRequest) {
  // An unset or empty CRON_SECRET must not let a request with an empty
  // x-cron-secret header through.
  const expected = process.env.CRON_SECRET
  if (!expected) {
    return NextResponse.json({ error: 'CRON_SECRET is not set on the server; scheduled searches are disabled.' }, { status: 503 })
  }
  if (!secretMatches(req.headers.get('x-cron-secret'), expected)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const pool = getPool()
  const now = new Date()

  const { rows: schedules } = await pool.query(
    `SELECT * FROM job_schedules WHERE is_active = true AND next_run_at <= $1`,
    [now]
  )

  if (schedules.length === 0) {
    return NextResponse.json({ ran: 0 })
  }

  const apifyKey = process.env.APIFY_API_KEY
  const resendKey = process.env.RESEND_API_KEY
  const resend = resendKey && resendKey !== 're_placeholder' ? new Resend(resendKey) : null

  if (!apifyKey) {
    console.error('schedule/run: APIFY_API_KEY not configured, skipping all schedules')
    return NextResponse.json({ ran: 0, total: schedules.length, error: 'APIFY_API_KEY not configured' })
  }

  let ran = 0

  for (const sched of schedules) {
    try {
      const loc = sched.location || ''
      const jobs = (await scrapeLinkedInWithApify(sched.role, loc, apifyKey)).slice(0, 20)

      const newJobIds: string[] = []
      for (const job of jobs) {
        const { rows } = await pool.query(
          `INSERT INTO scraped_jobs (user_id, schedule_id, title, company, location, url)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (user_id, url) DO NOTHING RETURNING id`,
          [sched.user_id, sched.id, job.title, job.company, job.location, job.url]
        )
        if (rows[0]?.id) newJobIds.push(rows[0].id)
      }

      // Create notification
      if (newJobIds.length > 0) {
        await pool.query(
          `INSERT INTO notifications (user_id, message, link) VALUES ($1,$2,$3)`,
          [
            sched.user_id,
            `Your scheduled search "${sched.role}" found ${newJobIds.length} new job(s)`,
            '/applications',
          ]
        )

        // Send email if resend configured
        if (resend) {
          try {
            const { rows: userRows } = await pool.query(
              `SELECT email FROM "user" WHERE id = $1`,
              [sched.user_id]
            )
            const email = userRows[0]?.email
            if (email) {
              await resend.emails.send({
                from: process.env.HIRELOOP_EMAIL_FROM || 'Hireloop <noreply@hireloop.app>',
                to: email,
                subject: `New jobs found for "${sched.role}"`,
                html: `<p>Your scheduled search for <strong>${sched.role}</strong> found <strong>${newJobIds.length} new job(s)</strong>.</p><p><a href="${process.env.BETTER_AUTH_URL || 'http://localhost:3000'}/applications">View them in your dashboard</a></p>`,
              })
            }
          } catch {
            // email failure is non-fatal
          }
        }
      }

      // Tailoring is on-demand only (career-ops panel) — do not auto-tailor here.
      // Unauthenticated POST /api/tailor would 401 anyway.

      // Update schedule
      const nextRun = calcNextRun(sched.frequency, sched.run_hour)
      await pool.query(
        `UPDATE job_schedules SET last_run_at = $1, next_run_at = $2 WHERE id = $3`,
        [now, nextRun, sched.id]
      )

      ran++
    } catch {
      // skip failed schedule
    }
  }

  return NextResponse.json({ ran, total: schedules.length })
}
