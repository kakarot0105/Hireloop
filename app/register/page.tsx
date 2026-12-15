'use client'
import { authClient } from '@/lib/auth-client'
import { Label } from '@/components/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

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
      if (result?.error) {
        console.error('OAuth error:', result.error)
        setError(result.error.message || 'OAuth sign-in failed')
        setLoading(false)
      }
    } catch (err) {
      console.error('OAuth failed:', err)
      window.location.href = `/api/auth/sign-in/social?provider=${provider}&callbackURL=%2Fauth%2Fcontinue&newUserCallbackURL=%2Fonboarding`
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
      if (res.error) {
        setError(res.error.message || 'Registration failed')
        setLoading(false)
        return
      }
      // Prefer client navigation so we don't sit on "Creating account..." if redirect is slow
      router.push('/onboarding')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0f0f1a] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-white">Create your Hireloop account</h1>
          <p className="text-gray-400 mt-2">Then tell it the jobs you want. It finds them, tailors your resume and applies.</p>
        </div>
        <div className="space-y-3">
          <button onClick={() => handleOAuth('github')} disabled={loading}
            className="w-full py-3 rounded-lg bg-gray-800 text-white font-medium hover:bg-gray-700 transition flex items-center justify-center gap-2">
            Sign up with GitHub
          </button>
          <button onClick={() => handleOAuth('google')} disabled={loading}
            className="w-full py-3 rounded-lg bg-purple-600 text-white font-medium hover:bg-purple-700 transition flex items-center justify-center gap-2">
            Sign up with Google
          </button>
        </div>
        <div className="relative flex items-center">
          <div className="flex-grow border-t border-gray-700"></div>
          <span className="px-4 text-ctp-subtext0 text-sm">or email</span>
          <div className="flex-grow border-t border-gray-700"></div>
        </div>
        <form onSubmit={handleRegister} className="space-y-3">
          <div>
            <Label htmlFor="register-name">Full name</Label>
            <input id="register-name" type="text" autoComplete="name" value={name} onChange={e => setName(e.target.value)} required
              className="w-full px-4 py-3 rounded-lg bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
          </div>
          <div>
            <Label htmlFor="register-email">Email</Label>
            <input id="register-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required
              className="w-full px-4 py-3 rounded-lg bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
          </div>
          <div>
            <Label htmlFor="register-password">Password (at least 8 characters)</Label>
            <input id="register-password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8}
              className="w-full px-4 py-3 rounded-lg bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
          </div>
          {error && <p role="alert" className="text-red-400 text-sm">{error}</p>}
          <button type="submit" disabled={loading}
            className="w-full py-3 rounded-lg bg-purple-600 text-white font-medium hover:bg-purple-700 transition disabled:opacity-50">
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>
        <p className="text-center text-ctp-subtext0 text-sm">
          Already have an account? <Link href="/login" className="text-purple-400 hover:underline">Sign in</Link>
        </p>
        <p className="text-center text-ctp-subtext0 text-sm">
          See what Hireloop keeps about you and how to delete it in the{' '}
          <Link href="/privacy" className="text-purple-400 hover:underline">privacy page</Link>.
        </p>
      </div>
    </div>
  )
}
