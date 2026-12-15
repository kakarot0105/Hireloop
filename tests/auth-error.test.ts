import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PASSWORD_RESET_UNAVAILABLE,
  SIGN_IN_UNAVAILABLE,
  SIGN_UP_UNAVAILABLE,
  getAuthResponseError,
  getAuthThrownError,
  getOAuthResponseError,
  isUnavailableAuthResponse,
} from '../lib/auth-error.ts'

test('getAuthResponseError returns null on valid JSON object success', () => {
  const res = { data: { user: { id: 'u1' }, token: 'tok' }, error: null }
  assert.equal(getAuthResponseError(res, 'Sign in failed'), null)
  assert.equal(isUnavailableAuthResponse(res), false)
})

test('getAuthResponseError returns API error message for normal 4xx responses', () => {
  const res = {
    data: null,
    error: {
      status: 401,
      statusText: 'Unauthorized',
      code: 'INVALID_EMAIL_OR_PASSWORD',
      message: 'Invalid email or password',
    },
  }
  assert.equal(getAuthResponseError(res, 'Sign in failed'), 'Invalid email or password')
  assert.equal(isUnavailableAuthResponse(res), false)
})

test('getAuthResponseError falls back when 4xx has code but empty message', () => {
  const res = {
    data: null,
    error: { status: 400, code: 'SOME_CODE', message: '' },
  }
  assert.equal(getAuthResponseError(res, 'Sign in failed'), 'Sign in failed')
})

test('getAuthResponseError returns unavailable message on 5xx with empty body', () => {
  const res = {
    data: null,
    error: { status: 500, statusText: 'Internal Server Error' },
  }
  assert.equal(getAuthResponseError(res, 'Sign in failed'), SIGN_IN_UNAVAILABLE)
  assert.equal(getAuthResponseError(res, 'Registration failed', SIGN_UP_UNAVAILABLE), SIGN_UP_UNAVAILABLE)
  assert.equal(isUnavailableAuthResponse(res), true)
})

test('getAuthResponseError hides raw error message on 5xx JSON error', () => {
  const res = {
    data: null,
    error: {
      status: 500,
      statusText: 'Internal Server Error',
      code: 'INTERNAL_SERVER_ERROR',
      message: 'password authentication failed for user "hireloop"',
    },
  }
  const msg = getAuthResponseError(res, 'Sign in failed')
  assert.equal(msg, SIGN_IN_UNAVAILABLE)
  assert.equal(msg?.includes('hireloop'), false)
})

test('getAuthResponseError returns unavailable message on 200 empty or non-JSON body', () => {
  assert.equal(getAuthResponseError({ data: null, error: null }, 'Sign in failed'), SIGN_IN_UNAVAILABLE)
  assert.equal(getAuthResponseError({ data: '', error: null }, 'Sign in failed'), SIGN_IN_UNAVAILABLE)
  assert.equal(
    getAuthResponseError({ data: '<html>502 Bad Gateway</html>', error: null }, 'Sign in failed'),
    SIGN_IN_UNAVAILABLE
  )
  assert.equal(getAuthResponseError(undefined, 'Sign in failed'), SIGN_IN_UNAVAILABLE)
})

test('getAuthResponseError returns unavailable message on 4xx with empty/non-JSON body', () => {
  assert.equal(
    getAuthResponseError({ data: null, error: { status: 502, statusText: 'Bad Gateway' } }, 'Sign in failed'),
    SIGN_IN_UNAVAILABLE
  )
  assert.equal(
    getAuthResponseError({ data: null, error: { status: 404, statusText: 'Not Found' } }, 'Sign in failed'),
    SIGN_IN_UNAVAILABLE
  )
  assert.equal(
    getAuthResponseError(
      { data: null, error: { status: 400, message: '<html>Error</html>' } },
      'Reset failed',
      PASSWORD_RESET_UNAVAILABLE
    ),
    PASSWORD_RESET_UNAVAILABLE
  )
})

test('getOAuthResponseError allows url or token and rejects empty JSON objects', () => {
  assert.equal(
    getOAuthResponseError({ data: { url: 'https://github.com/login/oauth/authorize', redirect: true }, error: null }, 'OAuth failed'),
    null
  )
  assert.equal(
    getOAuthResponseError({ data: { token: 'tok', redirect: false }, error: null }, 'OAuth failed'),
    null
  )
  assert.equal(
    getOAuthResponseError({ data: {}, error: null }, 'OAuth failed'),
    SIGN_IN_UNAVAILABLE
  )
  assert.equal(
    getOAuthResponseError({ data: null, error: { status: 500, statusText: 'Internal Server Error' } }, 'OAuth failed'),
    SIGN_IN_UNAVAILABLE
  )
})

test('getAuthThrownError hides raw network or parse errors', () => {
  assert.equal(getAuthThrownError(new TypeError('Failed to fetch')), SIGN_IN_UNAVAILABLE)
  assert.equal(getAuthThrownError(new SyntaxError("Unexpected token '<'")), SIGN_IN_UNAVAILABLE)
  assert.equal(getAuthThrownError({ status: 500, error: { message: 'ECONNREFUSED' } }, SIGN_UP_UNAVAILABLE), SIGN_UP_UNAVAILABLE)
  assert.equal(getAuthThrownError({ status: 401, error: { message: 'Invalid email or password' } }), 'Invalid email or password')
})
