// Tests for lib/password-reset-email.ts. No email is sent: the Resend
// settings are unset, which must only log a warning.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderResetEmail, sendPasswordResetEmail } from '../lib/password-reset-email.ts'

test('renderResetEmail puts the link in both parts and escapes it in HTML', () => {
  const url = 'https://hireloop.example/api/auth/reset-password/abc?callbackURL=%2Freset-password&x="<b>'
  const { subject, html, text } = renderResetEmail(url)
  assert.match(subject, /Reset your Hireloop password/)
  assert.ok(text.includes(url))
  assert.ok(!html.includes('"<b>'))
  assert.ok(html.includes('&#38;x=&#34;&#60;b&#62;'))
})

test('sendPasswordResetEmail does not throw when Resend is not set up', async () => {
  const saved = { key: process.env.RESEND_API_KEY, from: process.env.HIRELOOP_EMAIL_FROM }
  const warn = console.warn
  const warnings: string[] = []
  console.warn = (msg: string) => void warnings.push(msg)
  try {
    delete process.env.RESEND_API_KEY
    process.env.HIRELOOP_EMAIL_FROM = 'Hireloop <noreply@example.test>'
    assert.equal(await sendPasswordResetEmail('ada@example.test', 'https://x.example/r'), false)
    process.env.RESEND_API_KEY = 're_test_key'
    delete process.env.HIRELOOP_EMAIL_FROM
    assert.equal(await sendPasswordResetEmail('ada@example.test', 'https://x.example/r'), false)
    assert.equal(warnings.length, 2)
    assert.match(warnings[0], /RESEND_API_KEY or HIRELOOP_EMAIL_FROM is not set/)
  } finally {
    console.warn = warn
    if (saved.key === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = saved.key
    if (saved.from === undefined) delete process.env.HIRELOOP_EMAIL_FROM
    else process.env.HIRELOOP_EMAIL_FROM = saved.from
  }
})
