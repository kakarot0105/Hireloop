import { getPool } from './db'
import crypto from 'crypto'
import { groqExtras, groqModel } from './groq-model'

const ALGORITHM = 'aes-256-cbc'

function getSecret(): Buffer {
  const secret = process.env.API_KEY_ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET || 'fallback-secret-32-chars-padded!!'
  return Buffer.from(secret.padEnd(32).slice(0, 32))
}

export function encryptKey(plaintext: string): string {
  const iv = crypto.randomBytes(16)
  const cipher = crypto.createCipheriv(ALGORITHM, getSecret(), iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return iv.toString('hex') + ':' + encrypted.toString('hex')
}

export function decryptKey(ciphertext: string): string {
  const [ivHex, encHex] = ciphertext.split(':')
  const iv = Buffer.from(ivHex, 'hex')
  const encrypted = Buffer.from(encHex, 'hex')
  const decipher = crypto.createDecipheriv(ALGORITHM, getSecret(), iv)
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
}

export interface AISettings {
  provider: string
  apiKey?: string
  model?: string
}

export async function getUserAISettings(userId: string): Promise<AISettings> {
  try {
    const pool = getPool()
    const { rows } = await pool.query(
      'SELECT ai_provider, ai_api_key_encrypted, ai_model FROM user_settings WHERE user_id = $1',
      [userId]
    )
    if (rows[0]?.ai_api_key_encrypted) {
      return {
        provider: rows[0].ai_provider || 'groq',
        apiKey: decryptKey(rows[0].ai_api_key_encrypted),
        model: rows[0].ai_model || undefined,
      }
    }
  } catch {
    // fall through to default
  }
  return { provider: 'groq' }
}

export class MissingAIKeyError extends Error {
  constructor(message = "AI API key not configured") {
    super(message)
    this.name = "MissingAIKeyError"
  }
}

export async function getAIClient(userId: string) {
  const settings = await getUserAISettings(userId)
  const provider = settings.provider || 'groq'
  const apiKey =
    settings.apiKey ||
    (provider === "openai"
      ? process.env.OPENAI_API_KEY
      : provider === "anthropic"
        ? process.env.ANTHROPIC_API_KEY
        : process.env.GROQ_API_KEY) ||
    ""

  if (!apiKey) {
    throw new MissingAIKeyError(
      "Add your AI API key in Settings (or set a server GROQ/OPENAI/ANTHROPIC key)."
    )
  }

  if (provider === 'openai') {
    const { default: OpenAI } = await import('openai')
    return {
      type: 'openai' as const,
      client: new OpenAI({ apiKey }),
      model: settings.model || 'gpt-4o-mini',
    }
  }

  if (provider === 'kimi' || provider === 'moonshot') {
    const { default: OpenAI } = await import('openai')
    return {
      type: 'openai' as const,
      client: new OpenAI({ apiKey, baseURL: 'https://api.moonshot.cn/v1' }),
      model: settings.model || 'moonshot-v1-8k',
    }
  }

  if (provider === 'anthropic') {
    const Anthropic = await import('@anthropic-ai/sdk')
    return {
      type: 'anthropic' as const,
      client: new Anthropic.default({ apiKey }),
      model: settings.model || 'claude-haiku-4-5-20251001',
    }
  }

  // default / groq
  const { default: Groq } = await import('groq-sdk')
  return {
    type: 'groq' as const,
    client: new Groq({ apiKey }),
    model: groqModel(settings.model),
  }
}

export async function generateText(userId: string, prompt: string): Promise<string> {
  const ai = await getAIClient(userId)

  if (ai.type === 'anthropic') {
    // @ts-ignore
    const msg = await ai.client.messages.create({
      model: ai.model,
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    })
    // @ts-ignore
    return msg.content[0]?.text || ''
  }

  // groq and openai share the same API shape
  // @ts-ignore
  const completion = await ai.client.chat.completions.create({
    model: ai.model,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: 4096,
    ...(ai.type === 'groq' ? groqExtras(ai.model) : {}),
  })
  // @ts-ignore
  return completion.choices[0]?.message?.content || ''
}
