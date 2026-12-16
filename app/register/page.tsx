'use client'
import { authClient } from '@/lib/auth-client'
import {
  SIGN_UP_UNAVAILABLE,
  getAuthResponseError,
  getAuthThrownError,
  getOAuthResponseError,
} from '@/lib/auth-error'
import { AUTH_LINK, AuthDivider, AuthShell, FieldError, OAuthButtons } from '@/components/auth-shell'
import { Button, Input, Label } from '@/components/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

const FIELD = '!min-h-[48px] !text-base'

export default function RegisterPage() {
  const router = useRouter()
  const { data: session, isPending } = authClient.useSession()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Already signed in: nothing to do here. Skipped while a sign-up we started is finishing.
  useEffect(() => {
    if (!isPending && session?.user && !loading) router.replace('/dashboard')
  }, [isPending, session, loading, router])

  // New accounts start setup; an existing account signing in here goes through /auth/continue.
  const handleOAuth = async (provider: 'github' | 'google') => {
    setLoading(true)
    setError('')
    try {
      const result = await authClient.signIn.social({ provider, callbackURL: '/auth/continue', newUserCallbackURL: '/onboarding' })
      const errMsg = getOAuthResponseError(result, 'OAuth sign-in failed', SIGN_UP_UNAVAILABLE)
      if (errMsg) {
        if (result?.error) console.error('OAuth error:', result.error)
        setError(errMsg)
        setLoading(false)
      }
    } catch (err) {
      console.error('OAuth failed:', err)
      setError(getAuthThrownError(err, SIGN_UP_UNAVAILABLE))
      setLoading(false)
    }
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await authClient.signUp.email({
        name,
        email,
        password,
        callbackURL: '/onboarding',
      })
      const errMsg = getAuthResponseError(res, 'Registration failed', SIGN_UP_UNAVAILABLE)
      if (errMsg) {
        setError(errMsg)
        setLoading(false)
        return
      }
      // Prefer client navigation so we don't sit on "Creating account..." if redirect is slow
      router.push('/onboarding')
      router.refresh()
    } catch (err) {
      setError(getAuthThrownError(err, SIGN_UP_UNAVAILABLE))
      setLoading(false)
    }
  }

  return (
    <AuthShell
      eyebrow="Sign up"
      title="Create your Hireloop account"
      subtitle="Then tell it the jobs you want. It finds them, tailors your resume and applies."
    >
      <div className="animate-enter enter-delay-1">
        <OAuthButtons
          githubLabel="Sign up with GitHub"
          googleLabel="Sign up with Google"
          disabled={loading}
          onSelect={handleOAuth}
        />
      </div>

      <div className="animate-enter enter-delay-2 my-6">
        <AuthDivider>or email</AuthDivider>
      </div>

      <form onSubmit={handleRegister} className="animate-enter enter-delay-3 space-y-5">
        <div>
          <Label htmlFor="register-name">Full name</Label>
          <Input id="register-name" type="text" autoComplete="name" value={name} onChange={e => setName(e.target.value)} required
            className={FIELD} />
        </div>
        <div>
          <Label htmlFor="register-email">Email</Label>
          <Input id="register-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required
            className={FIELD} />
        </div>
        <div>
          <Label htmlFor="register-password">Password (at least 8 characters)</Label>
          <Input id="register-password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8}
            aria-describedby={error ? 'register-error' : undefined}
            className={FIELD} />
          {error && <FieldError id="register-error">{error}</FieldError>}
        </div>
        <Button type="submit" size="lg" disabled={loading} className="w-full">
          {loading && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-ctp-crust/30 border-t-ctp-crust" />}
          {loading ? 'Creating account...' : 'Create Account'}
        </Button>
      </form>

      <div className="animate-enter enter-delay-4 mt-8 space-y-3 border-t border-ctp-surface1 pt-6 text-sm text-ctp-subtext0">
        <p>
          Already have an account? <Link href="/login" className={AUTH_LINK}>Sign in</Link>
        </p>
        <p>
          See what Hireloop keeps about you and how to delete it in the{' '}
          <Link href="/privacy" className={AUTH_LINK}>privacy page</Link>.
        </p>
      </div>
    </AuthShell>
  )
}
