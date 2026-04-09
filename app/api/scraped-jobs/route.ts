import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getPool } from '@/lib/db'

export async function GET() {
  const session = await auth.api.getSession({ headers: headers() })
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const pool = getPool()
  const { rows } = await pool.query(
    `SELECT
       sj.*,
       ta.tailored_resume,
       ta.cover_letter,
       ta.status AS tailor_status,
       CASE WHEN ta.id IS NOT NULL THEN true ELSE false END AS has_tailored
     FROM scraped_jobs sj
     LEFT JOIN tailored_applications ta ON ta.job_id = sj.id
     WHERE sj.user_id = $1
     ORDER BY sj.scraped_at DESC`,
    [session.user.id]
  )

  // Merge tailor_status into status field for display
  const jobs = rows.map((r) => ({
    ...r,
    status: r.tailor_status || null,
  }))

  return NextResponse.json({ jobs })
}
