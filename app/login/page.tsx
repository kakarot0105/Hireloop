'use client'
import { authClient } from '@/lib/auth-client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const signInGitHub = async () => {
    setLoading(true)
    await authClient.signIn.social({ provider: 'github', callbackURL: '/dashboard' })
  }

  const signInGoogle = async () => {
    setLoading(true)
    await authClient.signIn.social({ provider: 'google', callbackURL: '/dashboard' })
  }

  const signInEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    const res = await authClient.signIn.email({ email, password, callbackURL: '/dashboard' })
    if (res.error) { setError(res.error.message || 'Sign in failed'); setLoading(false) }
  }

  return (
    <div className="min-h-screen bg-[#0f0f1a] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-white">Welcome to Hireloop</h1>
          <p className="text-gray-400 mt-2">Sign in to access your job hunt dashboard</p>
        </div>
        <div className="space-y-3">
          <button onClick={signInGitHub} disabled={loading}
            className="w-full py-3 rounded-lg bg-gray-800 text-white font-medium hover:bg-gray-700 transition flex items-center justify-center gap-2">
            Sign in with GitHub
          </button>
          <button onClick={signInGoogle} disabled={loading}
            className="w-full py-3 rounded-lg bg-purple-600 text-white font-medium hover:bg-purple-700 transition flex items-center justify-center gap-2">
            Sign in with Google
          </button>
        </div>
        <div className="relative flex items-center">
          <div className="flex-grow border-t border-gray-700"></div>
          <span className="px-4 text-gray-500 text-sm">or email</span>
          <div className="flex-grow border-t border-gray-700"></div>
        </div>
        <form onSubmit={signInEmail} className="space-y-3">
          <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)}
            className="w-full px-4 py-3 rounded-lg bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
          <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)}
            className="w-full px-4 py-3 rounded-lg bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button type="submit" disabled={loading}
            className="w-full py-3 rounded-lg bg-purple-600 text-white font-medium hover:bg-purple-700 transition">
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
        <p className="text-center text-gray-500 text-sm">
          No account? <a href="/register" className="text-purple-400 hover:underline">Create one</a>
        </p>
      </div>
    </div>
  )
}
