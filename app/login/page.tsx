'use client'
import { authClient } from '@/lib/auth-client'
import { encodeNext, safeNextPath } from '@/lib/safe-next'
import { Label } from '@/components/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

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
    try {
      const result = await authClient.signIn.social({ provider, callbackURL, newUserCallbackURL: '/onboarding' })
      if (result?.error) {
        console.error('OAuth error:', result.error)
        setError(result.error.message || 'OAuth sign-in failed')
        setLoading(false)
      }
    } catch (err) {
      console.error('OAuth failed:', err)
      window.location.href = `/api/auth/sign-in/social?provider=${provider}&callbackURL=${encodeURIComponent(callbackURL)}&newUserCallbackURL=%2Fonboarding`
    }
  }

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      if (isLogin) {
        const res = await authClient.signIn.email({ email, password })
        if (res.error) {
          setError(res.error.message || 'Sign in failed')
          setLoading(false)
          return
        }
        window.location.assign(continueUrl(next))
      } else {
        const res = await authClient.signUp.email({ email, password, name, callbackURL: '/onboarding' })
        if (res.error) {
          setError(res.error.message || 'Sign up failed')
          setLoading(false)
          return
        }
        window.location.assign('/onboarding')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0f0f1a] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-white mb-1">Hireloop</h1>
          <p className="text-gray-400">{isLogin ? 'Sign in to your account' : 'Create your account'}</p>
        </div>

        <button onClick={() => handleOAuth('github')} disabled={loading}
          className="w-full py-3 rounded-xl bg-gray-800 text-white font-medium hover:bg-gray-700 transition border border-gray-700 flex items-center justify-center gap-2">
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>
          Continue with GitHub
        </button>
        <button onClick={() => handleOAuth('google')} disabled={loading}
          className="w-full py-3 rounded-xl bg-gray-800 text-white font-medium hover:bg-gray-700 transition border border-gray-700 flex items-center justify-center gap-2">
          <svg className="w-5 h-5" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
          Continue with Google
        </button>

        <div className="flex items-center gap-3">
          <div className="flex-1 border-t border-gray-700"/>
          <span className="text-ctp-subtext0 text-sm">or</span>
          <div className="flex-1 border-t border-gray-700"/>
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-3">
          {!isLogin && (
            <div>
              <Label htmlFor="login-name">Full name</Label>
              <input id="login-name" type="text" autoComplete="name" value={name} onChange={e=>setName(e.target.value)} required
                className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500"/>
            </div>
          )}
          <div>
            <Label htmlFor="login-email">Email</Label>
            <input id="login-email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required
              className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500"/>
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <Label htmlFor="login-password">Password</Label>
              {isLogin && (
                <Link href="/forgot-password" className="text-sm text-purple-400 hover:underline">
                  Forgot password?
                </Link>
              )}
            </div>
            <input id="login-password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'}
              value={password} onChange={e=>setPassword(e.target.value)} required minLength={isLogin ? undefined : 8}
              className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500"/>
          </div>
          {error && <p role="alert" className="text-red-400 text-sm text-center">{error}</p>}
          <button type="submit" disabled={loading}
            className="w-full py-3 rounded-xl bg-purple-600 text-white font-semibold hover:bg-purple-700 transition">
            {loading ? 'Please wait...' : isLogin ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <p className="text-center text-ctp-subtext0 text-sm">
          {isLogin ? "Don't have an account? " : "Already have an account? "}
          <button type="button" onClick={() => { setIsLogin(!isLogin); setError('') }} className="text-purple-400 hover:underline">
            {isLogin ? 'Sign up' : 'Sign in'}
          </button>
        </p>
        {!isLogin && (
          <p className="text-center text-ctp-subtext0 text-sm">
            See what Hireloop keeps about you in the{' '}
            <Link href="/privacy" className="text-purple-400 hover:underline">privacy page</Link>.
          </p>
        )}
      </div>
    </div>
  )
}
