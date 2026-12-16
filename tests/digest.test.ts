// Tests for lib/digest.ts (pure; no email is sent).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderDigest, escapeHtml, safeHref } from '../lib/digest.ts'
import type { DigestData, DigestRow } from '../lib/autopilot.ts'

function row(id: string, over: Partial<DigestRow> = {}): DigestRow {
  return {
    id,
    company: `Company ${id}`,
    title: `Engineer ${id}`,
    url: `https://boards.greenhouse.io/acme/jobs/${id}`,
    reason: null,
    ats_score: 88,
    ...over,
  }
}

function data(over: Partial<DigestData> = {}): DigestData {
  return {
    userId: 'u1',
    email: 'someone@example.com',
    name: 'Ada',
    day: '2026-12-14',
    applied: [row('a1'), row('a2')],
    needsUser: [row('n1', { reason: 'Needs your answer: Visa status' })],
    skipped: [row('s1', { reason: 'Best possible ATS score 40 is below your minimum 80', ats_score: null }), row('s2'), row('s3')],
    queuedCount: 4,
    capacityLeft: 17,
    dryRun: false,
    appUrl: 'https://hireloop.example.com/',
    ...over,
  }
}

function section(html: string, key: string): string {
  const start = html.indexOf(`data-group="${key}"`)
  assert.ok(start !== -1, `group ${key} present`)
  const next = html.indexOf('data-group="', start + 5)
  return html.slice(start, next === -1 ? undefined : next)
}

test('the three groups appear in order with their counts and rows', () => {
  const { html } = renderDigest(data())
  const a = html.indexOf('data-group="applied"')
  const n = html.indexOf('data-group="needs-you"')
  const s = html.indexOf('data-group="skipped"')
  assert.ok(a !== -1 && a < n && n < s)

  const applied = section(html, 'applied')
  assert.match(applied, />Applied </)
  assert.match(applied, /data-count="applied"[^>]*>\(2\)</)
  assert.match(applied, /Engineer a1/)
  assert.match(applied, /Company a2/)
  assert.match(applied, /href="https:\/\/boards\.greenhouse\.io\/acme\/jobs\/a1"/)
  assert.match(applied, /ATS 88/)

  const needs = section(html, 'needs-you')
  assert.match(needs, />Needs you </)
  assert.match(needs, /\(1\)/)
  assert.match(needs, /Needs your answer: Visa status/)

  const skipped = section(html, 'skipped')
  assert.match(skipped, />Skipped </)
  assert.match(skipped, /\(3\)/)
  assert.equal((skipped.match(/data-row=/g) || []).length, 3)
  assert.match(skipped, /below your minimum 80/)
})

test('links to the Autopilot page without a double slash', () => {
  const { html, text } = renderDigest(data())
  assert.match(html, /href="https:\/\/hireloop\.example\.com\/autopilot"/)
  assert.match(text, /Open Hireloop: https:\/\/hireloop\.example\.com\/autopilot/)
})

test('values from job feeds are escaped', () => {
  const evil = row('x', {
    title: '<script>alert(1)</script>',
    company: 'Acme "Quotes" & <b>Co</b>',
    reason: "<img src=x onerror='boom'>",
    url: 'javascript:alert(1)',
  })
  const { html } = renderDigest(data({ applied: [evil], name: '<i>Ada</i>' }))
  assert.ok(!html.includes('<script>'))
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(html.includes('Acme &quot;Quotes&quot; &amp; &lt;b&gt;Co&lt;/b&gt;'))
  assert.ok(!html.includes('<img'))
  assert.ok(!html.includes('<i>Ada</i>'))
  assert.ok(!html.includes('javascript:'))
  assert.ok(html.includes('href="#"'))
})

test('empty groups say so and show a zero count', () => {
  const { html, subject, text } = renderDigest(data({ applied: [], needsUser: [], skipped: [] }))
  assert.match(section(html, 'applied'), /\(0\)/)
  assert.match(section(html, 'applied'), /Nothing was sent today\./)
  assert.match(section(html, 'needs-you'), /Nothing is waiting on you\./)
  assert.match(section(html, 'skipped'), /Nothing was skipped\./)
  assert.ok(!html.includes('data-row='))
  assert.match(subject, /0 applied, 0 need you, 0 skipped/)
  assert.match(text, /Applied \(0\)\nNothing was sent today\./)
})

test('dry run is stated in the body, the text and the subject', () => {
  const dry = renderDigest(data({ dryRun: true }))
  assert.match(dry.html, /data-dry-run="1"/)
  assert.match(dry.html, /nothing was submitted/)
  assert.match(dry.text, /Dry run/)
  assert.match(dry.subject, /\(dry run\)/)
  const live = renderDigest(data({ dryRun: false }))
  assert.ok(!live.html.includes('data-dry-run'))
  assert.ok(!/dry run/i.test(live.subject))
})

test('subject line has the day and the three counts, on one line', () => {
  const { subject } = renderDigest(data())
  assert.equal(subject, 'Hireloop 2026-12-14: 2 applied, 1 needs you, 3 skipped')
  const odd = renderDigest(data({ day: '2026-12-14\r\nBcc: x@example.com' }))
  assert.ok(!/[\r\n]/.test(odd.subject))
})

test('queued count and room left are shown', () => {
  const { html, text } = renderDigest(data())
  assert.match(html, /Still queued: 4\. Room left today: 17\./)
  assert.match(text, /Still queued: 4\. Room left today: 17\./)
})

test('helpers', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
  assert.equal(safeHref('data:text/html,hi'), '#')
  assert.equal(safeHref('not a url'), '#')
  assert.equal(safeHref('https://jobs.lever.co/acme/1'), 'https://jobs.lever.co/acme/1')
})

test('renderDigest: test runs get their own section and stay out of Needs you', () => {
  const out = renderDigest(data({ dryRun: true, testRuns: [row('t1', { reason: 'Dry run: the form was filled but not submitted' })] }))
  assert.match(out.subject, /1 test run,/)
  const tests = section(out.html, 'test-runs')
  assert.match(tests, /Engineer t1/)
  assert.doesNotMatch(section(out.html, 'needs-you'), /Engineer t1/)
  assert.match(out.text, /Test runs \(filled, not submitted\) \(1\)/)
})

test('renderDigest: no test-runs section when there are none', () => {
  const out = renderDigest(data())
  assert.equal(out.html.includes('data-group="test-runs"'), false)
  assert.doesNotMatch(out.subject, /test run/)
})
