import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countriesOf, decodeEntities, matchesLocation, scoreJob } from '../lib/search-match.ts'

const fits = (location: string, wanted: string) => matchesLocation({ location }, wanted)
const score = (title: string, role: string, description = '') => scoreJob({ title, location: '', description }, role)

test('United States: keeps US places, drops other countries', () => {
  for (const l of ['US Only', 'USA', 'New York, NY', 'Wilmington, DE', 'Fort Wayne, IN', 'San Jose, CA', 'Dublin, OH', 'Birmingham, AL', 'Albuquerque, New Mexico', 'Remote', 'Remote, US', 'Anywhere', '', 'North America'])
    assert.equal(fits(l, 'United States'), true, l)
  for (const l of ['Berlin', 'Berlin, DE', 'Zürich', 'Paris', 'Bordeaux', 'Edinburgh', 'Toronto, ON, CA', 'Bengaluru, IN', 'Pune, Maharashtra, India', 'Mexico', 'Poland', 'Remote - Germany', 'Remote, Mexico', 'Europe', 'Baar', 'Latin America', 'Veghel, Noord-Brabant, Nederland'])
    assert.equal(fits(l, 'United States'), false, l)
})

test('other countries, cities and open searches', () => {
  assert.equal(fits('Kochi, Kerala, India', 'India'), true)
  assert.equal(fits('Indianapolis, Indiana', 'India'), false)
  assert.equal(fits('Berlin', 'India'), false)
  assert.equal(fits('Remote Europe', 'Germany'), true)
  assert.equal(fits('London, England', 'UK'), true)
  assert.equal(fits('Austin, TX', 'us'), true)
  assert.equal(fits('Austin, TX', 'Austin'), true)
  assert.equal(fits('Houston, TX', 'Austin'), false)
  assert.equal(fits('Berlin', 'Remote'), true)
  assert.equal(fits('Berlin', ''), true)
  assert.equal(fits('Lisbon, Portugal', 'Other'), true)
  assert.deepEqual(countriesOf('Somewhere'), [])
})

test('short words in a role count', () => {
  assert.equal(score('AI Engineer', 'AI Engineer'), 100)
  assert.equal(score('Mechanical Engineer', 'AI Engineer'), 0)
  assert.equal(score('Maintenance Engineer', 'AI Engineer', 'You will maintain trains'), 0)
  assert.ok(score('Platform Engineer', 'AI Engineer', 'Build AI tools') > 0)
  assert.equal(score('Account Manager', 'QA'), 0)
  assert.equal(score('Senior QA Tester', 'QA'), 100)
  assert.ok(score('Developer (C#)', 'C# Developer') > 0)
  assert.ok(score('Software Engineering Manager', 'Software Engineer') > 0)
  assert.ok(score('Quality Assurance Analyst', 'QA') > 0)
  assert.equal(score('Anything', '  '), 0)
  assert.equal(decodeEntities('R&amp;D &lt;Lead&gt; &amp;amp; &#39;x&#39;'), "R&D <Lead> &amp; 'x'")
})
