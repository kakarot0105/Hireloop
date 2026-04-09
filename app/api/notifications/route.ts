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
    'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20',
    [session.user.id]
  )

  const unread = rows.filter((n) => !n.is_read).length

  return NextResponse.json({ notifications: rows, unread })
}
