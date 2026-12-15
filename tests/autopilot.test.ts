// Unit tests for lib/autopilot.ts. Everything is faked or pure: an in-memory
// store, a fake chat (no AI provider is called), a fake submit (no browser),
// fake PDF rendering and a fake digest sender. No network access at all.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as atsLib from '../lib/ats.ts'
import { matchScore } from '../lib/job-sources.ts'
import { detectJobSignals } from '../lib/job-signals.ts'
import type { NormalizedJob } from '../lib/job-sources.ts'
import { tailorForJob } from '../lib/tailor.ts'
import { planAnswers, questionHash, type ScannedField, type StoredAnswers } from '../lib/form-fill.ts'
import type { SubmitInput, SubmitResult } from '../lib/auto-submit.ts'
import {
  DRY_RUN_REASON,
  OFF_SITE_REASON,
  UNCONFIRMED_REASON,
  buildFormAnswerPrompt,
  checkApplyUrl,
  digestDue,
  inCooldown,
  isBlocklisted,
  normalizeCompany,
  parseFormAnswers,
  remainingCap,
  runForUserWith,
  runTickWith,
  selectNewJobs,
  emptyDiscoveryStats,
  visaFiltersFor,
  visaSkip,
  NO_SPONSORSHIP_REASON,
  CONTRACT_TYPE_REASONS,
  utcDay,
  type AppRow,
  type AutopilotChatRequest,
  type Deps,
  type DigestData,
  type NewRow,
  type Settings,
  type Store,
} from '../lib/autopilot.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const RESUME = fs.readFileSync(path.join(here, 'fixtures', 'ats', 'resume-backend.md'), 'utf8')
const JOB = fs.readFileSync(path.join(here, 'fixtures', 'ats', 'job-backend.txt'), 'utf8')
const MARKETING = fs.readFileSync(path.join(here, 'fixtures', 'ats', 'resume-marketing.md'), 'utf8')

const NOW = new Date('2026-12-14T12:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const USER = 'user-1'
const APPLY = 'https://job-boards.greenhouse.io/acme/jobs/1'

// ---------------------------------------------------------------------------
// Pure helpers

test('normalizeCompany strips punctuation and legal suffixes', () => {
  assert.equal(normalizeCompany('Acme, Inc.'), 'acme')
  assert.equal(normalizeCompany('ACME LLC'), 'acme')
  assert.equal(normalizeCompany('Acme Corp.'), 'acme')
  assert.equal(normalizeCompany('Acme Co'), 'acme')
  assert.equal(normalizeCompany('Müller GmbH'), 'müller')
  assert.equal(normalizeCompany('Northwind Labs Ltd'), 'northwind labs')
  assert.equal(normalizeCompany("O'Reilly Media, Inc"), 'oreilly media')
  assert.equal(normalizeCompany('Inc'), 'inc')
  assert.equal(normalizeCompany('  '), '')
})

test('isBlocklisted and inCooldown compare normalised names', () => {
  assert.equal(isBlocklisted('Acme, Inc.', ['acme']), true)
  assert.equal(isBlocklisted('acme', ['ACME LLC']), true)
  assert.equal(isBlocklisted('Acme Robotics', ['acme']), false)
  assert.equal(isBlocklisted('Acme', ['', '  ']), false)
  assert.equal(inCooldown('Acme Inc', ['acme']), true)
  assert.equal(inCooldown('Globex', ['acme']), false)
})

test('remainingCap', () => {
  assert.equal(remainingCap(20, 0), 20)
  assert.equal(remainingCap(20, 19), 1)
  assert.equal(remainingCap(20, 20), 0)
  assert.equal(remainingCap(5, 9), 0)
  assert.equal(remainingCap(Number.NaN, 0), 0)
})

test('utcDay and digestDue', () => {
  assert.equal(utcDay(new Date('2026-12-14T23:59:59Z')), '2026-12-14')
  assert.equal(digestDue(new Date('2026-12-14T22:59:00Z'), null, 23), false)
  assert.equal(digestDue(new Date('2026-12-14T23:00:00Z'), null, 23), true)
  assert.equal(digestDue(new Date('2026-12-14T23:30:00Z'), '2026-12-13', 23), true)
  assert.equal(digestDue(new Date('2026-12-14T23:30:00Z'), '2026-12-14', 23), false)
  assert.equal(digestDue(new Date('2026-12-14T05:00:00Z'), '2026-12-13', 0), true)
})

test('checkApplyUrl table', () => {
  const dev = { production: false }
  const prod = { production: true }
  const cases: [string, { production: boolean; extraHosts?: string[] }, boolean, boolean?][] = [
    ['https://boards.greenhouse.io/acme/jobs/1', prod, true],
    ['https://job-boards.greenhouse.io/acme/jobs/1', prod, true],
    ['https://job-boards.eu.greenhouse.io/acme/jobs/1', prod, true],
    ['https://jobs.lever.co/acme/1/apply', prod, true],
    ['https://jobs.eu.lever.co/acme/1/apply', prod, true],
    ['https://jobs.ashbyhq.com/acme/1/application', prod, true],
    ['http://jobs.lever.co/acme/1/apply', prod, false],
    ['https://jobs.lever.co:8443/acme', prod, false],
    ['https://user:pw@jobs.lever.co/acme', prod, false],
    ['https://acme.com/careers/apply', prod, false],
    ['https://evil.jobs.lever.co.attacker.net/x', prod, false],
    ['https://careers.acme.com/apply', { production: true, extraHosts: ['careers.acme.com'] }, true],
    ['http://127.0.0.1:4000/greenhouse', dev, true, true],
    ['http://localhost:4000/x', dev, true, true],
    ['http://[::1]:4000/x', dev, true, true],
    ['http://127.0.0.1:4000/greenhouse', prod, false],
    ['https://localhost/x', prod, false],
    ['http://10.0.0.5/x', dev, false],
    ['file:///etc/passwd', dev, false],
    ['javascript:alert(1)', dev, false],
    ['not a url', dev, false],
  ]
  for (const [url, opts, ok, loopback] of cases) {
    const r = checkApplyUrl(url, opts)
    assert.equal(r.ok, ok, `${url} ${JSON.stringify(opts)}`)
    if (r.ok) assert.equal(r.loopback, loopback === true, url)
    else assert.equal(r.reason, OFF_SITE_REASON)
  }
})

function job(over: Partial<NormalizedJob>): NormalizedJob {
  return {
    ats: 'greenhouse',
    externalId: over.url || 'x',
    title: 'Backend Engineer',
    company: 'Acme',
    location: 'Remote',
    url: 'https://boards.greenhouse.io/acme/jobs/1',
    applyUrl: 'https://boards.greenhouse.io/acme/jobs/1',
    description: JOB,
    postedAt: '2026-12-01T00:00:00.000Z',
    ...over,
  }
}

const PREFS = { targetRole: 'Backend Engineer', locations: ['Austin'], remoteOk: true, excludeSeniority: [] as string[] }

function select(jobs: NormalizedJob[], over: Partial<Parameters<typeof selectNewJobs>[0]> = {}) {
  return selectNewJobs({
    jobs,
    prefs: PREFS,
    matchScore,
    minMatch: 60,
    blocklist: [],
    cooldownCompanies: [],
    activeCompanies: [],
    knownUrls: [],
    slots: 30,
    ...over,
  })
}

test('selectNewJobs keeps one job per company: best score, then newest, then url', () => {
  const r = select([
    job({ company: 'Acme', url: 'u-a1', title: 'Frontend Engineer' }), // lower score
    job({ company: 'Acme Inc.', url: 'u-a2', postedAt: '2026-12-01T00:00:00.000Z' }),
    job({ company: 'ACME', url: 'u-a3', postedAt: '2026-12-05T00:00:00.000Z' }), // newest wins tie
    job({ company: 'Globex', url: 'u-g2' }),
    job({ company: 'Globex', url: 'u-g1' }), // same score and date: smaller url wins
  ])
  assert.deepEqual(r.map((x) => x.job.url).sort(), ['u-a3', 'u-g1'])
  assert.ok(r.every((x) => x.score === 100))
})

test('selectNewJobs drops known urls, low matches, blocklisted, cooling and active companies; respects slots', () => {
  const jobs = [
    job({ company: 'Known', url: 'u-known' }),
    job({ company: 'Low', url: 'u-low', title: 'Sales Manager', location: 'Paris' }),
    job({ company: 'Blocked LLC', url: 'u-blocked' }),
    job({ company: 'Cooling', url: 'u-cool' }),
    job({ company: 'Active', url: 'u-active' }),
    job({ company: 'Good1', url: 'u-good1' }),
    job({ company: 'Good2', url: 'u-good2', location: 'Berlin' }), // 55: title only
    job({ company: 'Good3', url: 'u-good3' }),
  ]
  const r = select(jobs, {
    knownUrls: ['u-known'],
    blocklist: ['blocked'],
    cooldownCompanies: ['Cooling Inc'],
    activeCompanies: ['active'],
  })
  assert.deepEqual(r.map((x) => x.job.url), ['u-good1', 'u-good3'])
  assert.deepEqual(select(jobs, { minMatch: 50 }).map((x) => x.job.company).includes('Good2'), true)
  assert.equal(select(jobs, { slots: 1 }).length, 1)
  assert.equal(select(jobs, { slots: 0 }).length, 0)
  assert.equal(select(jobs, { slots: -3 }).length, 0)
})

test('selectNewJobs reports why listings were left out', () => {
  const stats = emptyDiscoveryStats(3, 9)
  const r = select(
    [
      job({ company: 'Known', url: 'u-known' }),
      job({ company: 'Low', url: 'u-low', title: 'Sales Manager', location: 'Paris' }),
      job({ company: 'Blocked LLC', url: 'u-blocked' }),
      job({ company: 'Cooling', url: 'u-cool' }),
      job({ company: 'Active', url: 'u-active' }),
      job({ company: 'Good1', url: 'u-good1' }),
      job({ company: 'Good1', url: 'u-good1b', postedAt: '2026-11-01T00:00:00.000Z' }),
      job({ company: 'Good2', url: 'u-good2' }),
      job({ company: 'Good3', url: 'u-good3' }),
    ],
    {
      knownUrls: ['u-known'],
      blocklist: ['blocked'],
      cooldownCompanies: ['Cooling Inc'],
      activeCompanies: ['active'],
      slots: 2,
      stats,
    },
  )
  assert.equal(r.length, 2)
  assert.deepEqual(stats, {
    boards: 3, listings: 9, notMatching: 1, alreadySeen: 1, blocked: 1, cooling: 1, sameCompany: 2, noRoom: 1,
    noSponsorship: 0, contractType: 0,
  })
})

// ---------------------------------------------------------------------------
// Visa-friendly filters

const NO_SPONSOR = `${JOB}\nWe are unable to sponsor visas for this role.`
const C2C = `${JOB}\nContract role. C2C welcome.`
const CONTRACT = `${JOB}\nThis is a 6 month contract role.`
const VISA_OFF = { skipNoSponsorship: false, contractFilter: 'include_all' as const, preferCapExempt: false }
const visa = (over: Partial<typeof VISA_OFF> | { contractFilter: string }) => ({ ...VISA_OFF, ...over, signals: detectJobSignals }) as NonNullable<Parameters<typeof selectNewJobs>[0]['visa']>

test('visaFiltersFor: the sponsorship skip is on only for users who need sponsorship', () => {
  const base = { skip_no_sponsorship: true, contract_filter: 'include_all' as const, prefer_cap_exempt: false }
  assert.equal(visaFiltersFor({ ...base, answers: { sponsorship: 'yes' } }).skipNoSponsorship, true)
  assert.equal(visaFiltersFor({ ...base, answers: { sponsorship: 'no' } }).skipNoSponsorship, false)
  assert.equal(visaFiltersFor({ ...base, answers: {} }).skipNoSponsorship, false)
  assert.equal(visaFiltersFor({ ...base, skip_no_sponsorship: false, answers: { sponsorship: 'yes' } }).skipNoSponsorship, false)
  assert.deepEqual(visaFiltersFor({ ...base, contract_filter: 'only_c2c', prefer_cap_exempt: true, answers: {} }), {
    skipNoSponsorship: false, contractFilter: 'only_c2c', preferCapExempt: true,
  })
})

test('visaSkip: each contract setting, and unknown sponsorship is never skipped', () => {
  const sig = (sponsorship: string, contractType: string) => ({ sponsorship, contractType, capExempt: null }) as ReturnType<typeof detectJobSignals>
  const on = { ...VISA_OFF, skipNoSponsorship: true }
  assert.equal(visaSkip(sig('no', 'full_time'), on), 'noSponsorship')
  assert.equal(visaSkip(sig('unknown', 'full_time'), on), null)
  assert.equal(visaSkip(sig('yes', 'full_time'), on), null)
  assert.equal(visaSkip(sig('no', 'full_time'), VISA_OFF), null)
  const cases: [string, string[]][] = [
    ['include_all', []],
    ['only_c2c', ['w2_only', 'contract', 'full_time']],
    ['exclude_c2c', ['c2c']],
    ['exclude_all_contract', ['c2c', 'contract']],
  ]
  for (const [contractFilter, dropped] of cases) {
    for (const t of ['c2c', 'w2_only', 'contract', 'full_time']) {
      const got = visaSkip(sig('unknown', t), { ...VISA_OFF, contractFilter } as typeof VISA_OFF)
      assert.equal(got, dropped.includes(t) ? 'contractType' : null, `${contractFilter} / ${t}`)
    }
  }
})

test('selectNewJobs: skips no-sponsorship and contract-type listings and counts them', () => {
  const jobs = [
    job({ company: 'NoSpons', url: 'u-nos', description: NO_SPONSOR }),
    job({ company: 'Corp2Corp', url: 'u-c2c', description: C2C }),
    job({ company: 'Temp', url: 'u-con', description: CONTRACT }),
    job({ company: 'Plain', url: 'u-plain' }),
    // Does not match the role: counted as not matching, not as no sponsorship.
    job({ company: 'Low', url: 'u-low', title: 'Sales Manager', location: 'Paris', description: NO_SPONSOR }),
  ]
  const urls = (v: ReturnType<typeof visa>, stats = emptyDiscoveryStats()) => ({
    urls: select(jobs, { visa: v, stats }).map((x) => x.job.url).sort(),
    stats,
  })
  // No visa filters given, or all off: nothing is dropped.
  assert.equal(select(jobs).length, 4)
  assert.equal(urls(visa({})).urls.length, 4)

  const a = urls(visa({ skipNoSponsorship: true }))
  assert.deepEqual(a.urls, ['u-c2c', 'u-con', 'u-plain'])
  assert.equal(a.stats.noSponsorship, 1)
  assert.equal(a.stats.notMatching, 1)
  assert.equal(a.stats.contractType, 0)

  const b = urls(visa({ contractFilter: 'only_c2c' }))
  assert.deepEqual(b.urls, ['u-c2c'])
  assert.equal(b.stats.contractType, 3)

  assert.deepEqual(urls(visa({ contractFilter: 'exclude_c2c' })).urls, ['u-con', 'u-nos', 'u-plain'])
  const d = urls(visa({ contractFilter: 'exclude_all_contract', skipNoSponsorship: true }))
  assert.deepEqual(d.urls, ['u-plain'])
  assert.equal(d.stats.noSponsorship, 1)
  assert.equal(d.stats.contractType, 2)
})

test('selectNewJobs: likely cap-exempt employers sort first only when preferred', () => {
  const jobs = [
    job({ company: 'Acme', url: 'u-acme' }),
    job({ company: 'Globex', url: 'u-globex' }),
    job({ company: 'Stanford University', url: 'u-uni', location: 'Berlin' }), // 55: lower score
  ]
  const off = select(jobs, { minMatch: 50, visa: visa({}) }).map((x) => x.job.url)
  assert.deepEqual(off, ['u-acme', 'u-globex', 'u-uni'])
  const on = select(jobs, { minMatch: 50, visa: visa({ preferCapExempt: true }) }).map((x) => x.job.url)
  assert.deepEqual(on, ['u-uni', 'u-acme', 'u-globex'])
  // With one free slot the cap-exempt employer takes it.
  assert.deepEqual(select(jobs, { minMatch: 50, slots: 1, visa: visa({ preferCapExempt: true }) }).map((x) => x.job.url), ['u-uni'])
})

test('parseFormAnswers tolerates fences and chatter', () => {
  assert.deepEqual(parseFormAnswers('["a","b"]', 2), ['a', 'b'])
  assert.deepEqual(parseFormAnswers('Sure! Here you go:\n```json\n["one", "two"]\n```\nThanks', 2), ['one', 'two'])
  assert.deepEqual(parseFormAnswers('["only one"]', 3), ['only one', '', ''])
  assert.deepEqual(parseFormAnswers('[1, null, "x"]', 3), ['', '', 'x'])
  assert.deepEqual(parseFormAnswers('no json here', 2), ['', ''])
  assert.deepEqual(parseFormAnswers('[broken', 1), [''])
  const long = Array.from({ length: 200 }, () => 'word').join(' ')
  assert.equal(parseFormAnswers(JSON.stringify([long]), 1)[0].split(' ').length, 120)
})

test('buildFormAnswerPrompt numbers the questions, caps the resume and states the rules', () => {
  const p = buildFormAnswerPrompt({
    resume: 'x'.repeat(10000),
    jobTitle: 'Backend Engineer',
    company: 'Acme',
    questions: ['Why this role?', 'Tell us about a project'],
  })
  assert.match(p.user, /JOB: Backend Engineer at Acme/)
  assert.match(p.user, /1\. Why this role\?\n2\. Tell us about a project/)
  assert.ok(p.user.length < 6300)
  assert.match(p.system, /JSON array/)
  assert.match(p.system, /UNKNOWN/)
  assert.match(p.system, /120 words/)
  assert.match(p.system, /Do not name the company/)
})

// ---------------------------------------------------------------------------
// In-memory store and fake deps

let idSeq = 0

function makeRow(over: Partial<AppRow>): AppRow {
  idSeq++
  return {
    id: `row-${idSeq}`,
    user_id: USER,
    job_id: `job-${idSeq}`,
    company: 'Acme',
    title: 'Backend Engineer',
    location: 'Remote',
    url: `https://boards.greenhouse.io/acme/jobs/${idSeq}`,
    apply_url: APPLY,
    ats: 'greenhouse',
    description: JOB,
    status: 'queued',
    reason: null,
    match_score: 100,
    ats_score: null,
    tries: 0,
    resume_md: null,
    cover_note: null,
    pdf_path: null,
    screenshot_path: null,
    tokens_used: 0,
    created_at: new Date(NOW.getTime() - DAY),
    updated_at: new Date(NOW.getTime() - DAY),
    applied_at: null,
    attempted_at: null,
    dry_run: false,
    ...over,
  }
}

function settings(over: Partial<Settings> = {}): Settings {
  return {
    user_id: USER,
    enabled: true,
    consent_at: new Date('2026-12-01T00:00:00Z'),
    daily_cap: 20,
    min_ats: 80,
    min_match: 60,
    blocklist: [],
    answers: ANSWERS,
    last_digest_on: null,
    remote_ok: true,
    exclude_seniority: [],
    skip_no_sponsorship: true,
    contract_filter: 'include_all',
    prefer_cap_exempt: false,
    ...over,
  }
}

const ANSWERS: StoredAnswers = { fullName: 'Priya Raman', email: 'priya@example.com', phone: '+1 555 0100' }

class MemStore implements Store {
  rows: AppRow[] = []
  settings = new Map<string, Settings>()
  profiles = new Map<string, { resume_text: string | null; target_role: string | null; preferred_locations: string | null }>()
  cache = new Map<string, Record<string, string>>()
  locked = new Set<string>()
  calls: string[] = []
  clock: () => Date = () => NOW

  async getSettings(userId: string) {
    this.calls.push('getSettings')
    return this.settings.get(userId) ?? null
  }
  async getProfile(userId: string) {
    this.calls.push('getProfile')
    return this.profiles.get(userId) ?? null
  }
  async withUserLock<T>(userId: string, fn: () => Promise<T>) {
    this.calls.push('lock')
    if (this.locked.has(userId)) return { ok: false as const }
    this.locked.add(userId)
    try {
      return { ok: true as const, value: await fn() }
    } finally {
      this.locked.delete(userId)
    }
  }
  async countUsedToday(userId: string, start: Date, end: Date) {
    const inR = (d: Date | null) => !!d && d >= start && d < end
    return this.rows.filter((r) => r.user_id === userId && (inR(r.applied_at) || (r.dry_run && inR(r.attempted_at)))).length
  }
  async listBoards() {
    this.calls.push('listBoards')
    return [{ ats: 'greenhouse' as const, token: 'acme' }]
  }
  async recentAppliedCompanies(userId: string, since: Date) {
    return this.rows.filter((r) => r.user_id === userId && r.applied_at && r.applied_at >= since).map((r) => r.company)
  }
  async activeCompanies(userId: string) {
    return this.rows.filter((r) => r.user_id === userId && (r.status === 'queued' || r.status === 'tailored')).map((r) => r.company)
  }
  async countActive(userId: string) {
    return this.rows.filter((r) => r.user_id === userId && (r.status === 'queued' || r.status === 'tailored')).length
  }
  async knownUrls(userId: string, urls: string[]) {
    return this.rows.filter((r) => r.user_id === userId && urls.includes(r.url)).map((r) => r.url)
  }
  async insertQueued(userId: string, rows: NewRow[]) {
    this.calls.push('insertQueued')
    let n = 0
    for (const r of rows) {
      if (this.rows.some((x) => x.user_id === userId && x.url === r.url)) continue
      this.rows.push(makeRow({ ...r, user_id: userId, created_at: this.clock(), updated_at: this.clock() }))
      n++
    }
    return n
  }
  async listWork(userId: string, limit: number) {
    return this.rows
      .filter((r) => r.user_id === userId && (r.status === 'tailored' || r.status === 'queued'))
      .sort(
        (a, b) =>
          (a.status === 'tailored' ? 0 : 1) - (b.status === 'tailored' ? 0 : 1) ||
          (b.match_score ?? -1) - (a.match_score ?? -1) ||
          a.created_at.getTime() - b.created_at.getTime(),
      )
      .slice(0, limit)
      .map((r) => ({ ...r }))
  }
  async updateRow(userId: string, id: string, patch: Partial<AppRow>) {
    this.calls.push('updateRow')
    const r = this.rows.find((x) => x.user_id === userId && x.id === id)
    if (r) Object.assign(r, patch, { updated_at: this.clock() })
  }
  async getCachedAnswers(userId: string, hashes: string[]) {
    const all = this.cache.get(userId) ?? {}
    const out: Record<string, string> = {}
    for (const h of hashes) if (h in all) out[h] = all[h]
    return out
  }
  async saveCachedAnswers(userId: string, entries: { hash: string; question: string; answer: string }[]) {
    const all = this.cache.get(userId) ?? {}
    for (const e of entries) all[e.hash] = e.answer
    this.cache.set(userId, all)
  }
  async listDay(userId: string, start: Date, end: Date) {
    const inR = (d: Date | null) => !!d && d >= start && d < end
    return this.rows.filter((r) => r.user_id === userId && (inR(r.updated_at) || inR(r.applied_at)))
  }
  async setLastDigest(userId: string, day: string) {
    const s = this.settings.get(userId)
    if (s) s.last_digest_on = day
  }
  async getContact() {
    return { name: 'Account Name', email: 'account@example.com' }
  }
  async listEnabledUserIds() {
    return Array.from(this.settings.values())
      .filter((s) => s.enabled && s.consent_at)
      .map((s) => s.user_id)
  }
  row(id: string) {
    return this.rows.find((r) => r.id === id)!
  }
}

class FakeQuota extends Error {}

const FIELDS_SIMPLE: ScannedField[] = [
  { id: 'name', label: 'Full name *', name: 'name', type: 'text', required: true, options: [] },
  { id: 'email', label: 'Email *', name: 'email', type: 'email', required: true, options: [] },
  { id: 'resume', label: 'Resume/CV', name: 'resume', type: 'file', required: true, options: [] },
]
const OPEN_Q: ScannedField = { id: 'why', label: 'Why do you want this role? *', name: 'why', type: 'textarea', required: true, options: [] }
const SELECT_Q: ScannedField = {
  id: 'clearance', label: 'Do you hold a security clearance? *', name: 'clearance', type: 'select', required: true, options: ['Yes', 'No'],
}

const TAILOR_REPLY = `${RESUME}\n---COVER NOTE---\nI build backend services in TypeScript on Node.js and run them on AWS.`
const GOOD_ANSWER = 'I enjoy building reliable payment services in TypeScript and Node.js, and I like calm on-call rotations.'

interface Harness {
  deps: Deps
  store: MemStore
  chatCalls: AutopilotChatRequest[]
  submitCalls: { input: Omit<SubmitInput, 'scriptPath'>; reply: unknown }[]
  renders: string[]
  digests: DigestData[]
  logs: string[]
}

interface HarnessOpts {
  jobs?: NormalizedJob[]
  fields?: ScannedField[]
  captcha?: boolean
  /** Result after the answer callback returned fills. Default: a dry run. */
  afterFill?: () => Partial<SubmitResult>
  chat?: (req: AutopilotChatRequest) => Promise<{ text: string; tokens: number; shared?: boolean }>
  classifyAiError?: (e: unknown) => Deps['classifyAiError'] extends (e: infer _E) => infer R ? R : never
  formAnswer?: string
  env?: Record<string, string | undefined>
  now?: () => Date
}

function harness(opts: HarnessOpts = {}, store = new MemStore()): Harness {
  const h: Harness = { deps: null as unknown as Deps, store, chatCalls: [], submitCalls: [], renders: [], digests: [], logs: [] }
  const files = new Set<string>()
  h.deps = {
    store,
    now: opts.now ?? (() => NOW),
    env: opts.env ?? { NODE_ENV: 'test' },
    fetchJobs: async () => ({ jobs: opts.jobs ?? [], errors: [] }),
    matchScore,
    jobSignals: detectJobSignals,
    ats: atsLib,
    tailor: tailorForJob,
    chat: async (_userId, req) => {
      h.chatCalls.push(req)
      if (opts.chat) return opts.chat(req)
      if (req.task === 'form_answer') return { text: opts.formAnswer ?? JSON.stringify([GOOD_ANSWER]), tokens: 5 }
      return { text: TAILOR_REPLY, tokens: 100 }
    },
    classifyAiError: opts.classifyAiError ?? ((e) => (e instanceof FakeQuota ? 'quota' : 'other')),
    renderPdf: async ({ outputPath }) => {
      h.renders.push(outputPath)
      files.add(outputPath)
      return outputPath
    },
    submit: async (input) => {
      const fields = opts.fields ?? FIELDS_SIMPLE
      const reply = await input.answer(fields, { captcha: opts.captcha === true, url: input.applyUrl })
      h.submitCalls.push({ input, reply })
      const base: SubmitResult = {
        status: 'needs_user', reason: null, screenshotPath: input.screenshotPath, submitted: false, fields,
        blocked: 0, filled: [], submitControl: { found: true, text: 'Submit' }, invalid: [],
      }
      if ('needsUser' in reply) return { ...base, reason: reply.needsUser }
      return { ...base, status: 'dry_run', ...(opts.afterFill ? opts.afterFill() : {}) }
    },
    planAnswers,
    questionHash,
    pathsFor: (row) => ({ pdfPath: `/out/${row.id}.pdf`, screenshotPath: `/out/${row.id}.png` }),
    fileExists: (p) => files.has(p),
    sendDigest: async (d) => {
      h.digests.push(d)
      return true
    },
    log: (m) => h.logs.push(m),
  }
  if (!store.settings.has(USER)) store.settings.set(USER, settings())
  if (!store.profiles.has(USER)) store.profiles.set(USER, { resume_text: RESUME, target_role: 'Backend Engineer', preferred_locations: 'Austin, TX; Remote' })
  return h
}

function filledIds(reply: unknown): string[] {
  return reply && typeof reply === 'object' && 'fills' in reply ? (reply as { fills: { id: string }[] }).fills.map((f) => f.id) : []
}

// ---------------------------------------------------------------------------
// Gate

test('disabled or no consent does nothing', async () => {
  for (const s of [settings({ enabled: false }), settings({ consent_at: null })]) {
    const store = new MemStore()
    store.settings.set(USER, s)
    const h = harness({ jobs: [job({})] }, store)
    const r = await runForUserWith(h.deps, USER)
    assert.equal(r.ran, false)
    assert.equal(r.reason, s.enabled ? 'no_consent' : 'disabled')
    assert.deepEqual(store.calls, ['getSettings'])
    assert.equal(h.chatCalls.length, 0)
  }
  const empty = new MemStore()
  const h = harness({}, empty)
  empty.settings.clear()
  assert.equal((await runForUserWith(h.deps, USER)).reason, 'disabled')
})

test('lock held, no resume, no role', async () => {
  const h = harness({ jobs: [job({})] })
  h.store.locked.add(USER)
  assert.equal((await runForUserWith(h.deps, USER)).reason, 'locked')
  assert.equal(h.store.rows.length, 0)
  h.store.locked.clear()
  h.store.profiles.set(USER, { resume_text: ' ', target_role: 'x', preferred_locations: null })
  assert.equal((await runForUserWith(h.deps, USER)).reason, 'no_resume')
  h.store.profiles.set(USER, { resume_text: RESUME, target_role: '', preferred_locations: null })
  assert.equal((await runForUserWith(h.deps, USER)).reason, 'no_role')
  assert.equal(h.store.rows.length, 0)
})

// ---------------------------------------------------------------------------
// Full path

test('discover, tailor, dry run: needs_user with dry_run, counted against the cap', async () => {
  const h = harness({ jobs: [job({ url: 'https://boards.greenhouse.io/acme/jobs/77', applyUrl: APPLY })] })
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.ran, true)
  assert.equal(r.discovered, 1)
  assert.equal(r.tailored, 1)
  assert.equal(r.dryRuns, 1)
  assert.equal(r.usedToday, 1)
  assert.equal(r.remaining, 19)
  const row = h.store.rows[0]
  assert.equal(row.status, 'needs_user')
  assert.equal(row.reason, DRY_RUN_REASON)
  assert.equal(row.dry_run, true)
  assert.equal(row.attempted_at?.getTime(), NOW.getTime())
  assert.equal(row.applied_at, null)
  assert.equal(row.screenshot_path, `/out/${row.id}.png`)
  assert.equal(row.pdf_path, `/out/${row.id}.pdf`)
  assert.equal(row.match_score, 100)
  assert.ok(row.ats_score! >= 80)
  assert.equal(h.chatCalls.filter((c) => c.task === 'tailor').length, 1)
  assert.equal(h.submitCalls.length, 1)
  assert.equal(h.submitCalls[0].input.dryRun, true)
  assert.equal(h.submitCalls[0].input.allowHosts, null)
  assert.deepEqual(filledIds(h.submitCalls[0].reply).sort(), ['email', 'name', 'resume'])
  // Second run: the row left the queue, nothing new happens.
  const r2 = await runForUserWith(h.deps, USER)
  assert.equal(r2.processed, 0)
  assert.equal(h.chatCalls.length, 1)
  assert.equal(h.submitCalls.length, 1)
})

test('live applied result sets applied_at and status applied', async () => {
  const h = harness({ afterFill: () => ({ status: 'applied', submitted: true }) })
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME, cover_note: 'Hi' }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.applied, 1)
  const row = h.store.rows[0]
  assert.equal(row.status, 'applied')
  assert.equal(row.applied_at?.getTime(), NOW.getTime())
  assert.equal(row.dry_run, false)
})

// ---------------------------------------------------------------------------
// Cap

test('cap: loop stops when the cap is reached; dry runs count', async () => {
  const h = harness()
  h.store.settings.set(USER, settings({ daily_cap: 2 }))
  // One dry run already today.
  h.store.rows.push(makeRow({ company: 'Old', status: 'needs_user', dry_run: true, attempted_at: new Date(NOW.getTime() - 3600_000) }))
  for (const c of ['A', 'B', 'C']) h.store.rows.push(makeRow({ company: c, status: 'tailored', resume_md: RESUME, cover_note: '' }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(h.submitCalls.length, 1)
  assert.equal(r.dryRuns, 1)
  assert.equal(r.usedToday, 2)
  assert.equal(r.remaining, 0)
  assert.equal(h.store.rows.filter((x) => x.status === 'tailored').length, 2)
  // Cap used up: no discovery, no processing.
  const again = harness({ jobs: [job({ company: 'Fresh', url: 'u-fresh' })] }, h.store)
  const before = h.store.calls.length
  const r2 = await runForUserWith(again.deps, USER)
  assert.equal(r2.discovered, 0)
  assert.equal(r2.processed, 0)
  assert.ok(!h.store.calls.slice(before).includes('listBoards'))
})

test('cap: a dry run from yesterday does not count', async () => {
  const h = harness()
  h.store.settings.set(USER, settings({ daily_cap: 1 }))
  h.store.rows.push(makeRow({ company: 'Old', status: 'needs_user', dry_run: true, attempted_at: new Date(NOW.getTime() - DAY) }))
  h.store.rows.push(makeRow({ company: 'A', status: 'tailored', resume_md: RESUME }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.dryRuns, 1)
  assert.equal(r.remaining, 0)
})

test('unconfirmed submit counts against the cap, sets applied_at and is never retried', async () => {
  for (const status of ['needs_user', 'failed'] as const) {
    const h = harness({ afterFill: () => ({ status, submitted: true, reason: 'no confirmation seen' }) })
    h.store.settings.set(USER, settings({ daily_cap: 1 }))
    h.store.rows.push(makeRow({ company: 'A', status: 'tailored', resume_md: RESUME }))
    h.store.rows.push(makeRow({ company: 'B', status: 'tailored', resume_md: RESUME }))
    const r = await runForUserWith(h.deps, USER)
    assert.equal(h.submitCalls.length, 1, status)
    assert.equal(r.usedToday, 1)
    assert.equal(r.remaining, 0)
    const row = h.store.rows.find((x) => x.company === 'A')!
    assert.equal(row.status, 'needs_user')
    assert.ok(row.reason!.startsWith(UNCONFIRMED_REASON), row.reason!)
    assert.equal(row.applied_at?.getTime(), NOW.getTime())
    // Next day with fresh capacity: row A is never touched again.
    const next = harness({ now: () => new Date(NOW.getTime() + DAY) }, h.store)
    await runForUserWith(next.deps, USER)
    assert.equal(next.submitCalls.length, 1)
    assert.equal(next.submitCalls[0].input.screenshotPath, `/out/${h.store.rows.find((x) => x.company === 'B')!.id}.png`)
  }
})

test('failed without submit: row failed with the reason, not retried', async () => {
  const h = harness({ afterFill: () => ({ status: 'failed', submitted: false, reason: 'script timed out' }) })
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.failed, 1)
  assert.equal(h.store.rows[0].status, 'failed')
  assert.equal(h.store.rows[0].reason, 'script timed out')
  assert.equal(r.usedToday, 0)
  await runForUserWith(h.deps, USER)
  assert.equal(h.submitCalls.length, 1)
})

// ---------------------------------------------------------------------------
// Cooldown and blocklist

test('cooldown at discovery: applied 29 days ago blocks, 31 days ago allows', async () => {
  for (const [days, expected] of [[29, 0], [31, 1]] as const) {
    const h = harness({ jobs: [job({ company: 'Acme Inc', url: `u-new-${days}` })] })
    h.store.settings.set(USER, settings({ daily_cap: 5 }))
    h.store.rows.push(makeRow({ company: 'ACME', status: 'applied', applied_at: new Date(NOW.getTime() - days * DAY) }))
    // Batch 0: discovery only.
    h.deps.env = { NODE_ENV: 'test', AUTOPILOT_BATCH: '0' }
    const r = await runForUserWith(h.deps, USER)
    assert.equal(r.discovered, expected, `${days} days`)
  }
})

test('cooldown re-checked at processing time', async () => {
  const h = harness()
  h.store.rows.push(makeRow({ company: 'Acme', status: 'applied', applied_at: new Date(NOW.getTime() - 29 * DAY) }))
  h.store.rows.push(makeRow({ company: 'Acme, Inc.', status: 'tailored', resume_md: RESUME }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.skipped, 1)
  assert.equal(h.submitCalls.length, 0)
  assert.match(h.store.rows[1].reason!, /applied to Acme, Inc\. in the last 30 days/)
})

test('two rows for one company in one run: the second waits for the cooldown', async () => {
  const h = harness()
  h.store.rows.push(makeRow({ company: 'Acme', status: 'tailored', resume_md: RESUME }))
  h.store.rows.push(makeRow({ company: 'acme llc', status: 'tailored', resume_md: RESUME }))
  await runForUserWith(h.deps, USER)
  assert.equal(h.submitCalls.length, 1)
  assert.equal(h.store.rows[1].status, 'skipped')
})

test('blocklist applied at discovery and again at processing', async () => {
  const h = harness({ jobs: [job({ company: 'Globex Corp', url: 'u-globex' })] })
  h.store.settings.set(USER, settings({ blocklist: ['globex'] }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.discovered, 0)

  const h2 = harness()
  h2.store.rows.push(makeRow({ company: 'Initech', status: 'queued' }))
  h2.store.settings.set(USER, settings({ blocklist: ['INITECH LLC'] }))
  const r2 = await runForUserWith(h2.deps, USER)
  assert.equal(r2.skipped, 1)
  assert.match(h2.store.rows[0].reason!, /blocklist/)
  assert.equal(h2.chatCalls.length, 0)
})

test('visa filters at discovery: skipped listings are counted in the run summary', async () => {
  const jobs = [
    job({ company: 'NoSpons', url: 'u-nos', description: NO_SPONSOR }),
    job({ company: 'Corp2Corp', url: 'u-c2c', description: C2C }),
    job({ company: 'Plain', url: 'u-plain' }),
  ]
  const env = { NODE_ENV: 'test', AUTOPILOT_BATCH: '0' }
  // Needs sponsorship: the default setting leaves the no-sponsorship listing out.
  const h = harness({ jobs, env })
  h.store.settings.set(USER, settings({ answers: { ...ANSWERS, sponsorship: 'yes' }, contract_filter: 'exclude_c2c' }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.discovered, 1)
  assert.deepEqual(h.store.rows.map((x) => x.url), ['u-plain'])
  assert.equal(r.checked!.noSponsorship, 1)
  assert.equal(r.checked!.contractType, 1)

  // Does not need sponsorship (or never answered): nothing is left out.
  for (const answers of [{ ...ANSWERS, sponsorship: 'no' as const }, ANSWERS]) {
    const h2 = harness({ jobs, env })
    h2.store.settings.set(USER, settings({ answers }))
    const r2 = await runForUserWith(h2.deps, USER)
    assert.equal(r2.discovered, 3)
    assert.equal(r2.checked!.noSponsorship, 0)
  }
  // Needs sponsorship but turned the skip off.
  const h3 = harness({ jobs, env })
  h3.store.settings.set(USER, settings({ answers: { ...ANSWERS, sponsorship: 'yes' }, skip_no_sponsorship: false }))
  assert.equal((await runForUserWith(h3.deps, USER)).discovered, 3)
})

test('visa filters re-checked at processing: rows queued before the setting changed are skipped, not tailored', async () => {
  const h = harness()
  h.store.rows.push(makeRow({ company: 'NoSpons', url: 'u-nos', status: 'queued', description: NO_SPONSOR }))
  h.store.rows.push(makeRow({ company: 'Corp2Corp', url: 'u-c2c', status: 'queued', description: C2C }))
  h.store.settings.set(USER, settings({ answers: { ...ANSWERS, sponsorship: 'yes' }, contract_filter: 'exclude_all_contract' }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.skipped, 2)
  assert.equal(h.chatCalls.length, 0)
  const reason = (url: string) => h.store.rows.find((x) => x.url === url)!.reason
  assert.equal(reason('u-nos'), NO_SPONSORSHIP_REASON)
  assert.equal(reason('u-c2c'), CONTRACT_TYPE_REASONS.exclude_all_contract)
})

test('discovery: one per company, known urls dropped, min_match and queue limit', async () => {
  const jobs = [
    job({ company: 'A', url: 'u-a1' }),
    job({ company: 'A', url: 'u-a2' }),
    job({ company: 'B', url: 'u-b' }),
    job({ company: 'C', url: 'u-c', title: 'Office Manager' }),
    job({ company: 'D', url: 'u-known' }),
    job({ company: 'E', url: 'u-e' }),
  ]
  const h = harness({ jobs, env: { NODE_ENV: 'test', AUTOPILOT_BATCH: '0', AUTOPILOT_QUEUE_MAX: '3' } })
  h.store.rows.push(makeRow({ company: 'Z', url: 'u-known', status: 'skipped' }))
  h.store.rows.push(makeRow({ company: 'Q', status: 'queued' }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.discovered, 2) // queue max 3, one already active
  const queued = h.store.rows.filter((x) => x.status === 'queued').map((x) => x.company).sort()
  assert.equal(queued.length, 3)
  assert.ok(!queued.includes('C'))
  assert.ok(!h.store.rows.some((x) => x.company === 'D'))
  assert.equal(h.store.rows.filter((x) => x.company === 'A').length <= 1, true)
})

test('board errors are logged and never fatal', async () => {
  const h = harness()
  h.deps.fetchJobs = async () => ({ jobs: [job({ url: 'u-ok' })], errors: [{ board: { ats: 'lever', token: 'x' }, error: 'HTTP 404' }] })
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.boardErrors, 1)
  assert.equal(r.discovered, 1)
  assert.ok(h.logs.some((l) => /lever:x failed: HTTP 404/.test(l)))
  const h2 = harness()
  h2.deps.fetchJobs = async () => {
    throw new Error('network down')
  }
  assert.equal((await runForUserWith(h2.deps, USER)).ran, true)
})

// ---------------------------------------------------------------------------
// AI and tailoring

test('achievable score below min_ats: skipped with zero AI calls', async () => {
  const h = harness()
  h.store.profiles.set(USER, { resume_text: MARKETING, target_role: 'Backend Engineer', preferred_locations: null })
  h.store.rows.push(makeRow({ status: 'queued' }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.skipped, 1)
  assert.match(h.store.rows[0].reason!, /^Best possible ATS score \d+ is below your minimum 80$/)
  assert.equal(h.chatCalls.length, 0)
  assert.equal(h.submitCalls.length, 0)
})

test('queued row older than 14 days is skipped', async () => {
  const h = harness()
  h.store.rows.push(makeRow({ status: 'queued', created_at: new Date(NOW.getTime() - 15 * DAY) }))
  await runForUserWith(h.deps, USER)
  assert.equal(h.store.rows[0].status, 'skipped')
  assert.equal(h.store.rows[0].reason, 'The listing sat in the queue for more than 14 days')
  assert.equal(h.chatCalls.length, 0)
})

test('quota error stops the loop and leaves rows queued', async () => {
  const h = harness({
    chat: async () => {
      throw new FakeQuota('out of quota')
    },
  })
  h.store.rows.push(makeRow({ company: 'A', status: 'queued' }))
  h.store.rows.push(makeRow({ company: 'B', status: 'queued' }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.stopped, 'quota')
  assert.equal(h.chatCalls.length, 1)
  assert.deepEqual(h.store.rows.map((x) => x.status), ['queued', 'queued'])
  assert.deepEqual(h.store.rows.map((x) => x.reason), [null, null])
})

test('other AI error marks only that row failed', async () => {
  let n = 0
  const h = harness({
    chat: async () => {
      n++
      if (n === 1) throw new Error('bad gateway\nstack...')
      return { text: TAILOR_REPLY, tokens: 1 }
    },
  })
  h.store.rows.push(makeRow({ company: 'A', status: 'queued', match_score: 90 }))
  h.store.rows.push(makeRow({ company: 'B', status: 'queued', match_score: 80 }))
  await runForUserWith(h.deps, USER)
  assert.equal(h.store.rows[0].status, 'failed')
  assert.equal(h.store.rows[0].reason, 'Tailoring failed: bad gateway')
  assert.equal(h.store.rows[1].status, 'needs_user')
})

test('a tailored row makes zero tailoring calls on the next run', async () => {
  const h = harness()
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME, cover_note: 'Hello', ats_score: 90, tries: 1 }))
  await runForUserWith(h.deps, USER)
  assert.equal(h.chatCalls.length, 0)
  assert.equal(h.submitCalls.length, 1)
  assert.equal(h.renders.length, 1)
})

test('PDF render failure marks the row failed', async () => {
  const h = harness()
  h.deps.renderPdf = async () => {
    throw new Error('template missing')
  }
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME }))
  await runForUserWith(h.deps, USER)
  assert.equal(h.store.rows[0].status, 'failed')
  assert.match(h.store.rows[0].reason!, /template missing/)
  assert.equal(h.submitCalls.length, 0)
})

test('apply url off the known hosts: needs_user, no browser', async () => {
  const h = harness()
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME, apply_url: 'https://careers.acme.com/apply' }))
  await runForUserWith(h.deps, USER)
  assert.equal(h.store.rows[0].status, 'needs_user')
  assert.equal(h.store.rows[0].reason, OFF_SITE_REASON)
  assert.equal(h.submitCalls.length, 0)
  // Allowed via AUTOPILOT_APPLY_HOSTS; the extra DNS check can still refuse.
  const h2 = harness({ env: { NODE_ENV: 'test', AUTOPILOT_APPLY_HOSTS: 'careers.acme.com' } })
  h2.deps.checkApplyHost = async () => 'not public'
  h2.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME, apply_url: 'https://careers.acme.com/apply' }))
  await runForUserWith(h2.deps, USER)
  assert.equal(h2.store.rows[0].reason, 'not public')
  assert.equal(h2.submitCalls.length, 0)
})

test('loopback apply url outside production gets a loopback allowHosts list', async () => {
  const h = harness()
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME, apply_url: 'http://127.0.0.1:4555/greenhouse' }))
  await runForUserWith(h.deps, USER)
  assert.deepEqual(h.submitCalls[0].input.allowHosts, ['127.0.0.1', 'localhost'])
  const prod = harness({ env: { NODE_ENV: 'production', AUTOPILOT_DRY_RUN: '1' } })
  prod.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME, apply_url: 'http://127.0.0.1:4555/greenhouse' }))
  await runForUserWith(prod.deps, USER)
  assert.equal(prod.submitCalls.length, 0)
  assert.equal(prod.store.rows[0].status, 'needs_user')
})

// ---------------------------------------------------------------------------
// Form answers

test('CAPTCHA gives needs_user and no fills', async () => {
  const h = harness({ captcha: true })
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME }))
  await runForUserWith(h.deps, USER)
  assert.deepEqual(h.submitCalls[0].reply, { needsUser: 'captcha' })
  assert.equal(h.store.rows[0].status, 'needs_user')
  assert.equal(h.store.rows[0].reason, 'captcha')
  assert.equal(h.store.rows[0].dry_run, false)
})

test('blockers give needs_user listing the labels, no AI call', async () => {
  const h = harness({ fields: [...FIELDS_SIMPLE, SELECT_Q, OPEN_Q] })
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME }))
  await runForUserWith(h.deps, USER)
  assert.equal(h.store.rows[0].reason, 'Needs your answer: Do you hold a security clearance?')
  assert.equal(h.chatCalls.length, 0)
})

test('open questions: one batched AI call, then the cache serves the next application', async () => {
  const q2: ScannedField = { id: 'proud', label: 'Tell us about a project you are proud of', name: 'proud', type: 'textarea', required: true, options: [] }
  const h = harness({ fields: [...FIELDS_SIMPLE, OPEN_Q, q2], formAnswer: '```json\n' + JSON.stringify([GOOD_ANSWER, 'I built the reconciliation service in TypeScript on Node.js.']) + '\n```' })
  h.store.rows.push(makeRow({ company: 'A', status: 'tailored', resume_md: RESUME }))
  h.store.rows.push(makeRow({ company: 'B', status: 'tailored', resume_md: RESUME }))
  h.store.settings.set(USER, settings({ daily_cap: 1 }))
  await runForUserWith(h.deps, USER)
  const formCalls = h.chatCalls.filter((c) => c.task === 'form_answer')
  assert.equal(formCalls.length, 1)
  assert.match(formCalls[0].user, /1\. Why do you want this role\?\n2\. Tell us about a project you are proud of/)
  assert.deepEqual(filledIds(h.submitCalls[0].reply).sort(), ['email', 'name', 'proud', 'resume', 'why'])
  assert.equal(Object.keys(h.store.cache.get(USER)!).length, 2)
  assert.equal(h.store.cache.get(USER)![questionHash(OPEN_Q.label)], GOOD_ANSWER)

  // Next day: application B reuses both cached answers with zero AI calls.
  const next = harness({ fields: [...FIELDS_SIMPLE, OPEN_Q, q2], now: () => new Date(NOW.getTime() + DAY) }, h.store)
  await runForUserWith(next.deps, USER)
  assert.equal(next.chatCalls.length, 0)
  assert.deepEqual(filledIds(next.submitCalls[0].reply).sort(), ['email', 'name', 'proud', 'resume', 'why'])
})

test('UNKNOWN or missing answers become blockers; good ones are cached', async () => {
  const q2: ScannedField = { id: 'years', label: 'How many years with Rust?', name: 'years', type: 'text', required: true, options: [] }
  const h = harness({ fields: [...FIELDS_SIMPLE, OPEN_Q, q2], formAnswer: JSON.stringify([GOOD_ANSWER, 'UNKNOWN']) })
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME }))
  await runForUserWith(h.deps, USER)
  assert.equal(h.store.rows[0].status, 'needs_user')
  assert.equal(h.store.rows[0].reason, 'Needs your answer: How many years with Rust?')
  assert.deepEqual(Object.values(h.store.cache.get(USER)!), [GOOD_ANSWER])
})

test('an answer naming the company is used but not cached', async () => {
  const h = harness({ fields: [...FIELDS_SIMPLE, OPEN_Q], formAnswer: JSON.stringify(['I would love to build payments at Acme with TypeScript.']) })
  h.store.rows.push(makeRow({ company: 'Acme Inc', status: 'tailored', resume_md: RESUME }))
  await runForUserWith(h.deps, USER)
  assert.ok(filledIds(h.submitCalls[0].reply).includes('why'))
  assert.equal(h.store.cache.get(USER), undefined)
})

test('a "why this role" answer may name the field from the job post, but not claim it', async () => {
  // "fintech" is in the job post, not in the resume.
  const ok = harness({ fields: [...FIELDS_SIMPLE, OPEN_Q], formAnswer: JSON.stringify(['Fintech matters to me, and I want to work on payment reconciliation for retailers.']) })
  ok.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME }))
  await runForUserWith(ok.deps, USER)
  assert.ok(filledIds(ok.submitCalls[0].reply).includes('why'))

  const claimed = harness({ fields: [...FIELDS_SIMPLE, OPEN_Q], formAnswer: JSON.stringify(['I want this role because I have built Fintech products for 9 years.']) })
  claimed.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME }))
  await runForUserWith(claimed.deps, USER)
  assert.equal(claimed.store.rows[0].status, 'needs_user')
  assert.match(claimed.store.rows[0].reason!, /claimed something that is not in your resume: fintech, number 9 years$/)
})

test('an unsupported claim in a form answer gives needs_user and caches nothing', async () => {
  const h = harness({ fields: [...FIELDS_SIMPLE, OPEN_Q], formAnswer: JSON.stringify(['I led a Rust and Terraform migration that saved 47% of costs.']) })
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME }))
  await runForUserWith(h.deps, USER)
  assert.equal(h.store.rows[0].status, 'needs_user')
  assert.match(h.store.rows[0].reason!, /^An answer would have claimed something that is not in your resume: /)
  assert.match(h.store.rows[0].reason!, /terraform|rust|47/i)
  assert.equal(h.store.cache.get(USER), undefined)
  assert.ok('needsUser' in (h.submitCalls[0].reply as object))
})

test('AI quota during form answers aborts without submitting and leaves the row tailored', async () => {
  const h = harness({
    fields: [...FIELDS_SIMPLE, OPEN_Q],
    chat: async () => {
      throw new FakeQuota('quota')
    },
  })
  h.store.rows.push(makeRow({ company: 'A', status: 'tailored', resume_md: RESUME }))
  h.store.rows.push(makeRow({ company: 'B', status: 'tailored', resume_md: RESUME }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.stopped, 'quota')
  assert.equal(h.submitCalls.length, 1)
  assert.deepEqual(h.store.rows.map((x) => x.status), ['tailored', 'tailored'])
  assert.equal(h.store.rows[0].attempted_at, null)
  assert.equal(r.usedToday, 0)
})

// ---------------------------------------------------------------------------
// Digest and tick

test('digest: sent once a day after the hour, empty days send nothing but are marked', async () => {
  const late = () => new Date('2026-12-14T23:10:00Z')
  const h = harness({ now: late })
  h.store.rows.push(makeRow({ status: 'tailored', resume_md: RESUME, cover_note: 'x' }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.digest, 'sent')
  assert.equal(h.digests.length, 1)
  const d = h.digests[0]
  assert.equal(d.email, 'priya@example.com')
  assert.equal(d.name, 'Priya Raman')
  assert.equal(d.day, '2026-12-14')
  // A dry run is a test run, never "Needs you".
  assert.equal(d.needsUser.length, 0)
  assert.equal(d.testRuns?.length, 1)
  assert.equal(d.testRuns![0].reason, DRY_RUN_REASON)
  assert.deepEqual(Object.keys(d.testRuns![0]).sort(), ['ats_score', 'company', 'id', 'reason', 'title', 'url'])
  assert.equal(d.dryRun, true)
  assert.equal(d.capacityLeft, 19)
  assert.equal(h.store.settings.get(USER)!.last_digest_on, '2026-12-14')
  // Same day again: not due.
  assert.equal((await runForUserWith(h.deps, USER)).digest, 'not_due')
  assert.equal(h.digests.length, 1)

  const empty = harness({ now: late })
  const r2 = await runForUserWith(empty.deps, USER)
  assert.equal(r2.digest, 'empty')
  assert.equal(empty.digests.length, 0)
  assert.equal(empty.store.settings.get(USER)!.last_digest_on, '2026-12-14')
})

test('digest runs even when the cap is used up; a failed send is still marked', async () => {
  const h = harness({ now: () => new Date('2026-12-14T23:10:00Z') })
  h.store.settings.set(USER, settings({ daily_cap: 0 }))
  h.store.rows.push(makeRow({ status: 'skipped', reason: 'x', updated_at: new Date('2026-12-14T10:00:00Z') }))
  h.deps.sendDigest = async () => {
    throw new Error('resend down')
  }
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.digest, 'failed')
  assert.equal(h.store.settings.get(USER)!.last_digest_on, '2026-12-14')
})

test('runTickWith isolates a failing user and respects the time budget', async () => {
  const store = new MemStore()
  const h = harness({}, store)
  store.settings.set('bad', { ...settings(), user_id: 'bad' })
  store.settings.set('off', { ...settings({ enabled: false }), user_id: 'off' })
  store.profiles.set('bad', { resume_text: RESUME, target_role: 'x', preferred_locations: null })
  const orig = store.getProfile.bind(store)
  store.getProfile = async (id: string) => {
    if (id === 'bad') throw new Error('db exploded')
    return orig(id)
  }
  const t = await runTickWith(h.deps)
  assert.equal(t.users, 2)
  assert.equal(t.started, 2)
  const bad = t.results.find((x) => x.userId === 'bad')!
  assert.equal(bad.ran, false)
  assert.equal(bad.error, 'db exploded')
  assert.equal(t.results.find((x) => x.userId === USER)!.ran, true)

  let tNow = NOW.getTime()
  h.deps.now = () => new Date((tNow += 7 * 60 * 1000))
  const t2 = await runTickWith(h.deps)
  assert.equal(t2.budgetExhausted, true)
  assert.ok(t2.started < 2)
})

test('shared daily limit sets tailored_shared and stops cleanly with message', async () => {
  let calls = 0
  const msg = "You have used today's free allowance of 1 tailored application on the shared AI services. It resets at 00:00 UTC; add a free AI key to lift the limit."
  const h = harness({
    chat: async () => {
      calls++
      if (calls === 1) return { text: TAILOR_REPLY, tokens: 50, shared: true }
      throw new FakeQuota(msg)
    },
    classifyAiError: (e) => (e instanceof FakeQuota ? 'user_daily_limit' : 'other'),
  })
  h.store.rows.push(makeRow({ company: 'A', status: 'queued', match_score: 95 }))
  h.store.rows.push(makeRow({ company: 'B', status: 'queued', match_score: 85 }))
  const r = await runForUserWith(h.deps, USER)
  assert.equal(r.tailored, 1)
  assert.equal(r.stopped, 'user_daily_limit')
  assert.equal(r.stoppedMessage, msg)
  assert.ok(h.store.rows[0].tailored_at instanceof Date)
  assert.equal(h.store.rows[0].tailored_shared, true)
  assert.equal(h.store.rows[1].status, 'queued')
  assert.equal(h.store.rows[1].tailored_at, undefined)
})
