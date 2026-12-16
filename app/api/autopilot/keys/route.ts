import { NextRequest, NextResponse } from 'next/server'
import { getPool } from '@/lib/db'
import { PROVIDERS } from '@/lib/ai-providers'
import { deleteUserKey, getRouterState, isOwnerEmail, listKeyStatus, saveUserKey } from '@/lib/ai-router-db'
import { splitCloudflareKey, validateCustomBaseUrl } from '@/lib/ai-router'
import { sessionUser } from '@/lib/autopilot-api'
import { allowRequest } from '@/lib/autopilot-validate'

export const dynamic = 'force-dynamic'

// Each save makes one test call to a provider, so saves are limited per user.
const SAVE_LIMIT = 10
const SAVE_WINDOW_MS = 10 * 60 * 1000
const saveHits = new Map<string, number[]>()

async function view(user: { id: string; email?: string | null }) {
  const [status, router, opt] = await Promise.all([
    listKeyStatus(user.id),
    getRouterState(user.id),
    getPool().query('SELECT gemini_opt_in FROM autopilot_settings WHERE user_id = $1', [user.id]),
  ])
  // Only the fields below leave the server; the key itself never does.
  return {
    keys: status.map((s) => ({
      provider: s.provider,
      saved: s.hasKey,
      lastOkAt: s.lastOkAt ? new Date(s.lastOkAt).toISOString() : null,
      lastError: s.lastError ? String(s.lastError).slice(0, 300) : null,
    })),
    router,
    geminiOptIn: opt.rows[0]?.gemini_opt_in === true,
    isOwner: isOwnerEmail(user.email),
  }
}

export async function GET() {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json(await view(user))
}

export async function POST(req: NextRequest) {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: Record<string, unknown>
  try {
    const b = await req.json()
    body = b && typeof b === 'object' && !Array.isArray(b) ? b : {}
  } catch {
    return NextResponse.json({ error: 'Send JSON: { provider, key, baseUrl?, model? }' }, { status: 400 })
  }
  const provider = typeof body.provider === 'string' ? body.provider : ''
  const info = PROVIDERS.find((p) => p.id === provider)
  if (!info) return NextResponse.json({ error: 'Unknown provider.' }, { status: 400 })
  if (info.keyless) return NextResponse.json({ error: 'This provider does not use a key.' }, { status: 400 })
  const rawKey = typeof body.key === 'string' ? body.key : ''
  const key = rawKey.trim()
  if (!key) return NextResponse.json({ error: 'Paste a key first.' }, { status: 400 })
  // Format-only checks that never contact a provider — these do NOT count toward the rate limit.
  if (/\s/.test(key)) {
    return NextResponse.json({ error: 'Paste the key without spaces or line breaks.' }, { status: 400 })
  }
  if (info.keyFormat === 'accountId:token' && !splitCloudflareKey(key)) {
    return NextResponse.json({ error: 'Enter the Cloudflare key as accountId:token (account id, a colon, then the token).' }, { status: 400 })
  }
  const baseUrlRaw = typeof body.baseUrl === 'string' ? body.baseUrl : ''
  const modelRaw = typeof body.model === 'string' ? body.model : ''
  if (info.keyFormat === 'custom') {
    const v = validateCustomBaseUrl(baseUrlRaw)
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 })
    if (!modelRaw.trim()) return NextResponse.json({ error: 'Enter a model id.' }, { status: 400 })
  }

  if (info.optIn) {
    const { rows } = await getPool().query('SELECT gemini_opt_in FROM autopilot_settings WHERE user_id = $1', [user.id])
    if (rows[0]?.gemini_opt_in !== true) {
      return NextResponse.json({ error: 'Tick the opt-in box first: Google may use free-tier prompts to improve its products.' }, { status: 400 })
    }
  }
  if (!allowRequest(saveHits, user.id, Date.now(), SAVE_LIMIT, SAVE_WINDOW_MS)) {
    return NextResponse.json({ error: 'Too many key tests. Wait a few minutes and try again.' }, { status: 429 })
  }

  const result = await saveUserKey(user.id, provider, key, {
    baseUrl: baseUrlRaw || undefined,
    model: modelRaw || undefined,
  })
  if (!result.ok) {
    const rawError = result.error || 'The key test failed.'
    const friendlyError = /^HTTP (4\d\d)/.test(rawError)
      ? `The provider rejected this key (${rawError.match(/^HTTP (4\d\d)/)![1]}). Check you copied all of it.`
      : rawError
    return NextResponse.json({ error: friendlyError, ...(await view(user)) }, { status: 400 })
  }
  return NextResponse.json({ ok: true, ...(await view(user)) })
}

export async function DELETE(req: NextRequest) {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const provider = req.nextUrl.searchParams.get('provider') ?? ''
  if (!PROVIDERS.some((p) => p.id === provider)) {
    return NextResponse.json({ error: 'Unknown provider.' }, { status: 400 })
  }
  const removed = await deleteUserKey(user.id, provider)
  return NextResponse.json({ ok: true, removed, ...(await view(user)) })
}

// { geminiOptIn: boolean }
export async function PUT(req: NextRequest) {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Send JSON: { geminiOptIn }' }, { status: 400 })
  }
  const optIn = (body as { geminiOptIn?: unknown } | null)?.geminiOptIn
  if (typeof optIn !== 'boolean') {
    return NextResponse.json({ error: 'geminiOptIn must be true or false.' }, { status: 400 })
  }
  await getPool().query(
    `INSERT INTO autopilot_settings (user_id, gemini_opt_in) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET gemini_opt_in = EXCLUDED.gemini_opt_in, updated_at = now()`,
    [user.id, optIn],
  )
  return NextResponse.json({ ok: true, ...(await view(user)) })
}
