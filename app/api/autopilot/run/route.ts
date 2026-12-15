import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { createHash, timingSafeEqual } from 'crypto'
import { auth } from '@/lib/auth'
import { runForUser, runTick } from '@/lib/autopilot-server'

export const dynamic = 'force-dynamic'

function secretMatches(given: string | null, expected: string): boolean {
  if (given === null) return false
  // Hash both so the compare is constant-time whatever the lengths.
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}

// Cron: runs one tick over every enabled user.
export async function GET(req: NextRequest) {
  const expected = process.env.CRON_SECRET
  if (!expected) {
    return NextResponse.json({ error: 'CRON_SECRET is not set on the server; the Run Hireloop cron is disabled.' }, { status: 503 })
  }
  if (!secretMatches(req.headers.get('x-cron-secret'), expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    return NextResponse.json(await runTick())
  } catch (e) {
    console.error('autopilot tick failed:', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Run Hireloop tick failed' }, { status: 500 })
  }
}

// Signed-in user: runs Autopilot for that user now.
export async function POST() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json(await runForUser(session.user.id))
  } catch (e) {
    console.error('autopilot run failed:', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Run Hireloop failed' }, { status: 500 })
  }
}
