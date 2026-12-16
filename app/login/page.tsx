'use client'
import { authClient } from '@/lib/auth-client'
import {
  SIGN_IN_UNAVAILABLE,
  SIGN_UP_UNAVAILABLE,
  getAuthResponseError,
  getAuthThrownError,
  getOAuthResponseError,
} from '@/lib/auth-error'
import { encodeNext, safeNextPath } from '@/lib/safe-next'
import { AUTH_LINK, AuthDivider, AuthShell, FieldError, OAuthButtons } from '@/components/auth-shell'
import { Button, Input, Label } from '@/components/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

const FIELD = '!min-h-[48px] !text-base'

// Sign-in lands on /auth/continue, which picks ?next, /onboarding or /dashboard.
function continueUrl(next: string | null): string {
  return next ? `/auth/continue?next=${encodeNext(next)}` : '/auth/continue'
}

export default function LoginPage() {
  const router = useRouter()
  const { data: session, isPending } = authClient.useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLogin, setIsLogin] = useState(true)
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [next, setNext] = useState<string | null>(null)

  useEffect(() => {
    setNext(safeNextPath(new URLSearchParams(window.location.search).get('next')))
  }, [])

  // Already signed in: nothing to do here. Skipped while a sign-in we started is finishing.
  useEffect(() => {
    if (!isPending && session?.user && !loading) router.replace(next || '/dashboard')
  }, [isPending, session, loading, next, router])

  const handleOAuth = async (provider: 'github' | 'google') => {
    setLoading(true)
    setError('')
    const callbackURL = continueUrl(next)
    const unavailableMessage = isLogin ? SIGN_IN_UNAVAILABLE : SIGN_UP_UNAVAILABLE
    try {
      const result = await authClient.signIn.social({ provider, callbackURL, newUserCallbackURL: '/onboarding' })
      const errMsg = getOAuthResponseError(result, 'OAuth sign-in failed', unavailableMessage)
      if (errMsg) {
        if (result?.error) console.error('OAuth error:', result.error)
        setError(errMsg)
        setLoading(false)
      }
    } catch (err) {
      console.error('OAuth failed:', err)
      setError(getAuthThrownError(err, unavailableMessage))
      setLoading(false)
    }
  }

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    const unavailableMessage = isLogin ? SIGN_IN_UNAVAILABLE : SIGN_UP_UNAVAILABLE
    try {
      if (isLogin) {
        const res = await authClient.signIn.email({ email, password })
        const errMsg = getAuthResponseError(res, 'Sign in failed', unavailableMessage)
        if (errMsg) {
          setError(errMsg)
          setLoading(false)
          return
        }
        window.location.assign(continueUrl(next))
      } else {
        const res = await authClient.signUp.email({ email, password, name, callbackURL: '/onboarding' })
        const errMsg = getAuthResponseError(res, 'Sign up failed', unavailableMessage)
        if (errMsg) {
          setError(errMsg)
          setLoading(false)
          return
        }
        window.location.assign('/onboarding')
      }
    } catch (err) {
      setError(getAuthThrownError(err, unavailableMessage))
      setLoading(false)
    }
  }

  return (
    <AuthShell
      eyebrow={isLogin ? 'Sign in' : 'Sign up'}
      title={isLogin ? 'Sign in to your account' : 'Create your account'}
    >
      <div className="animate-enter enter-delay-1">
        <OAuthButtons
          githubLabel="Continue with GitHub"
          googleLabel="Continue with Google"
          disabled={loading}
          onSelect={handleOAuth}
        />
      </div>

      <div className="animate-enter enter-delay-2 my-6">
        <AuthDivider>or</AuthDivider>
      </div>

      <form onSubmit={handleEmailAuth} className="animate-enter enter-delay-3 space-y-5">
        {!isLogin && (
          <div>
            <Label htmlFor="login-name">Full name</Label>
            <Input id="login-name" type="text" autoComplete="name" value={name} onChange={e=>setName(e.target.value)} required
              className={FIELD}/>
          </div>
        )}
        <div>
          <Label htmlFor="login-email">Email</Label>
          <Input id="login-email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required
            className={FIELD}/>
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor="login-password">Password</Label>
            {isLogin && (
              <Link href="/forgot-password" className={`${AUTH_LINK} text-sm`}>
                Forgot password?
              </Link>
            )}
          </div>
          <Input id="login-password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'}
            value={password} onChange={e=>setPassword(e.target.value)} required minLength={isLogin ? undefined : 8}
            aria-describedby={error ? 'login-error' : undefined}
            className={FIELD}/>
          {error && <FieldError id="login-error">{error}</FieldError>}
        </div>
        <Button type="submit" size="lg" disabled={loading} className="w-full">
          {loading && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-ctp-crust/30 border-t-ctp-crust" />}
          {loading ? 'Please wait...' : isLogin ? 'Sign In' : 'Create Account'}
        </Button>
      </form>

      <div className="animate-enter enter-delay-4 mt-8 space-y-3 border-t border-ctp-surface1 pt-6 text-sm text-ctp-subtext0">
        <p>
          {isLogin ? "Don't have an account? " : "Already have an account? "}
          <button type="button" onClick={() => { setIsLogin(!isLogin); setError('') }} className={AUTH_LINK}>
            {isLogin ? 'Sign up' : 'Sign in'}
          </button>
        </p>
        {!isLogin && (
          <p>
            See what Hireloop keeps about you in the{' '}
            <Link href="/privacy" className={AUTH_LINK}>privacy page</Link>.
          </p>
        )}
      </div>
    </AuthShell>
  )
}
