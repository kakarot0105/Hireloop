'use client'
import { authClient } from '@/lib/auth-client'
import { PASSWORD_RESET_UNAVAILABLE, isUnavailableAuthResponse } from '@/lib/auth-error'
import { AUTH_LINK, AuthResult, AuthShell, FieldError } from '@/components/auth-shell'
import { Button, Input, Label } from '@/components/ui'
import Link from 'next/link'
import { useState } from 'react'

const FIELD = '!min-h-[48px] !text-base'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      // The answer is the same whether or not the email has an account, so
      // any reply other than "too many tries" ends in the same message.
      const res = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: '/reset-password' })
      if (res.error?.status === 429) setError('Too many tries. Wait a minute and try again.')
      else if (isUnavailableAuthResponse(res)) setError(PASSWORD_RESET_UNAVAILABLE)
      else setSent(true)
    } catch {
      setError('Could not send the request. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      eyebrow="Password reset"
      title="Reset your password"
      subtitle="Enter the email you signed up with. We will send you a link to choose a new password."
    >
      {sent ? (
        <AuthResult tone="success" role="status">
          <p>If an account exists for that email, we sent a link to reset the password. It works for one hour.</p>
          <p className="mt-2 text-sm text-ctp-subtext0">No email after a few minutes? Check your spam folder, or try again.</p>
        </AuthResult>
      ) : (
        <form onSubmit={handleSubmit} className="animate-enter enter-delay-1 space-y-5">
          <div>
            <Label htmlFor="forgot-email">Email</Label>
            <Input id="forgot-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required
              aria-describedby={error ? 'forgot-error' : undefined}
              className={FIELD} />
            {error && <FieldError id="forgot-error">{error}</FieldError>}
          </div>
          <Button type="submit" size="lg" disabled={loading} className="w-full">
            {loading && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-ctp-crust/30 border-t-ctp-crust" />}
            {loading ? 'Sending...' : 'Send reset link'}
          </Button>
        </form>
      )}

      <p className="animate-enter enter-delay-2 mt-8 border-t border-ctp-surface1 pt-6 text-sm text-ctp-subtext0">
        Remembered it? <Link href="/login" className={AUTH_LINK}>Sign in</Link>
      </p>
    </AuthShell>
  )
}
