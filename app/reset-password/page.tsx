'use client'
import { authClient } from '@/lib/auth-client'
import { PASSWORD_RESET_UNAVAILABLE, getAuthResponseError } from '@/lib/auth-error'
import { AUTH_LINK, AuthResult, AuthShell, FieldError } from '@/components/auth-shell'
import { Button, Input, Label, Skeleton } from '@/components/ui'
import Link from 'next/link'
import { useEffect, useState } from 'react'

const MIN_LENGTH = 8
const FIELD = '!min-h-[48px] !text-base'

export default function ResetPasswordPage() {
  // undefined while reading the URL, null when the link has no usable token.
  const [token, setToken] = useState<string | null | undefined>(undefined)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // Better Auth sends the email link through /api/auth/reset-password/<token>,
    // which comes back here with ?token=... or ?error=INVALID_TOKEN.
    const q = new URLSearchParams(window.location.search)
    setToken(q.get('error') ? null : q.get('token') || null)
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (password.length < MIN_LENGTH) return setError(`Use at least ${MIN_LENGTH} characters.`)
    if (password !== confirm) return setError('The two passwords are not the same.')
    if (!token) return
    setLoading(true)
    try {
      const res = await authClient.resetPassword({ newPassword: password, token })
      if (res.error?.code === 'INVALID_TOKEN') {
        setToken(null)
        return
      }
      const errMsg = getAuthResponseError(res, 'Could not change the password. Try again.', PASSWORD_RESET_UNAVAILABLE)
      if (errMsg) {
        setError(errMsg)
        return
      }
      setDone(true)
    } catch {
      setError('Could not change the password. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  // Which field the message belongs under (the two checks above are about one field each).
  const confirmError = error === 'The two passwords are not the same.'

  return (
    <AuthShell eyebrow="Password reset" title="Choose a new password">
      {token === undefined ? (
        <div role="status" aria-label="Loading" className="space-y-5">
          <Skeleton className="h-[76px]" />
          <Skeleton className="h-[76px]" />
          <Skeleton className="h-12" />
        </div>
      ) : done ? (
        <AuthResult tone="success" role="status">
          <p>Your password is changed. You are signed out on every device.</p>
          <p className="mt-3">
            <Link href="/login" className={AUTH_LINK}>Sign in with your new password</Link>
          </p>
        </AuthResult>
      ) : token === null ? (
        <AuthResult tone="warn" role="alert">
          <p>This link is not valid any more. Links work once, for one hour.</p>
          <p className="mt-3">
            <Link href="/forgot-password" className={AUTH_LINK}>Ask for a new link</Link>
          </p>
        </AuthResult>
      ) : (
        <form onSubmit={handleSubmit} className="animate-enter enter-delay-1 space-y-5">
          <div>
            <Label htmlFor="reset-password">New password (at least {MIN_LENGTH} characters)</Label>
            <Input id="reset-password" type="password" autoComplete="new-password" value={password}
              onChange={(e) => setPassword(e.target.value)} required minLength={MIN_LENGTH}
              aria-invalid={error && !confirmError ? true : undefined}
              aria-describedby={error && !confirmError ? 'reset-error' : undefined}
              className={FIELD} />
            {error && !confirmError && <FieldError id="reset-error">{error}</FieldError>}
          </div>
          <div>
            <Label htmlFor="reset-confirm">New password again</Label>
            <Input id="reset-confirm" type="password" autoComplete="new-password" value={confirm}
              onChange={(e) => setConfirm(e.target.value)} required minLength={MIN_LENGTH}
              aria-invalid={confirmError ? true : undefined}
              aria-describedby={confirmError ? 'reset-error' : undefined}
              className={FIELD} />
            {confirmError && <FieldError id="reset-error">{error}</FieldError>}
          </div>
          <Button type="submit" size="lg" disabled={loading} className="w-full">
            {loading && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-ctp-crust/30 border-t-ctp-crust" />}
            {loading ? 'Saving...' : 'Save new password'}
          </Button>
        </form>
      )}
    </AuthShell>
  )
}
