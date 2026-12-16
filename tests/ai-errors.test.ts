import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aiErrorView } from '../lib/ai-errors.ts'

test('aiErrorView turns provider errors into plain words', () => {
  const withStatus = (status: number, message: string) => Object.assign(new Error(message), { status })
  assert.equal(aiErrorView(withStatus(401, '401 {"error":{"message":"Invalid API Key"}}'), 'x').status, 401)
  assert.match(aiErrorView(new Error('Invalid API Key'), 'x').message, /key was rejected/)
  assert.match(aiErrorView(withStatus(404, 'The model `llama-3.3-70b-versatile` does not exist'), 'x').message, /Clear the Model field/)
  assert.equal(aiErrorView(withStatus(429, 'Rate limit reached'), 'x').status, 429)
  assert.deepEqual(aiErrorView(new Error('socket hang up'), 'Failed to generate CV'), { status: 500, message: 'Failed to generate CV' })
})
