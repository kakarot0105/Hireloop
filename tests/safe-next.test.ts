// Tests for lib/safe-next.ts (pure).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeNext, safeNextPath } from '../lib/safe-next.ts'

test('safeNextPath keeps same-site relative paths', () => {
  assert.equal(safeNextPath('/applications'), '/applications')
  assert.equal(safeNextPath('/autopilot?tab=needs#top'), '/autopilot?tab=needs#top')
  assert.equal(safeNextPath('/a/../profile'), '/profile')
  assert.equal(safeNextPath('/'), '/')
})

test('safeNextPath rejects other sites and odd input', () => {
  for (const bad of [
    undefined,
    null,
    42,
    ['/applications'],
    '',
    'applications',
    'https://evil.example/x',
    'javascript:alert(1)',
    '//evil.example',
    '/\\evil.example',
    '/\\/evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '/ /evil.example',
    '/x\\y',
    '/' + 'a'.repeat(2001),
  ]) {
    assert.equal(safeNextPath(bad), null, String(bad))
  }
})

test('safeNextPath skips the sign-in pages themselves', () => {
  assert.equal(safeNextPath('/login'), null)
  assert.equal(safeNextPath('/login?next=/x'), null)
  assert.equal(safeNextPath('/register'), null)
  assert.equal(safeNextPath('/auth/continue?next=/x'), null)
  assert.equal(safeNextPath('/reset-password?token=abc'), null)
  assert.equal(safeNextPath('/loginhelp'), '/loginhelp')
})

test('encodeNext output passes the relative callback URL pattern Better Auth uses', () => {
  // Same pattern as better-auth 1.6 matchesOriginPattern with allowRelativePaths.
  const allowed = /^\/(?!\/|\\|%2f|%5c)[\w\-.\+/@]*(?:\?[\w\-.\+/=&%@]*)?$/
  for (const p of ['/applications', "/a/(b)!*'~?x=1&y=2#h", '/search?q=c++ dev']) {
    const url = `/auth/continue?next=${encodeNext(p)}`
    assert.ok(allowed.test(url), url)
    assert.equal(decodeURIComponent(encodeNext(p)), p)
  }
})
