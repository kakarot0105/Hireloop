import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getPool } from '@/lib/db'

// GET /api/career-ops/job?url=... — fetch tailored resume + cover letter for a job by URL
export async function GET(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const url = req.nextUrl.searchParams.get('url')
  if (!url) return NextResponse.json({ error: 'url is required' }, { status: 400 })

  const pool = getPool()

  // Fetch job from scraped_jobs
  const { rows: jobRows } = await pool.query(
    `SELECT id, title, company, location, url, description, tailored_resume, cover_letter, status, job_type, salary
     FROM scraped_jobs WHERE user_id = $1 AND url = $2 LIMIT 1`,
    [session.user.id, url]
  )

  if (!jobRows[0]) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  // Fetch user profile for form filling context
  const { rows: profileRows } = await pool.query(
    `SELECT resume_text, target_role, preferred_locations, experience_level, desired_salary, skills
     FROM profiles WHERE user_id = $1 LIMIT 1`,
    [session.user.id]
  )

  return NextResponse.json({
    job: jobRows[0],
    profile: profileRows[0] || null,
  })
}
