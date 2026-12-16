// Groq model choice for the older features (CV generator, tailor page,
// interview prep, evaluate). Run Hireloop uses lib/ai-router.ts instead.
//
// llama-3.3-70b-versatile, llama-3.1-8b-instant and older ids left Groq's
// free tier on 2026-08-16, so a saved retired id falls back to the default.

export const DEFAULT_GROQ_MODEL = process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b'

const RETIRED_GROQ_MODELS = new Set([
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'llama-3.1-70b-versatile',
  'llama3-70b-8192',
  'llama3-8b-8192',
  'mixtral-8x7b-32768',
  'gemma2-9b-it',
  'gemma-7b-it',
])

/** Models offered in Settings for the Groq provider. */
export const GROQ_MODEL_CHOICES = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']

/** The free tier allows 8,000 tokens a minute, prompt plus max_tokens, so replies are capped. */
export const GROQ_MAX_REPLY_TOKENS = 4096

export function groqModel(saved?: string | null): string {
  const model = (saved || '').trim()
  return model && !RETIRED_GROQ_MODELS.has(model) ? model : DEFAULT_GROQ_MODEL
}

/** Extra body fields: gpt-oss models reason before answering; keep that short. */
export function groqExtras(model: string): Record<string, string> {
  return model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}
}

/** model, max_tokens and extras for a Groq chat request. */
export function groqRequest(saved: string | null | undefined, maxTokens: number) {
  const model = groqModel(saved)
  return { model, max_tokens: Math.min(maxTokens, GROQ_MAX_REPLY_TOKENS), ...groqExtras(model) }
}
