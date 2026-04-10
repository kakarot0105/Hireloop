'use client'
import { authClient } from '@/lib/auth-client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLogin, setIsLogin] = useState(true)
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const signInGitHub = async () => {
    setLoading(true)
    await authClient.signIn.social({ provider: 'github', callbackURL: '/dashboard' })
  }

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    if (isLogin) {
      const res = await authClient.signIn.email({ email, password, callbackURL: '/dashboard' })
      if (res.error) { setError(res.error.message || 'Sign in failed'); setLoading(false) }
    } else {
      const res = await authClient.signUp.email({ email, password, name, callbackURL: '/dashboard' })
      if (res.error) { setError(res.error.message || 'Sign up failed'); setLoading(false) }
    }
  }

  return (
    <div className="min-h-screen bg-[#0f0f1a] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-white mb-1">Hireloop</h1>
          <p className="text-gray-400">{isLogin ? 'Sign in to your account' : 'Create your account'}</p>
        </div>

        <button onClick={signInGitHub} disabled={loading}
          className="w-full py-3 rounded-xl bg-gray-800 text-white font-medium hover:bg-gray-700 transition border border-gray-700 flex items-center justify-center gap-2">
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>
          Continue with GitHub
        </button>

        <div className="flex items-center gap-3">
          <div className="flex-1 border-t border-gray-700"/>
          <span className="text-gray-500 text-sm">or</span>
          <div className="flex-1 border-t border-gray-700"/>
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-3">
          {!isLogin && (
            <input type="text" placeholder="Full name" value={name} onChange={e=>setName(e.target.value)} required
              className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500"/>
          )}
          <input type="email" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} required
            className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500"/>
          <input type="password" placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)} required
            className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500"/>
          {error && <p className="text-red-400 text-sm text-center">{error}</p>}
          <button type="submit" disabled={loading}
            className="w-full py-3 rounded-xl bg-purple-600 text-white font-semibold hover:bg-purple-700 transition">
            {loading ? 'Please wait...' : isLogin ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <p className="text-center text-gray-500 text-sm">
          {isLogin ? "Don't have an account? " : "Already have an account? "}
          <button onClick={() => { setIsLogin(!isLogin); setError('') }} className="text-purple-400 hover:underline">
            {isLogin ? 'Sign up' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  )
}
