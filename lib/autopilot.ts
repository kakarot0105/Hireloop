// Autopilot orchestration: discover jobs, tailor, render the PDF, fill the
// form, and send the daily digest. Pure: everything stateful (database, AI,
// browser, files, clock, email) is injected through Deps, so plain Node can
// load this file (node --experimental-strip-types). Only `import type` from
// other project files; erasable TypeScript only. The Postgres and process
// wiring lives in lib/autopilot-server.ts.
import type { Board, MatchPrefs, NormalizedJob } from './job-sources'
import type { FillPlan, ScannedField, StoredAnswers } from './form-fill'
import type { SubmitInput, SubmitResult } from './auto-submit'
import type { TailorDeps, TailorInput, TailorResult } from './tailor'
import type { JobSignals } from './job-signals'
import type { ContractFilter } from './autopilot-validate'

// ---------------------------------------------------------------------------
// Types

export type AppStatus = 'queued' | 'tailored' | 'applied' | 'needs_user' | 'skipped' | 'failed'

export interface AppRow {
  id: string
  user_id: string
  job_id: string | null
  company: string
  title: string
  location: string | null
  url: string
  apply_url: string | null
  ats: string | null
  description: string | null
  status: AppStatus
  reason: string | null
  match_score: number | null
  ats_score: number | null
  tries: number
  resume_md: string | null
  cover_note: string | null
  pdf_path: string | null
  screenshot_path: string | null
  tokens_used: number
  created_at: Date
  updated_at: Date
  applied_at: Date | null
  attempted_at: Date | null
  dry_run: boolean
  tailored_at?: Date | null
  tailored_shared?: boolean
}

export type RowPatch = Partial<
  Pick<
    AppRow,
    | 'status' | 'reason' | 'ats_score' | 'tries' | 'resume_md' | 'cover_note' | 'pdf_path'
    | 'screenshot_path' | 'tokens_used' | 'applied_at' | 'attempted_at' | 'dry_run'
    | 'tailored_at' | 'tailored_shared'
  >
>

export interface NewRow {
  job_id: string
  company: string
  title: string
  location: string
  url: string
  apply_url: string
  ats: string
  description: string
  match_score: number
}

export interface Settings {
  user_id: string
  enabled: boolean
  consent_at: Date | null
  daily_cap: number
  min_ats: number
  min_match: number
  blocklist: string[]
  answers: StoredAnswers
  /** YYYY-MM-DD (UTC) or null. */
  last_digest_on: string | null
  remote_ok: boolean
  exclude_seniority: string[]
  /** Leave out listings that say they do not sponsor; only applies when answers.sponsorship is "yes". */
  skip_no_sponsorship: boolean
  contract_filter: ContractFilter
  /** Likely cap-exempt employers are queued first. */
  prefer_cap_exempt: boolean
}

export interface Profile {
  resume_text: string | null
  target_role: string | null
  preferred_locations: string | null
}

export interface Store {
  getSettings(userId: string): Promise<Settings | null>
  getProfile(userId: string): Promise<Profile | null>
  /** Runs fn while holding a per-user lock; { ok: false } when another holder has it. */
  withUserLock<T>(userId: string, fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }>
  /** Rows with applied_at in [start, end), plus dry-run rows with attempted_at in [start, end). */
  countUsedToday(userId: string, start: Date, end: Date): Promise<number>
  /** Shared boards plus the user's own. */
  listBoards(userId: string): Promise<Board[]>
  /** Company names with applied_at >= since. */
  recentAppliedCompanies(userId: string, since: Date): Promise<string[]>
  /** Company names that have a queued or tailored row. */
  activeCompanies(userId: string): Promise<string[]>
  countActive(userId: string): Promise<number>
  /** The subset of urls that already have a row for this user. */
  knownUrls(userId: string, urls: string[]): Promise<string[]>
  /** Inserts as queued with ON CONFLICT (user_id, url) DO NOTHING; returns the number inserted. */
  insertQueued(userId: string, rows: NewRow[]): Promise<number>
  /** tailored first, then queued; each by match_score desc, then oldest first. */
  listWork(userId: string, limit: number): Promise<AppRow[]>
  updateRow(userId: string, id: string, patch: RowPatch): Promise<void>
  getCachedAnswers(userId: string, hashes: string[]): Promise<Record<string, string>>
  saveCachedAnswers(userId: string, entries: { hash: string; question: string; answer: string }[]): Promise<void>
  /** Rows updated, or applied, in [start, end). */
  listDay(userId: string, start: Date, end: Date): Promise<AppRow[]>
  setLastDigest(userId: string, day: string): Promise<void>
  getContact(userId: string): Promise<{ name: string | null; email: string | null }>
  /** Users with enabled = true and consent given. */
  listEnabledUserIds(): Promise<string[]>
}

export type AiErrorKind =
  | 'quota'
  | 'needs_keys'
  | 'user_daily_limit'
  | 'site_daily_cap'
  | 'unavailable'
  | 'busy'
  | 'key_rejected'
  | 'other'

export interface AutopilotChatRequest {
  task: 'tailor' | 'rewrite' | 'form_answer'
  system: string
  user: string
  maxTokens: number
}

export interface DigestRow {
  id: string
  company: string
  title: string
  url: string
  reason: string | null
  ats_score: number | null
}

export interface DigestData {
  userId: string
  email: string
  name: string
  day: string
  applied: DigestRow[]
  needsUser: DigestRow[]
  skipped: DigestRow[]
  /** Dry-run attempts: forms filled to check them, nothing submitted. */
  testRuns?: DigestRow[]
  queuedCount: number
  capacityLeft: number
  dryRun: boolean
  appUrl: string
}

export interface Deps {
  store: Store
  now: () => Date
  env: Record<string, string | undefined>
  fetchJobs: (boards: Board[]) => Promise<{ jobs: NormalizedJob[]; errors: { board: Board; error: string }[] }>
  matchScore: (job: Pick<NormalizedJob, 'title' | 'location'>, prefs: MatchPrefs) => number
  /** detectJobSignals from lib/job-signals.ts: what the listing's own text says. */
  jobSignals: SignalsFn
  ats: TailorDeps['ats'] & { achievableScore: (baseResume: string, jobText: string) => number }
  tailor: (deps: TailorDeps, input: TailorInput) => Promise<TailorResult>
  chat: (userId: string, req: AutopilotChatRequest) => Promise<{ text: string; tokens: number; shared?: boolean }>
  classifyAiError: (e: unknown) => AiErrorKind
  renderPdf: (input: { resumeMd: string; name: string; outputPath: string }) => Promise<string>
  /** runAutoSubmit with the script path bound. */
  submit: (input: Omit<SubmitInput, 'scriptPath'>) => Promise<SubmitResult>
  planAnswers: (fields: ScannedField[], answers: StoredAnswers, coverNote: string, cached: Record<string, string>) => FillPlan
  questionHash: (q: string) => string
  pathsFor: (row: AppRow) => { pdfPath: string; screenshotPath: string }
  fileExists: (p: string) => boolean | Promise<boolean>
  /** Optional extra check of the apply host (DNS in production); returns a reason to refuse, or null. */
  checkApplyHost?: (host: string, opts: { production: boolean }) => Promise<string | null>
  sendDigest: (data: DigestData) => Promise<boolean>
  log?: (msg: string) => void
}

export type SignalsFn = (job: { title: string; company: string; description: string }) => JobSignals

export type SkipReason = 'disabled' | 'no_consent' | 'locked' | 'no_resume' | 'no_role'

export interface RunSummary {
  userId: string
  ran: boolean
  reason: SkipReason | null
  discovered: number
  boardErrors: number
  /** What discovery looked at and why listings were left out. */
  checked?: DiscoveryStats
  processed: number
  tailored: number
  applied: number
  dryRuns: number
  needsUser: number
  skipped: number
  failed: number
  stopped: 'quota' | 'needs_keys' | 'user_daily_limit' | 'site_daily_cap' | 'unavailable' | 'busy' | 'key_rejected' | null
  stoppedMessage?: string
  usedToday: number
  remaining: number
  digest: 'not_due' | 'empty' | 'sent' | 'failed'
  error?: string
}

export interface TickSummary {
  users: number
  started: number
  budgetExhausted: boolean
  results: RunSummary[]
}

// ---------------------------------------------------------------------------
// Constants

const DAY_MS = 24 * 60 * 60 * 1000
export const COOLDOWN_DAYS = 30
export const QUEUE_STALE_DAYS = 14
export const FORM_RESUME_CAP = 6000
export const FORM_ANSWER_WORDS = 120
export const DEFAULT_APPLY_HOSTS = [
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'job-boards.eu.greenhouse.io',
  'jobs.lever.co',
  'jobs.eu.lever.co',
  'jobs.ashbyhq.com',
]
export const OFF_SITE_REASON = "The application form is on the company's own site; open the job page to apply"
export const DRY_RUN_REASON = 'Dry run: the form was filled but not submitted'
export const UNCONFIRMED_REASON =
  'Submit was clicked but no confirmation appeared; check your email before applying again'

// ---------------------------------------------------------------------------
// Pure guardrail helpers

const LEGAL_SUFFIXES = new Set([
  'inc', 'incorporated', 'llc', 'llp', 'ltd', 'limited', 'corp', 'corporation', 'co',
  'gmbh', 'plc', 'ag', 'sa', 'bv', 'pty', 'srl',
])

/** Lower-case, punctuation stripped, trailing legal suffixes (inc, llc, ltd, corp, co, gmbh, ...) removed. */
export function normalizeCompany(name: string): string {
  const tokens = String(name ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[.'’]/g, '')
    .replace(/[^a-z0-9À-￿]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
  while (tokens.length > 1 && LEGAL_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop()
  return tokens.join(' ')
}

export function isBlocklisted(company: string, blocklist: string[]): boolean {
  const c = normalizeCompany(company)
  if (!c) return false
  return (Array.isArray(blocklist) ? blocklist : []).some((b) => {
    const n = normalizeCompany(String(b ?? ''))
    return n !== '' && n === c
  })
}

export function remainingCap(dailyCap: number, usedToday: number): number {
  const cap = Number.isFinite(Number(dailyCap)) ? Math.floor(Number(dailyCap)) : 0
  const used = Number.isFinite(Number(usedToday)) ? Math.floor(Number(usedToday)) : 0
  return Math.max(0, cap - used)
}

export function inCooldown(company: string, recentCompanies: Iterable<string>): boolean {
  const c = normalizeCompany(company)
  if (!c) return false
  for (const r of recentCompanies) if (normalizeCompany(r) === c) return true
  return false
}

export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function dayBounds(now: Date): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  return { start, end: new Date(start.getTime() + DAY_MS) }
}

/** Due once per UTC day, at or after hourUtc. */
export function digestDue(now: Date, lastDigestOn: string | null, hourUtc: number): boolean {
  if (now.getUTCHours() < hourUtc) return false
  return lastDigestOn !== utcDay(now)
}

export function isLoopbackHost(host: string): boolean {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '')
  return h === 'localhost' || h === '::1' || /^127(\.\d{1,3}){3}$/.test(h)
}

export type ApplyUrlCheck = { ok: true; url: URL; host: string; loopback: boolean } | { ok: false; reason: string }

/**
 * The browser may only be pointed at known ATS form hosts (plus
 * AUTOPILOT_APPLY_HOSTS), over https. Outside production, http/https on a
 * loopback host is allowed too (local fixtures).
 */
export function checkApplyUrl(url: string, opts: { production: boolean; extraHosts?: string[] }): ApplyUrlCheck {
  let u: URL
  try {
    u = new URL(String(url || ''))
  } catch {
    return { ok: false, reason: OFF_SITE_REASON }
  }
  if (u.username || u.password) return { ok: false, reason: OFF_SITE_REASON }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  const loopback = !opts.production && isLoopbackHost(host)
  if (loopback) {
    if (u.protocol === 'http:' || u.protocol === 'https:') return { ok: true, url: u, host, loopback: true }
    return { ok: false, reason: OFF_SITE_REASON }
  }
  if (u.protocol !== 'https:' || u.port !== '') return { ok: false, reason: OFF_SITE_REASON }
  const allowed = new Set(
    DEFAULT_APPLY_HOSTS.concat((opts.extraHosts || []).map((h) => String(h).trim().toLowerCase()).filter(Boolean)),
  )
  if (!allowed.has(host)) return { ok: false, reason: OFF_SITE_REASON }
  return { ok: true, url: u, host, loopback: false }
}

/** Why listings found on the boards were not queued. */
export interface DiscoveryStats {
  boards: number
  listings: number
  /** Title, location or seniority did not fit (match score below the minimum). */
  notMatching: number
  /** Already in the list from an earlier run. */
  alreadySeen: number
  blocked: number
  /** Applied to that company in the last 30 days. */
  cooling: number
  /** Another job at the same company was queued instead. */
  sameCompany: number
  /** The queue was full. */
  noRoom: number
  /** The listing says it does not sponsor visas and the user needs sponsorship. */
  noSponsorship: number
  /** Left out by the user's contract-role setting. */
  contractType: number
}

export function emptyDiscoveryStats(boards = 0, listings = 0): DiscoveryStats {
  return {
    boards, listings, notMatching: 0, alreadySeen: 0, blocked: 0, cooling: 0, sameCompany: 0, noRoom: 0,
    noSponsorship: 0, contractType: 0,
  }
}

export interface SelectInput {
  jobs: NormalizedJob[]
  prefs: MatchPrefs
  matchScore: (job: Pick<NormalizedJob, 'title' | 'location'>, prefs: MatchPrefs) => number
  minMatch: number
  blocklist: string[]
  /** Companies applied to in the last 30 days. */
  cooldownCompanies: string[]
  /** Companies that already have a queued or tailored row. */
  activeCompanies: string[]
  knownUrls: string[]
  /** How many rows may still be queued. */
  slots: number
  /** Filled in with why listings were left out, when given. */
  stats?: DiscoveryStats
  /** Visa-friendly filters; left out means no listing is dropped or moved because of them. */
  visa?: VisaFilters & { signals: SignalsFn }
}

export interface VisaFilters {
  /** True when the user needs sponsorship and asked to leave out listings that refuse it. */
  skipNoSponsorship: boolean
  contractFilter: ContractFilter
  preferCapExempt: boolean
}

/** The filters in force for a user: the sponsorship skip only counts for users who answered that they need sponsorship. */
export function visaFiltersFor(
  settings: Pick<Settings, 'answers' | 'skip_no_sponsorship' | 'contract_filter' | 'prefer_cap_exempt'>,
): VisaFilters {
  return {
    skipNoSponsorship: settings.skip_no_sponsorship !== false && settings.answers?.sponsorship === 'yes',
    contractFilter: settings.contract_filter || 'include_all',
    preferCapExempt: settings.prefer_cap_exempt === true,
  }
}

/**
 * Why the visa filters leave a listing out, or null. Only what the listing
 * text states counts: "unknown" sponsorship is never skipped. "W2 only" is
 * not treated as a contract role for exclude_all_contract, because "no third
 * parties" lines also appear on ordinary full-time postings.
 */
export function visaSkip(signals: JobSignals, filters: VisaFilters): 'noSponsorship' | 'contractType' | null {
  if (filters.skipNoSponsorship && signals.sponsorship === 'no') return 'noSponsorship'
  const t = signals.contractType
  if (filters.contractFilter === 'only_c2c' && t !== 'c2c') return 'contractType'
  if (filters.contractFilter === 'exclude_c2c' && t === 'c2c') return 'contractType'
  if (filters.contractFilter === 'exclude_all_contract' && (t === 'c2c' || t === 'contract')) return 'contractType'
  return null
}

export const NO_SPONSORSHIP_REASON = 'The listing says it does not sponsor visas, and you need sponsorship'
export const CONTRACT_TYPE_REASONS: Record<Exclude<ContractFilter, 'include_all'>, string> = {
  only_c2c: 'The listing does not say it is open to C2C, and you chose C2C roles only',
  exclude_c2c: 'The listing is a C2C role, which you chose to leave out',
  exclude_all_contract: 'The listing is a contract role, which you chose to leave out',
}

function postedMs(job: NormalizedJob): number {
  const t = job.postedAt ? Date.parse(job.postedAt) : NaN
  return Number.isFinite(t) ? t : -Infinity
}

/** Filter, keep the best job per company, sort by score and cut to the free slots. */
export function selectNewJobs(input: SelectInput): { job: NormalizedJob; score: number }[] {
  const blocked = new Set((input.blocklist || []).map((b) => normalizeCompany(String(b ?? ''))).filter(Boolean))
  const cooling = new Set((input.cooldownCompanies || []).map(normalizeCompany))
  const active = new Set((input.activeCompanies || []).map(normalizeCompany))
  const known = new Set(input.knownUrls || [])
  const stats = input.stats
  const visa = input.visa
  const best = new Map<string, { job: NormalizedJob; score: number; capExempt?: boolean }>()
  for (const job of input.jobs || []) {
    if (!job || !job.url) continue
    const key = normalizeCompany(job.company)
    if (!key) continue
    if (known.has(job.url)) {
      if (stats) stats.alreadySeen++
      continue
    }
    if (blocked.has(key)) {
      if (stats) stats.blocked++
      continue
    }
    if (cooling.has(key)) {
      if (stats) stats.cooling++
      continue
    }
    if (active.has(key)) {
      if (stats) stats.sameCompany++
      continue
    }
    const score = input.matchScore(job, input.prefs)
    if (!(score >= input.minMatch)) {
      if (stats) stats.notMatching++
      continue
    }
    // After the role match, so these counts are about jobs that otherwise fit.
    let capExempt = false
    if (visa) {
      const signals = visa.signals({ title: job.title, company: job.company, description: job.description })
      const skip = visaSkip(signals, visa)
      if (skip) {
        if (stats) stats[skip]++
        continue
      }
      capExempt = visa.preferCapExempt && signals.capExempt !== null
    }
    const cur = best.get(key)
    if (!cur || better({ job, score }, cur)) best.set(key, { job, score, capExempt })
    if (cur && stats) stats.sameCompany++
  }
  const slots = Math.max(0, Math.floor(input.slots))
  const ranked = Array.from(best.values()).sort((a, b) => {
    if (!!a.capExempt !== !!b.capExempt) return a.capExempt ? -1 : 1
    return better(a, b) ? -1 : better(b, a) ? 1 : 0
  })
  if (stats) stats.noRoom += Math.max(0, ranked.length - slots)
  return ranked.slice(0, slots)
}

function better(a: { job: NormalizedJob; score: number }, b: { job: NormalizedJob; score: number }): boolean {
  if (a.score !== b.score) return a.score > b.score
  const pa = postedMs(a.job)
  const pb = postedMs(b.job)
  if (pa !== pb) return pa > pb
  return a.job.url < b.job.url
}

export function splitLocations(text: string | null): string[] {
  return String(text || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Same rule as resolveDryRun in lib/auto-submit.ts (no runtime import allowed here). */
export function isDryRunEnv(env: Record<string, string | undefined>): boolean {
  return !(env.AUTOPILOT_DRY_RUN === '0' && env.NODE_ENV === 'production')
}

// ---------------------------------------------------------------------------
// Open questions (one batched form_answer call)

function capAtLine(text: string, maxChars: number): string {
  const t = String(text || '').trim()
  if (t.length <= maxChars) return t
  const slice = t.slice(0, maxChars)
  const nl = slice.lastIndexOf('\n')
  return (nl > maxChars * 0.5 ? slice.slice(0, nl) : slice).trimEnd()
}

function capWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length <= maxWords) return text.trim()
  return words.slice(0, maxWords).join(' ')
}

export function buildFormAnswerPrompt(args: {
  resume: string
  jobTitle: string
  company: string
  questions: string[]
}): { system: string; user: string } {
  const system = [
    'You answer job application questions for a candidate, using only facts from their resume.',
    'Rules:',
    `- Reply with a JSON array of strings only, one answer per question, in the same order. No other text.`,
    `- Each answer is at most ${FORM_ANSWER_WORDS} words, first person, plain text.`,
    '- Use only facts stated in the resume. Never invent employers, titles, dates, numbers, skills or credentials.',
    '- Do not name the company or the job title, so the answer can be reused for other applications.',
    '- If the resume does not answer a factual question, the answer is exactly the word UNKNOWN.',
  ].join('\n')
  const numbered = args.questions.map((q, i) => `${i + 1}. ${String(q).trim()}`).join('\n')
  const user = [
    `JOB: ${String(args.jobTitle || '').trim() || 'Untitled role'} at ${String(args.company || '').trim() || 'the company'}`,
    `QUESTIONS:\n${numbered}`,
    `RESUME:\n${capAtLine(args.resume, FORM_RESUME_CAP)}`,
  ].join('\n\n')
  return { system, user }
}

/** Always returns `count` strings ('' when missing). Tolerates code fences and chatter. */
export function parseFormAnswers(text: string, count: number): string[] {
  const out: string[] = new Array(Math.max(0, count)).fill('')
  const s = String(text || '').replace(/```[\w-]*/g, '')
  const start = s.indexOf('[')
  const end = s.lastIndexOf(']')
  if (start === -1 || end <= start) return out
  let arr: unknown
  try {
    arr = JSON.parse(s.slice(start, end + 1))
  } catch {
    return out
  }
  if (!Array.isArray(arr)) return out
  for (let i = 0; i < out.length; i++) {
    const v = arr[i]
    out[i] = typeof v === 'string' ? capWords(v, FORM_ANSWER_WORDS) : ''
  }
  return out
}

function mentionsCompany(answer: string, company: string): boolean {
  const c = normalizeCompany(company)
  if (!c) return false
  const a = ` ${normalizeCompany(answer)} `
  return a.includes(` ${c} `)
}

function fieldLabel(f: ScannedField): string {
  const base = (f.label || f.name || f.id || '').trim()
  return base.replace(/\s*(\*|✱|\(required\))\s*$/i, '').trim() || base
}

// ---------------------------------------------------------------------------
// The run

function intEnv(env: Record<string, string | undefined>, name: string, def: number): number {
  const raw = env[name]
  if (raw === undefined || raw.trim() === '') return def
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : def
}

function shortError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  return (msg.split('\n')[0] || 'unknown error').slice(0, 200)
}

function emptySummary(userId: string): RunSummary {
  return {
    userId, ran: false, reason: null, discovered: 0, boardErrors: 0, processed: 0, tailored: 0,
    applied: 0, dryRuns: 0, needsUser: 0, skipped: 0, failed: 0, stopped: null,
    usedToday: 0, remaining: 0, digest: 'not_due',
  }
}

function trimRow(r: AppRow): DigestRow {
  return { id: r.id, company: r.company, title: r.title, url: r.url, reason: r.reason, ats_score: r.ats_score }
}

function inRange(d: Date | null, start: Date, end: Date): boolean {
  return !!d && d.getTime() >= start.getTime() && d.getTime() < end.getTime()
}

export async function runForUserWith(deps: Deps, userId: string): Promise<RunSummary> {
  const summary = emptySummary(userId)
  const settings = await deps.store.getSettings(userId)
  if (!settings || !settings.enabled) return { ...summary, reason: 'disabled' }
  if (!settings.consent_at) return { ...summary, reason: 'no_consent' }

  const locked = await deps.store.withUserLock(userId, () => runLocked(deps, userId, settings, summary))
  if (!locked.ok) return { ...summary, reason: 'locked' }
  return locked.value
}

async function runLocked(deps: Deps, userId: string, settings: Settings, summary: RunSummary): Promise<RunSummary> {
  const { store, env } = deps
  const log = deps.log ?? (() => {})
  const profile = await store.getProfile(userId)
  const baseResume = String(profile?.resume_text || '').trim()
  const targetRole = String(profile?.target_role || '').trim()
  if (!baseResume) return { ...summary, reason: 'no_resume' }
  if (!targetRole) return { ...summary, reason: 'no_role' }
  summary.ran = true

  const now = deps.now()
  const { start, end } = dayBounds(now)
  const production = env.NODE_ENV === 'production'
  const dryRunEnv = isDryRunEnv(env)
  const usedAtStart = await store.countUsedToday(userId, start, end)
  let remaining = remainingCap(settings.daily_cap, usedAtStart)
  const cooldownSince = new Date(now.getTime() - COOLDOWN_DAYS * DAY_MS)
  const cooling = new Set((await store.recentAppliedCompanies(userId, cooldownSince)).map(normalizeCompany))
  const visa = visaFiltersFor(settings)

  // ---- 2. Discover -------------------------------------------------------
  const queueMax = intEnv(env, 'AUTOPILOT_QUEUE_MAX', 30)
  if (remaining > 0) {
    const activeCount = await store.countActive(userId)
    if (activeCount < queueMax) {
      try {
        const boards = await store.listBoards(userId)
        if (boards.length) {
          const { jobs, errors } = await deps.fetchJobs(boards)
          summary.boardErrors = errors.length
          for (const e of errors) log(`autopilot: board ${e.board.ats}:${e.board.token} failed: ${e.error}`)
          const known = await store.knownUrls(userId, jobs.map((j) => j.url).filter(Boolean))
          const stats = emptyDiscoveryStats(boards.length, jobs.length)
          summary.checked = stats
          const picked = selectNewJobs({
            jobs,
            prefs: {
              targetRole,
              locations: splitLocations(profile?.preferred_locations ?? null),
              remoteOk: settings.remote_ok,
              excludeSeniority: settings.exclude_seniority,
            },
            matchScore: deps.matchScore,
            minMatch: settings.min_match,
            blocklist: settings.blocklist,
            cooldownCompanies: Array.from(cooling),
            activeCompanies: await store.activeCompanies(userId),
            knownUrls: known,
            slots: queueMax - activeCount,
            stats,
            visa: { ...visa, signals: deps.jobSignals },
          })
          if (picked.length) {
            summary.discovered = await store.insertQueued(
              userId,
              picked.map(({ job, score }) => ({
                job_id: job.externalId,
                company: job.company,
                title: job.title,
                location: job.location,
                url: job.url,
                apply_url: job.applyUrl,
                ats: job.ats,
                description: job.description,
                match_score: score,
              })),
            )
          }
        }
      } catch (e) {
        log(`autopilot: discovery failed for ${userId}: ${shortError(e)}`)
      }
    }
  }

  // ---- 3. Process --------------------------------------------------------
  const batch = intEnv(env, 'AUTOPILOT_BATCH', 5)
  const work = remaining > 0 && batch > 0 ? await store.listWork(userId, batch) : []
  const contact = await store.getContact(userId)
  const answers = settings.answers || {}
  const name = (answers.fullName || '').trim() || (contact.name || '').trim() || 'Candidate'
  const extraHosts = String(env.AUTOPILOT_APPLY_HOSTS || '').split(',').map((h) => h.trim()).filter(Boolean)

  const update = async (row: AppRow, patch: RowPatch) => {
    await store.updateRow(userId, row.id, patch)
    Object.assign(row, patch)
  }
  const finish = async (row: AppRow, status: 'skipped' | 'failed' | 'needs_user', reason: string, extra: RowPatch = {}) => {
    await update(row, { status, reason, ...extra })
    if (status === 'skipped') summary.skipped++
    else if (status === 'failed') summary.failed++
    else summary.needsUser++
  }

  for (const row of work) {
    if (remaining <= 0 || summary.stopped) break
    summary.processed++
    const key = normalizeCompany(row.company)

    // Guardrails again: settings may have changed since the row was queued.
    if (isBlocklisted(row.company, settings.blocklist)) {
      await finish(row, 'skipped', `${row.company} is on your blocklist`)
      continue
    }
    if (cooling.has(key)) {
      await finish(row, 'skipped', `You applied to ${row.company} in the last ${COOLDOWN_DAYS} days`)
      continue
    }
    if (visa.skipNoSponsorship || visa.contractFilter !== 'include_all') {
      const skip = visaSkip(
        deps.jobSignals({ title: row.title, company: row.company, description: String(row.description || '') }),
        visa,
      )
      if (skip === 'noSponsorship') {
        await finish(row, 'skipped', NO_SPONSORSHIP_REASON)
        continue
      }
      if (skip === 'contractType' && visa.contractFilter !== 'include_all') {
        await finish(row, 'skipped', CONTRACT_TYPE_REASONS[visa.contractFilter])
        continue
      }
    }
    if (row.status === 'queued' && now.getTime() - new Date(row.created_at).getTime() > QUEUE_STALE_DAYS * DAY_MS) {
      await finish(row, 'skipped', `The listing sat in the queue for more than ${QUEUE_STALE_DAYS} days`)
      continue
    }

    const jobText = String(row.description || '')

    let tailoredNow = false
    let tailoredShared = false
    if (row.status === 'queued') {
      const achievable = deps.ats.achievableScore(baseResume, jobText)
      if (achievable < settings.min_ats) {
        await finish(row, 'skipped', `Best possible ATS score ${achievable} is below your minimum ${settings.min_ats}`)
        continue
      }
      let res: TailorResult
      try {
        res = await deps.tailor(
          {
            chat: async (req) => {
              const out = await deps.chat(userId, req)
              if (out.shared) tailoredShared = true
              return out
            },
            ats: deps.ats,
            onProgress: async (p) => {
              await update(row, {
                resume_md: p.resume_md, cover_note: p.cover_note, ats_score: p.ats_score,
                tries: p.tries, tokens_used: p.tokens_used,
              })
            },
          },
          {
            baseResume,
            jobText,
            jobTitle: row.title,
            company: row.company,
            minAts: settings.min_ats,
            row: { resume_md: row.resume_md, cover_note: row.cover_note, ats_score: row.ats_score, tries: row.tries, tokens_used: row.tokens_used },
          },
        )
      } catch (e) {
        const kind = deps.classifyAiError(e)
        if (kind !== 'other') {
          summary.stopped = kind
          if (e instanceof Error && e.message) summary.stoppedMessage = e.message
          summary.processed--
          break
        }
        await finish(row, 'failed', `Tailoring failed: ${shortError(e)}`)
        continue
      }
      if (res.status === 'skipped') {
        await finish(row, 'skipped', res.reason || 'The tailored resume did not pass the checks', {
          ats_score: res.ats_score, tries: res.tries, tokens_used: res.tokens_used,
        })
        continue
      }
      await update(row, {
        status: 'tailored', reason: null, resume_md: res.resume_md, cover_note: res.cover_note,
        ats_score: res.ats_score, tries: res.tries, tokens_used: res.tokens_used,
      })
      summary.tailored++
      tailoredNow = true
    }

    try {
      // ---- tailored: PDF, host check, submit ----
      if (!String(row.resume_md || '').trim()) {
        await finish(row, 'failed', 'The tailored resume is missing')
        continue
      }
      let paths: { pdfPath: string; screenshotPath: string }
      try {
        paths = deps.pathsFor(row)
      } catch (e) {
        await finish(row, 'failed', `Could not prepare files: ${shortError(e)}`)
        continue
      }
      let pdfPath = row.pdf_path
      if (!pdfPath || !(await deps.fileExists(pdfPath))) {
        try {
          pdfPath = await deps.renderPdf({ resumeMd: String(row.resume_md), name, outputPath: paths.pdfPath })
          await update(row, { pdf_path: pdfPath })
        } catch (e) {
          await finish(row, 'failed', `Could not render the resume PDF: ${shortError(e)}`)
          continue
        }
      }

      const applyUrl = row.apply_url || row.url
      const check = checkApplyUrl(applyUrl, { production, extraHosts })
      if (!check.ok) {
        await finish(row, 'needs_user', check.reason)
        continue
      }
      if (deps.checkApplyHost) {
        const refused = await deps.checkApplyHost(check.host, { production })
        if (refused) {
          await finish(row, 'needs_user', refused)
          continue
        }
      }
      const allowHosts = check.loopback ? Array.from(new Set(['127.0.0.1', 'localhost', check.host])) : null

      let aiStop: RunSummary['stopped'] = null
      let aiStopMessage: string | undefined
      const coverNote = String(row.cover_note || '')
      const result = await deps.submit({
        applyUrl,
        pdfPath: String(pdfPath),
        screenshotPath: paths.screenshotPath,
        dryRun: dryRunEnv,
        allowHosts,
        answer: async (fields, ctx) => {
          if (ctx.captcha) return { needsUser: 'captcha' }
          const hashes = fields.map((f) => deps.questionHash(f.label || f.name))
          const cached = await store.getCachedAnswers(userId, hashes)
          const plan = deps.planAnswers(fields, answers, coverNote, cached)
          if (plan.blockers.length) {
            return { needsUser: `Needs your answer: ${plan.blockers.map((b) => b.label).join(', ')}` }
          }
          if (!plan.open.length) return { fills: plan.fills }

          const questions = plan.open.map(fieldLabel)
          const prompt = buildFormAnswerPrompt({ resume: baseResume, jobTitle: row.title, company: row.company, questions })
          let reply: { text: string; tokens: number }
          try {
            reply = await deps.chat(userId, {
              task: 'form_answer',
              system: prompt.system,
              user: prompt.user,
              maxTokens: Math.min(2000, 100 + 250 * questions.length),
            })
          } catch (e) {
            const kind = deps.classifyAiError(e)
            if (kind !== 'other') {
              aiStop = kind
              if (e instanceof Error && e.message) aiStopMessage = e.message
              return { needsUser: 'AI is unavailable right now' }
            }
            return { needsUser: `Could not draft answers to open questions: ${shortError(e)}` }
          }
          const drafted = parseFormAnswers(reply.text, questions.length)
          const findings: string[] = []
          for (let i = 0; i < drafted.length; i++) {
            const a = drafted[i]
            if (!a.trim() || /\bUNKNOWN\b/.test(a)) continue
            // The question decides whether "why this company" answers may name job-post terms.
            const opts = { jobTitle: row.title, company: row.company, question: questions[i] }
            for (const f of deps.ats.findUnsupportedClaims(a, baseResume, jobText, opts).concat(deps.ats.findUnsupportedNumbers(a, baseResume))) {
              if (!findings.includes(f)) findings.push(f)
            }
          }
          if (findings.length) {
            return { needsUser: `An answer would have claimed something that is not in your resume: ${findings.join(', ')}` }
          }
          const missing: string[] = []
          const toCache: { hash: string; question: string; answer: string }[] = []
          const fills = plan.fills.slice()
          plan.open.forEach((field, i) => {
            const a = drafted[i]
            if (!a.trim() || /\bUNKNOWN\b/.test(a)) {
              missing.push(questions[i])
              return
            }
            fills.push({ id: field.id, value: a })
            if (!mentionsCompany(a, row.company)) {
              const q = field.label || field.name
              toCache.push({ hash: deps.questionHash(q), question: q, answer: a })
            }
          })
          if (toCache.length) await store.saveCachedAnswers(userId, toCache)
          if (missing.length) return { needsUser: `Needs your answer: ${missing.join(', ')}` }
          return { fills }
        },
      })

      if (aiStop) {
        // Nothing was submitted: leave the row tailored, with no attempt recorded.
        summary.stopped = aiStop
        if (aiStopMessage) summary.stoppedMessage = aiStopMessage
        summary.processed--
        break
      }

      const at = deps.now()
      const base: RowPatch = {
        screenshot_path: result.screenshotPath,
        attempted_at: at,
        dry_run: false,
        ...(tailoredNow ? { tailored_at: at, tailored_shared: tailoredShared } : {}),
      }
      if (result.status === 'applied') {
        await update(row, { ...base, status: 'applied', reason: null, applied_at: at })
        summary.applied++
        remaining--
        cooling.add(key)
      } else if (result.status === 'dry_run') {
        await update(row, { ...base, status: 'needs_user', reason: DRY_RUN_REASON, dry_run: true })
        summary.dryRuns++
        remaining--
        cooling.add(key)
      } else if (result.submitted) {
        // Clicked but unconfirmed (needs_user or failed): treat as sent; never retried.
        const detail = result.reason ? ` (${result.reason})` : ''
        await finish(row, 'needs_user', `${UNCONFIRMED_REASON}${detail}`, { ...base, applied_at: at })
        remaining--
        cooling.add(key)
      } else if (result.status === 'needs_user') {
        await finish(row, 'needs_user', result.reason || 'The form needs you', base)
      } else {
        await finish(row, 'failed', result.reason || 'The form could not be filled', base)
      }
    } finally {
      if (tailoredNow && !row.tailored_at) {
        await update(row, { tailored_at: deps.now(), tailored_shared: tailoredShared })
      }
    }
  }

  const usedToday = await store.countUsedToday(userId, start, end)
  summary.usedToday = usedToday
  summary.remaining = remainingCap(settings.daily_cap, usedToday)

  // ---- 4. Digest ---------------------------------------------------------
  const hour = intEnv(env, 'AUTOPILOT_DIGEST_HOUR_UTC', 23)
  if (digestDue(now, settings.last_digest_on, hour)) {
    const day = utcDay(now)
    try {
      const rows = await store.listDay(userId, start, end)
      const applied = rows.filter((r) => r.status === 'applied' && inRange(r.applied_at, start, end)).map(trimRow)
      const isTestRun = (r: AppRow) => r.dry_run === true || r.reason === DRY_RUN_REASON
      const attempted = rows.filter((r) => r.status === 'needs_user' || r.status === 'failed')
      const needsUser = attempted.filter((r) => !isTestRun(r)).map(trimRow)
      const testRuns = attempted.filter(isTestRun).map(trimRow)
      const skipped = rows.filter((r) => r.status === 'skipped').map(trimRow)
      if (!applied.length && !needsUser.length && !skipped.length && !testRuns.length) {
        summary.digest = 'empty'
      } else {
        const email = (answers.email || '').trim() || (contact.email || '').trim()
        if (!email) {
          log(`autopilot: no email address for ${userId}; digest not sent`)
          summary.digest = 'failed'
        } else {
          const ok = await deps.sendDigest({
            userId, email, name, day, applied, needsUser, skipped, testRuns,
            queuedCount: await store.countActive(userId),
            capacityLeft: summary.remaining,
            dryRun: dryRunEnv,
            appUrl: env.NEXT_PUBLIC_APP_URL || env.BETTER_AUTH_URL || 'http://localhost:3000',
          })
          summary.digest = ok ? 'sent' : 'failed'
        }
      }
    } catch (e) {
      log(`autopilot: digest failed for ${userId}: ${shortError(e)}`)
      summary.digest = 'failed'
    }
    // Marked even on failure, so one broken email is not retried every 15 minutes.
    await store.setLastDigest(userId, day)
  }

  return summary
}

export async function runTickWith(deps: Deps): Promise<TickSummary> {
  const log = deps.log ?? (() => {})
  const budget = intEnv(deps.env, 'AUTOPILOT_TICK_BUDGET_MS', 12 * 60 * 1000)
  const startedAt = deps.now().getTime()
  const ids = await deps.store.listEnabledUserIds()
  const tick: TickSummary = { users: ids.length, started: 0, budgetExhausted: false, results: [] }
  for (const userId of ids) {
    if (deps.now().getTime() - startedAt >= budget) {
      tick.budgetExhausted = true
      break
    }
    tick.started++
    try {
      tick.results.push(await runForUserWith(deps, userId))
    } catch (e) {
      log(`autopilot: run failed for ${userId}: ${shortError(e)}`)
      tick.results.push({ ...emptySummary(userId), error: shortError(e) })
    }
  }
  return tick
}
