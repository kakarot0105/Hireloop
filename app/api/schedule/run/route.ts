import { NextRequest, NextResponse } from 'next/server'
import { getPool } from '@/lib/db'
import FirecrawlApp from '@mendable/firecrawl-js'
import { Resend } from 'resend'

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

function parseLinkedinJobs(markdown: string, defaultLoc: string): ParsedJob[] {
  const lines = markdown.split('\n')
  const jobs: ParsedJob[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.includes('linkedin.com/jobs/view/') && line.includes('[')) {
      const titleMatch = line.match(/\[([^\]]+)\]/)
      const urlMatch = line.match(/\(([^)]+linkedin\.com\/jobs\/view\/[^)]+)\)/)
      if (titleMatch && urlMatch) {
        jobs.push({
          title: titleMatch[1],
          company: lines[i + 1]?.replace(/^[-*#>\s]+/, '').trim() || '',
          location: lines[i + 2]?.replace(/^[-*#>\s]+/, '').trim() || defaultLoc,
          url: urlMatch[1],
        })
      }
    }
  }
  return jobs
}

export async function GET(req: NextRequest) {
  const cronSecret = req.headers.get('x-cron-secret')
  if (cronSecret !== 'hireloop_cron_2024') {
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

  const firecrawl = new FirecrawlApp({ apiKey: process.env.FIRECRAWL_API_KEY! })
  const resendKey = process.env.RESEND_API_KEY
  const resend = resendKey && resendKey !== 're_placeholder' ? new Resend(resendKey) : null

  let ran = 0

  for (const sched of schedules) {
    try {
      const loc = sched.location || ''
      const url = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(sched.role)}&location=${encodeURIComponent(loc)}`
      const result = await firecrawl.scrape(url, { formats: ['markdown'] })
      const jobs = parseLinkedinJobs(result.markdown || '', loc).slice(0, 20)

      const newJobIds: string[] = []
      for (const job of jobs) {
        const { rows } = await pool.query(
          `INSERT INTO scraped_jobs (user_id, schedule_id, title, company, location, url)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT DO NOTHING RETURNING id`,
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
                from: 'Hireloop <noreply@hireloop.app>',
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

      // Trigger tailoring
      const baseUrl = process.env.BETTER_AUTH_URL || 'http://localhost:3000'
      for (const jobId of newJobIds) {
        fetch(`${baseUrl}/api/tailor/${jobId}`, { method: 'POST' }).catch(() => {})
      }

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
