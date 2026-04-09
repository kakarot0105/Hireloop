import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.DATABASE_URL })

export async function GET(req: NextRequest) {
  const userId = req.headers.get('x-user-id') || 'anonymous'
  const { rows } = await pool.query('SELECT resume_text FROM profiles WHERE user_id = $1', [userId])
  return NextResponse.json({ resume: rows[0]?.resume_text || '' })
}

export async function POST(req: NextRequest) {
  const { resumeText, userId } = await req.json()
  await pool.query(
    'INSERT INTO profiles (user_id, resume_text) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET resume_text = $2, updated_at = NOW()',
    [userId, resumeText]
  )
  return NextResponse.json({ success: true })
}
