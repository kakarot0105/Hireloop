// Job sources for Autopilot: public job-board feeds from Greenhouse, Lever and
// Ashby, normalised to one job shape, plus a pure match score.
//
// This module must stay loadable by plain Node (`node --experimental-strip-types`):
// no `@/` imports, no runtime imports of other project files, erasable
// TypeScript only. The parsers and matchScore are pure and are the contract for
// the Phase 7 Rust port; the recorded fixtures and goldens in
// tests/fixtures/feeds/ pin their exact output.

export type Ats = 'greenhouse' | 'lever' | 'ashby'

export interface Board {
  ats: Ats
  token: string
  company?: string
}

export interface NormalizedJob {
  ats: Ats
  externalId: string
  title: string
  company: string
  location: string
  url: string
  applyUrl: string
  description: string
  postedAt: string | null // ISO 8601 (UTC, milliseconds, "Z") or null
}

export const ATS_LIST: Ats[] = ['greenhouse', 'lever', 'ashby']

const MAX_DESCRIPTION_CHARS = 20000
const DEFAULT_TIMEOUT_MS = 20000
const CACHE_TTL_MS = 30 * 60 * 1000

// ---------------------------------------------------------------------------
// Tokens and URLs
// ---------------------------------------------------------------------------

// A board token is a slug: letters, digits, "-" and "_", 1 to 64 characters,
// starting with a letter or digit. Anything else (slashes, dots, "?", "#",
// "%", spaces) is rejected so a token can never change the path or host.
const TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

export function isValidToken(token: string): boolean {
  return typeof token === 'string' && TOKEN_RE.test(token)
}

export function boardApiUrl(board: Board): string {
  if (!isValidToken(board.token)) {
    throw new Error(`Invalid board token: ${JSON.stringify(board.token)}`)
  }
  const t = encodeURIComponent(board.token)
  switch (board.ats) {
    case 'greenhouse':
      return `https://boards-api.greenhouse.io/v1/boards/${t}/jobs?content=true`
    case 'lever':
      return `https://api.lever.co/v0/postings/${t}?mode=json`
    case 'ashby':
      return `https://api.ashbyhq.com/posting-api/job-board/${t}`
    default:
      throw new Error(`Unknown ATS: ${JSON.stringify((board as { ats: unknown }).ats)}`)
  }
}

// Only absolute http(s) URLs with no whitespace are accepted.
function cleanUrl(value: unknown): string {
  if (typeof value !== 'string') return ''
  const s = value.trim()
  return /^https?:\/\/\S+$/i.test(s) ? s : ''
}

// ---------------------------------------------------------------------------
// HTML to text
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
}

// Single pass, so "&amp;lt;" becomes "&lt;" and not "<". Unknown named
// entities and invalid code points are left as written.
function decodeEntities(s: string): string {
  return s.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return whole
      if (code === 0xa0) return ' '
      return String.fromCodePoint(code)
    }
    const named = NAMED_ENTITIES[body.toLowerCase()]
    return named === undefined ? whole : named
  })
}

// Line clean-up shared by every description: trim each line, collapse runs of
// spaces, join a lone "-" bullet with the text that follows it, drop blank
// lines between consecutive bullets, and collapse blank runs to one blank line.
function tidyText(s: string): string {
  const lines = s
    .replace(/\r\n?/g, '\n')
    .replace(/ /g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim())
  const out: string[] = []
  let pendingBullet = false
  for (const line of lines) {
    if (line === '') {
      if (!pendingBullet) out.push('')
      continue
    }
    if (line === '-') {
      pendingBullet = true
      continue
    }
    const text = pendingBullet && !line.startsWith('- ') ? `- ${line}` : line
    pendingBullet = false
    if (text.startsWith('- ')) {
      // Remove blank lines between this bullet and a previous bullet.
      let i = out.length
      while (i > 0 && out[i - 1] === '') i--
      if (i > 0 && out[i - 1].startsWith('- ')) out.length = i
    }
    out.push(text)
  }
  const joined: string[] = []
  for (const line of out) {
    if (line === '' && (joined.length === 0 || joined[joined.length - 1] === '')) continue
    joined.push(line)
  }
  while (joined.length > 0 && joined[joined.length - 1] === '') joined.pop()
  return joined.join('\n')
}

export function htmlToText(html: string): string {
  if (typeof html !== 'string' || html === '') return ''
  let s = html
  // Greenhouse sends entity-escaped HTML ("&lt;p&gt;..."). Decode it once
  // first, but only when there is no real markup, so "a &lt; b" in normal
  // HTML is not turned into a tag.
  if (!s.includes('<') && /&lt;/i.test(s)) s = decodeEntities(s)
  s = s
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // Source whitespace is not meaningful in HTML.
    .replace(/\s+/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/li\s*>/gi, '\n')
    .replace(/<\/(p|h[1-6]|ul|ol|table|blockquote)\s*>/gi, '\n\n')
    .replace(/<\/?(p|div|h[1-6]|ul|ol|section|article|header|footer|blockquote|table|tr|pre)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
  return tidyText(decodeEntities(s))
}

// Cap by code points so the limit means the same thing in other languages.
function capText(s: string): string {
  if (s.length <= MAX_DESCRIPTION_CHARS) return s
  const points = Array.from(s)
  if (points.length <= MAX_DESCRIPTION_CHARS) return s
  return points.slice(0, MAX_DESCRIPTION_CHARS).join('').trimEnd()
}

// ---------------------------------------------------------------------------
// Parser helpers
// ---------------------------------------------------------------------------

type Obj = Record<string, unknown>

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

// Trim and collapse internal whitespace (titles, locations, names).
function oneLine(v: unknown): string {
  return str(v).replace(/\s+/g, ' ').trim()
}

function idString(v: unknown): string {
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return ''
}

// Epoch milliseconds or a date string -> ISO 8601 UTC ("2026-01-02T03:04:05.000Z").
function toIso(v: unknown): string | null {
  let ms: number
  if (typeof v === 'number') ms = v
  else if (typeof v === 'string' && v.trim() !== '') ms = Date.parse(v.trim())
  else return null
  if (!Number.isFinite(ms)) return null
  const d = new Date(ms)
  if (!Number.isFinite(d.getTime())) return null
  return d.toISOString()
}

// "acme-corp_inc" -> "Acme Corp Inc"
function tidyToken(token: string): string {
  return token
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ')
}

function companyFor(board: Board, feedName?: unknown): string {
  return oneLine(feedName) || oneLine(board.company) || tidyToken(str(board.token))
}

// Append "(Remote)" unless the location already says remote.
function withRemote(location: string, remote: boolean): string {
  if (!remote || /\bremote\b/i.test(location)) return location
  return location ? `${location} (Remote)` : 'Remote'
}

function build(
  ats: Ats,
  board: Board,
  fields: {
    id: unknown
    title: unknown
    company: string
    location: string
    url: unknown
    applyUrl: unknown
    description: string
    postedAt: unknown
  },
): NormalizedJob | null {
  const title = oneLine(fields.title)
  const url = cleanUrl(fields.url)
  if (!title || !url) return null
  return {
    ats,
    externalId: idString(fields.id),
    title,
    company: fields.company,
    location: fields.location,
    url,
    applyUrl: cleanUrl(fields.applyUrl) || url,
    description: capText(fields.description),
    postedAt: toIso(fields.postedAt),
  }
}

function collect(items: unknown, one: (item: Obj) => NormalizedJob | null): NormalizedJob[] {
  if (!Array.isArray(items)) return []
  const out: NormalizedJob[] = []
  for (const item of items) {
    if (!isObj(item)) continue
    try {
      const job = one(item)
      if (job) out.push(job)
    } catch {
      // A malformed item is skipped, never fatal.
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Parsers
// ---------------------------------------------------------------------------

export function parseGreenhouse(json: unknown, board: Board): NormalizedJob[] {
  if (!isObj(json)) return []
  return collect(json.jobs, (j) =>
    build('greenhouse', board, {
      id: j.id,
      title: j.title,
      company: companyFor(board, j.company_name),
      location: isObj(j.location) ? oneLine(j.location.name) : '',
      url: j.absolute_url,
      applyUrl: '',
      description: htmlToText(str(j.content)),
      postedAt: j.first_published ?? j.updated_at,
    }),
  )
}

export function parseLever(json: unknown, board: Board): NormalizedJob[] {
  return collect(json, (j) => {
    const cats = isObj(j.categories) ? j.categories : {}
    let location = oneLine(cats.location)
    if (!location && Array.isArray(cats.allLocations)) {
      location = cats.allLocations.map(oneLine).filter(Boolean).join('; ')
    }
    location = withRemote(location, str(j.workplaceType).toLowerCase() === 'remote')

    const parts: string[] = []
    parts.push(str(j.descriptionPlain).trim() ? tidyText(str(j.descriptionPlain)) : htmlToText(str(j.description)))
    if (Array.isArray(j.lists)) {
      for (const list of j.lists) {
        if (!isObj(list)) continue
        const heading = oneLine(list.text)
        const body = htmlToText(str(list.content))
        const section = [heading, body].filter(Boolean).join('\n')
        if (section) parts.push(section)
      }
    }
    parts.push(str(j.additionalPlain).trim() ? tidyText(str(j.additionalPlain)) : htmlToText(str(j.additional)))

    return build('lever', board, {
      id: j.id,
      title: j.text,
      company: companyFor(board),
      location,
      url: j.hostedUrl,
      applyUrl: j.applyUrl,
      description: parts.filter(Boolean).join('\n\n'),
      postedAt: j.createdAt,
    })
  })
}

export function parseAshby(json: unknown, board: Board): NormalizedJob[] {
  if (!isObj(json)) return []
  return collect(json.jobs, (j) => {
    if (j.isListed === false) return null
    // Ashby sets isRemote=true on many hybrid jobs, so workplaceType wins when
    // the feed has it; isRemote is only used when workplaceType is missing.
    const wt = str(j.workplaceType).toLowerCase()
    const remote = wt ? wt === 'remote' : j.isRemote === true
    return build('ashby', board, {
      id: j.id,
      title: j.title,
      company: companyFor(board),
      location: withRemote(oneLine(j.location), remote),
      url: j.jobUrl,
      applyUrl: j.applyUrl,
      description: str(j.descriptionPlain).trim() ? tidyText(str(j.descriptionPlain)) : htmlToText(str(j.descriptionHtml)),
      postedAt: j.publishedAt,
    })
  })
}

export function parseFeed(ats: Ats, json: unknown, board: Board): NormalizedJob[] {
  switch (ats) {
    case 'greenhouse':
      return parseGreenhouse(json, board)
    case 'lever':
      return parseLever(json, board)
    case 'ashby':
      return parseAshby(json, board)
    default:
      return []
  }
}

// ---------------------------------------------------------------------------
// Match score
// ---------------------------------------------------------------------------

export interface MatchPrefs {
  targetRole: string
  locations: string[]
  remoteOk: boolean
  excludeSeniority: string[]
}

// Words that say nothing about the role itself.
const STOPWORDS = new Set(['a', 'an', 'and', 'or', 'of', 'the', 'for', 'to', 'in', 'at', 'on', 'with'])

// Seniority and level words, ignored when comparing role tokens (they are
// handled by excludeSeniority instead).
const SENIORITY = new Set([
  'senior', 'sr', 'junior', 'jr', 'staff', 'principal', 'lead', 'head', 'chief',
  'director', 'vp', 'associate', 'intern', 'internship', 'entry', 'mid', 'level',
  'i', 'ii', 'iii', 'iv',
])

// Two adjacent tokens that mean one word.
const JOINED: Record<string, string> = {
  'front end': 'frontend',
  'back end': 'backend',
  'full stack': 'fullstack',
}

// Single-token equivalences.
const SYNONYMS: Record<string, string> = {
  developer: 'engineer',
  dev: 'engineer',
  programmer: 'engineer',
}

// Lower-case, split on anything that is not a-z or 0-9, join the JOINED pairs,
// map SYNONYMS.
function tokens(s: string): string[] {
  const raw = s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < raw.length; i++) {
    const pair = i + 1 < raw.length ? JOINED[`${raw[i]} ${raw[i + 1]}`] : undefined
    if (pair) {
      out.push(pair)
      i++
      continue
    }
    out.push(SYNONYMS[raw[i]] ?? raw[i])
  }
  return out
}

// True when needle's tokens appear consecutively in hay (token boundaries).
function containsSeq(hay: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > hay.length) return false
  for (let i = 0; i + needle.length <= hay.length; i++) {
    let ok = true
    for (let k = 0; k < needle.length; k++) {
      if (hay[i + k] !== needle[k]) {
        ok = false
        break
      }
    }
    if (ok) return true
  }
  return false
}

// matchScore formula (integers only; the Rust port must give identical numbers):
//
//   tokens(s)   = lower-case s, split on [^a-z0-9]+, join "front end" ->
//                 "frontend", "back end" -> "backend", "full stack" ->
//                 "fullstack", map developer/dev/programmer -> engineer.
//   role        = unique tokens(targetRole) minus STOPWORDS and SENIORITY
//   n           = |role|, o = number of role tokens present in tokens(title)
//   titlePts    = n == 0 ? 0 : floor(55 * o * o / (n * n))          (0..55)
//   locMatch    = (locations has no non-blank entry and !remoteOk)
//                 or any non-blank location's tokens appear consecutively
//                 in tokens(job.location)
//                 or (remoteOk and tokens(job.location) contains "remote")
//   locPts      = locMatch ? 45 : 0
//   penalty     = 50 if any excludeSeniority entry's tokens appear
//                 consecutively in tokens(title), else 0
//   score       = clamp(titlePts + locPts - penalty, 0, 100)
//
// So a full role match in a wanted location scores 100; a full role match in
// the wrong place scores 55; any excluded seniority word caps the score at 50;
// half the role tokens in a wanted place scores 13 + 45 = 58. All of those
// except the first fall below the default min_match of 60.
export function matchScore(job: Pick<NormalizedJob, 'title' | 'location'>, prefs: MatchPrefs): number {
  const titleTokens = tokens(str(job.title))
  const titleSet = new Set(titleTokens)
  const role = Array.from(new Set(tokens(str(prefs.targetRole)))).filter((t) => !STOPWORDS.has(t) && !SENIORITY.has(t))
  const n = role.length
  let o = 0
  for (const t of role) if (titleSet.has(t)) o++
  const titlePts = n === 0 ? 0 : Math.floor((55 * o * o) / (n * n))

  const locTokens = tokens(str(job.location))
  const wanted = (Array.isArray(prefs.locations) ? prefs.locations : []).map((l) => tokens(str(l))).filter((t) => t.length > 0)
  const locMatch =
    (wanted.length === 0 && !prefs.remoteOk) ||
    wanted.some((w) => containsSeq(locTokens, w)) ||
    (prefs.remoteOk === true && locTokens.includes('remote'))
  const locPts = locMatch ? 45 : 0

  // A word in the target role itself never excludes ("Manager" with target "Marketing Manager").
  const roleAll = tokens(str(prefs.targetRole))
  const excluded = (Array.isArray(prefs.excludeSeniority) ? prefs.excludeSeniority : [])
    .map((w) => tokens(str(w)))
    .filter((w) => w.length > 0 && !containsSeq(roleAll, w))
  const penalty = excluded.some((w) => containsSeq(titleTokens, w)) ? 50 : 0

  return Math.max(0, Math.min(100, titlePts + locPts - penalty))
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

export interface FetchOptions {
  fetchImpl?: typeof fetch
  now?: () => number
  timeoutMs?: number
}

// Successful fetches only, keyed by "ats:token".
const boardCache = new Map<string, { at: number; jobs: NormalizedJob[] }>()

export function clearBoardCache(): void {
  boardCache.clear()
}

export async function fetchBoard(board: Board, opts: FetchOptions = {}): Promise<NormalizedJob[]> {
  const url = boardApiUrl(board)
  const now = opts.now ?? Date.now
  const key = `${board.ats}:${board.token}`
  const hit = boardCache.get(key)
  if (hit && now() - hit.at < CACHE_TTL_MS) return hit.jobs.slice()
  if (hit) boardCache.delete(key)

  const doFetch = opts.fetchImpl ?? fetch
  const res = await doFetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  })
  if (!res.ok) {
    throw new Error(`${board.ats} board "${board.token}" returned HTTP ${res.status}`)
  }
  const json: unknown = await res.json()
  const jobs = parseFeed(board.ats, json, board)
  const t = now()
  // Drop expired entries so a long-running server does not keep every board ever fetched.
  for (const [k, v] of boardCache) if (t - v.at >= CACHE_TTL_MS) boardCache.delete(k)
  boardCache.set(key, { at: t, jobs })
  return jobs.slice()
}

export async function fetchBoards(
  boards: Board[],
  opts: FetchOptions = {},
): Promise<{ jobs: NormalizedJob[]; errors: { board: Board; error: string }[] }> {
  // ---- Remote fetcher seam (Phase 7) ------------------------------------
  // When SCOUT_URL support is added, call the remote service here first and
  // return its result; on any error fall through to the local fetches below.
  // Not implemented yet: behaviour is the local fetch only.
  // -----------------------------------------------------------------------

  const results = await Promise.all(
    boards.map(async (board) => {
      try {
        return { board, jobs: await fetchBoard(board, opts) }
      } catch (e) {
        return { board, error: e instanceof Error ? e.message : String(e) }
      }
    }),
  )
  const jobs: NormalizedJob[] = []
  const errors: { board: Board; error: string }[] = []
  for (const r of results) {
    if ('jobs' in r && r.jobs) jobs.push(...r.jobs)
    else errors.push({ board: r.board, error: r.error ?? 'unknown error' })
  }
  return { jobs, errors }
}
