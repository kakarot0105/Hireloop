// Pure mapping from scanned application-form fields to answers.
// Loads in plain Node (node --experimental-strip-types): Node built-ins only,
// erasable TypeScript only, no project imports.
import { createHash } from 'node:crypto'

export type FieldType =
  | 'text' | 'email' | 'tel' | 'url' | 'number' | 'date' | 'textarea'
  | 'select' | 'radio' | 'checkbox' | 'file'

export interface ScannedField {
  id: string
  label: string
  name: string
  type: FieldType
  required: boolean
  options: string[]
}

export interface StoredAnswers {
  firstName?: string; lastName?: string; fullName?: string; email?: string; phone?: string
  city?: string; linkedin?: string; github?: string; website?: string
  workAuthorization?: 'yes' | 'no'
  sponsorship?: 'yes' | 'no'
  salary?: string; noticePeriod?: string; startDate?: string; howHeard?: string
  gender?: string; race?: string; veteran?: string; disability?: string
  consentPrivacy?: boolean
  custom?: Record<string, string>
}

export type FieldAnswer =
  | { kind: 'value'; value: string }
  | { kind: 'file'; file: 'resume' }
  | { kind: 'skip' }
  | { kind: 'open' }
  | { kind: 'unknown'; reason: string }

export interface FillPlan {
  fills: { id: string; value?: string; file?: 'resume' }[]
  open: ScannedField[]
  blockers: { id: string; label: string; reason: string }[]
}

export function normalizeQuestion(q: string): string {
  let s = String(q || '').toLowerCase()
  // Trailing required markers, possibly repeated ("Name * (required)").
  for (;;) {
    const next = s.replace(/\s*(\*|✱|\(required\))\s*$/, '')
    if (next === s) break
    s = next
  }
  return s
    .replace(/[\u2018\u2019\u201c\u201d\u2731]/g, ' ')
    .replace(/[^a-z0-9\u00c0-\uffff\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function questionHash(q: string): string {
  return createHash('sha256').update(normalizeQuestion(q)).digest('hex')
}

/** Label without trailing required markers, for messages. */
function displayLabel(field: ScannedField): string {
  const base = (field.label || field.name || field.id).trim()
  return base.replace(/\s*(\*|✱|\(required\))\s*$/i, '').trim() || base
}

function missing(field: ScannedField): FieldAnswer {
  return { kind: 'unknown', reason: `No saved answer for required question: "${displayLabel(field)}"` }
}

/** Optional: leave blank. Required: cannot answer safely. */
function nothing(field: ScannedField): FieldAnswer {
  return field.required ? missing(field) : { kind: 'skip' }
}

type Key =
  | 'resume' | 'otherFile' | 'howHeard' | 'marketing' | 'privacy'
  | 'sponsorship' | 'workAuthorization' | 'gender' | 'race' | 'veteran' | 'disability'
  | 'firstName' | 'lastName' | 'fullName' | 'email' | 'phone' | 'city'
  | 'linkedin' | 'github' | 'website' | 'salary' | 'startDate' | 'noticePeriod' | 'coverLetter'

// Text that says the field is about someone or something other than the applicant.
const NOT_APPLICANT = /\b(reference|referee|referrer|referred by|emergency|manager|supervisor|recruiter|company|employer|organi[sz]ation|school|university|college|spouse|partner|parent|guardian|contact person|hiring)\b/

function classify(text: string, type: FieldType): Key | null {
  const t = text
  if (!t) return null
  if (type === 'file') {
    if (/\b(resume|résumé|cv|curriculum vitae)\b/.test(t) && !/cover/.test(t)) return 'resume'
    return 'otherFile'
  }
  if (/how did you (hear|find|learn|come across)|where did you (hear|find|see|learn)|how .* hear about|referral source/.test(t)) return 'howHeard'
  if (type === 'checkbox') {
    if (/marketing|newsletter|talent (community|network|pool)|job alerts?|future (job |career )?(opportunit|openings|roles)|keep me (updated|informed)|subscribe|stay in touch|promotional/.test(t)) return 'marketing'
    if (/privacy|data (processing|protection)|gdpr|personal (data|information)|data retention/.test(t)) return 'privacy'
  }
  if (/sponsor/.test(t)) return 'sponsorship'
  if (/(authori[sz]ed|eligible|legally (able|permitted|allowed)|legal right|right) to work|work (authori[sz]ation|permit|eligibility)|employment eligibility/.test(t)) return 'workAuthorization'
  if (/\b(gender|sex)\b/.test(t) && !/pronoun/.test(t)) return 'gender'
  if (/\b(race|racial|ethnicity|ethnic|hispanic|latin[oa]x?)\b/.test(t)) return 'race'
  if (/\b(veteran|military service|protected veteran)\b/.test(t)) return 'veteran'
  if (/\bdisabilit/.test(t)) return 'disability'
  if (/linked ?in/.test(t)) return 'linkedin'
  if (/git ?hub/.test(t)) return 'github'
  const notApplicant = NOT_APPLICANT.test(t)
  if (!notApplicant) {
    if (/\b(first|given|fore) ?name\b|\bpreferred first\b/.test(t)) return 'firstName'
    if (/\b(last|family|sur) ?name\b|\bsurname\b/.test(t)) return 'lastName'
    if (/^(your |full |legal |full legal )?name$|\bfull name\b|\byour name\b|\blegal name\b|\bcandidate name\b|\bapplicant name\b/.test(t)) return 'fullName'
    if (/\be ?mail\b/.test(t)) return 'email'
    if (/\b(phone|mobile|telephone|cell)\b/.test(t)) return 'phone'
    if (/\bcity\b|\blocation\b|where are you (currently )?(based|located)|where do you (currently )?live|\bbased in\b|current address/.test(t)) return 'city'
    if (/\b(website|portfolio|personal (site|url|page)|blog)\b/.test(t)) return 'website'
  }
  if (/salary|compensation|pay expectation|desired pay|expected pay|rate expectation/.test(t)) return 'salary'
  if (/\bstart date\b|earliest (possible )?start|when (can|could) you start|available to start|availability to start/.test(t)) return 'startDate'
  if (/notice period|\bnotice\b/.test(t)) return 'noticePeriod'
  if (/cover letter|additional information|anything else (you|we)|additional comments/.test(t)) return 'coverLetter'
  return null
}

function nameText(name: string): string {
  return name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_\-[\].]+/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function classifyField(field: ScannedField): Key | null {
  const byLabel = classify(normalizeQuestion(field.label), field.type)
  if (byLabel && !(byLabel === 'otherFile' && field.label.trim() === '')) return byLabel
  const byName = classify(nameText(field.name), field.type)
  if (byName) return byName
  if (byLabel) return byLabel
  // Typed inputs with no usable label.
  if (!field.label.trim() && field.type === 'email') return 'email'
  if (!field.label.trim() && field.type === 'tel') return 'phone'
  return null
}

const DECLINE = /decline|don['’]?t wish|do not wish|not wish to|prefer not|rather not|choose not|not to (say|answer|disclose|identify|self)|not disclose|don['’]?t want to|do not want to/i

function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim()
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Option for a stored free-text answer: exact, then whole-word match. */
function matchOption(options: string[], wanted: string): string | null {
  const w = norm(wanted)
  if (!w) return null
  const exact = options.find((o) => norm(o) === w)
  if (exact) return exact
  const re = new RegExp(`(^|[^a-z0-9])${escapeRe(w)}([^a-z0-9]|$)`, 'i')
  const hits = options.filter((o) => re.test(norm(o)))
  return hits.length === 1 ? hits[0] : null
}

function yesNoOption(options: string[], yn: 'yes' | 'no'): string | null {
  const re = yn === 'yes' ? /^\s*yes\b/i : /^\s*no\b/i
  const hits = options.filter((o) => re.test(o))
  return hits.length === 1 ? hits[0] : null
}

function isChoice(type: FieldType): boolean {
  return type === 'select' || type === 'radio'
}

/** A stored string for a choice or text field. */
function useString(field: ScannedField, value: string | undefined): FieldAnswer {
  if (value === undefined || value.trim() === '') return nothing(field)
  if (isChoice(field.type)) {
    const opt = matchOption(field.options, value)
    if (opt) return { kind: 'value', value: opt }
    return field.required
      ? { kind: 'unknown', reason: `No option matches the saved answer for required question: "${displayLabel(field)}"` }
      : { kind: 'skip' }
  }
  if (field.type === 'checkbox') return nothing(field)
  return { kind: 'value', value }
}

function yesNo(field: ScannedField, yn: 'yes' | 'no' | undefined): FieldAnswer {
  if (!yn) return nothing(field)
  // "Do you NOT require sponsorship?": the stored yes/no would mean the opposite.
  // Applies to every type, text included, since a typed "No" inverts just the same.
  if (NEGATED.test(normalizeQuestion(field.label))) {
    return { kind: 'unknown', reason: `Question is worded in the negative; answer it yourself: "${displayLabel(field)}"` }
  }
  if (isChoice(field.type)) {
    const opt = yesNoOption(field.options, yn)
    if (opt) return { kind: 'value', value: opt }
    return { kind: 'unknown', reason: `No option clearly means "${yn}" for: "${displayLabel(field)}"` }
  }
  if (field.type === 'checkbox') {
    // A lone checkbox is only safe to tick when it states the positive.
    const negative = /\bnot\b|\bno\b|\bwill require\b|\bneed\b/.test(normalizeQuestion(field.label))
    if (yn === 'yes' && !negative) return { kind: 'value', value: 'true' }
    if (yn === 'no' && !field.required) return { kind: 'skip' }
    return { kind: 'unknown', reason: `Cannot answer checkbox safely: "${displayLabel(field)}"` }
  }
  return { kind: 'value', value: yn === 'yes' ? 'Yes' : 'No' }
}

function demographic(field: ScannedField, stored: string | undefined): FieldAnswer {
  if (isChoice(field.type)) {
    if (stored && stored.trim()) {
      const opt = matchOption(field.options, stored)
      if (opt) return { kind: 'value', value: opt }
    }
    const decline = field.options.find((o) => DECLINE.test(o))
    if (decline) return { kind: 'value', value: decline }
    return nothing(field)
  }
  if (field.type === 'checkbox') return nothing(field)
  if (stored && stored.trim()) return { kind: 'value', value: stored }
  return nothing(field)
}

function splitName(full: string | undefined): { first?: string; last?: string } {
  const parts = (full || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return {}
  if (parts.length === 1) return { first: parts[0] }
  return { first: parts[0], last: parts.slice(1).join(' ') }
}

function customAnswer(field: ScannedField, custom: Record<string, string> | undefined): FieldAnswer | null {
  if (!custom) return null
  const q = normalizeQuestion(field.label)
  if (!q) return null
  for (const key of Object.keys(custom)) {
    if (normalizeQuestion(key) !== q) continue
    const value = custom[key]
    if (field.type === 'file') return null
    if (field.type === 'checkbox') {
      if (/^(yes|true|y|1|checked|tick)$/i.test(value.trim())) return { kind: 'value', value: 'true' }
      return field.required ? missing(field) : { kind: 'skip' }
    }
    return useString(field, value)
  }
  return null
}

// Secrets and identity numbers: never filled, never sent to AI, never reported.
// Matched on the normalised label and on the field name. Yes/no questions that
// merely mention a document ("Do you hold a valid passport?", "Do you have a
// driver's license?", "background check") do not match.
const SENSITIVE = new RegExp(
  [
    '\\b(password|passcode|passphrase|pwd|pin|pin (code|number))\\b',
    '\\bssn\\b|social security|social insurance|national (id|identity|identification|insurance)\\b|\\bni number\\b',
    '\\bpassport (number|no|num|id|details)\\b|^(your )?passport$',
    '\\b(driver s|drivers|driving) licen[cs]e (number|no|num)\\b|\\blicen[cs]e (number|no)\\b',
    '\\btax (id|identification|number|file number|reference)\\b|\\btaxpayer\\b|\\bitin\\b',
    '\\b(credit|debit) card\\b|\\bcard ?(number|no|holder)\\b|\\bcardholder\\b|\\bcc (number|num)\\b',
    '\\b(cvv2?|cvc2?)\\b|card (verification|security) (code|value)',
    '\\bcard (expiry|expiration|exp)\\b|\\bexpir(y|ation) (date )?(of|on) (the |your )?card\\b|\\bexp(iry|iration)? (month|year)\\b',
    '\\bbank account\\b|\\baccount number\\b|\\brouting (number|no)\\b|\\bsort code\\b|\\biban\\b|\\baba number\\b',
    '\\bdate of birth\\b|\\bbirth ?date\\b|\\bdob\\b|\\bmaiden name\\b',
    '\\b(security|secret) (question|answer)\\b',
  ].join('|'),
)

/** Does the field's label or name ask for a secret or identity number? */
export function isSensitiveField(field: Pick<ScannedField, 'label' | 'name'>): boolean {
  return SENSITIVE.test(normalizeQuestion(field.label)) || SENSITIVE.test(nameText(field.name || ''))
}

const SENSITIVE_REASON = 'Sensitive field left for you'

// Negated yes/no wording. Answering the stored value would invert the meaning.
const NEGATED = /\b(not|no longer|don t|dont|do not|does not|doesn t|never|unable|cannot|can t|won t|will not|isn t|aren t|without)\b/

export function answerField(field: ScannedField, answers: StoredAnswers, coverNote: string): FieldAnswer {
  if (isSensitiveField(field)) {
    return field.required
      ? { kind: 'unknown', reason: `${SENSITIVE_REASON}: "${displayLabel(field)}"` }
      : { kind: 'skip' }
  }

  const custom = customAnswer(field, answers.custom)
  if (custom) return custom

  const key = classifyField(field)
  const split = splitName(answers.fullName)
  switch (key) {
    case 'resume':
      return { kind: 'file', file: 'resume' }
    case 'otherFile':
      return nothing(field)
    case 'marketing':
      return nothing(field)
    case 'privacy':
      if (answers.consentPrivacy === true) return { kind: 'value', value: 'true' }
      return field.required
        ? { kind: 'unknown', reason: `Privacy acknowledgement needs your consent: "${displayLabel(field)}"` }
        : { kind: 'skip' }
    case 'sponsorship':
      return yesNo(field, answers.sponsorship)
    case 'workAuthorization':
      return yesNo(field, answers.workAuthorization)
    case 'gender':
      return demographic(field, answers.gender)
    case 'race':
      return demographic(field, answers.race)
    case 'veteran':
      return demographic(field, answers.veteran)
    case 'disability':
      return demographic(field, answers.disability)
    case 'firstName':
      return useString(field, answers.firstName || split.first)
    case 'lastName':
      return useString(field, answers.lastName || split.last)
    case 'fullName': {
      const full = answers.fullName || [answers.firstName, answers.lastName].filter(Boolean).join(' ')
      return useString(field, full || undefined)
    }
    case 'email':
      return useString(field, answers.email)
    case 'phone':
      return useString(field, answers.phone)
    case 'city':
      return useString(field, answers.city)
    case 'linkedin':
      return useString(field, answers.linkedin)
    case 'github':
      return useString(field, answers.github)
    case 'website':
      return useString(field, answers.website)
    case 'salary':
      return useString(field, answers.salary)
    case 'startDate':
      return useString(field, answers.startDate || answers.noticePeriod)
    case 'noticePeriod':
      return useString(field, answers.noticePeriod || answers.startDate)
    case 'howHeard':
      return useString(field, answers.howHeard)
    case 'coverLetter':
      if ((field.type === 'textarea' || field.type === 'text') && coverNote.trim()) {
        return { kind: 'value', value: coverNote }
      }
      return nothing(field)
    default:
      break
  }

  // Unmapped question: never guess a choice.
  if (isChoice(field.type) || field.type === 'checkbox' || field.type === 'file') return nothing(field)
  if (!field.required) return { kind: 'skip' }
  if (field.type === 'text' || field.type === 'textarea') return { kind: 'open' }
  return missing(field)
}

export function planAnswers(
  fields: ScannedField[],
  answers: StoredAnswers,
  coverNote: string,
  cached: Record<string, string>,
): FillPlan {
  const plan: FillPlan = { fills: [], open: [], blockers: [] }
  for (const field of fields) {
    const a = answerField(field, answers, coverNote)
    if (a.kind === 'value') plan.fills.push({ id: field.id, value: a.value })
    else if (a.kind === 'file') plan.fills.push({ id: field.id, file: a.file })
    else if (a.kind === 'open') {
      const hit = cached[questionHash(field.label || field.name)]
      if (hit !== undefined && hit.trim() !== '') plan.fills.push({ id: field.id, value: hit })
      else plan.open.push(field)
    } else if (a.kind === 'unknown' && field.required) {
      plan.blockers.push({ id: field.id, label: displayLabel(field), reason: a.reason })
    }
  }
  return plan
}
