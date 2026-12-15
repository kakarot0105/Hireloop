// Pure job-text signal detectors for sponsorship, contract type, and
// cap-exempt employer type.
//
// Must stay loadable by plain Node (`node --experimental-strip-types`):
// no `@/` imports, no runtime imports of other project files, erasable
// TypeScript only, ES2017 regexes only (no lookbehind, no String.matchAll).

import type { H1bHistory } from './h1b'

export type SponsorshipSignal = 'yes' | 'no' | 'unknown'
export type ContractType = 'c2c' | 'w2_only' | 'contract' | 'full_time'
export type CapExemptReason =
  | 'university'
  | 'university hospital'
  | 'nonprofit research'
  | 'government lab'

export interface JobSignals {
  sponsorship: SponsorshipSignal
  contractType: ContractType
  capExempt: CapExemptReason | null
  /** USCIS H-1B approvals for an employer with this exact name; absent when there is no match. */
  h1b?: H1bHistory
}

function normalizeText(value: string): string {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

// ---------------------------------------------------------------------------
// Sponsorship detection
// ---------------------------------------------------------------------------

// Checked before YES_PATTERNS so explicit denials ("not eligible for visa
// sponsorship") and work-auth/clearance blockers override positive substrings.
// Carefully avoids matching "we do not require sponsorship".
const SPONSORSHIP_NO_PATTERNS: RegExp[] = [
  /\b(?:will\s+not|won['’]?t|never|unable\s+to|cannot|can['’]?t|can\s+not|not\s+able\s+to|does\s+not|doesn['’]?t|do\s+not|don['’]?t|not\s+willing\s+to|not\s+prepared\s+to)\s+(?:(?:currently|presently|at\s+this\s+time)\s+)?(?:(?:provide|offer|support|extend|do|grant)\s+)?(?:any\s+)?(?:(?:visa|work|employment|immigration|h-?1b|o-?1|tn|opt|cpt)\s+)?sponsor(?:ship|ing)?\b/i,
  /\b(?:not\s+(?:offering|providing|supporting|sponsoring)|no\s+(?:longer\s+)?sponsoring)\s+(?:any\s+)?(?:(?:visa|work|employment|immigration|h-?1b)\s+)?(?:sponsorship|visas?)\b/i,
  /\bno\s+(?:visa|work|employment|immigration|h-?1b)\s+sponsorship\b(?!\s+(?:is\s+)?(?:needed|required))/i,
  /\bno\s+sponsorship\s+(?:available|offered|provided|is\s+available|is\s+offered|is\s+provided|at\s+this\s+time)\b/i,
  /\b(?:(?:visa|work|employment|immigration|h-?1b)\s+)?sponsorship\s+(?:is\s+|are\s+)?(?:not\s+(?:available|offered|provided|supported|an\s+option|possible)|unavailable)\b/i,
  /\b(?:not\s+eligible|ineligible)\s+for\s+(?:any\s+)?(?:(?:visa|work|employment|immigration|h-?1b)\s+)?sponsorship\b/i,
  /\b(?:must|should|need\s+to|required\s+to|applicants?\s+must|candidates?\s+must)\s+(?:be\s+)?(?:legally\s+)?(?:authorized|eligible)\s+to\s+work\b[^.!?\n]{0,100}\bwithout\s+(?:(?:the\s+need\s+for|needing|requiring)\s+)?(?:any\s+)?(?:(?:employer|company|visa|work|immigration)\s+)?sponsorship\b/i,
  /\bwithout\s+(?:(?:the\s+need\s+for|needing|requiring)\s+)?(?:any\s+)?(?:(?:employer|company|visa|work|immigration)\s+)?sponsorship\s+(?:now\s+or\s+in\s+the\s+future|today\s+or\s+in\s+the\s+future|at\s+any\s+time|in\s+the\s+future)\b/i,
  /\b(?:must|should|applicants?\s+must|candidates?\s+must|you\s+must)\s+not\s+require\s+(?:any\s+)?(?:(?:visa|work|employment|immigration|h-?1b)\s+)?sponsorship\b/i,
  /\b(?:u\.?s\.?|united\s+states)\s+citizens?(?:hip)?\s+only\b/i,
  /\b(?:must\s+be\s+(?:a\s+)?(?:u\.?s\.?|united\s+states)\s+citizen|u\.?s\.?\s+citizenship\s+(?:is\s+)?required)\b/i,
  /\bu\.?s\.?\s+citizens?\s+(?:and|or)\s+(?:lawful\s+)?(?:permanent\s+residents?|green\s+card\s+holders?)\s+only\b/i,
  /\b(?:green\s+card\s+holders?|lawful\s+permanent\s+residents?|permanent\s+residents?)\s+only\b/i,
  /\b(?:active|current|existing)?\s*(?:u\.?s\.?\s+)?(?:(?:security|top\s+secret|secret|ts\/sci|sci|dod|federal|government)(?:\s*(?:\/|,|or|and)\s*|\s+))+clearance\s+(?:is\s+)?required\b/i,
  /\b(?:requires?|must\s+(?:hold|have|possess|obtain|maintain|be\s+eligible\s+for)|ability\s+to\s+obtain)\s+(?:an?\s+)?(?:active|current|existing)?\s*(?:u\.?s\.?\s+)?(?:(?:security|top\s+secret|secret|ts\/sci|sci|dod|federal|government)(?:\s*(?:\/|,|or|and)\s*|\s+))+clearance\b/i,
]

const SPONSORSHIP_YES_PATTERNS: RegExp[] = [
  /\b(?:will|can|able\s+to|willing\s+to|happy\s+to|glad\s+to)\s+(?:(?:provide|offer|support)\s+)?(?:(?:visa|work|immigration|h-?1b)\s+)?sponsor(?:ship)?\b(?!\s+(?:events?|conferences?|meetups?|sports?|teams?|clubs?|podcasts?|community|programs?|initiatives?|scholarships?|relationships?))/i,
  /\b(?:visa|work|immigration|h-?1b)\s+sponsorship\s+(?:is\s+)?(?:available|offered|provided|supported|included|possible|considered)\b/i,
  /\b(?:offer|offers|offering|provide|provides|providing|support|supports|supporting)\s+(?:visa|work|immigration|h-?1b)\s+sponsorship\b/i,
  /\bh-?1b\s+(?:visa\s+)?sponsorship\b/i,
  /\b(?:open\s+to|welcomes?|accepts?|supports?)\s+(?:h-?1b|visa)\s+transfers?\b/i,
  /\bh-?1b\s+transfers?\s+(?:are\s+|is\s+)?(?:welcome|accepted|supported|available|considered|ok|okay)\b/i,
  /\beligible\s+for\s+(?:visa|work|immigration|h-?1b)\s+sponsorship\b/i,
  /\b(?:visa\s+)?sponsorship\s*:\s*yes\b/i,
  /\b(?:we|the\s+company|our\s+company|the\s+employer|the\s+firm|our\s+firm)\s+(?:(?:do|does|currently|actively|regularly|routinely|proudly)\s+)?sponsors?\s+(?:(?:h-?1b|work|employment|immigration|o-?1|tn)\s+)?visas?\b/i,
]

export function detectSponsorship(title: string, description = ''): SponsorshipSignal {
  const combined = normalizeText(`${title || ''}\n${description || ''}`)
  if (!combined) return 'unknown'

  for (const re of SPONSORSHIP_NO_PATTERNS) {
    if (re.test(combined)) return 'no'
  }
  for (const re of SPONSORSHIP_YES_PATTERNS) {
    if (re.test(combined)) return 'yes'
  }
  return 'unknown'
}

// ---------------------------------------------------------------------------
// Contract type detection
// ---------------------------------------------------------------------------

// Remove non-employment uses of the word "contract" before checking contract
// role signals so jobs like "Contract Manager" or "contract negotiation" stay full_time.
const NON_ROLE_CONTRACT_PATTERNS: RegExp[] = [
  /\bsmart[\s-]+contracts?\b/gi,
  /\bcontractors?\s+(?:management|manager|coordinator|coordination|compliance|onboarding|relations|safety|oversight|programs?|administration|administrator|liaison|engagement\s+lead)\b/gi,
  /\b(?:manage|manages|managing|oversee|oversees|overseeing|coordinate|coordinates|coordinating|supervise|supervises|supervising|onboard|onboarding)\s+(?:(?:external|third[\s-]party|outside)\s+)?contractors?\b/gi,
  /\bcontract\s+(?:negotiations?|management|review|drafting|lifecycle|administration|compliance|law|terms|disputes?|renewals?|execution|strategy|governance|operations|ops|analytics)\b/gi,
  /\bcontract\s+(?:manager|administrator|specialist|analyst|negotiator|coordinator|attorney|counsel|lawyer|paralegal|director|lead|officer)\b/gi,
  /\b(?:government|federal|defense|dod|vendor|supplier|client|customer|sales|enterprise|commercial|saas|software|service|procurement|master\s+service|msa|employment|union|labor|collective\s+bargaining)\s+contracts?\b/gi,
  /\b(?:under|awarded|breach\s+of|negotiating|negotiate|reviewing|drafting|managing|executing)\s+(?:a\s+|an\s+|the\s+)?contracts?\b/gi,
]

function stripNonRoleContractTerms(text: string): string {
  let out = normalizeText(text)
  for (const re of NON_ROLE_CONTRACT_PATTERNS) {
    out = out.replace(re, ' ')
  }
  return out.replace(/\s+/g, ' ').trim()
}

// Checked before C2C so "W2 only, no C2C, no third parties" resolves to w2_only.
const W2_ONLY_PATTERNS: RegExp[] = [
  /\bw-?2\s+only\b/i,
  /\bonly\s+(?:on\s+)?w-?2\b/i,
  /\bw-?2\s+(?:basis|employment|candidates?|consultants?|contractors?|roles?|positions?)\s+only\b/i,
  /\bmust\s+(?:be|work)\s+(?:on\s+)?(?:a\s+)?w-?2\b/i,
  /\bno\s+(?:c2c|corp[\s-]+to[\s-]+corp|corp\s*2\s*corp|third[\s-]+part(?:y|ies)|3rd[\s-]+part(?:y|ies)|agencies|vendors?)\b/i,
  /\bnot\s+(?:open\s+to|accepting|available\s+for|considering)\s+(?:c2c|corp[\s-]+to[\s-]+corp|corp\s*2\s*corp|third[\s-]+part(?:y|ies)|3rd[\s-]+part(?:y|ies))\b/i,
  /\b(?:c2c|corp[\s-]+to[\s-]+corp|corp\s*2\s*corp)\s+(?:is\s+)?not\s+(?:accepted|available|offered|allowed|permitted|an\s+option|supported)\b/i,
  /\b(?:unable|cannot|can['’]?t)\s+(?:to\s+)?(?:do|accept|work|support|offer)\s+(?:c2c|corp[\s-]+to[\s-]+corp|corp\s*2\s*corp)\b/i,
]

const C2C_PATTERNS: RegExp[] = [
  /\bc2c\b/i,
  /\bcorp[\s-]+to[\s-]+corp\b/i,
  /\bcorp\s*2\s*corp\b/i,
]

const TITLE_CONTRACT_RE = /\b(?:contract(?:or)?|contract[\s-]+to[\s-]+hire|temp[\s-]+to[\s-]+hire|freelance|1099|c2h)\b/i

const DESCRIPTION_CONTRACT_PATTERNS: RegExp[] = [
  /\b(?:contract[\s-]+to[\s-]+hire|temp[\s-]+to[\s-]+hire|c2h)\b/i,
  /\b\d+[\s-]+(?:month|mo|week|wk|year|yr)s?\s+contract\b/i,
  /\bcontract\s+(?:role|position|opportunity|assignment|engagement|job|opening|basis|duration|length|period|extension|only)\b/i,
  /\b(?:this\s+is\s+a|hiring\s+(?:for\s+)?a|seeking\s+a|looking\s+for\s+a)\s+(?:[\w-]+\s+){0,2}contract(?:or)?(?:\s+(?:role|position|opportunity|assignment|engagement))?\b/i,
  /\b(?:employment|job|position|role|engagement|work)\s+type\s*[:\-]\s*contract(?:or)?\b/i,
  /\b(?:independent\s+contractor|1099\s+(?:contract(?:or)?|role|position)|on\s+(?:a\s+)?contract(?:\s+basis)?|freelance\s+(?:role|position|opportunity|basis|contract))\b/i,
]

export function detectContractType(title: string, description = ''): ContractType {
  const cleanTitle = stripNonRoleContractTerms(title || '')
  const cleanDesc = stripNonRoleContractTerms(description || '')
  const combined = normalizeText(`${cleanTitle}\n${cleanDesc}`)
  if (!combined) return 'full_time'

  for (const re of W2_ONLY_PATTERNS) {
    if (re.test(combined)) return 'w2_only'
  }
  for (const re of C2C_PATTERNS) {
    if (re.test(combined)) return 'c2c'
  }
  if (cleanTitle && TITLE_CONTRACT_RE.test(cleanTitle)) {
    return 'contract'
  }
  for (const re of DESCRIPTION_CONTRACT_PATTERNS) {
    if (re.test(combined)) return 'contract'
  }
  return 'full_time'
}

// ---------------------------------------------------------------------------
// Cap-exempt employer detection
// ---------------------------------------------------------------------------

const UNIVERSITY_HOSPITAL_COMPANY_RE = /\buniversity\s+(?:hospital|health|medical\s+center|clinic|health\s+system)\b|\b(?:academic\s+medical\s+center|teaching\s+hospital)\b/i
const HOSPITAL_NAME_RE = /\b(?:hospital|medical\s+center|health\s+care|healthcare|health\s+system|cancer\s+center)\b/i
const HOSPITAL_AFFILIATION_RE = /\b(?:university[\s-]affiliated|affiliated\s+with\s+(?:[\w\s]+\s+)?(?:university|medical\s+school)|academic\s+medical\s+center|teaching\s+hospital|school\s+of\s+medicine)\b/i
const UNIVERSITY_HOSPITAL_TEXT_RE = /\b(?:we\s+are\s+an?|as\s+an?|is\s+an?)\s+(?:academic\s+medical\s+center|university[\s-]affiliated\s+(?:hospital|medical\s+center)|teaching\s+hospital)\b/i

const GOV_LAB_COMPANY_RE = /\bnational\s+(?:accelerator\s+|energy\s+|renewable\s+energy\s+)?lab(?:oratory|oratories)?\b|\b(?:government|federal|army|navy|air\s+force|naval|defense|doe|nih|nasa|noaa|nist|usgs)\s+(?:research\s+)?lab(?:oratory|oratories)?\b/i
const FFRDC_RE = /\b(?:federally\s+funded\s+research\s+and\s+development\s+center|ffrdc)\b/i
const GOV_LAB_TEXT_RE = /\b(?:we\s+are\s+a|as\s+a|operated\s+as\s+a)\s+(?:u\.?s\.?\s+department\s+of\s+energy\s+|doe\s+|government\s+|federal\s+|national\s+)(?:research\s+)?lab(?:oratory|oratories)?\b/i

const NONPROFIT_RESEARCH_COMPANY_RE = /\bresearch\s+(?:institute|foundation)\b|\b(?:nonprofit|non-profit|not-for-profit)\s+(?:[\w-]+\s+){0,2}research\b/i
const NONPROFIT_RESEARCH_TEXT_PATTERNS: RegExp[] = [
  /\b(?:nonprofit|non-profit|not-for-profit|501\s*\(\s*c\s*\)\s*\(\s*3\s*\))\s+(?:[\w-]+\s+){0,3}research\s+(?:institute|organization|center|centre|foundation|lab(?:oratory)?)\b/i,
  /\b(?:we\s+are\s+a|as\s+a)\s+(?:nonprofit|non-profit|not-for-profit)\s+(?:[\w-]+\s+){0,2}research\b/i,
]

const UNIVERSITY_COMPANY_RE = /\b(?:university|college|polytechnic\s+institute|institute\s+of\s+technology)\b/i
const UNIVERSITY_TEXT_PATTERNS: RegExp[] = [
  /\b(?:we\s+are\s+an?|as\s+an?)\s+(?:(?:public|private|nonprofit|research|accredited|state|land-grant)\s+){0,3}(?:university|college|institution\s+of\s+higher\s+(?:education|learning))\b/i,
  /\b(?:h-?1b\s+)?cap[\s-]exempt\s+(?:university|college|institution)\b/i,
]

// Names that contain "University", "College" or "Hospital" but are for-profit
// schools or companies, so they are not H-1B cap-exempt.
const NOT_CAP_EXEMPT_COMPANY_RE = /\b(?:university\s+of\s+phoenix|devry|full\s+sail|capella\s+university|strayer|walden\s+university|american\s+intercontinental|colorado\s+technical\s+university|national\s+american\s+university|aspen\s+university|ashford\s+university|kaplan|collegis|college\s+board|collegevine|college\s+hunks|hamburger\s+university|hospital\s+iq)\b|\b(?:inc|llc|l\.l\.c|corp|corporation|ltd|limited|plc|gmbh|technologies|holdings)\.?\s*$/i

export function detectCapExempt(
  company: string,
  title = '',
  description = '',
): CapExemptReason | null {
  const comp = normalizeText(company || '')
  const text = normalizeText(`${title || ''}\n${description || ''}`)
  if (comp && NOT_CAP_EXEMPT_COMPANY_RE.test(comp)) return null

  // 1. University-affiliated hospital or medical center (checked before generic university)
  if (comp && UNIVERSITY_HOSPITAL_COMPANY_RE.test(comp)) return 'university hospital'
  if (
    comp &&
    HOSPITAL_NAME_RE.test(comp) &&
    (/\buniversity\b/i.test(comp) || HOSPITAL_AFFILIATION_RE.test(comp) || (text && HOSPITAL_AFFILIATION_RE.test(text)))
  ) {
    return 'university hospital'
  }
  if (text && UNIVERSITY_HOSPITAL_TEXT_RE.test(text)) return 'university hospital'

  // 2. Government research lab
  if (comp && (GOV_LAB_COMPANY_RE.test(comp) || FFRDC_RE.test(comp))) return 'government lab'
  if (text && (FFRDC_RE.test(text) || GOV_LAB_TEXT_RE.test(text))) return 'government lab'

  // 3. Nonprofit research institute
  if (comp && NONPROFIT_RESEARCH_COMPANY_RE.test(comp)) return 'nonprofit research'
  if (text) {
    for (const re of NONPROFIT_RESEARCH_TEXT_PATTERNS) {
      if (re.test(text)) return 'nonprofit research'
    }
  }

  // 4. University or college
  if (comp && UNIVERSITY_COMPANY_RE.test(comp)) return 'university'
  if (text) {
    for (const re of UNIVERSITY_TEXT_PATTERNS) {
      if (re.test(text)) return 'university'
    }
  }

  return null
}

// ---------------------------------------------------------------------------
// Combined detector
// ---------------------------------------------------------------------------

export function detectJobSignals(job: {
  title: string
  company?: string
  description: string
}): JobSignals {
  const title = job.title || ''
  const company = job.company || ''
  const description = job.description || ''
  return {
    sponsorship: detectSponsorship(title, description),
    contractType: detectContractType(title, description),
    capExempt: detectCapExempt(company, title, description),
  }
}

// ---------------------------------------------------------------------------
// Display: the small chips shown on dashboard rows and in the detail view
// ---------------------------------------------------------------------------

export type SignalTone = 'good' | 'bad' | 'info' | 'muted'

export interface SignalChipInfo {
  key: 'sponsorship' | 'h1b' | 'contract' | 'capExempt'
  label: string
  tone: SignalTone
}

/** A dashboard row shows at most this many chips; the detail view shows all. */
export const MAX_ROW_CHIPS = 3

const CONTRACT_LABELS: Record<Exclude<ContractType, 'full_time'>, string> = {
  c2c: 'C2C',
  w2_only: 'W2 only',
  contract: 'Contract',
}

/**
 * Chip labels for a job's signals, most useful first. Every label restates
 * what the listing text says; the cap-exempt one is a guess and says "Likely".
 * With `showNotStated: false` the "Sponsorship not stated" chip is left out.
 */
export function signalChips(
  signals: JobSignals | null | undefined,
  opts: { showNotStated?: boolean } = {},
): SignalChipInfo[] {
  if (!signals) return []
  const chips: SignalChipInfo[] = []
  if (signals.sponsorship === 'yes') chips.push({ key: 'sponsorship', label: 'Sponsors visas', tone: 'good' })
  else if (signals.sponsorship === 'no') chips.push({ key: 'sponsorship', label: 'No sponsorship', tone: 'bad' })
  else if (opts.showNotStated !== false) {
    chips.push({ key: 'sponsorship', label: 'Sponsorship not stated', tone: 'muted' })
  }
  if (signals.h1b && signals.h1b.approvals > 0) {
    const n = signals.h1b.approvals.toLocaleString('en-US')
    chips.push({ key: 'h1b', label: `${n} H-1B approval${signals.h1b.approvals === 1 ? '' : 's'} (FY${signals.h1b.fiscalYear})`, tone: 'good' })
  }
  if (signals.contractType === 'c2c' || signals.contractType === 'w2_only' || signals.contractType === 'contract') {
    chips.push({
      key: 'contract',
      label: CONTRACT_LABELS[signals.contractType],
      tone: signals.contractType === 'c2c' ? 'info' : 'muted',
    })
  }
  if (signals.capExempt) {
    chips.push({ key: 'capExempt', label: `Likely cap-exempt (${signals.capExempt})`, tone: 'info' })
  }
  return chips
}

/**
 * Swap a stored row's `description` for its signals, so API responses carry
 * the chips' data without sending the full listing text to the browser.
 */
export function attachSignals<T extends { title: string; company?: string | null; description?: string | null }>(
  row: T,
  opts: { h1b?: (company: string) => H1bHistory | null } = {},
): Omit<T, 'description'> & { signals: JobSignals } {
  const { description, ...rest } = row
  const signals = detectJobSignals({ title: row.title, company: row.company || '', description: description || '' })
  if (opts.h1b && row.company) {
    const h = opts.h1b(row.company)
    if (h) signals.h1b = h
  }
  return { ...rest, signals }
}
