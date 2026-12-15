// Input checks for the Autopilot routes (settings, activity, file, keys).
// Pure: plain Node can load it (node --experimental-strip-types). Node
// built-ins only, `import type` from project files, erasable TypeScript only.
// 'path' rather than 'node:path' so the onboarding page can import the answer
// checks; Next bundles a browser version of 'path' for it.
import path from 'path'
import type { StoredAnswers } from './form-fill'

export const LIMITS = {
  capMin: 1,
  capMax: 50,
  blocklistMax: 200,
  blocklistItem: 100,
  customMax: 50,
  customKey: 300,
  customValue: 2000,
  answer: 200,
  answerUrl: 300,
  email: 254,
  role: 200,
  locations: 500,
  seniorityMax: 20,
  seniorityItem: 40,
}

export const DEFAULTS = { dailyCap: 20, minAts: 60, minMatch: 60 }

/** Which contract roles Run Hireloop may queue. */
export const CONTRACT_FILTERS = ['include_all', 'only_c2c', 'exclude_c2c', 'exclude_all_contract'] as const
export type ContractFilter = (typeof CONTRACT_FILTERS)[number]

/** A stored or posted value as a ContractFilter; anything unknown is null. */
export function asContractFilter(v: unknown): ContractFilter | null {
  return typeof v === 'string' && (CONTRACT_FILTERS as readonly string[]).includes(v) ? (v as ContractFilter) : null
}

/** Integer clamped to [min, max]; anything not a finite number gives def. */
export function clampInt(v: unknown, min: number, max: number, def: number): number {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : typeof v === 'number' ? v : NaN
  if (!Number.isFinite(n)) return def
  return Math.min(max, Math.max(min, Math.round(n)))
}

function clean(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  // Control characters out, whitespace collapsed.
  return v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

/** Array of strings, or one string split by newlines (and commas when allowed). */
export function stringList(v: unknown, opts: { max: number; itemMax: number; commas?: boolean }): string[] {
  let items: unknown[]
  if (Array.isArray(v)) items = v
  else if (typeof v === 'string') items = v.split(opts.commas ? /[\n,]+/ : /\n+/)
  else return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const it of items) {
    const s = clean(it, opts.itemMax)
    if (!s) continue
    const k = s.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(s)
    if (out.length >= opts.max) break
  }
  return out
}

const TEXT_KEYS = [
  'firstName', 'lastName', 'fullName', 'phone', 'city', 'salary', 'noticePeriod',
  'startDate', 'howHeard', 'gender', 'race', 'veteran', 'disability',
] as const
const URL_KEYS = ['linkedin', 'github', 'website'] as const
const DEMOGRAPHIC = new Set(['gender', 'race', 'veteran', 'disability'])

/** "Decline to answer" is the default: stored as no answer, which form-fill turns into the decline option. */
export const DECLINE_LABEL = 'Decline to answer'

/** Keeps only known StoredAnswers keys, with length caps. */
export function sanitizeAnswers(raw: unknown): StoredAnswers {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const out: StoredAnswers = {}
  for (const k of TEXT_KEYS) {
    const s = clean(src[k], LIMITS.answer)
    if (!s) continue
    if (DEMOGRAPHIC.has(k) && s.toLowerCase() === DECLINE_LABEL.toLowerCase()) continue
    out[k] = s
  }
  for (const k of URL_KEYS) {
    const s = clean(src[k], LIMITS.answerUrl)
    if (s) out[k] = withHttps(s)
  }
  const email = clean(src.email, LIMITS.email)
  if (email) out.email = email
  for (const k of ['workAuthorization', 'sponsorship'] as const) {
    const s = typeof src[k] === 'string' ? (src[k] as string).toLowerCase().trim() : ''
    if (s === 'yes' || s === 'no') out[k] = s
  }
  if (src.consentPrivacy === true) out.consentPrivacy = true
  const custom = src.custom
  if (custom && typeof custom === 'object' && !Array.isArray(custom)) {
    const c: Record<string, string> = {}
    let n = 0
    for (const [key, value] of Object.entries(custom as Record<string, unknown>)) {
      if (n >= LIMITS.customMax) break
      const q = clean(key, LIMITS.customKey)
      const a = typeof value === 'string' ? value.replace(/\u0000/g, '').trim().slice(0, LIMITS.customValue) : ''
      if (!q || !a || q in c) continue
      c[q] = a
      n++
    }
    if (n) out.custom = c
  }
  return out
}

/** "linkedin.com/in/ada" -> "https://linkedin.com/in/ada"; anything with a scheme is left as typed. */
export function withHttps(s: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`
}

function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s)
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.') && !u.username && !u.password
  } catch {
    return false
  }
}

const URL_LABELS: Record<(typeof URL_KEYS)[number], string> = { linkedin: 'LinkedIn', github: 'GitHub', website: 'Website' }

export type AnswerField = 'email' | 'phone' | (typeof URL_KEYS)[number]

/**
 * Format checks on sanitized answers. Empty fields are fine. Each message
 * names the field, for the settings API's 400 reply and the onboarding form.
 */
export function answerErrors(a: StoredAnswers): { field: AnswerField; message: string }[] {
  const out: { field: AnswerField; message: string }[] = []
  if (a.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email)) {
    out.push({ field: 'email', message: 'Email: enter an address like name@example.com.' })
  }
  if (a.phone) {
    const digits = a.phone.replace(/\D/g, '').length
    if (!/^[0-9 +\-().]+$/.test(a.phone) || digits < 7 || digits > 20) {
      out.push({
        field: 'phone',
        message: 'Phone: use only digits, spaces and + - ( ) . with 7 to 20 digits.',
      })
    }
  }
  for (const k of URL_KEYS) {
    const v = a[k]
    if (v && !isHttpUrl(v)) {
      out.push({ field: k, message: `${URL_LABELS[k]}: enter a web address that starts with https:// or http://.` })
    }
  }
  return out
}

export interface SettingsInput {
  dailyCap?: number
  minAts?: number
  minMatch?: number
  blocklist?: string[]
  answers?: StoredAnswers
  remoteOk?: boolean
  excludeSeniority?: string[]
  enabled?: boolean
  consent?: boolean
  onboarded?: boolean
  targetRole?: string
  locations?: string
  /** Leave out listings that say they do not sponsor visas (applies when answers.sponsorship is "yes"). */
  skipNoSponsorship?: boolean
  contractFilter?: ContractFilter
  /** Likely cap-exempt employers are queued first. */
  preferCapExempt?: boolean
}

/** Reads a PUT body. Unknown fields are ignored; every known field is clamped. */
export function parseSettingsInput(body: unknown): { ok: true; value: SettingsInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'Send a JSON object.' }
  const b = body as Record<string, unknown>
  const v: SettingsInput = {}
  if ('dailyCap' in b) v.dailyCap = clampInt(b.dailyCap, LIMITS.capMin, LIMITS.capMax, DEFAULTS.dailyCap)
  if ('minAts' in b) v.minAts = clampInt(b.minAts, 0, 100, DEFAULTS.minAts)
  if ('minMatch' in b) v.minMatch = clampInt(b.minMatch, 0, 100, DEFAULTS.minMatch)
  if ('blocklist' in b) v.blocklist = stringList(b.blocklist, { max: LIMITS.blocklistMax, itemMax: LIMITS.blocklistItem })
  if ('excludeSeniority' in b) {
    v.excludeSeniority = stringList(b.excludeSeniority, { max: LIMITS.seniorityMax, itemMax: LIMITS.seniorityItem, commas: true })
  }
  if ('answers' in b) {
    v.answers = sanitizeAnswers(b.answers)
    const bad = answerErrors(v.answers)
    if (bad.length) return { ok: false, error: bad[0].message }
  }
  for (const k of ['remoteOk', 'enabled', 'consent', 'onboarded', 'skipNoSponsorship', 'preferCapExempt'] as const) {
    if (!(k in b)) continue
    if (typeof b[k] !== 'boolean') return { ok: false, error: `${k} must be true or false.` }
    v[k] = b[k] as boolean
  }
  if ('contractFilter' in b) {
    const f = asContractFilter(b.contractFilter)
    if (!f) return { ok: false, error: `contractFilter must be one of: ${CONTRACT_FILTERS.join(', ')}.` }
    v.contractFilter = f
  }
  if ('targetRole' in b) v.targetRole = clean(b.targetRole, LIMITS.role)
  if ('locations' in b) v.locations = clean(b.locations, LIMITS.locations)
  return { ok: true, value: v }
}

export type ConsentPlan =
  | { ok: true; consent: 'set' | 'clear' | 'keep'; enabled: boolean | undefined }
  | { ok: false; error: string }

/**
 * Consent rules: enabling needs consent (already given or given now);
 * withdrawing consent always turns Autopilot off.
 */
export function planConsent(input: Pick<SettingsInput, 'consent' | 'enabled'>, hasConsent: boolean): ConsentPlan {
  if (input.consent === false) {
    if (input.enabled === true) return { ok: false, error: 'Run Hireloop cannot be on without your consent.' }
    return { ok: true, consent: 'clear', enabled: false }
  }
  const consent = input.consent === true ? 'set' : 'keep'
  if (input.enabled === true && !(hasConsent || input.consent === true)) {
    return { ok: false, error: 'Give consent in onboarding before turning on Run Hireloop.' }
  }
  return { ok: true, consent, enabled: input.enabled }
}

/** YYYY-MM-DD that is a real calendar date. */
export function isValidDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const d = new Date(`${day}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day
}

export function dayRange(day: string): { start: Date; end: Date } {
  const start = new Date(`${day}T00:00:00Z`)
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) }
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The resolved target when it lies strictly inside baseDir, else null.
 * Lexical check only; callers repeat it on fs.realpath results to stop
 * symlink escapes.
 */
export function resolveInside(baseDir: string, target: string, pathImpl: typeof path = path): string | null {
  if (!baseDir || !target || target.includes('\u0000')) return null
  const base = pathImpl.resolve(baseDir)
  const resolved = pathImpl.resolve(base, target)
  const prefix = base.endsWith(pathImpl.sep) ? base : base + pathImpl.sep
  return resolved.startsWith(prefix) && resolved.length > prefix.length ? resolved : null
}

/** Sliding-window limiter over an in-memory map. Returns true when the call is allowed. */
export function allowRequest(
  hits: Map<string, number[]>,
  key: string,
  now: number,
  limit: number,
  windowMs: number,
): boolean {
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs)
  if (recent.length >= limit) {
    hits.set(key, recent)
    return false
  }
  recent.push(now)
  hits.set(key, recent)
  return true
}
