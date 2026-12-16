import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_GROQ_MODEL, GROQ_MAX_REPLY_TOKENS, groqModel, groqRequest } from '../lib/groq-model.ts'

test('a retired or empty saved model falls back to the default', () => {
  for (const saved of [undefined, null, '', '  ', 'llama-3.3-70b-versatile', 'mixtral-8x7b-32768', 'gemma2-9b-it']) {
    assert.equal(groqModel(saved), DEFAULT_GROQ_MODEL)
  }
  assert.equal(groqModel(' qwen/qwen3.8-27b '), 'qwen/qwen3.8-27b')
})

test('replies are capped for the free tier, and gpt-oss reasons briefly', () => {
  assert.deepEqual(groqRequest('llama-3.3-70b-versatile', 8192), {
    model: 'openai/gpt-oss-120b', max_tokens: GROQ_MAX_REPLY_TOKENS, reasoning_effort: 'low',
  })
  assert.deepEqual(groqRequest('qwen/qwen3.8-27b', 1024), { model: 'qwen/qwen3.8-27b', max_tokens: 1024 })
})
