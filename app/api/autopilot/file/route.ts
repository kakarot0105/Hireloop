import fs from 'node:fs'
import path from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { getPool } from '@/lib/db'
import { getCareerOpsPath } from '@/lib/career-ops'
import { sessionUser } from '@/lib/autopilot-api'
import { UUID_RE, resolveInside } from '@/lib/autopilot-validate'

export const dynamic = 'force-dynamic'

const KINDS = {
  pdf: { column: 'pdf_path', ext: '.pdf', type: 'application/pdf' },
  screenshot: { column: 'screenshot_path', ext: '.png', type: 'image/png' },
} as const

function notFound() {
  return NextResponse.json({ error: 'Not found' }, { status: 404 })
}

// GET ?id=<uuid>&kind=pdf|screenshot. The path always comes from the row,
// never from the query, and must sit inside the user's own output folder.
export async function GET(req: NextRequest) {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const id = req.nextUrl.searchParams.get('id') ?? ''
  const kindName = req.nextUrl.searchParams.get('kind') ?? ''
  if (!UUID_RE.test(id) || !(kindName === 'pdf' || kindName === 'screenshot')) return notFound()
  const kind = KINDS[kindName]
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(user.id)) return notFound()

  const { rows } = await getPool().query(
    `SELECT ${kind.column} AS file_path FROM auto_applications WHERE id = $1::uuid AND user_id = $2`,
    [id, user.id],
  )
  const stored = rows[0]?.file_path
  if (typeof stored !== 'string' || !stored) return notFound()

  const baseDir = path.join(getCareerOpsPath(), 'output', 'autopilot', user.id)
  const lexical = resolveInside(baseDir, stored)
  if (!lexical || path.extname(lexical).toLowerCase() !== kind.ext) return notFound()

  // Same check on the real paths, so a symlink cannot point outside the folder.
  let real: string
  let realBase: string
  try {
    real = await fs.promises.realpath(lexical)
    realBase = await fs.promises.realpath(baseDir)
  } catch {
    return notFound()
  }
  if (!resolveInside(realBase, real) || path.extname(real).toLowerCase() !== kind.ext) return notFound()

  let body: Buffer
  try {
    const st = await fs.promises.stat(real)
    if (!st.isFile()) return notFound()
    body = await fs.promises.readFile(real)
  } catch {
    return notFound()
  }

  const filename = kindName === 'pdf' ? `resume-${id}.pdf` : `screenshot-${id}.png`
  return new NextResponse(new Uint8Array(body), {
    status: 200,
    headers: {
      'Content-Type': kind.type,
      'Content-Length': String(body.length),
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
