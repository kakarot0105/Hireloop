import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { getPool } from '@/lib/db'
import { getCareerOpsPath } from '@/lib/career-ops'
import { AccountBusyError, deleteAccount, removeUserFiles } from '@/lib/account-delete'

export const dynamic = 'force-dynamic'

/**
 * DELETE /api/account, body {"confirm": "DELETE"}: deletes the signed-in
 * user's rows, files and account, then clears the session cookies.
 */
export async function DELETE(req: NextRequest) {
  const session = await auth.api.getSession({ headers: req.headers })
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    // handled below
  }
  if ((body as { confirm?: unknown } | null)?.confirm !== 'DELETE') {
    return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 })
  }

  const careerOpsPath = getCareerOpsPath()
  try {
    // Files go inside the transaction: if they cannot be removed, no row is deleted either.
    await deleteAccount(getPool(), userId, { beforeCommit: () => removeUserFiles(careerOpsPath, userId) })
  } catch (err) {
    if (err instanceof AccountBusyError) {
      return NextResponse.json(
        { error: 'Hireloop is applying for you right now. Nothing was removed. Try again in a few minutes.' },
        { status: 409 },
      )
    }
    console.error('account: delete failed', err)
    return NextResponse.json(
      { error: 'Could not delete your account. Try again in a minute.' },
      { status: 500 },
    )
  }
  console.info(`account: deleted user ${userId}`)

  // The session rows are gone; also expire the cookies, with Better Auth's own names and flags.
  const res = NextResponse.json({ ok: true })
  try {
    const out = await auth.api.signOut({ headers: req.headers, returnHeaders: true })
    for (const cookie of out.headers.getSetCookie()) res.headers.append('set-cookie', cookie)
  } catch (err) {
    console.warn('account: could not clear session cookies', err)
  }
  return res
}
