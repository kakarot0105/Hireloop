// Plain-words messages for AI provider errors in the older features
// (CV generator, evaluate). The raw provider text stays in the server log.

export interface AiErrorView {
  status: number
  message: string
}

export function aiErrorView(err: unknown, fallback: string): AiErrorView {
  const raw = err instanceof Error ? err.message : String(err ?? '')
  const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 0
  const text = raw.toLowerCase()
  if (status === 401 || status === 403 || /invalid api key|incorrect api key|unauthorized|authentication/.test(text)) {
    return {
      status: 401,
      message: 'Your AI key was rejected. Check it in Settings, or remove it there to use the free tier.',
    }
  }
  if (status === 404 || /model_not_found|does not exist|decommissioned|no longer supported/.test(text)) {
    return {
      status: 400,
      message: 'The AI model chosen in Settings is not available. Clear the Model field in Settings and try again.',
    }
  }
  if (status === 429 || /rate limit|too many requests|quota/.test(text)) {
    return { status: 429, message: 'The AI service is busy or its limit is used up. Try again in a minute.' }
  }
  return { status: 500, message: fallback }
}
