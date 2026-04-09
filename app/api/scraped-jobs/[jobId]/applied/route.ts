import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getPool } from '@/lib/db'

export async function POST(
  _req: NextRequest,
  { params }: { params: { jobId: string } }
) {
  const session = await auth.api.getSession({ headers: headers() })
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const pool = getPool()
  // Update or insert tailored_application status to 'applied'
  await pool.query(
    `INSERT INTO tailored_applications (user_id, job_id, status)
     VALUES ($1, $2, 'applied')
     ON CONFLICT (job_id) DO UPDATE SET status = 'applied', updated_at = NOW()`,
    [session.user.id, params.jobId]
  )

  return NextResponse.json({ success: true })
}
