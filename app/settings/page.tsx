'use client'
import { useSession } from '@/lib/auth-client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

const PROVIDERS = [
  { value: 'groq', label: 'Groq (free default)' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'moonshot', label: 'Kimi / Moonshot' },
  { value: 'anthropic', label: 'Anthropic' },
]

export default function SettingsPage() {
  const { data: session, isPending } = useSession()
  const router = useRouter()
  const [provider, setProvider] = useState('groq')
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState('')
  const [emailNotifications, setEmailNotifications] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isPending && !session?.user) router.push('/login')
  }, [session, isPending, router])

  useEffect(() => {
    if (session?.user) {
      fetch('/api/settings')
        .then(r => r.json())
        .then(d => {
          if (d.settings) {
            setProvider(d.settings.ai_provider || 'groq')
            setModel(d.settings.ai_model || '')
            setEmailNotifications(d.settings.email_notifications ?? true)
          }
          setLoading(false)
        })
        .catch(() => setLoading(false))
    }
  }, [session])

  const handleSave = async () => {
    setSaving(true)
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, apiKey: apiKey || undefined, model: model || undefined, emailNotifications }),
    })
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  if (isPending || loading) return (
    <div className="min-h-screen bg-[#0f0f1a] flex items-center justify-center">
      <div className="text-purple-400">Loading...</div>
    </div>
  )
  if (!session?.user) return null

  return (
    <div className="min-h-screen bg-[#0f0f1a] pb-20 px-4 py-8">
      <div className="max-w-lg mx-auto space-y-6">
        <h1 className="text-2xl font-bold text-white">Settings</h1>

        <div className="bg-gray-900 rounded-2xl p-6 space-y-4 border border-gray-800">
          <h2 className="text-lg font-semibold text-white">AI Provider</h2>
          <p className="text-gray-400 text-sm">Used for resume tailoring, CV generation, and job evaluation. Groq is free.</p>

          <div>
            <label className="text-gray-300 text-sm block mb-1">Provider</label>
            <select value={provider} onChange={e => setProvider(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500">
              {PROVIDERS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>

          {provider !== 'groq' && (
            <div>
              <label className="text-gray-300 text-sm block mb-1">API Key</label>
              <input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)}
                placeholder="Paste your API key..."
                className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500"/>
            </div>
          )}

          <div>
            <label className="text-gray-300 text-sm block mb-1">Model (optional)</label>
            <input type="text" value={model} onChange={e => setModel(e.target.value)}
              placeholder={provider === 'groq' ? 'llama-3.3-70b-versatile' : provider === 'openai' ? 'gpt-4o' : 'moonshot-v1-8k'}
              className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white border border-gray-700 focus:outline-none focus:border-purple-500"/>
          </div>
        </div>

        <div className="bg-gray-900 rounded-2xl p-6 border border-gray-800">
          <h2 className="text-lg font-semibold text-white mb-4">Notifications</h2>
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" checked={emailNotifications} onChange={e => setEmailNotifications(e.target.checked)}
              className="w-5 h-5 rounded accent-purple-500"/>
            <span className="text-gray-300">Email me when scheduled searches find new jobs</span>
          </label>
        </div>

        <button onClick={handleSave} disabled={saving}
          className="w-full py-3 rounded-xl bg-purple-600 text-white font-semibold hover:bg-purple-700 transition disabled:opacity-50">
          {saving ? 'Saving...' : saved ? '✓ Saved!' : 'Save Settings'}
        </button>
      </div>
    </div>
  )
}
