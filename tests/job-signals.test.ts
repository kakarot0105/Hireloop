import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_ROW_CHIPS,
  attachSignals,
  detectCapExempt,
  detectContractType,
  detectJobSignals,
  detectSponsorship,
  signalChips,
} from '../lib/job-signals.ts'

// ---------------------------------------------------------------------------
// Sponsorship detection
// ---------------------------------------------------------------------------

test('detectSponsorship: explicit refusal and inability phrases -> no', () => {
  const cases = [
    'We will not sponsor visas for this position.',
    'The company is unable to sponsor work visas at this time.',
    'We cannot sponsor H-1B visas.',
    'Employer does not offer visa sponsorship.',
    'We do not provide immigration sponsorship for this role.',
    'No visa sponsorship is available.',
    'Visa sponsorship not available.',
    'Applicants are not eligible for visa sponsorship.',
    'We are not offering sponsorship for this opening.',
  ]
  for (const desc of cases) {
    assert.equal(detectSponsorship('Software Engineer', desc), 'no', `expected "no" for: ${desc}`)
  }
})

test('detectSponsorship: work authorization without sponsorship phrases -> no', () => {
  const cases = [
    'Candidates must be authorized to work in the US without sponsorship now or in the future.',
    'Must be legally authorized to work in the United States without requiring employer sponsorship.',
    'Eligible to work without visa sponsorship today or in the future.',
    'Applicants must not require visa sponsorship.',
  ]
  for (const desc of cases) {
    assert.equal(detectSponsorship('Backend Engineer', desc), 'no', `expected "no" for: ${desc}`)
  }
})

test('detectSponsorship: citizenship, green card, and security clearance -> no', () => {
  const cases = [
    'US citizens only due to federal contract requirements.',
    'U.S. citizenship required for this position.',
    'Green card holders only.',
    'US citizens and permanent residents only.',
    'Active security clearance required.',
    'Must hold an active Top Secret / TS/SCI clearance.',
    'Requires a DoD Secret clearance.',
  ]
  for (const desc of cases) {
    assert.equal(detectSponsorship('Systems Engineer', desc), 'no', `expected "no" for: ${desc}`)
  }
})

test('detectSponsorship: positive sponsorship phrases -> yes', () => {
  const cases = [
    'We will sponsor qualified candidates.',
    'Visa sponsorship available for this role.',
    'Company provides H-1B sponsorship.',
    'Open to H-1B transfer candidates.',
    'H-1B transfers welcome.',
    'Willing to sponsor work visas for exceptional engineers.',
    'Candidates are eligible for visa sponsorship.',
    'Visa sponsorship: yes.',
  ]
  for (const desc of cases) {
    assert.equal(detectSponsorship('Staff Engineer', desc), 'yes', `expected "yes" for: ${desc}`)
  }
})

test('detectSponsorship: tricky negatives and neutral descriptions -> unknown', () => {
  const cases = [
    'Benefits: 401k match, health insurance; we do not require sponsorship.',
    'Coordinate with event sponsors and manage corporate sponsor tiers.',
    'Partner with an executive sponsor on quarterly roadmap reviews.',
    'We will sponsor community meetups and open-source conferences.',
    'Must pass background clearance required for hospital onboarding.',
    'Standard full-stack engineering role building web applications.',
  ]
  for (const desc of cases) {
    assert.equal(detectSponsorship('Product Manager', desc), 'unknown', `expected "unknown" for: ${desc}`)
  }
})

test('detectSponsorship: refusal overrides positive substrings', () => {
  assert.equal(
    detectSponsorship('Engineer', 'We love global talent, however we are not eligible for visa sponsorship and unable to sponsor.'),
    'no',
  )
})

// ---------------------------------------------------------------------------
// Contract type detection
// ---------------------------------------------------------------------------

test('detectContractType: c2c phrases -> c2c', () => {
  const cases: [string, string][] = [
    ['Java Developer (C2C)', 'Long-term project, C2C welcome.'],
    ['Data Engineer', 'Open to Corp-to-Corp candidates.'],
    ['Cloud Architect', 'Corp 2 Corp or W2 accepted.'],
  ]
  for (const [title, desc] of cases) {
    assert.equal(detectContractType(title, desc), 'c2c', `expected "c2c" for: ${title} / ${desc}`)
  }
})

test('detectContractType: w2_only phrases override c2c negation -> w2_only', () => {
  const cases: [string, string][] = [
    ['DevOps Engineer', 'W2 only, no C2C, no third parties.'],
    ['QA Lead', 'Must work on W-2 basis only.'],
    ['Platform Engineer', 'Corp-to-corp is not accepted for this engagement.'],
    ['Backend Developer', 'No 3rd party vendors or agencies please.'],
  ]
  for (const [title, desc] of cases) {
    assert.equal(detectContractType(title, desc), 'w2_only', `expected "w2_only" for: ${title} / ${desc}`)
  }
})

test('detectContractType: contract roles -> contract', () => {
  const cases: [string, string][] = [
    ['Senior Frontend Engineer (Contract)', 'Build React interfaces.'],
    ['Software Engineer - Contract-to-Hire', '6-month initial engagement.'],
    ['Product Designer', 'This is a 6-month contract role with possibility of extension.'],
    ['Security Analyst', 'Employment type: Contract.'],
    ['Technical Writer', 'Seeking an independent contractor on a 1099 basis.'],
    ['Freelance Illustrator', 'Freelance role for Q2 campaign.'],
  ]
  for (const [title, desc] of cases) {
    assert.equal(detectContractType(title, desc), 'contract', `expected "contract" for: ${title} / ${desc}`)
  }
})

test('detectContractType: tricky negatives stay full_time', () => {
  const cases: [string, string][] = [
    ['Deal Desk Specialist', 'Lead contract negotiation and redline SaaS vendor contracts.'],
    ['Contract Manager', 'Manage contract lifecycle, contract review, and procurement contracts.'],
    ['Smart Contract Engineer', 'Write Solidity smart contracts for DeFi protocols.'],
    ['Account Executive', 'Negotiating enterprise contracts and managing client contracts.'],
    ['Software Engineer', 'Full-time permanent role with equity and benefits.'],
  ]
  for (const [title, desc] of cases) {
    assert.equal(detectContractType(title, desc), 'full_time', `expected "full_time" for: ${title} / ${desc}`)
  }
})

// ---------------------------------------------------------------------------
// Cap-exempt employer detection
// ---------------------------------------------------------------------------

test('detectCapExempt: universities and colleges -> university', () => {
  assert.equal(detectCapExempt('Stanford University', 'Research Engineer', ''), 'university')
  assert.equal(detectCapExempt('Boston College', 'Systems Administrator', ''), 'university')
  assert.equal(detectCapExempt('Georgia Institute of Technology', 'ML Engineer', ''), 'university')
  assert.equal(
    detectCapExempt('State Higher Ed', 'Data Analyst', 'We are a public research university in the Midwest.'),
    'university',
  )
})

test('detectCapExempt: university-affiliated hospitals -> university hospital', () => {
  assert.equal(detectCapExempt('Duke University Hospital', 'Clinical Data Engineer', ''), 'university hospital')
  assert.equal(
    detectCapExempt('University of Washington Medical Center', 'Software Developer', ''),
    'university hospital',
  )
  assert.equal(
    detectCapExempt(
      'Mass General Hospital',
      'Bioinformatics Engineer',
      'A teaching hospital affiliated with Harvard Medical School.',
    ),
    'university hospital',
  )
  assert.equal(
    detectCapExempt('HealthCo', 'Nurse Informaticist', 'We are an academic medical center serving the region.'),
    'university hospital',
  )
})

test('detectCapExempt: nonprofit research institutes -> nonprofit research', () => {
  assert.equal(detectCapExempt('Allen Research Institute', 'Scientist', ''), 'nonprofit research')
  assert.equal(detectCapExempt('Simons Research Foundation', 'Engineer', ''), 'nonprofit research')
  assert.equal(
    detectCapExempt('BioDiscovery', 'Computational Biologist', 'We are a 501(c)(3) nonprofit research institute.'),
    'nonprofit research',
  )
})

test('detectCapExempt: government research labs -> government lab', () => {
  assert.equal(detectCapExempt('Argonne National Laboratory', 'HPC Engineer', ''), 'government lab')
  assert.equal(detectCapExempt('Sandia National Laboratories', 'Software Engineer', ''), 'government lab')
  assert.equal(detectCapExempt('Naval Research Laboratory', 'Physicist', ''), 'government lab')
  assert.equal(
    detectCapExempt('MITRE', 'Security Researcher', 'Operated as a federally funded research and development center (FFRDC).'),
    'government lab',
  )
})

test('detectCapExempt: non-cap-exempt companies and degree mentions -> null', () => {
  assert.equal(
    detectCapExempt(
      'Acme Corp',
      'Software Engineer',
      "Bachelor's degree from an accredited university or college required. Join our university recruiting team!",
    ),
    null,
  )
  assert.equal(detectCapExempt('SAS Institute', 'Product Engineer', 'Enterprise analytics software.'), null)
  assert.equal(detectCapExempt('Valley Community Hospital', 'IT Specialist', 'Regional outpatient care.'), null)
  assert.equal(detectCapExempt('Acme Labs', 'Full Stack Engineer', 'Building consumer apps.'), null)
})

// ---------------------------------------------------------------------------
// Combined detector
// ---------------------------------------------------------------------------

test('detectJobSignals: combines sponsorship, contractType, and capExempt', () => {
  const signals = detectJobSignals({
    company: 'Broad Research Institute',
    title: 'Bioinformatics Engineer (Contract)',
    description: 'Open to H-1B transfer. C2C welcome.',
  })
  assert.deepEqual(signals, {
    sponsorship: 'yes',
    contractType: 'c2c',
    capExempt: 'nonprofit research',
  })
})

// ---------------------------------------------------------------------------
// Chips
// ---------------------------------------------------------------------------

test('signalChips: labels and order for each signal', () => {
  assert.deepEqual(
    signalChips({ sponsorship: 'yes', contractType: 'c2c', capExempt: 'university' }).map((c) => c.label),
    ['Sponsors visas', 'C2C', 'Likely cap-exempt (university)'],
  )
  assert.deepEqual(
    signalChips({ sponsorship: 'no', contractType: 'w2_only', capExempt: 'university hospital' }).map((c) => c.label),
    ['No sponsorship', 'W2 only', 'Likely cap-exempt (university hospital)'],
  )
  assert.deepEqual(
    signalChips({ sponsorship: 'unknown', contractType: 'contract', capExempt: null }).map((c) => c.label),
    ['Sponsorship not stated', 'Contract'],
  )
})

test('signalChips: a plain full-time job only says sponsorship is not stated, and that can be hidden', () => {
  const plain = { sponsorship: 'unknown', contractType: 'full_time', capExempt: null } as const
  assert.deepEqual(signalChips(plain), [{ key: 'sponsorship', label: 'Sponsorship not stated', tone: 'muted' }])
  assert.deepEqual(signalChips(plain, { showNotStated: false }), [])
  assert.deepEqual(signalChips(null), [])
  assert.deepEqual(signalChips(undefined), [])
})

test('signalChips: never more than MAX_ROW_CHIPS, and every cap-exempt label says "Likely"', () => {
  for (const sponsorship of ['yes', 'no', 'unknown'] as const) {
    for (const contractType of ['c2c', 'w2_only', 'contract', 'full_time'] as const) {
      for (const capExempt of ['university', 'university hospital', 'nonprofit research', 'government lab', null] as const) {
        const chips = signalChips({ sponsorship, contractType, capExempt })
        assert.ok(chips.length <= MAX_ROW_CHIPS)
        for (const c of chips) if (c.key === 'capExempt') assert.match(c.label, /^Likely cap-exempt \(/)
      }
    }
  }
})

test('attachSignals: adds signals from the stored listing and drops the description', () => {
  const out = attachSignals({
    id: 'a1',
    company: 'Acme Corp',
    title: 'Backend Engineer',
    description: 'We are unable to sponsor visas for this role.',
  })
  assert.deepEqual(out, {
    id: 'a1',
    company: 'Acme Corp',
    title: 'Backend Engineer',
    signals: { sponsorship: 'no', contractType: 'full_time', capExempt: null },
  })
  assert.equal('description' in out, false)

  // A row stored without a description states nothing.
  assert.deepEqual(attachSignals({ title: 'Engineer', company: null, description: null }).signals, {
    sponsorship: 'unknown',
    contractType: 'full_time',
    capExempt: null,
  })
})

// ---------------------------------------------------------------------------
// Review fixes
// ---------------------------------------------------------------------------

test('detectSponsorship: plain "we sponsor visas" -> yes, "never sponsor" -> no', () => {
  for (const desc of ['We sponsor visas for qualified candidates.', 'Our company sponsors H-1B visas.', 'The company regularly sponsors work visas.']) {
    assert.equal(detectSponsorship('Engineer', desc), 'yes', desc)
  }
  for (const desc of ['We never sponsor visas.', 'We do not sponsor visas.', 'We do not currently sponsor H-1B visas.']) {
    assert.equal(detectSponsorship('Engineer', desc), 'no', desc)
  }
  // "sponsor" in other senses stays unknown.
  assert.equal(detectSponsorship('Engineer', 'We sponsor local hackathons and meetups.'), 'unknown')
})

test('detectContractType: managing contractors is not a contract role', () => {
  for (const [title, desc] of [
    ['Contractor Management Lead', 'Manage vendor workforce.'],
    ['Contractor Coordinator', 'Coordinate site safety.'],
    ['Facilities Manager', 'You will oversee contractors and vendors on site.'],
    ['Program Manager', 'Responsible for onboarding external contractors.'],
  ]) {
    assert.equal(detectContractType(title, desc), 'full_time', `${title} / ${desc}`)
  }
  // Real contract roles still count.
  assert.equal(detectContractType('Software Engineer (Contractor)', ''), 'contract')
  assert.equal(detectContractType('Data Engineer', 'This is an independent contractor role.'), 'contract')
})

test('detectCapExempt: for-profit schools and companies named "University" or "College" -> null', () => {
  for (const company of ['University of Phoenix', 'DeVry University', 'Full Sail University', 'Strayer University', 'College Board', 'CollegeVine', 'Hospital IQ', 'University Tutors Inc', 'College Analytics LLC']) {
    assert.equal(detectCapExempt(company, 'Engineer', 'We are a private university.'), null, company)
  }
  // Real universities still count.
  assert.equal(detectCapExempt('Stanford University', 'Engineer', ''), 'university')
  assert.equal(detectCapExempt('Boston College', 'Engineer', ''), 'university')
})
