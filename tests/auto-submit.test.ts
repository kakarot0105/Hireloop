// Tests for lib/auto-submit.ts and career-ops/auto-submit.cjs.
// Every browser run is a DRY RUN against local fixtures served from 127.0.0.1.
// No test turns dry run off and no test clicks a submit control.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import type { AddressInfo } from 'node:net'
import { resolveDryRun, runAutoSubmit, type SubmitResult } from '../lib/auto-submit.ts'
import { normalizeQuestion, planAnswers, questionHash, type ScannedField, type StoredAnswers } from '../lib/form-fill.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..')
const scriptPath = path.join(root, 'career-ops', 'auto-submit.cjs')
const fixtures = path.join(here, 'fixtures', 'forms')
const hasPlaywright = fs.existsSync(path.join(root, 'career-ops', 'node_modules', 'playwright'))
const SKIP = hasPlaywright ? false : 'career-ops/node_modules/playwright is missing; run npm run setup:career-ops'

const requireCjs = createRequire(import.meta.url)
const script = requireCjs(scriptPath) as {
  classifyOutcome: (s: Record<string, unknown>) => { status: string; reason: string | null }
  isLoginUrl: (u: string) => boolean
  isCaptchaUrl: (u: string) => boolean
  isCaptchaText: (t: string) => boolean
}

// ---------- dry-run policy ----------

test('resolveDryRun: live only with AUTOPILOT_DRY_RUN=0 and NODE_ENV=production', () => {
  const remote = 'https://boards.example.com/acme/jobs/1'
  const local = 'http://127.0.0.1:3000/apply'
  const cases: [Record<string, string | undefined>, string, boolean][] = [
    [{}, remote, true],
    [{}, local, true],
    [{ AUTOPILOT_DRY_RUN: '1' }, remote, true],
    [{ AUTOPILOT_DRY_RUN: '1', NODE_ENV: 'production' }, remote, true],
    [{ AUTOPILOT_DRY_RUN: 'false', NODE_ENV: 'production' }, remote, true],
    [{ AUTOPILOT_DRY_RUN: '', NODE_ENV: 'production' }, remote, true],
    [{ AUTOPILOT_DRY_RUN: ' 0', NODE_ENV: 'production' }, remote, true],
    [{ AUTOPILOT_DRY_RUN: '0' }, remote, true],
    [{ AUTOPILOT_DRY_RUN: '0', NODE_ENV: 'development' }, remote, true],
    [{ AUTOPILOT_DRY_RUN: '0', NODE_ENV: 'development' }, local, true],
    [{ AUTOPILOT_DRY_RUN: '0', NODE_ENV: 'development' }, 'http://localhost:3000/a', true],
    [{ AUTOPILOT_DRY_RUN: '0', NODE_ENV: 'test' }, 'http://[::1]:3000/a', true],
    [{ AUTOPILOT_DRY_RUN: '0', NODE_ENV: 'Production' }, remote, true],
    [{ AUTOPILOT_DRY_RUN: '0', NODE_ENV: 'production' }, 'not a url', true],
    [{ AUTOPILOT_DRY_RUN: '0', NODE_ENV: 'production' }, 'file:///etc/passwd', true],
    [{ AUTOPILOT_DRY_RUN: '0', NODE_ENV: 'production' }, remote, false],
    [{ AUTOPILOT_DRY_RUN: '0', NODE_ENV: 'production' }, local, false],
  ]
  for (const [env, url, expected] of cases) {
    assert.equal(resolveDryRun({ env, applyUrl: url }), expected, `${JSON.stringify(env)} ${url}`)
  }
})

// ---------- pure outcome classification (the live path's logic; never clicked in tests) ----------

test('classifyOutcome: thank-you page after navigation is applied', () => {
  const r = script.classifyOutcome({
    urlBefore: 'https://x.test/apply',
    urlAfter: 'https://x.test/apply/thanks',
    bodyTextBefore: 'Apply for Software Engineer',
    bodyText: 'Thank you for applying! We will be in touch.',
    invalidCount: 0,
    errorText: '',
    captcha: false,
  })
  assert.deepEqual(r, { status: 'applied', reason: null })
})

test('classifyOutcome: confirmation text in place is applied', () => {
  const r = script.classifyOutcome({
    urlBefore: 'https://x.test/apply',
    urlAfter: 'https://x.test/apply',
    bodyTextBefore: 'Name Email Submit Application',
    bodyText: 'Your application was successfully submitted.',
    invalidCount: 0,
    errorText: '',
    captcha: false,
  })
  assert.equal(r.status, 'applied')
})

test('classifyOutcome: confirmation text already present before submit does not count', () => {
  const r = script.classifyOutcome({
    urlBefore: 'https://x.test/apply',
    urlAfter: 'https://x.test/apply',
    bodyTextBefore: 'Thank you for applying to Acme. Fill in the form below.',
    bodyText: 'Thank you for applying to Acme. Fill in the form below.',
    invalidCount: 0,
    errorText: '',
    captcha: false,
  })
  assert.equal(r.status, 'pending')
})

test('classifyOutcome: validation errors still showing is needs_user', () => {
  const r = script.classifyOutcome({
    urlBefore: 'u',
    urlAfter: 'u',
    bodyTextBefore: 'form',
    bodyText: 'form This field is required',
    invalidCount: 2,
    errorText: 'This field is required',
    captcha: false,
  })
  assert.equal(r.status, 'needs_user')
  assert.match(String(r.reason), /validation errors after submit: This field is required/)
  const r2 = script.classifyOutcome({ urlBefore: 'u', urlAfter: 'u', bodyText: '', invalidCount: 1, errorText: '', captcha: false })
  assert.match(String(r2.reason), /1 invalid field/)
})

test('classifyOutcome: CAPTCHA appearing after submit is needs_user captcha', () => {
  const r = script.classifyOutcome({
    urlBefore: 'u',
    urlAfter: 'u',
    bodyText: 'Thank you for applying',
    invalidCount: 0,
    errorText: '',
    captcha: true,
  })
  assert.equal(r.status, 'needs_user')
  assert.match(String(r.reason), /captcha/)
})

test('classifyOutcome: nothing happened is pending, then needs_user at the deadline', () => {
  const s = { urlBefore: 'u', urlAfter: 'u', bodyTextBefore: 'form', bodyText: 'form', invalidCount: 0, errorText: '', captcha: false }
  assert.equal(script.classifyOutcome(s).status, 'pending')
  assert.deepEqual(script.classifyOutcome({ ...s, timedOut: true }), {
    status: 'needs_user',
    reason: 'no confirmation after submit',
  })
})

test('login and captcha detectors (pure parts)', () => {
  for (const u of [
    'https://acme.example.com/login?next=/jobs/1',
    'https://acme.example.com/users/sign_in',
    'https://acme.example.com/signin',
    'https://acme.example.com/sso/start',
    'https://accounts.example.com/o/oauth2/auth',
    'https://acme.example.com/account/signup',
  ]) {
    assert.equal(script.isLoginUrl(u), true, u)
  }
  for (const u of [
    'https://boards.example.com/acme/jobs/123',
    'https://jobs.example.com/acme/abc/apply',
    'https://acme.example.com/careers/author-relations',
    'not a url',
  ]) {
    assert.equal(script.isLoginUrl(u), false, u)
  }
  assert.equal(script.isCaptchaUrl('https://www.google.com/recaptcha/api2/anchor?k=x'), true)
  assert.equal(script.isCaptchaUrl('https://newassets.hcaptcha.com/captcha/v1/x'), true)
  assert.equal(script.isCaptchaUrl('https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x'), true)
  assert.equal(script.isCaptchaUrl('https://client-api.arkoselabs.com/fc/gt2/x'), true)
  assert.equal(script.isCaptchaUrl('https://boards.example.com/acme/jobs/1'), false)
  assert.equal(script.isCaptchaText('Verify you are human by completing the action below.'), true)
  assert.equal(script.isCaptchaText("I'm not a robot"), true)
  assert.equal(script.isCaptchaText('Just a moment...'), true)
  assert.equal(script.isCaptchaText('Apply for this job'), false)
})

// ---------- driver with fake scripts ----------

let tmp = ''
before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-autosubmit-'))
})
after(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true })
})

function fakeScript(name: string, body: string): string {
  const p = path.join(tmp, name)
  fs.writeFileSync(p, body)
  return p
}

const neverCalled = async () => {
  throw new Error('answer must not be called')
}

const DRY_ENV = { ...process.env, AUTOPILOT_DRY_RUN: '1', NODE_ENV: 'test' }

test('driver: a script that dies without output is failed', async () => {
  const p = fakeScript('dies.cjs', "process.stderr.write('boom: chromium missing\\n'); process.exit(3)\n")
  const r = await runAutoSubmit({
    scriptPath: p,
    applyUrl: 'http://127.0.0.1:9/apply',
    pdfPath: '/nonexistent.pdf',
    screenshotPath: path.join(tmp, 'x.png'),
    dryRun: true,
    timeoutMs: 5000,
    answer: neverCalled,
    env: DRY_ENV,
  })
  assert.equal(r.status, 'failed')
  assert.equal(r.submitted, false)
  assert.match(String(r.reason), /exit 3/)
  assert.match(String(r.reason), /boom: chromium missing/)
})

test('driver: a script that dies after answers (dry run) is failed, not submitted', async () => {
  const p = fakeScript(
    'dies-after-answers.cjs',
    `const rl = require('readline').createInterface({ input: process.stdin })
let n = 0
rl.on('line', (l) => {
  n++
  if (n === 1) {
    const start = JSON.parse(l)
    if (start.dryRun !== true) process.exit(9)
    process.stdout.write(JSON.stringify({ type: 'fields', fields: [{ id: 'hl-0', label: 'Email', name: 'email', type: 'email', required: true, options: [] }], captcha: false, url: start.applyUrl }) + '\\n')
  } else {
    process.stdout.write('not json\\n')
    process.exit(1)
  }
})
`,
  )
  let seen: ScannedField[] = []
  const r = await runAutoSubmit({
    scriptPath: p,
    applyUrl: 'http://127.0.0.1:9/apply',
    pdfPath: '/nonexistent.pdf',
    screenshotPath: path.join(tmp, 'x.png'),
    dryRun: true,
    timeoutMs: 5000,
    answer: async (fields) => {
      seen = fields
      return { fills: [{ id: 'hl-0', value: 'a@b.c' }] }
    },
    env: DRY_ENV,
  })
  assert.equal(seen.length, 1)
  assert.equal(r.status, 'failed')
  assert.equal(r.submitted, false)
  assert.equal(r.fields.length, 1)
})

test('driver: a hanging script is killed and reported failed', async () => {
  const p = fakeScript('hangs.cjs', 'setInterval(() => {}, 1000)\n')
  const t0 = Date.now()
  const r = await runAutoSubmit({
    scriptPath: p,
    applyUrl: 'http://127.0.0.1:9/apply',
    pdfPath: '/nonexistent.pdf',
    screenshotPath: path.join(tmp, 'x.png'),
    dryRun: true,
    timeoutMs: 300,
    answer: neverCalled,
    env: DRY_ENV,
  })
  assert.equal(r.status, 'failed')
  assert.match(String(r.reason), /timed out/)
  assert.ok(Date.now() - t0 < 5000)
})

test('driver: a script claiming "applied" during a dry run is downgraded', async () => {
  const p = fakeScript(
    'liar.cjs',
    `process.stdin.once('data', () => {
  process.stdout.write(JSON.stringify({ type: 'result', status: 'applied', reason: null, screenshot: null, submitted: true, blocked: 0 }) + '\\n')
  process.exit(0)
})
`,
  )
  const r = await runAutoSubmit({
    scriptPath: p,
    applyUrl: 'http://127.0.0.1:9/apply',
    pdfPath: '/nonexistent.pdf',
    screenshotPath: path.join(tmp, 'x.png'),
    dryRun: true,
    timeoutMs: 5000,
    answer: neverCalled,
    env: DRY_ENV,
  })
  assert.equal(r.status, 'needs_user')
  assert.match(String(r.reason), /dry run/)
})

// ---------- browser runs against local fixtures (all dry runs) ----------

type Req = { method: string; url: string }
const requests: Req[] = []
let server: http.Server | null = null
let base = ''
let pdfPath = ''

const PAGES: Record<string, string> = {
  '/greenhouse': 'greenhouse.html',
  '/lever': 'lever.html',
  '/ashby': 'ashby.html',
  '/captcha': 'captcha.html',
  '/login': 'login.html',
  '/select-required': 'select-required.html',
}

function tinyPdf(): Buffer {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

before(async () => {
  pdfPath = path.join(tmp, 'resume.pdf')
  fs.writeFileSync(pdfPath, tinyPdf())
  server = http.createServer((req, res) => {
    requests.push({ method: req.method || '', url: req.url || '' })
    req.resume()
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method !== 'GET') {
      res.writeHead(405, { 'content-type': 'text/plain' })
      return res.end('fixtures accept no submissions')
    }
    if (u.pathname === '/apply-login') {
      res.writeHead(302, { location: '/login?next=%2Fjobs%2F1' })
      return res.end()
    }
    if (u.pathname === '/blocked-probe') {
      // Built here (not a fixture file): an image on another LOCAL host name that allowHosts must block.
      const port = (server!.address() as AddressInfo).port
      res.writeHead(200, { 'content-type': 'text/html' })
      return res.end(
        `<!DOCTYPE html><img src="http://localhost:${port}/probe.png" alt=""><form><label for="q">Are you over 18? *</label>` +
          `<select id="q" name="q" required><option value="">-</option><option>Yes</option><option>No</option></select></form>`,
      )
    }
    if (u.pathname === '/recaptcha/api2/anchor') {
      res.writeHead(200, { 'content-type': 'text/html' })
      return res.end('<!DOCTYPE html><div id="recaptcha-anchor" role="checkbox">I\'m not a robot</div>')
    }
    const file = PAGES[u.pathname]
    if (!file) {
      res.writeHead(404, { 'content-type': 'text/plain' })
      return res.end('not found')
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(fs.readFileSync(path.join(fixtures, file)))
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

after(async () => {
  if (server) {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server!.close(() => resolve()))
  }
})

const ANSWERS: StoredAnswers = {
  fullName: 'Priya Shah',
  email: 'priya@example.com',
  phone: '+1 555 0100',
  city: 'Austin, TX',
  linkedin: 'https://www.linkedin.com/in/priya-example',
  github: 'https://github.com/priya-example',
  website: 'https://priya.example.dev',
  workAuthorization: 'yes',
  sponsorship: 'no',
  howHeard: 'Company website',
  consentPrivacy: true,
}
const COVER = 'I would love to help Acme ship reliable software.'
const CACHED: Record<string, string> = {
  [questionHash('Why do you want to work at Acme?')]: 'Because of the product.',
  [questionHash("What's a project you're proud of?")]: 'A billing rewrite.',
  [questionHash('Tell us about a time you shipped something hard.')]: 'A zero-downtime migration.',
}

async function dryRun(pathname: string) {
  let plan: ReturnType<typeof planAnswers> | null = null
  let ctxSeen: { captcha: boolean; url: string } | null = null
  const screenshotPath = path.join(tmp, `${pathname.replace(/\W/g, '') || 'page'}.png`)
  const env = { ...process.env, AUTOPILOT_DRY_RUN: '1', NODE_ENV: 'test' }
  assert.equal(resolveDryRun({ env, applyUrl: base + pathname }), true)
  const result: SubmitResult = await runAutoSubmit({
    scriptPath,
    applyUrl: base + pathname,
    pdfPath,
    screenshotPath,
    dryRun: true,
    allowHosts: ['127.0.0.1'],
    timeoutMs: 45000,
    env,
    answer: async (fields, ctx) => {
      ctxSeen = ctx
      plan = planAnswers(fields, ANSWERS, COVER, CACHED)
      if (plan.blockers.length) return { needsUser: plan.blockers.map((b) => b.reason).join('; ') }
      if (plan.open.length) return { needsUser: 'open questions: ' + plan.open.map((f) => f.label).join(', ') }
      return { fills: plan.fills }
    },
  })
  return { result, plan: plan as ReturnType<typeof planAnswers> | null, ctx: ctxSeen, screenshotPath }
}

function posts(): Req[] {
  return requests.filter((r) => r.method !== 'GET')
}

function assertFilled(result: SubmitResult, expected: Record<string, string>, notFilled: string[]) {
  const byQ = new Map(result.filled.map((f) => [normalizeQuestion(f.label), f]))
  for (const [q, value] of Object.entries(expected)) {
    const key = normalizeQuestion(q)
    const got = byQ.get(key)
    assert.ok(got, `expected a filled field "${q}"; got ${[...byQ.keys()].join(' | ')}`)
    if (value === '<pdf>') {
      assert.equal(got.value, 'resume.pdf', q)
      assert.ok(got.file, q)
      assert.equal(got.file.name, 'resume.pdf')
      assert.equal(got.file.size, fs.statSync(pdfPath).size)
      assert.ok(got.file.size > 0)
    } else {
      assert.equal(got.value, value, q)
    }
  }
  for (const q of notFilled) {
    assert.equal(byQ.has(normalizeQuestion(q)), false, `"${q}" must not be filled`)
  }
  assert.equal(result.filled.length, Object.keys(expected).length, 'no extra fields filled')
}

function assertCommon(r: { result: SubmitResult; screenshotPath: string }, submitText: string) {
  assert.equal(r.result.status, 'dry_run', String(r.result.reason))
  assert.equal(r.result.reason, null)
  assert.equal(r.result.submitted, false)
  assert.equal(r.result.blocked, 0)
  assert.equal(r.result.screenshotPath, r.screenshotPath)
  assert.ok(fs.statSync(r.screenshotPath).size > 0, 'screenshot written')
  assert.deepEqual(r.result.invalid, [])
  assert.deepEqual(r.result.submitControl, { found: true, text: submitText })
  assert.deepEqual(posts(), [], 'no POST reached the fixture server')
}

test('greenhouse-style form: dry run fills every answer and attaches the PDF', { skip: SKIP }, async () => {
  const r = await dryRun('/greenhouse')
  assertCommon(r, 'Submit Application')
  assert.equal(r.ctx?.captcha, false)
  assert.equal(r.ctx?.url, base + '/greenhouse')
  assertFilled(
    r.result,
    {
      'First Name': 'Priya',
      'Last Name': 'Shah',
      Email: 'priya@example.com',
      Phone: '+1 555 0100',
      'Resume/CV': '<pdf>',
      'LinkedIn Profile': ANSWERS.linkedin!,
      Website: ANSWERS.website!,
      'Are you legally authorized to work in the United States?': 'Yes',
      'Will you now or in the future require sponsorship for employment visa status?': 'No',
      'Why do you want to work at Acme?': 'Because of the product.',
      Gender: 'Decline To Self Identify',
      'Are you Hispanic/Latino?': 'Decline To Self Identify',
      'Veteran Status': "I don't wish to answer",
      'Disability Status': 'I do not want to answer',
    },
    ['Cover Letter', 'Current Company'],
  )
  const resume = r.result.fields.find((f) => f.type === 'file' && /resume/i.test(f.label))
  assert.equal(resume?.required, true)
})

test('lever-style form: dry run fills every answer and attaches the PDF', { skip: SKIP }, async () => {
  const r = await dryRun('/lever')
  assertCommon(r, 'Submit application')
  assertFilled(
    r.result,
    {
      'Resume/CV': '<pdf>',
      'Full name': 'Priya Shah',
      Email: 'priya@example.com',
      Phone: '+1 555 0100',
      'Current location': 'Austin, TX',
      'LinkedIn URL': ANSWERS.linkedin!,
      'GitHub URL': ANSWERS.github!,
      'Portfolio URL': ANSWERS.website!,
      'Are you authorized to work in the country where this job is located?': 'Yes, I am authorized',
      "What's a project you're proud of?": 'A billing rewrite.',
      'How did you hear about us? (e.g. LinkedIn, a friend)': 'Company website',
      'Additional information': COVER,
      Gender: 'Decline to self-identify',
      Race: 'Decline to self-identify',
      'Veteran status': 'Decline to self-identify',
    },
    ['Current company', 'Twitter URL'],
  )
})

test('ashby-style form: dry run fills radios, checkbox and hidden file input', { skip: SKIP }, async () => {
  const r = await dryRun('/ashby')
  assertCommon(r, 'Submit Application')
  assertFilled(
    r.result,
    {
      Name: 'Priya Shah',
      Email: 'priya@example.com',
      'Phone Number': '+1 555 0100',
      Resume: '<pdf>',
      'LinkedIn Profile': ANSWERS.linkedin!,
      GitHub: ANSWERS.github!,
      'Are you legally authorized to work in the United States?': 'Yes',
      'Will you require visa sponsorship?': 'No',
      'Tell us about a time you shipped something hard.': 'A zero-downtime migration.',
      'What is your gender identity?': "I don't wish to answer",
      'I acknowledge the Candidate Privacy Notice': 'true',
    },
    ['Email of a reference', 'Keep me updated about future opportunities (talent community)'],
  )
  const auth = r.result.fields.find((f) => f.type === 'radio' && /authorized/i.test(f.label))
  assert.deepEqual(auth?.options, ['Yes', 'No'])
  assert.equal(auth?.required, true)
})

test('CAPTCHA frame: needs_user captcha, answers never requested', { skip: SKIP }, async () => {
  const r = await dryRun('/captcha')
  assert.equal(r.result.status, 'needs_user')
  assert.equal(r.result.reason, 'captcha')
  assert.equal(r.result.submitted, false)
  assert.equal(r.plan, null, 'answer callback not called')
  assert.ok(fs.statSync(r.screenshotPath).size > 0)
  assert.equal(r.result.blocked, 0)
  assert.ok(requests.some((q) => q.url.startsWith('/recaptcha/api2/anchor')), 'local frame loaded')
  assert.deepEqual(posts(), [])
})

test('login redirect: needs_user login', { skip: SKIP }, async () => {
  const r = await dryRun('/apply-login')
  assert.equal(r.result.status, 'needs_user')
  assert.equal(r.result.reason, 'login')
  assert.equal(r.result.submitted, false)
  assert.equal(r.plan, null)
  assert.ok(fs.statSync(r.screenshotPath).size > 0)
  assert.deepEqual(posts(), [])
})

test('unanswered required select: needs_user naming the question', { skip: SKIP }, async () => {
  const r = await dryRun('/select-required')
  assert.equal(r.result.status, 'needs_user')
  assert.equal(
    r.result.reason,
    `No saved answer for required question: "Do you hold a current commercial driver's license?"`,
  )
  assert.equal(r.result.submitted, false)
  assert.ok(fs.statSync(r.screenshotPath).size > 0)
  assert.deepEqual(posts(), [])
})

test('allowHosts aborts requests to hosts outside the list and counts them', { skip: SKIP }, async () => {
  const r = await dryRun('/blocked-probe')
  assert.equal(r.result.status, 'needs_user')
  assert.match(String(r.result.reason), /Are you over 18\?/)
  assert.ok(r.result.blocked >= 1, `blocked=${r.result.blocked}`)
  assert.equal(requests.some((q) => q.url.startsWith('/probe.png')), false, 'blocked request never reached the server')
  assert.deepEqual(posts(), [])
})

test('fixtures reference no external resources', () => {
  for (const f of fs.readdirSync(fixtures)) {
    const html = fs.readFileSync(path.join(fixtures, f), 'utf8')
    assert.doesNotMatch(html, /(src|href|action)\s*=\s*["']?(https?:)?\/\//i, f)
    assert.doesNotMatch(html, /url\(\s*["']?(https?:)?\/\//i, f)
    assert.doesNotMatch(html, /fetch\(\s*["'](https?:)?\/\//i, f)
  }
})

test('the fixture server received no POST during the whole file', () => {
  assert.deepEqual(posts(), [])
  assert.ok(requests.every((r) => r.method === 'GET'))
})
