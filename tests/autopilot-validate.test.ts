// Tests for lib/autopilot-validate.ts and lib/resume-contacts.ts (pure).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {
  DEFAULTS,
  allowRequest,
  answerErrors,
  clampInt,
  isValidDay,
  parseSettingsInput,
  planConsent,
  resolveInside,
  sanitizeAnswers,
  stringList,
} from '../lib/autopilot-validate.ts'
import { extractContacts, splitFullName } from '../lib/resume-contacts.ts'

test('DEFAULTS starts new users at minAts 60', () => {
  assert.deepEqual(DEFAULTS, { dailyCap: 20, minAts: 60, minMatch: 60 })
})

test('clampInt clamps and falls back', () => {
  assert.equal(clampInt(0, 1, 50, 20), 1)
  assert.equal(clampInt(500, 1, 50, 20), 50)
  assert.equal(clampInt('12', 1, 50, 20), 12)
  assert.equal(clampInt('abc', 1, 50, 20), 20)
  assert.equal(clampInt(null, 0, 100, 80), 80)
  assert.equal(clampInt(Infinity, 0, 100, 80), 80)
  assert.equal(clampInt(79.6, 0, 100, 80), 80)
})

test('parseSettingsInput clamps every field', () => {
  const r = parseSettingsInput({
    dailyCap: 999,
    minAts: -5,
    minMatch: '61',
    blocklist: 'Acme\n\nacme\n' + 'x'.repeat(300),
    excludeSeniority: 'Senior, staff,principal',
    targetRole: '  Backend\u0000 Engineer  ',
    locations: 'Remote, Berlin',
    enabled: true,
    ignored: 'yes',
  })
  assert.ok(r.ok)
  if (!r.ok) return
  assert.equal(r.value.dailyCap, 50)
  assert.equal(r.value.minAts, 0)
  assert.equal(r.value.minMatch, 61)
  assert.deepEqual(r.value.blocklist, ['Acme', 'x'.repeat(100)])
  assert.deepEqual(r.value.excludeSeniority, ['Senior', 'staff', 'principal'])
  assert.equal(r.value.targetRole, 'Backend Engineer')
  assert.equal(r.value.enabled, true)
  assert.ok(!('ignored' in r.value))
  assert.equal(parseSettingsInput({ dailyCap: 0 }).ok && (parseSettingsInput({ dailyCap: 0 }) as any).value.dailyCap, 1)
})

test('parseSettingsInput rejects non-objects and non-boolean switches', () => {
  assert.equal(parseSettingsInput(null).ok, false)
  assert.equal(parseSettingsInput([1]).ok, false)
  assert.equal(parseSettingsInput({ enabled: 'true' }).ok, false)
  assert.equal(parseSettingsInput({ consent: 1 }).ok, false)
})

test('blocklist is capped at 200 entries', () => {
  const many = Array.from({ length: 300 }, (_, i) => `Company ${i}`)
  assert.equal(stringList(many, { max: 200, itemMax: 100 }).length, 200)
  assert.deepEqual(stringList(42, { max: 5, itemMax: 10 }), [])
})

test('sanitizeAnswers keeps known keys only, with caps', () => {
  const custom: Record<string, string> = {}
  for (let i = 0; i < 80; i++) custom[`Question ${i}?`] = `Answer ${i}`
  const a = sanitizeAnswers({
    fullName: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: 'x'.repeat(1000),
    workAuthorization: 'YES',
    sponsorship: 'maybe',
    gender: 'Decline to answer',
    race: 'Prefer to self-describe',
    consentPrivacy: 'true',
    evil: '<script>',
    __proto__: { polluted: true },
    custom,
  })
  assert.equal(a.fullName, 'Ada Lovelace')
  assert.equal(a.phone?.length, 200)
  assert.equal(a.workAuthorization, 'yes')
  assert.equal(a.sponsorship, undefined)
  assert.equal(a.gender, undefined)
  assert.equal(a.race, 'Prefer to self-describe')
  assert.equal(a.consentPrivacy, undefined)
  assert.ok(!('evil' in a))
  assert.equal(Object.keys(a.custom || {}).length, 50)
  assert.equal(sanitizeAnswers({ consentPrivacy: true }).consentPrivacy, true)
  assert.deepEqual(sanitizeAnswers('nope'), {})
})

test('answerErrors accepts good answers and empty optional fields', () => {
  const good = sanitizeAnswers({
    email: 'ada.lovelace+jobs@example.co.uk',
    phone: '+1 (415) 555-0123',
    linkedin: 'https://www.linkedin.com/in/ada-lovelace',
    github: 'http://github.com/adal',
    website: 'adalovelace.dev/portfolio',
  })
  assert.equal(good.website, 'https://adalovelace.dev/portfolio')
  assert.deepEqual(answerErrors(good), [])
  assert.deepEqual(answerErrors(sanitizeAnswers({ email: '', phone: '  ', linkedin: '', website: '' })), [])
  assert.deepEqual(answerErrors({}), [])
  for (const phone of ['415.555.0123', '0044 20 7946 0958', '+91-98765-43210', '1234567']) {
    assert.deepEqual(answerErrors({ phone }), [], phone)
  }
})

test('answerErrors names the field for bad email, phone and links', () => {
  const fields = (raw: Record<string, unknown>) => answerErrors(sanitizeAnswers(raw)).map((e) => e.field)
  for (const email of ['ada', 'ada@', '@example.com', 'ada@example', 'ada lovelace@example.com']) {
    assert.deepEqual(fields({ email }), ['email'], email)
  }
  for (const phone of ['call me', '555-012', '+1 415 555 0123 ext 4', '1'.repeat(21), '415/555/0123']) {
    assert.deepEqual(fields({ phone }), ['phone'], phone)
  }
  for (const url of [
    'javascript:alert(1)',
    'JavaScript:alert(document.cookie)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://example.com/cv',
    'mailto:ada@example.com',
    'https://localhost',
    'https://user:pass@example.com',
    'https://',
  ]) {
    assert.deepEqual(fields({ linkedin: url, github: url, website: url }), ['linkedin', 'github', 'website'], url)
  }
  const [err] = answerErrors(sanitizeAnswers({ linkedin: 'javascript:alert(1)' }))
  assert.match(err.message, /^LinkedIn:/)
})

test('parseSettingsInput rejects bad answers with a message naming the field', () => {
  assert.deepEqual(parseSettingsInput({ answers: { phone: 'call me maybe' } }), {
    ok: false,
    error: 'Phone: use only digits, spaces and + - ( ) . with 7 to 20 digits.',
  })
  const r = parseSettingsInput({ answers: { website: 'data:text/html,hi' } })
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.error, /^Website:/)
  const ok = parseSettingsInput({ answers: { email: 'ada@example.com', linkedin: 'linkedin.com/in/ada' } })
  assert.ok(ok.ok)
  if (ok.ok) assert.equal(ok.value.answers?.linkedin, 'https://linkedin.com/in/ada')
})

test('planConsent: enabling needs consent, withdrawing turns off', () => {
  assert.deepEqual(planConsent({ enabled: true }, false), {
    ok: false,
    error: 'Give consent in onboarding before turning on Run Hireloop.',
  })
  assert.deepEqual(planConsent({ enabled: true }, true), { ok: true, consent: 'keep', enabled: true })
  assert.deepEqual(planConsent({ enabled: true, consent: true }, false), { ok: true, consent: 'set', enabled: true })
  assert.deepEqual(planConsent({ consent: false }, true), { ok: true, consent: 'clear', enabled: false })
  assert.equal(planConsent({ consent: false, enabled: true }, true).ok, false)
  assert.deepEqual(planConsent({ enabled: false }, false), { ok: true, consent: 'keep', enabled: false })
  assert.deepEqual(planConsent({}, false), { ok: true, consent: 'keep', enabled: undefined })
})

test('isValidDay', () => {
  assert.ok(isValidDay('2026-12-14'))
  assert.ok(!isValidDay('2026-02-30'))
  assert.ok(!isValidDay('2026-1-04'))
  assert.ok(!isValidDay("2026-12-14' OR 1=1"))
  assert.ok(!isValidDay(''))
})

test('resolveInside keeps paths inside the folder only', () => {
  const base = '/srv/career-ops/output/autopilot/user1'
  assert.equal(resolveInside(base, `${base}/abc.pdf`), `${base}/abc.pdf`)
  assert.equal(resolveInside(base, `${base}/../user2/abc.pdf`), null)
  assert.equal(resolveInside(base, '/srv/career-ops/output/autopilot/user10/abc.pdf'), null)
  assert.equal(resolveInside(base, base), null)
  assert.equal(resolveInside(base, `${base}/`), null)
  assert.equal(resolveInside(base, '/etc/passwd'), null)
  assert.equal(resolveInside(base, `${base}/a\u0000.pdf`), null)
  assert.equal(resolveInside(`${base}/`, `${base}/x.png`), `${base}/x.png`)
  assert.equal(resolveInside('C:\\data\\u1', 'C:\\data\\u1\\a.pdf', path.win32), 'C:\\data\\u1\\a.pdf')
  assert.equal(resolveInside('C:\\data\\u1', 'C:\\data\\u10\\a.pdf', path.win32), null)
})

test('parseSettingsInput: visa filter settings are checked, not guessed', () => {
  const r = parseSettingsInput({ skipNoSponsorship: false, contractFilter: 'only_c2c', preferCapExempt: true })
  assert.ok(r.ok)
  if (!r.ok) return
  assert.equal(r.value.skipNoSponsorship, false)
  assert.equal(r.value.contractFilter, 'only_c2c')
  assert.equal(r.value.preferCapExempt, true)
  for (const f of ['include_all', 'only_c2c', 'exclude_c2c', 'exclude_all_contract']) {
    assert.ok(parseSettingsInput({ contractFilter: f }).ok, f)
  }
  for (const bad of [{ contractFilter: 'c2c' }, { contractFilter: 1 }, { contractFilter: null }, { skipNoSponsorship: 'yes' }, { preferCapExempt: 1 }]) {
    const b = parseSettingsInput(bad)
    assert.equal(b.ok, false, JSON.stringify(bad))
  }
  // Left out: not touched.
  const none = parseSettingsInput({ dailyCap: 5 })
  assert.ok(none.ok && !('contractFilter' in none.value) && !('skipNoSponsorship' in none.value))
})

test('allowRequest limits per key within the window', () => {
  const hits = new Map<string, number[]>()
  for (let i = 0; i < 10; i++) assert.ok(allowRequest(hits, 'u', 1000 + i, 10, 600_000))
  assert.equal(allowRequest(hits, 'u', 2000, 10, 600_000), false)
  assert.ok(allowRequest(hits, 'other', 2000, 10, 600_000))
  assert.ok(allowRequest(hits, 'u', 1000 + 600_000, 10, 600_000))
})

test('extractContacts finds email, phone and links', () => {
  const text = [
    'Ada Lovelace',
    'ada.lovelace@example.com | +1 (415) 555-0123 | London',
    'linkedin.com/in/ada-lovelace | https://github.com/adal | adalovelace.dev',
    'Experience 2019-2023 Analytical Engines Ltd',
  ].join('\n')
  const c = extractContacts(text)
  assert.equal(c.email, 'ada.lovelace@example.com')
  assert.equal(c.phone, '+1 (415) 555-0123')
  assert.equal(c.linkedin, 'https://linkedin.com/in/ada-lovelace')
  assert.equal(c.github, 'https://github.com/adal')
  assert.equal(c.website, 'https://adalovelace.dev')
  assert.deepEqual(extractContacts('Worked 2019-2023 on things'), {})
})

test('splitFullName', () => {
  assert.deepEqual(splitFullName('Ada Lovelace King'), { first: 'Ada', last: 'Lovelace King' })
  assert.deepEqual(splitFullName('Ada'), { first: 'Ada', last: '' })
  assert.deepEqual(splitFullName('  '), { first: '', last: '' })
})
