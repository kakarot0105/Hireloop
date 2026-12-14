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
  isPrivateHost: (h: string) => boolean
  requestVerdict: (u: string, allowHosts: string[] | null, isNavigation: boolean) => { allow: boolean; why: string }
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

test('request policy: private/reserved hosts, protocols, data: urls, allowHosts', () => {
  for (const h of [
    '127.0.0.1', '10.0.0.1', '10.255.255.255', '172.16.0.1', '172.31.255.1', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '198.18.0.1',
    '::1', '[::1]', '::', 'fe80::1', 'fd00::1', 'fc00::5', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1',
    '::ffff:a9fe:a9fe', '64:ff9b::a00:1', '2002:a00:1::1',
    'localhost', 'LOCALHOST.', 'app.localhost', 'printer.local', 'metadata.google.internal',
  ]) {
    assert.equal(script.isPrivateHost(h), true, h)
  }
  for (const h of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700::1111', '::ffff:808:808', 'boards.example.com', 'localhost.example.com']) {
    assert.equal(script.isPrivateHost(h), false, h)
  }
  const v = (u: string, allow: string[] | null, nav = false) => script.requestVerdict(u, allow, nav).allow
  // allowHosts null (production): private literals and local names refused, public allowed.
  assert.equal(v('http://10.0.0.1/x.png', null), false)
  assert.equal(v('http://169.254.169.254/latest/meta-data/', null, true), false)
  assert.equal(v('http://2130706433/', null), false, 'decimal 127.0.0.1')
  assert.equal(v('http://0x7f.1/', null), false, 'hex shorthand 127.0.0.1')
  assert.equal(v('http://[::ffff:10.0.0.1]/', null), false)
  assert.equal(v('http://localhost:3000/', null), false)
  assert.equal(v('http://127.0.0.1:3000/apply', null, true), false)
  assert.equal(v('https://boards.example.com/acme/jobs/1', null, true), true)
  assert.equal(v('https://93.184.216.34/', null), true)
  // allowHosts given: exactly those hosts, private ones included.
  assert.equal(v('http://127.0.0.1:3000/apply', ['127.0.0.1'], true), true)
  assert.equal(v('http://localhost:3000/apply', ['127.0.0.1'], true), false)
  assert.equal(v('http://localhost:3000/apply', ['127.0.0.1', 'localhost']), true)
  assert.equal(v('http://10.0.0.1/', ['127.0.0.1']), false)
  assert.equal(v('https://boards.example.com/', ['127.0.0.1']), false)
  // Protocols.
  assert.equal(v('file:///etc/passwd', null), false)
  assert.equal(v('ftp://example.com/x', null), false)
  assert.equal(v('blob:https://boards.example.com/1234', null), true)
  assert.equal(v('data:image/png;base64,iVBORw0KGgo=', null), true)
  assert.equal(v('data:image/png;base64,iVBORw0KGgo=', null, true), false, 'data: navigation')
  assert.equal(v('data:text/html,<p>x</p>', null), false)
  assert.equal(v('data:text/html,<p>x</p>', ['127.0.0.1'], true), false)
  assert.equal(v('not a url', null), false)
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

test('driver: on timeout the script gets SIGTERM first and can clean up', async () => {
  const marker = path.join(tmp, 'sigterm-marker')
  const p = fakeScript(
    'term.cjs',
    `process.on('SIGTERM', () => { require('fs').writeFileSync(${JSON.stringify(marker)}, 'closed'); process.exit(0) })
setInterval(() => {}, 1000)
`,
  )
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
  assert.equal(fs.readFileSync(marker, 'utf8'), 'closed')
  assert.ok(Date.now() - t0 < 4000)
})

test('driver: a script ignoring SIGTERM is SIGKILLed after the grace period', async () => {
  const p = fakeScript('stubborn.cjs', "process.on('SIGTERM', () => {})\nsetInterval(() => {}, 1000)\n")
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
  const took = Date.now() - t0
  assert.equal(r.status, 'failed')
  assert.match(String(r.reason), /timed out/)
  assert.ok(took >= 5000 && took < 9000, `took ${took} ms`)
})

test('script: SIGTERM before start and stdin close exit cleanly', { skip: SKIP }, async () => {
  const { spawn } = await import('node:child_process')
  const run = (act: (c: ReturnType<typeof spawn>) => void) =>
    new Promise<{ code: number | null; out: string }>((resolve) => {
      const c = spawn(process.execPath, [scriptPath], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...DRY_ENV } })
      let out = ''
      c.stdout!.on('data', (d) => (out += d))
      c.on('close', (code) => resolve({ code, out }))
      setTimeout(() => act(c), 300)
    })
  const term = await run((c) => c.kill('SIGTERM'))
  assert.equal(term.code, 0)
  const closed = await run((c) => c.stdin!.end())
  assert.equal(closed.code, 0)
  assert.match(closed.out, /"status":"failed"/)
})

test('script: SIGTERM while the browser is open closes it and reports failed', { skip: SKIP }, async () => {
  const { spawn } = await import('node:child_process')
  const t0 = Date.now()
  const res = await new Promise<{ code: number | null; lines: Record<string, unknown>[] }>((resolve) => {
    const c = spawn(process.execPath, [scriptPath], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...DRY_ENV } })
    const lines: Record<string, unknown>[] = []
    let buf = ''
    c.stdout!.on('data', (d) => {
      buf += d
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i)
        buf = buf.slice(i + 1)
        if (!line.trim()) continue
        const msg = JSON.parse(line)
        lines.push(msg)
        if (msg.type === 'fields') c.kill('SIGTERM')
      }
    })
    c.on('close', (code) => resolve({ code, lines }))
    c.stdin!.write(
      JSON.stringify({
        type: 'start', applyUrl: base + '/select-required', pdfPath, screenshotPath: path.join(tmp, 'term.png'),
        dryRun: true, allowHosts: ['127.0.0.1'], timeoutMs: 30000,
      }) + '\n',
    )
  })
  assert.equal(res.code, 0)
  const result = res.lines.find((l) => l.type === 'result')
  assert.ok(result, 'a result line was sent')
  assert.equal(result.status, 'failed')
  assert.match(String(result.reason), /SIGTERM/)
  assert.ok(Date.now() - t0 < 30000)
  assert.deepEqual(posts(), [])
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
  '/popup': 'popup.html',
  '/apply-submit-only': 'apply-submit-only.html',
  '/apply-link-confirm': 'apply-link-confirm.html',
  '/applied': 'applied.html',
  '/autosubmit-change': 'autosubmit-change.html',
  '/autosubmit-input': 'autosubmit-input.html',
  '/data-frame': 'data-frame.html',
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
    // Built here (not fixture files) because they name private and metadata addresses.
    // The browser must abort every one of these before any connection is made.
    if (u.pathname === '/private-probe') {
      const port = (server!.address() as AddressInfo).port
      res.writeHead(200, { 'content-type': 'text/html' })
      return res.end(
        `<!DOCTYPE html><img src="http://10.0.0.1/x.png" alt=""><iframe src="http://169.254.169.254/latest/meta-data/"></iframe>` +
          `<img src="http://[::1]:${port}/v6.png" alt=""><img src="http://metadata.google.internal/x.png" alt="">` +
          `<form><label for="q">Are you over 18? *</label>` +
          `<select id="q" name="q" required><option value="">-</option><option>Yes</option><option>No</option></select></form>`,
      )
    }
    if (u.pathname === '/redirect-private') {
      res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' })
      return res.end()
    }
    if (u.pathname === '/redirect-img-page') {
      res.writeHead(200, { 'content-type': 'text/html' })
      return res.end(
        `<!DOCTYPE html><img src="/redirect-local" alt=""><form><label for="q">Are you over 18? *</label>` +
          `<select id="q" name="q" required><option value="">-</option><option>Yes</option><option>No</option></select></form>`,
      )
    }
    if (u.pathname === '/redirect-local') {
      const port = (server!.address() as AddressInfo).port
      res.writeHead(302, { location: `http://localhost:${port}/redirect-target.png` })
      return res.end()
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

async function dryRun(pathname: string, opts: { allowHosts?: string[] | null } = {}) {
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
    allowHosts: opts.allowHosts === undefined ? ['127.0.0.1'] : opts.allowHosts,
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

test('private and metadata addresses are aborted and counted (allowHosts = page host)', { skip: SKIP }, async () => {
  const r = await dryRun('/private-probe')
  assert.equal(r.result.status, 'needs_user')
  assert.match(String(r.result.reason), /Are you over 18\?/)
  // 10.0.0.1 image, 169.254.169.254 frame, [::1] image, metadata.google.internal image.
  assert.ok(r.result.blocked >= 4, `blocked=${r.result.blocked}`)
  assert.equal(requests.some((q) => q.url.startsWith('/v6.png')), false, '[::1] request never reached the server')
  assert.deepEqual(posts(), [])
})

test('allowHosts null: a loopback apply URL is itself refused, nothing reaches the server', { skip: SKIP }, async () => {
  const r = await dryRun('/greenhouse?from=null-allowhosts', { allowHosts: null })
  assert.equal(r.result.status, 'failed')
  assert.match(String(r.result.reason), /could not open apply URL/)
  assert.ok(r.result.blocked >= 1, `blocked=${r.result.blocked}`)
  assert.equal(r.plan, null)
  assert.equal(requests.some((q) => q.url.includes('from=null-allowhosts')), false)
})

test('main-frame redirect to a metadata address is aborted', { skip: SKIP }, async () => {
  const r = await dryRun('/redirect-private')
  assert.equal(r.result.status, 'failed')
  assert.match(String(r.result.reason), /could not open apply URL/)
  assert.ok(r.result.blocked >= 1, `blocked=${r.result.blocked}`)
  assert.equal(r.plan, null)
})

test('subresource redirect to a host outside allowHosts is aborted', { skip: SKIP }, async () => {
  const r = await dryRun('/redirect-img-page')
  assert.equal(r.result.status, 'needs_user')
  assert.ok(requests.some((q) => q.url === '/redirect-local'), 'first hop was requested')
  assert.equal(requests.some((q) => q.url.startsWith('/redirect-target.png')), false, 'redirect target never requested')
  assert.ok(r.result.blocked >= 1, `blocked=${r.result.blocked}`)
  assert.deepEqual(posts(), [])
})

test('popup opened on load is closed and the alert dismissed; still a dry run', { skip: SKIP }, async () => {
  const r = await dryRun('/popup')
  assertCommon(r, 'Submit Application')
  assert.ok((r.result.popups ?? 0) >= 1, `popups=${r.result.popups}`)
  assert.equal(r.result.finalUrl, base + '/popup')
  assertFilled(r.result, { 'Full name': 'Priya Shah', Email: 'priya@example.com', Resume: '<pdf>' }, [])
})

test('Apply controls that are submit controls are never clicked', { skip: SKIP }, async () => {
  const before = requests.length
  const r = await dryRun('/apply-submit-only')
  assert.equal(r.result.status, 'needs_user')
  assert.equal(r.result.reason, 'no application form found')
  assert.equal(r.result.submitted, false)
  assert.equal(r.plan, null)
  assert.deepEqual(posts(), [])
  assert.deepEqual(
    requests.slice(before).map((q) => q.url),
    ['/apply-submit-only'],
    'only the page itself was requested',
  )
})

test('an Apply link that lands on a confirmation reports possibly submitted', { skip: SKIP }, async () => {
  const r = await dryRun('/apply-link-confirm')
  assert.equal(r.result.status, 'needs_user')
  assert.equal(r.result.reason, 'An Apply button may have submitted the application; check your email')
  assert.equal(r.result.submitted, true, 'caller must never retry')
  assert.equal(r.plan, null)
  assert.deepEqual(posts(), [])
})

test('fields that submit the form on change/input: blocked during a dry run', { skip: SKIP }, async () => {
  const r = await dryRun('/autosubmit-change')
  assertCommon(r, 'Submit Application')
  assert.equal(r.result.finalUrl, base + '/autosubmit-change', 'no navigation')
  assertFilled(r.result, { 'Full name': 'Priya Shah', 'How did you hear about us?': 'Company website' }, [])
  assert.equal(requests.some((q) => q.url.startsWith('/autosubmit-change/post')), false)
})

test('single input that auto-submits (native, requestSubmit and JS submit handler): blocked', { skip: SKIP }, async () => {
  const r = await dryRun('/autosubmit-input')
  assert.equal(r.result.status, 'dry_run', String(r.result.reason))
  assert.equal(r.result.submitted, false)
  assert.equal(r.result.finalUrl, base + '/autosubmit-input', 'no navigation')
  assertFilled(r.result, { Email: 'priya@example.com' }, [])
  assert.deepEqual(r.result.submitControl, { found: false, text: '' })
  // Give any late handler a moment, then confirm nothing was posted.
  await new Promise((res) => setTimeout(res, 200))
  assert.deepEqual(posts(), [])
  assert.equal(requests.some((q) => q.url.startsWith('/autosubmit-input/')), false)
})

test('data:text/html frame is removed and counted; data: navigation does not happen', { skip: SKIP }, async () => {
  const r = await dryRun('/data-frame')
  assert.equal(r.result.status, 'dry_run', String(r.result.reason))
  assert.ok(r.result.blocked >= 1, `blocked=${r.result.blocked}`)
  assert.equal(r.result.finalUrl, base + '/data-frame')
  assertFilled(r.result, { 'Full name': 'Priya Shah', Email: 'priya@example.com', Resume: '<pdf>' }, [])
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
