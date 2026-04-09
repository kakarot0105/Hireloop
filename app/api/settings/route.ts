import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getPool } from '@/lib/db'
import { encryptKey, decryptKey } from '@/lib/ai'

export async function GET() {
  const session = await auth.api.getSession({ headers: headers() })
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const pool = getPool()
  const { rows } = await pool.query(
    'SELECT ai_provider, ai_model, email_notifications FROM user_settings WHERE user_id = $1',
    [session.user.id]
  )

  // Return settings without the encrypted key
  return NextResponse.json({ settings: rows[0] || {} })
}

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: headers() })
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { aiProvider, aiApiKey, aiModel, emailNotifications } = await req.json()
  const pool = getPool()

  // Get existing encrypted key if not updating
  let encryptedKey: string | null = null
  if (aiApiKey && aiApiKey.trim()) {
    encryptedKey = encryptKey(aiApiKey.trim())
  } else {
    // Keep existing key
    const { rows } = await pool.query(
      'SELECT ai_api_key_encrypted FROM user_settings WHERE user_id = $1',
      [session.user.id]
    )
    encryptedKey = rows[0]?.ai_api_key_encrypted || null
  }

  await pool.query(
    `INSERT INTO user_settings (user_id, ai_provider, ai_api_key_encrypted, ai_model, email_notifications)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (user_id) DO UPDATE SET
       ai_provider = EXCLUDED.ai_provider,
       ai_api_key_encrypted = COALESCE(EXCLUDED.ai_api_key_encrypted, user_settings.ai_api_key_encrypted),
       ai_model = EXCLUDED.ai_model,
       email_notifications = EXCLUDED.email_notifications,
       updated_at = NOW()`,
    [session.user.id, aiProvider || 'groq', encryptedKey, aiModel || null, emailNotifications ?? true]
  )

  return NextResponse.json({ success: true })
}
