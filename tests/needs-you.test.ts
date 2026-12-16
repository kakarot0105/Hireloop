// Tests for app/autopilot/needs-you.ts (pure): test runs (dry runs) are stored
// with status needs_user but must not show up in "Needs you" or its count.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  TEST_RUN_REASON,
  countNeedsYou,
  isTestRun,
  isTestRunAttempt,
  needsYou,
} from '../app/autopilot/needs-you.ts'
import { DRY_RUN_REASON } from '../lib/autopilot.ts'

const row = (status: string, extra: { dry_run?: boolean | null; reason?: string | null } = {}) => ({
  status,
  dry_run: false,
  reason: null,
  ...extra,
})

// The rows one dev-mode Run now leaves behind (dry run forced), plus the real cases.
const dry = row('needs_user', { dry_run: true, reason: DRY_RUN_REASON })
const blocked = row('needs_user', { reason: 'Needs your answer: Visa status' })
const captcha = row('needs_user', { reason: 'captcha' })
const failed = row('failed', { reason: 'The form could not be filled' })
const applied = row('applied')
const skipped = row('skipped', { reason: 'Best possible ATS score 55 is below your minimum of 80' })
const queued = row('queued')

test('the reason constant matches the run loop', () => {
  assert.equal(TEST_RUN_REASON, DRY_RUN_REASON)
})

test('a dry-run row is a test run, not something the user must do', () => {
  assert.equal(isTestRun(dry), true)
  assert.equal(needsYou(dry), false)
  assert.equal(isTestRunAttempt(dry), true)
})

test('the dry-run reason alone marks a test run (flag missing)', () => {
  const noFlag = row('needs_user', { dry_run: null, reason: DRY_RUN_REASON })
  assert.equal(needsYou(noFlag), false)
  assert.equal(isTestRunAttempt(noFlag), true)
})

test('blocked forms, missing answers, CAPTCHAs and failed forms need the user', () => {
  for (const r of [blocked, captcha, failed]) {
    assert.equal(needsYou(r), true, r.reason ?? r.status)
    assert.equal(isTestRunAttempt(r), false)
  }
})

test('applied, skipped and queued rows are in neither list', () => {
  for (const r of [applied, skipped, queued]) {
    assert.equal(needsYou(r), false, r.status)
    assert.equal(isTestRunAttempt(r), false, r.status)
  }
})

test('the Needs you count leaves test runs out', () => {
  assert.equal(countNeedsYou([dry, dry, dry, dry, dry]), 0)
  assert.equal(countNeedsYou([dry, blocked, captcha, failed, applied, skipped, queued, dry]), 3)
  assert.equal(countNeedsYou([]), 0)
})

test('every needs_user or failed row lands in exactly one of the two lists', () => {
  for (const r of [dry, blocked, captcha, failed]) {
    assert.equal(Number(needsYou(r)) + Number(isTestRunAttempt(r)), 1)
  }
})
