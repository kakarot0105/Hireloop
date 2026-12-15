// Tests for lib/h1b.ts and lib/h1b-lookup.ts (USCIS H-1B employer history).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { employerNameKeys, findH1bHistory, normalizeEmployerName, parseH1bTable } from '../lib/h1b.ts'
import { H1B_FISCAL_YEAR, H1B_TABLE } from '../lib/h1b-employers-data.ts'
import { attachSignals, signalChips } from '../lib/job-signals.ts'

test('normalizeEmployerName: legal forms, punctuation, "The" and "&" fall away', () => {
  assert.equal(normalizeEmployerName('GOOGLE LLC'), 'google')
  assert.equal(normalizeEmployerName('Stripe, Inc.'), 'stripe')
  assert.equal(normalizeEmployerName('JPMorgan Chase & Co.'), 'jpmorgan chase')
  assert.equal(normalizeEmployerName('JPMORGAN CHASE CO'), 'jpmorgan chase')
  assert.equal(normalizeEmployerName('The Boeing Company'), 'boeing')
  assert.equal(normalizeEmployerName('AMAZON.COM SERVICES LLC'), 'amazon com services')
  // A name that is only a legal form keeps its last word.
  assert.equal(normalizeEmployerName('Company'), 'company')
})

test('employerNameKeys: "X DBA Y" gives both names', () => {
  assert.deepEqual(employerNameKeys('0965688 BC LTD DBA PROCOGIA'), ['0965688 bc', 'procogia'])
  assert.deepEqual(employerNameKeys('ACME HOLDINGS LLC D/B/A ROADRUNNER'), ['acme holdings', 'roadrunner'])
  assert.deepEqual(employerNameKeys('Adbank Inc'), ['adbank'])
})

test('findH1bHistory: exact normalized match only; tiny or numeric names never match', () => {
  const table = parseH1bTable('stripe\t64\tSTRIPE INC\nx\t9\tX LLC\n123\t5\t123 INC\nbad\t0\tBAD INC')
  assert.deepEqual(findH1bHistory('Stripe', table, 2023), { approvals: 64, fiscalYear: 2023, employer: 'STRIPE INC' })
  assert.equal(findH1bHistory('Stripe Payments', table, 2023), null)
  assert.equal(findH1bHistory('X', table, 2023), null)
  assert.equal(findH1bHistory('123', table, 2023), null)
  assert.equal(findH1bHistory('Bad', table, 2023), null)
})

test('real USCIS data: brand names that match the legal name', () => {
  assert.equal(H1B_FISCAL_YEAR, 2023)
  const table = parseH1bTable(H1B_TABLE)
  assert.ok(table.size > 20000, `employers: ${table.size}`)
  const lookupH1b = (c: string) => findH1bHistory(c, table, H1B_FISCAL_YEAR)
  const google = lookupH1b('Google')
  assert.ok(google && google.approvals > 1000 && google.employer === 'GOOGLE LLC', JSON.stringify(google))
  assert.ok((lookupH1b('Stripe')?.approvals ?? 0) > 0)
  // Brand names that differ from the legal name do not match (no guessing).
  assert.equal(lookupH1b('Amazon'), null)
  assert.equal(lookupH1b('Northwind Labs'), null)
  assert.equal(lookupH1b(''), null)
})

test('signalChips and attachSignals: H-1B chip comes right after sponsorship', () => {
  const row = attachSignals(
    { title: 'Backend Engineer', company: 'Stripe', description: 'Build payments APIs.' },
    { h1b: (c) => (c === 'Stripe' ? { approvals: 1240, fiscalYear: 2023, employer: 'STRIPE INC' } : null) },
  )
  assert.deepEqual(row.signals.h1b, { approvals: 1240, fiscalYear: 2023, employer: 'STRIPE INC' })
  const chips = signalChips(row.signals, { showNotStated: true })
  assert.deepEqual(chips.map((c) => c.key), ['sponsorship', 'h1b'])
  assert.equal(chips[1].label, '1,240 H-1B approvals (FY2023)')
  assert.equal(signalChips({ ...row.signals, h1b: { approvals: 1, fiscalYear: 2023, employer: 'X' } })[1].label, '1 H-1B approval (FY2023)')
  // No lookup given, or no match: no h1b field at all.
  assert.equal('h1b' in attachSignals({ title: 'Engineer', company: 'Stripe', description: '' }).signals, false)
  assert.equal('h1b' in attachSignals({ title: 'Engineer', company: 'Nobody', description: '' }, { h1b: () => null }).signals, false)
})
