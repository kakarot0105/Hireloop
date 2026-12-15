'use client'
import { authClient } from '@/lib/auth-client'
import { Label } from '@/components/ui'
import Link from 'next/link'
import { useEffect, useState } from 'react'

const MIN_LENGTH = 8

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
      if (res.error) {
        if (res.error.code === 'INVALID_TOKEN') setToken(null)
        else setError(res.error.message || 'Could not change the password. Try again.')
        return
      }
      setDone(true)
    } catch {
      setError('Could not change the password. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0f0f1a] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-white">Choose a new password</h1>
        </div>

        {token === undefined ? null : done ? (
          <div role="status" className="rounded-xl border border-gray-700 bg-gray-800 p-4 text-ctp-text">
            <p>Your password is changed. You are signed out on every device.</p>
            <p className="mt-3">
              <Link href="/login" className="text-purple-400 hover:underline">Sign in with your new password</Link>
            </p>
          </div>
        ) : token === null ? (
          <div role="alert" className="rounded-xl border border-gray-700 bg-gray-800 p-4 text-ctp-text">
            <p>This link is not valid any more. Links work once, for one hour.</p>
            <p className="mt-3">
              <Link href="/forgot-password" className="text-purple-400 hover:underline">Ask for a new link</Link>
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <Label htmlFor="reset-password">New password (at least {MIN_LENGTH} characters)</Label>
              <input id="reset-password" type="password" autoComplete="new-password" value={password}
                onChange={(e) => setPassword(e.target.value)} required minLength={MIN_LENGTH}
                className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
            </div>
            <div>
              <Label htmlFor="reset-confirm">New password again</Label>
              <input id="reset-confirm" type="password" autoComplete="new-password" value={confirm}
                onChange={(e) => setConfirm(e.target.value)} required minLength={MIN_LENGTH}
                className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
            </div>
            {error && <p role="alert" className="text-red-400 text-sm">{error}</p>}
            <button type="submit" disabled={loading}
              className="w-full py-3 rounded-xl bg-purple-600 text-white font-semibold hover:bg-purple-700 transition disabled:opacity-50">
              {loading ? 'Saving...' : 'Save new password'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
