// Return path after sign-in (?next=/some/page). Only same-site relative
// paths pass, so a crafted link cannot send someone to another site.
// No imports, so the browser and plain Node can load it.

// Pages that would bounce straight back to sign-in, or loop.
const SKIP = ['/login', '/register', '/auth/continue', '/forgot-password', '/reset-password']

/**
 * The path to go to after sign-in, or null when raw is missing or unsafe.
 * Accepts "/x/y?z=1#h" only: one leading "/", no "//" or "/\" start, no
 * backslashes, whitespace or control characters (browsers drop tabs and
 * newlines, which could turn "/\t/evil.com" into "//evil.com").
 */
export function safeNextPath(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2000) return null
  if (raw[0] !== '/' || raw[1] === '/' || raw[1] === '\\') return null
  if (/[\\\s\u0000-\u001f\u007f]/.test(raw)) return null
  let url: URL
  try {
    url = new URL(raw, 'http://hireloop.invalid')
  } catch {
    return null
  }
  if (url.origin !== 'http://hireloop.invalid') return null
  const path = url.pathname
  if (SKIP.some((p) => path === p || path.startsWith(`${p}/`))) return null
  return path + url.search + url.hash
}

/**
 * encodeURIComponent, plus the few characters it leaves alone that Better
 * Auth's relative callback URL check rejects (! ' ( ) * ~).
 */
export function encodeNext(path: string): string {
  return encodeURIComponent(path).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
}
