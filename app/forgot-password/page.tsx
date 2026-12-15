'use client'
import { authClient } from '@/lib/auth-client'
import { Label } from '@/components/ui'
import Link from 'next/link'
import { useState } from 'react'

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
      else setSent(true)
    } catch {
      setError('Could not send the request. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0f0f1a] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-white">Reset your password</h1>
          <p className="text-gray-400 mt-2">Enter the email you signed up with. We will send you a link to choose a new password.</p>
        </div>

        {sent ? (
          <div role="status" className="rounded-xl border border-gray-700 bg-gray-800 p-4 text-ctp-text">
            <p>If an account exists for that email, we sent a link to reset the password. It works for one hour.</p>
            <p className="mt-2 text-sm text-ctp-subtext0">No email after a few minutes? Check your spam folder, or try again.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <Label htmlFor="forgot-email">Email</Label>
              <input id="forgot-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required
                className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500" />
            </div>
            {error && <p role="alert" className="text-red-400 text-sm">{error}</p>}
            <button type="submit" disabled={loading}
              className="w-full py-3 rounded-xl bg-purple-600 text-white font-semibold hover:bg-purple-700 transition disabled:opacity-50">
              {loading ? 'Sending...' : 'Send reset link'}
            </button>
          </form>
        )}

        <p className="text-center text-ctp-subtext0 text-sm">
          Remembered it? <Link href="/login" className="text-purple-400 hover:underline">Sign in</Link>
        </p>
      </div>
    </div>
  )
}
