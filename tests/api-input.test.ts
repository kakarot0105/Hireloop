import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readJsonObject, secretMatches } from '../lib/api-input.ts'

const req = (body: string) => new Request('http://localhost/x', { method: 'POST', body })

test('readJsonObject returns objects only, never throws', async () => {
  assert.deepEqual(await readJsonObject(req('{"a":1}')), { a: 1 })
  for (const bad of ['', '{broken', '[1,2]', '"text"', 'null', '42']) {
    assert.equal(await readJsonObject(req(bad)), null, bad)
  }
})

test('secretMatches needs both sides and an exact match', () => {
  assert.equal(secretMatches('s3cret-value', 's3cret-value'), true)
  assert.equal(secretMatches('s3cret-valuE', 's3cret-value'), false)
  assert.equal(secretMatches('', 's3cret-value'), false)
  assert.equal(secretMatches(null, 's3cret-value'), false)
  assert.equal(secretMatches('', ''), false)
  assert.equal(secretMatches('anything', undefined), false)
})
