import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getPool } from '@/lib/db'

function calcNextRun(frequency: string, hour: number): Date {
  const now = new Date()
  const next = new Date()
  next.setHours(hour, 0, 0, 0)

  if (next <= now) {
    // already passed today — advance by frequency
    if (frequency === 'daily') next.setDate(next.getDate() + 1)
    else if (frequency === 'weekly') next.setDate(next.getDate() + 7)
    else if (frequency === 'bi-weekly') next.setDate(next.getDate() + 14)
    else next.setDate(next.getDate() + 1)
  }

  return next
}

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { role, salaryMin, jobType, location, frequency, runHour } = await req.json()
  if (!role?.trim()) {
    return NextResponse.json({ error: 'Role is required' }, { status: 400 })
  }

  const nextRun = calcNextRun(frequency || 'daily', runHour ?? 8)
  const pool = getPool()

  const { rows } = await pool.query(
    `INSERT INTO job_schedules (user_id, role, salary_min, job_type, location, frequency, run_hour, next_run_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [
      session.user.id,
      role.trim(),
      salaryMin || null,
      jobType || 'any',
      location || null,
      frequency || 'daily',
      runHour ?? 8,
      nextRun,
    ]
  )

  return NextResponse.json({ schedule: rows[0] }, { status: 201 })
}

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const pool = getPool()
  const { rows } = await pool.query(
    'SELECT * FROM job_schedules WHERE user_id = $1 ORDER BY created_at DESC',
    [session.user.id]
  )

  return NextResponse.json({ schedules: rows })
}
