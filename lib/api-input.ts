// Small request helpers for API routes.

import { createHash, timingSafeEqual } from 'crypto'

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The JSON body as an object, or null when it is missing, broken or not an object. */
export async function readJsonObject(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Constant-time check of a cron secret header. False when either side is missing. */
export function secretMatches(given: string | null, expected: string | undefined): boolean {
  if (given === null || !expected) return false
  // Hash both so the compare takes the same time whatever the lengths.
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}
