'use client'
import { authClient } from '@/lib/auth-client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

export default function RegisterPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleOAuth = async (provider: 'github' | 'google') => {
    setLoading(true)
    setError('')
    try {
      const result = await authClient.signIn.social({ provider, callbackURL: '/dashboard' })
      if (result?.error) {
        console.error('OAuth error:', result.error)
        setError(result.error.message || 'OAuth sign-in failed')
        setLoading(false)
      }
    } catch (err) {
      console.error('OAuth failed:', err)
      window.location.href = `/api/auth/sign-in/social?provider=${provider}&callbackURL=/dashboard`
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
          <h1 className="text-3xl font-bold text-white">Create Account</h1>
          <p className="text-gray-400 mt-2">Join Hireloop to track your job hunt</p>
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
          <span className="px-4 text-gray-500 text-sm">or email</span>
          <div className="flex-grow border-t border-gray-700"></div>
        </div>
        <form onSubmit={handleRegister} className="space-y-3">
          <input type="text" placeholder="Full Name" value={name} onChange={e => setName(e.target.value)} required
            className="w-full px-4 py-3 rounded-lg bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
          <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required
            className="w-full px-4 py-3 rounded-lg bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
          <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8}
            className="w-full px-4 py-3 rounded-lg bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button type="submit" disabled={loading}
            className="w-full py-3 rounded-lg bg-purple-600 text-white font-medium hover:bg-purple-700 transition disabled:opacity-50">
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>
        <p className="text-center text-gray-500 text-sm">
          Already have an account? <a href="/login" className="text-purple-400 hover:underline">Sign in</a>
        </p>
      </div>
    </div>
  )
}
