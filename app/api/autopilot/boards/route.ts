import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getPool } from '@/lib/db'
import { ATS_LIST, fetchBoard, isValidToken, type Ats } from '@/lib/job-sources'

const MAX_OWN_BOARDS = 50
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface BoardRow {
  id: string
  ats: Ats
  token: string
  company: string
  shared: boolean
}

async function requireUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() })
  return session?.user?.id ?? null
}

// The shared starter list plus the caller's own boards.
export async function GET() {
  const userId = await requireUserId()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const { rows } = await getPool().query<BoardRow>(
    `SELECT id, ats, token, company, (user_id IS NULL) AS shared
       FROM company_boards
      WHERE user_id IS NULL OR user_id = $1
      ORDER BY (user_id IS NULL), company, ats, token`,
    [userId]
  )
  return NextResponse.json({ boards: rows })
}

// Add one of the caller's own boards: { ats, token, company? }.
// The board is fetched once first and must return at least one job.
export async function POST(req: NextRequest) {
  const userId = await requireUserId()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Send JSON: { ats, token, company? }' }, { status: 400 })
  }
  const input = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  const ats = typeof input.ats === 'string' ? input.ats.trim().toLowerCase() : ''
  const token = typeof input.token === 'string' ? input.token.trim() : ''
  const givenCompany = typeof input.company === 'string' ? input.company.replace(/\s+/g, ' ').trim().slice(0, 120) : ''

  if (!ATS_LIST.includes(ats as Ats)) {
    return NextResponse.json({ error: `ats must be one of: ${ATS_LIST.join(', ')}` }, { status: 400 })
  }
  if (!isValidToken(token)) {
    return NextResponse.json(
      { error: 'token must be the board name from the careers URL: letters, digits, "-" or "_", up to 64 characters' },
      { status: 400 }
    )
  }

  const pool = getPool()
  const { rows: countRows } = await pool.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM company_boards WHERE user_id = $1',
    [userId]
  )
  if ((countRows[0]?.n ?? 0) >= MAX_OWN_BOARDS) {
    return NextResponse.json({ error: `You can add up to ${MAX_OWN_BOARDS} boards. Remove one first.` }, { status: 400 })
  }

  const board = { ats: ats as Ats, token, company: givenCompany || undefined }
  let jobCount = 0
  let feedCompany = ''
  try {
    const jobs = await fetchBoard(board)
    jobCount = jobs.length
    feedCompany = jobs[0]?.company ?? ''
  } catch {
    return NextResponse.json(
      { error: `Could not read the ${ats} board "${token}". Check the board name and try again.` },
      { status: 400 }
    )
  }
  if (jobCount === 0) {
    return NextResponse.json({ error: `The ${ats} board "${token}" has no open jobs right now.` }, { status: 400 })
  }

  const company = givenCompany || feedCompany || token
  const inserted = await pool.query<BoardRow>(
    `INSERT INTO company_boards (user_id, ats, token, company)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING
     RETURNING id, ats, token, company, false AS shared`,
    [userId, ats, token, company]
  )
  let row = inserted.rows[0]
  if (!row) {
    // Already on the caller's list.
    const existing = await pool.query<BoardRow>(
      `SELECT id, ats, token, company, false AS shared
         FROM company_boards
        WHERE user_id = $1 AND ats = $2 AND token = $3`,
      [userId, ats, token]
    )
    row = existing.rows[0]
  }
  return NextResponse.json({ board: row, jobCount })
}

// Remove one of the caller's own boards: DELETE ?id=<uuid>. Shared boards
// cannot be removed here.
export async function DELETE(req: NextRequest) {
  const userId = await requireUserId()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const id = req.nextUrl.searchParams.get('id') ?? ''
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'Board not found' }, { status: 404 })
  }
  const { rowCount } = await getPool().query(
    'DELETE FROM company_boards WHERE id = $1 AND user_id = $2',
    [id, userId]
  )
  if (!rowCount) {
    return NextResponse.json({ error: 'Board not found' }, { status: 404 })
  }
  return NextResponse.json({ success: true })
}
