import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  answerField,
  normalizeQuestion,
  planAnswers,
  questionHash,
  type FieldType,
  type ScannedField,
  type StoredAnswers,
} from '../lib/form-fill.ts'

let n = 0
function f(label: string, type: FieldType = 'text', opts: Partial<ScannedField> = {}): ScannedField {
  return { id: `f${n++}`, label, name: '', type, required: false, options: [], ...opts }
}
const req = (label: string, type: FieldType = 'text', opts: Partial<ScannedField> = {}) => f(label, type, { required: true, ...opts })

const A: StoredAnswers = {
  firstName: 'Priya',
  lastName: 'Shah',
  email: 'priya@example.com',
  phone: '+1 555 0100',
  city: 'Austin, TX',
  linkedin: 'https://linkedin.com/in/priya',
  github: 'https://github.com/priya',
  website: 'https://priya.dev',
  workAuthorization: 'yes',
  sponsorship: 'no',
  salary: '$150,000',
  noticePeriod: '2 weeks',
  howHeard: 'LinkedIn',
}
const NOTE = 'Short cover note.'
const val = (value: string) => ({ kind: 'value', value })
const SKIP = { kind: 'skip' }

test('names: first, last, full, and derivation both ways', () => {
  assert.deepEqual(answerField(f('First Name *'), A, NOTE), val('Priya'))
  assert.deepEqual(answerField(f('Given name'), A, NOTE), val('Priya'))
  assert.deepEqual(answerField(f('Last name'), A, NOTE), val('Shah'))
  assert.deepEqual(answerField(f('Surname'), A, NOTE), val('Shah'))
  assert.deepEqual(answerField(f('Full name ✱'), A, NOTE), val('Priya Shah'))
  assert.deepEqual(answerField(f('Name'), A, NOTE), val('Priya Shah'))
  const onlyFull: StoredAnswers = { fullName: 'Ana María de la Cruz' }
  assert.deepEqual(answerField(f('First name'), onlyFull, NOTE), val('Ana'))
  assert.deepEqual(answerField(f('Last name'), onlyFull, NOTE), val('María de la Cruz'))
  assert.deepEqual(answerField(f('Full name'), { firstName: 'Li', lastName: 'Wei' }, NOTE), val('Li Wei'))
})

test('match on label first, then name', () => {
  assert.deepEqual(answerField(f('', 'text', { name: 'job_application[first_name]' }), A, NOTE), val('Priya'))
  assert.deepEqual(answerField(f('', 'text', { name: 'urls[LinkedIn]' }), A, NOTE), val(A.linkedin!))
  assert.deepEqual(answerField(f('', 'text', { name: 'lastName' }), A, NOTE), val('Shah'))
  assert.deepEqual(answerField(f('', 'email', { name: 'x1' }), A, NOTE), val(A.email!))
  // Label wins over a misleading name.
  assert.deepEqual(answerField(f('Phone', 'text', { name: 'email' }), A, NOTE), val(A.phone!))
})

test('contact and link fields', () => {
  assert.deepEqual(answerField(f('Email address'), A, NOTE), val(A.email!))
  assert.deepEqual(answerField(f('E-mail'), A, NOTE), val(A.email!))
  assert.deepEqual(answerField(f('Mobile phone'), A, NOTE), val(A.phone!))
  assert.deepEqual(answerField(f('City'), A, NOTE), val(A.city!))
  assert.deepEqual(answerField(f('Current location'), A, NOTE), val(A.city!))
  assert.deepEqual(answerField(f('Where are you based?'), A, NOTE), val(A.city!))
  assert.deepEqual(answerField(f('LinkedIn Profile'), A, NOTE), val(A.linkedin!))
  assert.deepEqual(answerField(f('GitHub URL'), A, NOTE), val(A.github!))
  assert.deepEqual(answerField(f('Website'), A, NOTE), val(A.website!))
  assert.deepEqual(answerField(f('Portfolio URL'), A, NOTE), val(A.website!))
})

test('look-alike traps', () => {
  assert.deepEqual(answerField(f('Company name'), A, NOTE), SKIP)
  assert.deepEqual(answerField(f('Current company'), A, NOTE), SKIP)
  assert.deepEqual(answerField(f('Email of a reference', 'email'), A, NOTE), SKIP)
  assert.deepEqual(answerField(f("Hiring manager's name"), A, NOTE), SKIP)
  assert.deepEqual(answerField(f('Emergency contact phone'), A, NOTE), SKIP)
  assert.deepEqual(answerField(f('Are you willing to relocate?', 'select', { options: ['Yes', 'No'] }), A, NOTE), SKIP)
  // "How did you hear" mentioning LinkedIn is the source question, not the profile URL.
  assert.deepEqual(answerField(f('How did you hear about us? (e.g. LinkedIn, a friend)'), A, NOTE), val('LinkedIn'))
  assert.deepEqual(answerField(f('How did you hear about this job?', 'text'), { ...A, howHeard: 'Company website' }, NOTE), val('Company website'))
  // Required reference email: no answer, never use the applicant's.
  assert.equal(answerField(req('Email of a reference', 'email'), A, NOTE).kind, 'unknown')
})

test('salary, notice period, start date, how heard as select', () => {
  assert.deepEqual(answerField(f('Salary expectations'), A, NOTE), val('$150,000'))
  assert.deepEqual(answerField(f('Notice period'), A, NOTE), val('2 weeks'))
  assert.deepEqual(answerField(f('Earliest start date'), A, NOTE), val('2 weeks'))
  assert.deepEqual(answerField(f('When can you start?'), { startDate: '2027-01-04' }, NOTE), val('2027-01-04'))
  assert.deepEqual(
    answerField(f('How did you hear about us?', 'select', { options: ['Job board', 'LinkedIn', 'Referral'] }), A, NOTE),
    val('LinkedIn'),
  )
  // Stored answer that matches no option: optional skip, required unknown.
  const sel = { options: ['Job board', 'Referral'] }
  assert.deepEqual(answerField(f('How did you hear about us?', 'select', sel), A, NOTE), SKIP)
  assert.equal(answerField(req('How did you hear about us?', 'select', sel), A, NOTE).kind, 'unknown')
  // Required salary with nothing stored is never sent to the AI.
  assert.equal(answerField(req('Desired salary'), {}, NOTE).kind, 'unknown')
})

test('cover letter text and resume files', () => {
  assert.deepEqual(answerField(f('Cover letter', 'textarea'), A, NOTE), val(NOTE))
  assert.deepEqual(answerField(f('Additional information', 'textarea'), A, NOTE), val(NOTE))
  assert.deepEqual(answerField(f('Additional information', 'textarea'), A, ''), SKIP)
  assert.deepEqual(answerField(req('Resume/CV', 'file'), A, NOTE), { kind: 'file', file: 'resume' })
  assert.deepEqual(answerField(f('CV', 'file'), A, NOTE), { kind: 'file', file: 'resume' })
  assert.deepEqual(answerField(f('', 'file', { name: '_systemfield_resume' }), A, NOTE), { kind: 'file', file: 'resume' })
  assert.deepEqual(answerField(f('Cover Letter', 'file'), A, NOTE), SKIP)
  const coverReq = answerField(req('Cover Letter', 'file'), A, NOTE)
  assert.equal(coverReq.kind, 'unknown')
  assert.equal(answerField(req('Transcript', 'file'), A, NOTE).kind, 'unknown')
})

test('work authorisation and sponsorship', () => {
  const yn = { options: ['Yes', 'No'] }
  assert.deepEqual(answerField(req('Are you legally authorized to work in the United States?', 'select', yn), A, NOTE), val('Yes'))
  assert.deepEqual(answerField(req('Will you now or in the future require visa sponsorship?', 'radio', yn), A, NOTE), val('No'))
  assert.deepEqual(
    answerField(
      req('Are you authorized to work in the country where this job is located?', 'select', {
        options: ['Yes, I am authorized', 'No, I am not authorized'],
      }),
      A,
      NOTE,
    ),
    val('Yes, I am authorized'),
  )
  // Sponsorship question that also says "to work" is still sponsorship.
  assert.deepEqual(
    answerField(req('Do you require sponsorship to work in the UK?', 'select', yn), { workAuthorization: 'yes', sponsorship: 'yes' }, NOTE),
    val('Yes'),
  )
  // No option clearly means yes/no: unknown.
  const vague = answerField(req('Work authorization status', 'select', { options: ['Citizen', 'Green card', 'H-1B'] }), A, NOTE)
  assert.equal(vague.kind, 'unknown')
  // Nothing stored: never guess.
  assert.equal(answerField(req('Are you authorized to work in the US?', 'select', yn), {}, NOTE).kind, 'unknown')
  assert.deepEqual(answerField(f('Are you authorized to work in the US?', 'select', yn), {}, NOTE), SKIP)
  // Text input.
  assert.deepEqual(answerField(req('Do you require visa sponsorship?', 'text'), A, NOTE), val('No'))
})

test('negated authorisation and sponsorship questions are never answered from the stored value', () => {
  const yn = { options: ['Yes', 'No'] }
  const negated = [
    'Do you NOT require sponsorship?',
    'Are you not authorized to work in the US?',
    "You don't require visa sponsorship, correct?",
    'Do you no longer need sponsorship?',
    'Will you never require sponsorship?',
    'Are you unable to work in the US without sponsorship?',
    'I cannot legally work in the UK without sponsorship',
    'I do not require sponsorship',
  ]
  for (const label of negated) {
    for (const type of ['select', 'radio'] as FieldType[]) {
      const r = answerField(req(label, type, yn), A, NOTE)
      assert.equal(r.kind, 'unknown', `${type}: ${label}`)
      assert.match((r as { reason: string }).reason, /negative/)
      // Optional: still not answered.
      assert.equal(answerField(f(label, type, yn), A, NOTE).kind, 'unknown', `optional ${type}: ${label}`)
    }
    assert.equal(answerField(req(label, 'checkbox'), A, NOTE).kind, 'unknown', `checkbox: ${label}`)
    assert.equal(answerField(req(label, 'checkbox'), { sponsorship: 'yes', workAuthorization: 'no' }, NOTE).kind, 'unknown', label)
    assert.equal(answerField(req(label, 'text'), A, NOTE).kind, 'unknown', `text: ${label}`)
  }
  // A blocker when required.
  const plan = planAnswers([req('Do you NOT require sponsorship?', 'select', { id: 'neg', ...yn })], A, NOTE, {})
  assert.deepEqual(plan.fills, [])
  assert.deepEqual(plan.blockers.map((b) => b.id), ['neg'])
  // Positive wording keeps working.
  assert.deepEqual(answerField(req('Will you now or in the future require sponsorship?', 'select', yn), A, NOTE), val('No'))
  assert.deepEqual(answerField(req('Are you legally authorized to work in the United States?', 'radio', yn), A, NOTE), val('Yes'))
  // "without sponsorship" is classified as sponsorship, where the stored "no" would answer "No"
  // (inverted). Treated as negated: left for the user.
  assert.equal(answerField(req('Are you authorized to work in the US without sponsorship?', 'select', yn), A, NOTE).kind, 'unknown')
  // Checkbox "Will you require sponsorship": not negated; ticked only when the stored answer is yes.
  assert.deepEqual(answerField(f('Will you require sponsorship?', 'checkbox'), { sponsorship: 'yes' }, NOTE), val('true'))
  assert.deepEqual(answerField(f('Will you require sponsorship?', 'checkbox'), { sponsorship: 'no' }, NOTE), SKIP)
  assert.equal(answerField(req('Will you require sponsorship?', 'checkbox'), { sponsorship: 'no' }, NOTE).kind, 'unknown')
  assert.deepEqual(answerField(f('I am legally authorized to work in the US', 'checkbox'), A, NOTE), val('true'))
})

test('sensitive fields are never filled, never sent to AI, and checked before custom answers', () => {
  const sensitive: [string, FieldType][] = [
    ['Password', 'text'],
    ['Confirm passcode', 'text'],
    ['PIN', 'number'],
    ['Social Security Number', 'text'],
    ['SSN (last 4 digits)', 'text'],
    ['National Insurance number', 'text'],
    ['National ID', 'text'],
    ['Passport number', 'text'],
    ["Driver's license number", 'text'],
    ['Driving licence number', 'text'],
    ['Tax ID', 'text'],
    ['Credit card', 'text'],
    ['Debit card number', 'text'],
    ['Card number', 'text'],
    ['CVV', 'text'],
    ['CVC', 'text'],
    ['Card expiry', 'text'],
    ['Expiration month', 'select'],
    ['Bank account number', 'text'],
    ['Routing number', 'text'],
    ['Sort code', 'text'],
    ['IBAN', 'text'],
    ['Date of birth', 'date'],
    ["Mother's maiden name", 'text'],
    ['Security question', 'select'],
    ['Answer to your security question', 'textarea'],
  ]
  const custom: StoredAnswers = { ...A, custom: Object.fromEntries(sensitive.map(([l]) => [l, 'leaked'])) }
  for (const [label, type] of sensitive) {
    const r = answerField(req(label, type, { options: type === 'select' ? ['leaked', 'Other'] : [] }), custom, NOTE)
    assert.deepEqual(r, { kind: 'unknown', reason: `Sensitive field left for you: "${label}"` }, label)
    assert.deepEqual(answerField(f(label, type), custom, NOTE), SKIP, `optional ${label}`)
  }
  // By field name too, with a harmless or empty label.
  for (const name of ['ssn', 'dateOfBirth', 'cc_number', 'user[password]', 'bank_account', 'iban']) {
    assert.equal(answerField(req('', 'text', { name }), custom, NOTE).kind, 'unknown', name)
    assert.equal(answerField(req('Your details', 'text', { name }), custom, NOTE).kind, 'unknown', name)
  }
  // Required unclassified text questions go to AI as open, but sensitive ones never do.
  const fields: ScannedField[] = [
    { id: 'open', label: 'Describe a hard bug you fixed', name: 'q1', type: 'textarea', required: true, options: [] },
    { id: 'ssn', label: 'Social Security Number', name: 'q2', type: 'text', required: true, options: [] },
    { id: 'pp', label: 'Passport details', name: 'q3', type: 'textarea', required: true, options: [] },
    { id: 'dob', label: 'Birth date', name: 'q4', type: 'text', required: false, options: [] },
  ]
  const cached = { [questionHash('Social Security Number')]: '123-45-6789' }
  const plan = planAnswers(fields, custom, NOTE, cached)
  assert.deepEqual(plan.open.map((x) => x.id), ['open'])
  assert.deepEqual(plan.fills, [])
  assert.deepEqual(plan.blockers.map((b) => [b.id, b.reason]), [
    ['ssn', 'Sensitive field left for you: "Social Security Number"'],
    ['pp', 'Sensitive field left for you: "Passport details"'],
  ])
  // Ordinary questions that only mention these topics are not sensitive.
  const yn = { options: ['Yes', 'No'] }
  for (const label of [
    'Are you willing to pass a background check?',
    'Do you hold a valid passport?',
    "Do you have a valid driver's license?",
    "Do you hold a current commercial driver's license?",
    'Do you have an active security clearance?',
    'Are you willing to undergo a credit check?',
    'Shipping experience',
    'Opinion on remote work',
  ]) {
    const r = answerField(req(label, 'select', yn), { ...A, custom: { [label]: 'Yes' } }, NOTE)
    assert.deepEqual(r, val('Yes'), label)
  }
})

test('demographics: stored answer, decline option, skip, unknown', () => {
  const g = { options: ['Male', 'Female', 'Decline To Self Identify'] }
  assert.deepEqual(answerField(f('Gender', 'select', g), A, NOTE), val('Decline To Self Identify'))
  assert.deepEqual(answerField(f('Gender', 'select', g), { gender: 'Male' }, NOTE), val('Male'))
  assert.deepEqual(answerField(f('Gender', 'select', g), { gender: 'female' }, NOTE), val('Female'))
  // Stored answer with no matching option falls back to decline.
  assert.deepEqual(answerField(f('Gender', 'select', g), { gender: 'Non-binary' }, NOTE), val('Decline To Self Identify'))
  for (const decline of [
    "I don't wish to answer",
    'I don’t wish to answer',
    'Prefer not to say',
    'Decline to self-identify',
    'I do not want to answer',
  ]) {
    assert.deepEqual(answerField(f('Veteran status', 'select', { options: ['I am a veteran', 'I am not a veteran', decline] }), A, NOTE), val(decline))
  }
  assert.deepEqual(
    answerField(f('Are you Hispanic/Latino?', 'radio', { options: ['Yes', 'No', 'Decline To Self Identify'] }), A, NOTE),
    val('Decline To Self Identify'),
  )
  assert.deepEqual(
    answerField(f('Race/Ethnicity', 'select', { options: ['Asian', 'White', 'Prefer not to say'] }), { race: 'Asian' }, NOTE),
    val('Asian'),
  )
  assert.deepEqual(
    answerField(f('Disability Status', 'select', { options: ['Yes, I have a disability', 'No, I do not have a disability', 'I do not want to answer'] }), A, NOTE),
    val('I do not want to answer'),
  )
  // No decline option: optional skip, required unknown, required with stored answer uses it.
  const noDecline = { options: ['Male', 'Female'] }
  assert.deepEqual(answerField(f('Gender', 'select', noDecline), A, NOTE), SKIP)
  assert.equal(answerField(req('Gender', 'select', noDecline), A, NOTE).kind, 'unknown')
  assert.deepEqual(answerField(req('Gender', 'select', noDecline), { gender: 'Female' }, NOTE), val('Female'))
})

test('privacy acknowledgement and marketing opt-ins', () => {
  const privacy = req('I acknowledge the Candidate Privacy Notice', 'checkbox')
  assert.deepEqual(answerField(privacy, { consentPrivacy: true }, NOTE), val('true'))
  assert.equal(answerField(privacy, {}, NOTE).kind, 'unknown')
  assert.equal(answerField(privacy, { consentPrivacy: false }, NOTE).kind, 'unknown')
  assert.deepEqual(answerField(f('I consent to the processing of my personal data (GDPR)', 'checkbox'), {}, NOTE), SKIP)
  const opts = { consentPrivacy: true }
  assert.deepEqual(answerField(f('Join our talent community', 'checkbox'), opts, NOTE), SKIP)
  assert.deepEqual(answerField(f('Send me job alerts and newsletter', 'checkbox'), opts, NOTE), SKIP)
  assert.deepEqual(
    answerField(f('Keep me updated about future opportunities and how my data is processed under the privacy policy', 'checkbox'), opts, NOTE),
    SKIP,
  )
  assert.equal(answerField(req('Subscribe to marketing emails', 'checkbox'), opts, NOTE).kind, 'unknown')
})

test('custom answers win when the normalised question matches', () => {
  const answers: StoredAnswers = { ...A, custom: { 'are you over 18?': 'Yes', 'Preferred pronouns': 'she/her', 'Email': 'other@x.y' } }
  assert.deepEqual(answerField(req('Are you over 18? *', 'select', { options: ['Yes', 'No'] }), answers, NOTE), val('Yes'))
  assert.deepEqual(answerField(req('Preferred pronouns'), answers, NOTE), val('she/her'))
  assert.deepEqual(answerField(req('Email'), answers, NOTE), val('other@x.y'))
  assert.deepEqual(answerField(req('Are you over 18?', 'checkbox'), answers, NOTE), val('true'))
  // Not an exact match: falls through.
  assert.equal(answerField(req('Are you over 21?', 'select', { options: ['Yes', 'No'] }), answers, NOTE).kind, 'unknown')
})

test('never guess: unmapped choices, open text, typed inputs', () => {
  const yn = { options: ['Yes', 'No'] }
  const over18 = answerField(req('Are you over 18?', 'select', yn), A, NOTE)
  assert.deepEqual(over18, { kind: 'unknown', reason: 'No saved answer for required question: "Are you over 18?"' })
  assert.equal(answerField(req('Are you over 18?', 'radio', yn), A, NOTE).kind, 'unknown')
  assert.equal(answerField(req('I have read the job description', 'checkbox'), A, NOTE).kind, 'unknown')
  assert.deepEqual(answerField(f('Are you over 18?', 'select', yn), A, NOTE), SKIP)
  assert.deepEqual(answerField(f('Optional checkbox', 'checkbox'), A, NOTE), SKIP)
  assert.deepEqual(answerField(req('Why do you want to work here?', 'textarea'), A, NOTE), { kind: 'open' })
  assert.deepEqual(answerField(req('Describe a hard bug you fixed'), A, NOTE), { kind: 'open' })
  assert.deepEqual(answerField(f('Anything you want to tell us about yourself?', 'textarea'), A, NOTE), SKIP)
  assert.equal(answerField(req('Years of experience', 'number'), A, NOTE).kind, 'unknown')
  assert.equal(answerField(req('Date of birth', 'date'), A, NOTE).kind, 'unknown')
  assert.equal(answerField(req('Personal site', 'url'), {}, NOTE).kind, 'unknown')
})

test('normalizeQuestion and questionHash are stable', () => {
  assert.equal(normalizeQuestion('  Why do you want to work at Acme? *'), 'why do you want to work at acme')
  assert.equal(normalizeQuestion('Why do   you want to\nwork at ACME?  (required)'), 'why do you want to work at acme')
  assert.equal(normalizeQuestion('Full name ✱'), 'full name')
  assert.equal(normalizeQuestion('What’s a project you’re proud of?'), normalizeQuestion("What's a project you're proud of?"))
  assert.equal(normalizeQuestion(''), '')
  const h = questionHash('Why do you want to work at Acme?')
  assert.match(h, /^[0-9a-f]{64}$/)
  assert.equal(h, questionHash('why do you want to work at acme *'))
  assert.equal(h, createHash('sha256').update('why do you want to work at acme').digest('hex'))
  assert.notEqual(h, questionHash('Why do you want to work at Globex?'))
})

test('planAnswers: fills, cached open answers, open list, blockers', () => {
  const fields: ScannedField[] = [
    { id: 'a', label: 'First name *', name: 'first', type: 'text', required: true, options: [] },
    { id: 'b', label: 'Resume', name: 'resume', type: 'file', required: true, options: [] },
    { id: 'c', label: 'Why Acme? *', name: 'q1', type: 'textarea', required: true, options: [] },
    { id: 'd', label: 'Tell us about a hard problem', name: 'q2', type: 'textarea', required: true, options: [] },
    { id: 'e', label: 'Are you over 18? *', name: 'q3', type: 'select', required: true, options: ['Yes', 'No'] },
    { id: 'f', label: 'Gender', name: 'g', type: 'select', required: false, options: ['Male', 'Female', 'Decline to self-identify'] },
    { id: 'g', label: 'Twitter', name: 't', type: 'text', required: false, options: [] },
    { id: 'h', label: 'Optional select', name: 's', type: 'select', required: false, options: ['A', 'B'] },
  ]
  const plan = planAnswers(fields, A, NOTE, { [questionHash('Why Acme?')]: 'Because.' })
  assert.deepEqual(plan.fills, [
    { id: 'a', value: 'Priya' },
    { id: 'b', file: 'resume' },
    { id: 'c', value: 'Because.' },
    { id: 'f', value: 'Decline to self-identify' },
  ])
  assert.deepEqual(plan.open.map((x) => x.id), ['d'])
  assert.deepEqual(plan.blockers, [
    { id: 'e', label: 'Are you over 18?', reason: 'No saved answer for required question: "Are you over 18?"' },
  ])
  // An empty cached answer does not count.
  const plan2 = planAnswers([fields[2]], A, NOTE, { [questionHash('Why Acme?')]: '  ' })
  assert.deepEqual(plan2.open.map((x) => x.id), ['c'])
  assert.deepEqual(plan2.fills, [])
})
