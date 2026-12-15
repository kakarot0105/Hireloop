#!/usr/bin/env node
/**
 * Autopilot headless form filler. One browser per application.
 *
 * Protocol: JSON lines. stdout carries protocol messages ONLY; logs go to stderr.
 *
 *   parent -> child (stdin), first line:
 *     {"type":"start","applyUrl":string,"pdfPath":string,"screenshotPath":string,
 *      "dryRun":boolean,"allowHosts":string[]|null,"timeoutMs":number}
 *
 *   child -> parent (stdout), at most once:
 *     {"type":"fields","fields":ScannedField[],"captcha":boolean,"url":string}
 *       ScannedField = {id,label,name,type,required,options}
 *     When captcha is true the child does NOT wait for answers; a result follows.
 *
 *   parent -> child, after "fields" (only when captcha is false):
 *     {"type":"answers","fills":[{"id":string,"value"?:string,"file"?:"resume"}]}
 *     or {"type":"abort","reason":string}
 *
 *   child -> parent, exactly once, then exit code 0:
 *     {"type":"result","status":"applied"|"dry_run"|"needs_user"|"failed",
 *      "reason":string|null,"screenshot":string|null,"submitted":boolean,"blocked":number}
 *
 * Safety:
 *   - dryRun is forced when AUTOPILOT_DRY_RUN=1 or when "dryRun" is anything but false.
 *   - Any CAPTCHA (reCAPTCHA, hCaptcha, Turnstile, Arkose, "verify you are human"
 *     interstitials, visible or invisible) => needs_user "captcha". The script never
 *     touches a CAPTCHA element and never clicks submit on a page that has one.
 *   - A login or sign-up wall (login-like URL or a password field) => needs_user "login".
 *     Password fields are never scanned or filled.
 *   - Plain Playwright defaults: no stealth, no user-agent or fingerprint changes.
 *   - Every request goes through one route handler (see requestVerdict), aborted ones
 *     are counted in "blocked":
 *       * only http(s), blob: and non-navigation data:image/... URLs are allowed;
 *       * allowHosts, when an array, is the complete list of hosts that may be reached;
 *       * private, loopback, link-local, metadata and other reserved IP literals and
 *         localhost / *.localhost / *.local / *.internal are always aborted unless
 *         the host is in allowHosts;
 *       * redirects are checked hop by hop (Playwright does not route redirect hops).
 *     A public hostname that RESOLVES to a private IP (DNS rebinding) is not caught
 *     here; the caller checks DNS for the initial apply host only.
 *   - New pages (popups) are closed at once; downloads are refused; no permissions;
 *     dialogs are dismissed; service workers are blocked.
 *   - Form submission is blocked in every frame (submit events and form.submit /
 *     requestSubmit) until just before the one live submit click; in a dry run it
 *     stays blocked throughout.
 *   - The "Apply" button that reveals a form is only ever a link, [role=button] or
 *     button[type=button]; never a submit control. If clicking it shows a
 *     confirmation, the result is needs_user with submitted: true.
 *   - The submit control is clicked at most once; there are no retries.
 *   - SIGTERM, SIGINT, or the parent closing stdin after answers: browser closed, exit.
 */
'use strict'

const fs = require('fs')
const path = require('path')
const readline = require('readline')

function resolvePlaywright() {
  const local = path.join(__dirname, 'node_modules', 'playwright')
  if (fs.existsSync(local)) return require(local)
  return require('playwright')
}

function log(...args) {
  process.stderr.write('[auto-submit] ' + args.map(String).join(' ') + '\n')
}

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n')
}

// ---- stdin message queue ----
const queue = []
const waiters = []
let stdinClosed = false
// Set by main(): closes the browser and exits. Called on SIGTERM/SIGINT and when
// the parent goes away after answering.
let shutdownHook = null
let parentGoneMatters = false
function listenStdin() {
const rl = readline.createInterface({ input: process.stdin })
rl.on('line', (line) => {
  const s = line.trim()
  if (!s) return
  let msg
  try {
    msg = JSON.parse(s)
  } catch {
    log('ignoring non-JSON input line')
    return
  }
  const w = waiters.shift()
  if (w) w(msg)
  else queue.push(msg)
})
rl.on('close', () => {
  stdinClosed = true
  while (waiters.length) waiters.shift()(null)
  // Before answers, main() sees the null message and finishes on its own.
  setTimeout(() => {
    if (parentGoneMatters && shutdownHook) shutdownHook('parent closed the connection')
  }, 0)
})
}

// ---- request policy (pure) ----

function parseIPv4(h) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (!m) return null
  const a = m.slice(1).map(Number)
  return a.every((n) => n <= 255) ? a : null
}

function ipv4Reserved(a) {
  const [x, y, z] = a
  return (
    x === 0 || x === 10 || x === 127 ||
    (x === 100 && y >= 64 && y <= 127) || // carrier-grade NAT
    (x === 169 && y === 254) || // link-local, cloud metadata
    (x === 172 && y >= 16 && y <= 31) ||
    (x === 192 && y === 168) ||
    (x === 192 && y === 0 && (z === 0 || z === 2)) ||
    (x === 198 && (y === 18 || y === 19)) ||
    (x === 198 && y === 51 && z === 100) ||
    (x === 203 && y === 0 && z === 113) ||
    x >= 224 // multicast, reserved, broadcast
  )
}

function expandIPv6(h) {
  let s = h.split('%')[0]
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s)
  if (v4) {
    const a = parseIPv4(v4[1])
    if (!a) return null
    s = s.slice(0, -v4[1].length) + ((a[0] << 8) | a[1]).toString(16) + ':' + ((a[2] << 8) | a[3]).toString(16)
  }
  const parts = s.split('::')
  if (parts.length > 2) return null
  const head = parts[0] ? parts[0].split(':') : []
  const tail = parts.length === 2 && parts[1] ? parts[1].split(':') : []
  const gap = parts.length === 2 ? 8 - head.length - tail.length : 0
  if (gap < 0) return null
  const all = head.concat(Array(gap).fill('0'), tail)
  if (all.length !== 8) return null
  const nums = all.map((x) => (/^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN))
  return nums.some((n) => Number.isNaN(n)) ? null : nums
}

function ipv6Reserved(h) {
  const n = expandIPv6(h)
  if (!n) return true // unparsable literal: refuse
  const v4At = (i) => [n[i] >> 8, n[i] & 255, n[i + 1] >> 8, n[i + 1] & 255]
  if (n.slice(0, 6).every((x) => x === 0)) return true // ::, ::1, ::a.b.c.d
  if (n.slice(0, 5).every((x) => x === 0) && n[5] === 0xffff) return ipv4Reserved(v4At(6)) // ::ffff:a.b.c.d
  if (n[0] === 0x64 && n[1] === 0xff9b) return true // NAT64
  if (n[0] === 0x2002) return ipv4Reserved(v4At(1)) // 6to4
  if (n[0] === 0x2001 && n[1] === 0x0db8) return true // documentation
  if (n[0] === 0x0100 && n[1] === 0 && n[2] === 0 && n[3] === 0) return true // discard
  if ((n[0] & 0xfe00) === 0xfc00) return true // unique local
  if ((n[0] & 0xffc0) === 0xfe80 || (n[0] & 0xffc0) === 0xfec0) return true // link/site-local
  if ((n[0] & 0xff00) === 0xff00) return true // multicast
  return false
}

/** Pure: is this hostname a private/reserved IP literal or a local-only name? */
function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!h) return true
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true
  const v4 = parseIPv4(h)
  if (v4) return ipv4Reserved(v4)
  if (h.includes(':')) return ipv6Reserved(h)
  return false
}

function normHost(h) {
  return String(h || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
}

/**
 * Pure: may the browser load this URL?
 * allowHosts: string[] (the only reachable hosts) or null (any public host).
 * Returns { allow: boolean, why: string }.
 */
function requestVerdict(rawUrl, allowHosts, isNavigation) {
  let u
  try {
    u = new URL(String(rawUrl || ''))
  } catch {
    return { allow: false, why: 'unparsable url' }
  }
  if (u.protocol === 'blob:') return { allow: true, why: '' }
  if (u.protocol === 'data:') {
    if (!isNavigation && /^data:image\//i.test(u.href)) return { allow: true, why: '' }
    return { allow: false, why: 'data: url' }
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { allow: false, why: 'protocol ' + u.protocol }
  const host = normHost(u.hostname)
  if (allowHosts && allowHosts.includes(host)) return { allow: true, why: '' }
  if (allowHosts) return { allow: false, why: 'host not allowed: ' + host }
  if (isPrivateHost(host)) return { allow: false, why: 'private or local address: ' + host }
  return { allow: true, why: '' }
}

// Runs in every frame before page scripts (addInitScript). Blocks submit events
// and form.submit()/requestSubmit() unless window[key] === true. The key is a
// per-run random name held in this closure, so page code cannot unlock it.
function submitGuard(key) {
  const allowed = () => window[key] === true
  window.addEventListener(
    'submit',
    (e) => {
      if (allowed()) return
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true,
  )
  const P = HTMLFormElement.prototype
  const submit = P.submit
  const requestSubmit = P.requestSubmit
  P.submit = function () {
    if (allowed()) return submit.call(this)
  }
  if (requestSubmit) {
    P.requestSubmit = function () {
      if (allowed()) return requestSubmit.apply(this, arguments)
    }
  }
}
function nextMessage() {
  if (queue.length) return Promise.resolve(queue.shift())
  if (stdinClosed) return Promise.resolve(null)
  return new Promise((resolve) => waiters.push(resolve))
}

function withTimeout(promise, ms, fallback) {
  let t
  return Promise.race([
    Promise.resolve(promise).catch(() => fallback),
    new Promise((resolve) => {
      t = setTimeout(() => resolve(fallback), ms)
    }),
  ]).finally(() => clearTimeout(t))
}

const LOGIN_URL = /(^|\/)(login|log-in|signin|sign-in|sign_in|sso|signup|sign-up|sign_up|register|auth|oauth2?|session\/new)(\/|$|\?|#|\.)/i
const LOGIN_HOST = /^(accounts|login|auth|sso|signin|id)\./i

function isLoginUrl(u) {
  try {
    const url = new URL(u)
    return LOGIN_HOST.test(url.hostname) || LOGIN_URL.test(url.pathname)
  } catch {
    return false
  }
}

const CAPTCHA_URL = /recaptcha|hcaptcha|turnstile|challenges\.cloudflare\.com|arkoselabs|funcaptcha|captcha/i
const CAPTCHA_TEXT = /verify (that )?you are (a )?human|are you a robot|i'?m not a robot|checking (if the site connection is secure|your browser)|just a moment\.\.\.|press (&|and) hold/i

/** Pure: does a frame URL belong to a CAPTCHA provider or challenge? */
function isCaptchaUrl(u) {
  return CAPTCHA_URL.test(String(u || ''))
}

/** Pure: does page text read like a human-verification interstitial? */
function isCaptchaText(text) {
  return CAPTCHA_TEXT.test(String(text || ''))
}

const CONFIRM_TEXT = /thank you for (applying|your application|submitting)|thanks for applying|application (has been |was )?(successfully )?(received|submitted|sent|complete)|we('ve| have) received your application|successfully submitted|your application is (in|complete)/i

// Runs inside the page. Returns true for any CAPTCHA widget, frame or challenge text.
function detectCaptchaInPage(src) {
  const sel = [
    'iframe[src*="recaptcha" i]', 'iframe[src*="hcaptcha" i]', 'iframe[src*="turnstile" i]',
    'iframe[src*="challenges.cloudflare.com" i]', 'iframe[src*="arkoselabs" i]', 'iframe[src*="funcaptcha" i]',
    'iframe[src*="captcha" i]', 'iframe[title*="captcha" i]', 'iframe[title*="challenge" i]',
    '.g-recaptcha', '.grecaptcha-badge', '.h-captcha', '.cf-turnstile', '#arkose', '[data-sitekey]',
    '[id*="captcha" i]', '[class*="captcha" i]', '[name*="captcha" i]',
    'script[src*="recaptcha" i]', 'script[src*="hcaptcha" i]', 'script[src*="turnstile" i]',
    'script[src*="arkoselabs" i]', 'script[src*="funcaptcha" i]',
  ].join(',')
  if (document.querySelector(sel)) return true
  const text = (document.body ? document.body.innerText : '') + ' ' + document.title
  return new RegExp(src, 'i').test(text)
}

/**
 * Pure: classify the page after the submit click.
 * s = { urlBefore, urlAfter, bodyTextBefore, bodyText, invalidCount, errorText, captcha, timedOut }
 * Returns { status: 'applied' | 'needs_user' | 'pending', reason }.
 */
function classifyOutcome(s) {
  if (s.captcha) return { status: 'needs_user', reason: 'captcha appeared after submit' }
  const confirmNow = CONFIRM_TEXT.test(String(s.bodyText || ''))
  const confirmBefore = CONFIRM_TEXT.test(String(s.bodyTextBefore || ''))
  const moved = !!s.urlAfter && s.urlAfter !== s.urlBefore
  if (confirmNow && (!confirmBefore || moved)) return { status: 'applied', reason: null }
  if ((s.invalidCount || 0) > 0 || (s.errorText && String(s.errorText).trim())) {
    const detail = String(s.errorText || '').trim() || `${s.invalidCount} invalid field(s)`
    return { status: 'needs_user', reason: 'validation errors after submit: ' + detail }
  }
  if (s.timedOut) return { status: 'needs_user', reason: 'no confirmation after submit' }
  return { status: 'pending', reason: null }
}

async function hasCaptcha(page) {
  for (const frame of page.frames()) {
    if (isCaptchaUrl(frame.url())) return true
  }
  return withTimeout(page.evaluate(detectCaptchaInPage, CAPTCHA_TEXT.source), 5000, false)
}

async function hasPasswordField(page) {
  return withTimeout(
    page.evaluate(() =>
      Array.from(document.querySelectorAll('input[type="password"]')).some((el) => el.getClientRects().length > 0),
    ),
    5000,
    false,
  )
}

// Runs inside the page. Tags fields with data-hl-id and returns ScannedField[].
function scanInPage() {
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim()
  const visible = (el) => {
    if (!el.getClientRects().length) return false
    const st = getComputedStyle(el)
    return st.visibility !== 'hidden' && st.display !== 'none'
  }
  const textOf = (el) => {
    const c = el.cloneNode(true)
    c.querySelectorAll('input,select,textarea,button,script,style,option').forEach((n) => n.remove())
    return clean(c.textContent)
  }
  const byIds = (ids) =>
    clean(
      String(ids || '')
        .split(/\s+/)
        .map((id) => {
          const n = id && document.getElementById(id)
          return n ? textOf(n) : ''
        })
        .join(' '),
    )
  const ownLabel = (el) => {
    const a = byIds(el.getAttribute('aria-labelledby'))
    if (a) return a
    const al = clean(el.getAttribute('aria-label'))
    if (al) return al
    if (el.labels && el.labels.length) {
      const t = clean(Array.from(el.labels).map(textOf).join(' '))
      if (t) return t
    }
    return ''
  }
  const groupLabel = (el) => {
    const g = el.closest('[role="radiogroup"],[role="group"]')
    if (g) {
      const t = byIds(g.getAttribute('aria-labelledby')) || clean(g.getAttribute('aria-label'))
      if (t) return t
    }
    const fs = el.closest('fieldset')
    if (fs) {
      const lg = fs.querySelector('legend')
      if (lg && textOf(lg)) return textOf(lg)
    }
    return ''
  }
  const typeOf = (el) => {
    const tag = el.tagName.toLowerCase()
    if (tag === 'textarea') return 'textarea'
    if (tag === 'select') return 'select'
    const t = (el.getAttribute('type') || 'text').toLowerCase()
    if (['email', 'tel', 'url', 'number', 'date', 'radio', 'checkbox', 'file'].includes(t)) return t
    return 'text'
  }
  const SKIP_TYPES = ['hidden', 'submit', 'button', 'reset', 'image', 'password']
  const controlsIn = (root) =>
    Array.from(root.querySelectorAll('input,select,textarea')).filter((el) => {
      if (el.disabled) return false
      if (el.closest('[aria-hidden="true"]')) return false
      const t = (el.getAttribute('type') || '').toLowerCase()
      if (SKIP_TYPES.includes(t)) return false
      if (/captcha/i.test((el.name || '') + ' ' + (el.id || '') + ' ' + (el.className || ''))) return false
      if (t === 'file') return true // file inputs are often visually hidden behind a button
      if (t === 'radio' || t === 'checkbox') return visible(el) || (el.labels && Array.from(el.labels).some(visible))
      return visible(el)
    })

  // Pick the form with the most fields; fall back to the whole document.
  let root = document.body
  let best = 0
  for (const f of Array.from(document.forms)) {
    const n = controlsIn(f).length
    if (n > best) {
      best = n
      root = f
    }
  }
  document.querySelectorAll('[data-hl-root]').forEach((n) => n.removeAttribute('data-hl-root'))
  root.setAttribute('data-hl-root', '1')

  const fields = []
  const radioGroups = new Map()
  let n = 0
  for (const el of controlsIn(root)) {
    const type = typeOf(el)
    const markReq = (label) => /[*✱]|\(required\)/i.test(label)
    if (type === 'radio') {
      const key = el.name || '__radio_' + n
      let f = radioGroups.get(key)
      const optLabel = ownLabel(el) || clean(el.value)
      if (!f) {
        const label = groupLabel(el) || clean(el.name)
        const g = el.closest('[role="radiogroup"],[role="group"]')
        f = {
          id: 'hl-' + n++,
          label,
          name: el.name || '',
          type: 'radio',
          required: false,
          options: [],
        }
        f.required = markReq(label) || (g && g.getAttribute('aria-required') === 'true') || false
        radioGroups.set(key, f)
        fields.push(f)
      }
      if (el.required || el.getAttribute('aria-required') === 'true') f.required = true
      el.setAttribute('data-hl-id', f.id)
      el.setAttribute('data-hl-opt', optLabel)
      f.options.push(optLabel)
      continue
    }
    const label = ownLabel(el) || clean(el.getAttribute('placeholder')) || clean(el.getAttribute('title')) || ''
    const id = 'hl-' + n++
    el.setAttribute('data-hl-id', id)
    const options =
      type === 'select'
        ? Array.from(el.options)
            .filter((o) => o.value !== '' && !o.disabled)
            .map((o) => clean(o.textContent))
            .filter(Boolean)
        : []
    fields.push({
      id,
      label,
      name: el.name || el.id || '',
      type,
      required: !!el.required || el.getAttribute('aria-required') === 'true' || markReq(label),
      options,
    })
  }
  return fields
}

async function scan(page) {
  return withTimeout(page.evaluate(scanInPage), 10000, [])
}

/**
 * Click an "Apply" control that reveals the form. Only links, [role=button] that is
 * not a <button>/<input>, and button[type=button]: never a submit control.
 * Returns { clicked, confirmed }; confirmed means the page now shows a confirmation.
 */
async function clickApplyOnce(page) {
  const re = /^\s*(apply|apply now|apply for this (job|position|role)|apply to this job|start (your )?application|i'?m interested)\s*$/i
  const loc = page.locator('a, [role="button"]:not(button):not(input), button[type="button"]').filter({ hasText: re })
  const count = await withTimeout(loc.count(), 5000, 0)
  for (let i = 0; i < count; i++) {
    const el = loc.nth(i)
    if (!(await withTimeout(el.isVisible(), 2000, false))) continue
    const before = await pageState(page)
    log('clicking apply control')
    await el.click({ timeout: 5000 })
    await withTimeout(page.waitForLoadState('domcontentloaded'), 10000, null)
    await withTimeout(page.waitForLoadState('networkidle'), 5000, null)
    const after = await pageState(page)
    const out = classifyOutcome({
      urlBefore: before.url,
      urlAfter: after.url,
      bodyTextBefore: before.text,
      bodyText: after.text,
      invalidCount: 0,
      errorText: '',
      captcha: false,
    })
    return { clicked: true, confirmed: out.status === 'applied' }
  }
  return { clicked: false, confirmed: false }
}

async function fillOne(page, fill, field, pdfPath) {
  const loc = page.locator(`[data-hl-id="${fill.id}"]`)
  if (fill.file) {
    if (fill.file !== 'resume') throw new Error('unsupported file kind')
    if (!fs.existsSync(pdfPath)) throw new Error('resume PDF not found')
    await loc.first().setInputFiles(pdfPath, { timeout: 5000 })
    return
  }
  const value = String(fill.value == null ? '' : fill.value)
  const type = field.type
  if (type === 'select') {
    const el = loc.first()
    try {
      await el.selectOption({ label: value }, { timeout: 3000 })
    } catch {
      const optValue = await el.evaluate((s, v) => {
        const norm = (x) => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase()
        const o = Array.from(s.options).find((op) => norm(op.textContent) === norm(v))
        return o ? o.value : null
      }, value)
      if (optValue == null) throw new Error('option not found')
      await el.selectOption(optValue, { timeout: 3000 })
    }
    return
  }
  if (type === 'radio') {
    const all = await loc.all()
    for (const r of all) {
      const opt = await r.getAttribute('data-hl-opt')
      if ((opt || '').trim().toLowerCase() === value.trim().toLowerCase()) {
        try {
          await r.check({ timeout: 3000 })
        } catch {
          await r.check({ timeout: 3000, force: true })
        }
        return
      }
    }
    throw new Error('radio option not found')
  }
  if (type === 'checkbox') {
    if (value === 'true') {
      const el = loc.first()
      try {
        await el.check({ timeout: 3000 })
      } catch {
        await el.check({ timeout: 3000, force: true })
      }
    }
    return
  }
  await loc.first().fill(value, { timeout: 5000 })
}

async function main() {
  const start = await nextMessage()
  if (!start || start.type !== 'start') {
    send({ type: 'result', status: 'failed', reason: 'no start message', screenshot: null, submitted: false, blocked: 0 })
    process.exit(0)
  }

  const applyUrl = String(start.applyUrl || '')
  const pdfPath = String(start.pdfPath || '')
  const screenshotPath = start.screenshotPath ? String(start.screenshotPath) : ''
  const dryRun = process.env.AUTOPILOT_DRY_RUN === '1' || start.dryRun !== false
  const allowHosts = Array.isArray(start.allowHosts)
    ? start.allowHosts.map((h) => String(h).toLowerCase().replace(/^\[|\]$/g, ''))
    : null
  const timeoutMs = Number(start.timeoutMs) > 0 ? Number(start.timeoutMs) : 120000

  let browser = null
  let page = null
  let blocked = 0
  let popups = 0
  let submitted = false
  let done = false
  let report = { filled: [], submitControl: { found: false, text: '' }, invalid: [] }
  const guardKey = '__hl_' + require('crypto').randomBytes(12).toString('hex')

  async function finish(status, reason, quick) {
    if (done) return
    done = true
    if (quick) setTimeout(() => process.exit(0), 4500).unref()
    let shot = null
    let finalUrl = null
    try {
      finalUrl = page ? page.url() : null
    } catch {
      /* closed */
    }
    if (page && screenshotPath && !quick) {
      try {
        fs.mkdirSync(path.dirname(screenshotPath), { recursive: true })
        // Grow filled answer boxes so the screenshot shows each whole answer.
        await withTimeout(
          page
            .evaluate(() => {
              for (const el of Array.from(document.querySelectorAll('textarea'))) {
                if (!el.value) continue
                el.style.height = 'auto'
                el.style.height = el.scrollHeight + 4 + 'px'
                el.style.overflow = 'hidden'
                el.scrollTop = 0
              }
            })
            .catch(() => null),
          2000,
          null,
        )
        await withTimeout(page.screenshot({ path: screenshotPath, fullPage: true, timeout: 8000 }), 9000, null)
        if (fs.existsSync(screenshotPath)) shot = screenshotPath
      } catch (e) {
        log('screenshot failed:', e && e.message)
      }
    }
    if (browser) await withTimeout(browser.close(), quick ? 3000 : 5000, null)
    send({
      type: 'result',
      status,
      reason: reason == null ? null : String(reason),
      screenshot: shot,
      submitted,
      blocked,
      popups,
      finalUrl,
      filled: report.filled,
      submitControl: report.submitControl,
      invalid: report.invalid,
    })
    process.stdout.write('', () => process.exit(0))
    setTimeout(() => process.exit(0), 2000).unref()
  }

  shutdownHook = (why) => {
    log('shutting down:', why)
    if (submitted) finish('needs_user', why + ' after clicking submit; outcome unknown', true)
    else finish('failed', why, true)
  }

  const hardTimer = setTimeout(() => {
    log('overall timeout')
    if (submitted) finish('needs_user', 'timed out after clicking submit; outcome unknown')
    else finish('failed', 'timed out')
  }, timeoutMs)
  hardTimer.unref()

  try {
    let url
    try {
      url = new URL(applyUrl)
    } catch {
      return finish('failed', 'invalid apply URL')
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return finish('failed', 'apply URL must be http or https')

    const { chromium } = resolvePlaywright()
    browser = await chromium.launch({ headless: true })
    const context = await browser.newContext({ acceptDownloads: false, permissions: [], serviceWorkers: 'block' })
    const refuse = (what, why) => {
      blocked++
      log('blocked', what, '-', why)
    }
    // Always installed (allowHosts or not). See requestVerdict.
    await context.route('**/*', async (route) => {
      try {
        const req = route.request()
        const nav = req.isNavigationRequest()
        const v = requestVerdict(req.url(), allowHosts, nav)
        if (!v.allow) {
          refuse('request', v.why)
          return await route.abort('blockedbyclient')
        }
        const method = req.method()
        if (method !== 'GET' && method !== 'HEAD') return await route.continue()
        // Playwright never routes redirect hops, so fetch without following redirects,
        // check the Location here, and let the browser follow the fulfilled 3xx as a new,
        // routed request. (Non-GET requests are continued: their bodies, e.g. file
        // uploads, cannot be refetched; a redirect after a live POST is not re-checked.)
        let resp
        try {
          resp = await route.fetch({ maxRedirects: 0, timeout: 30000 })
        } catch (e) {
          log('fetch failed:', e && e.message ? e.message.split('\n')[0] : e)
          return await route.abort('failed')
        }
        const status = resp.status()
        const location = resp.headers()['location']
        if (status >= 300 && status < 400 && location) {
          let target = ''
          try {
            target = new URL(location, req.url()).href
          } catch {
            /* unparsable: refused below */
          }
          const rv = requestVerdict(target, allowHosts, nav)
          if (!rv.allow) {
            refuse('redirect', rv.why)
            return await route.abort('blockedbyclient')
          }
        }
        return await route.fulfill({ response: resp })
      } catch (e) {
        log('route error:', e && e.message ? e.message.split('\n')[0] : e)
      }
    })
    if (typeof context.routeWebSocket === 'function') {
      await context.routeWebSocket(/.*/, (ws) => {
        const v = requestVerdict(String(ws.url()).replace(/^ws(s?):/i, 'http$1:'), allowHosts, false)
        if (!v.allow) {
          refuse('websocket', v.why)
          return ws.close()
        }
        ws.connectToServer()
      })
    }
    await context.addInitScript(submitGuard, guardKey)
    // Popups and any other new page: closed at once.
    context.on('page', (p) => {
      if (page && p !== page) {
        popups++
        log('closing popup')
        p.close().catch(() => {})
      }
    })
    page = await context.newPage()
    page.on('dialog', (d) => d.dismiss().catch(() => {}))
    // data: frames (e.g. data:text/html iframes) are never routed: remove them.
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame() || !/^data:/i.test(frame.url())) return
      refuse('frame', 'data: url')
      frame
        .frameElement()
        .then((h) => h.evaluate((el) => el.remove()))
        .catch(() => {})
    })

    try {
      await page.goto(applyUrl, { waitUntil: 'domcontentloaded', timeout: Math.min(30000, timeoutMs) })
    } catch (e) {
      return finish('failed', 'could not open apply URL: ' + (e && e.message ? e.message.split('\n')[0] : e))
    }
    await withTimeout(page.waitForLoadState('networkidle'), 5000, null)

    const loginCheck = async () => isLoginUrl(page.url()) || (await hasPasswordField(page))

    if (await loginCheck()) return finish('needs_user', 'login')
    if (await hasCaptcha(page)) {
      send({ type: 'fields', fields: await scan(page), captcha: true, url: page.url() })
      return finish('needs_user', 'captcha')
    }

    let fields = await scan(page)
    if (fields.length === 0) {
      let clicked = false
      let confirmed = false
      try {
        ;({ clicked, confirmed } = await clickApplyOnce(page))
      } catch (e) {
        log('apply click failed:', e && e.message)
      }
      if (confirmed) {
        // Never retried: the caller must treat this as possibly submitted.
        submitted = true
        return finish('needs_user', 'An Apply button may have submitted the application; check your email')
      }
      if (clicked) {
        if (await loginCheck()) return finish('needs_user', 'login')
        if (await hasCaptcha(page)) {
          send({ type: 'fields', fields: await scan(page), captcha: true, url: page.url() })
          return finish('needs_user', 'captcha')
        }
        fields = await scan(page)
      }
    }
    if (fields.length === 0) return finish('needs_user', 'no application form found')

    send({ type: 'fields', fields, captcha: false, url: page.url() })

    const msg = await nextMessage()
    if (done) return
    if (!msg) return finish('needs_user', 'parent closed the connection before answering')
    if (msg.type === 'abort') return finish('needs_user', msg.reason || 'aborted')
    if (msg.type !== 'answers' || !Array.isArray(msg.fills)) return finish('failed', 'bad answers message')

    parentGoneMatters = true
    if (stdinClosed) return shutdownHook('parent closed the connection')
    const byId = new Map(fields.map((f) => [f.id, f]))
    for (const fill of msg.fills) {
      const field = byId.get(fill && fill.id)
      if (!field) return finish('failed', 'answer for unknown field ' + (fill && fill.id))
      try {
        await fillOne(page, fill, field, pdfPath)
      } catch (e) {
        return finish('needs_user', `could not fill "${field.label || field.name}": ${e && e.message ? e.message.split('\n')[0] : e}`)
      }
    }
    if (done) return

    const submit = await findSubmit(page)
    report = {
      filled: await readBack(page, msg.fills, byId),
      submitControl: { found: !!submit, text: submit ? await controlText(submit) : '' },
      invalid: await invalidLabels(page, fields),
    }

    if (dryRun) return finish('dry_run', null)

    // Last checks before the one and only submit click.
    if (await hasCaptcha(page)) return finish('needs_user', 'captcha')
    if (await loginCheck()) return finish('needs_user', 'login')

    if (report.invalid.length) return finish('needs_user', 'required fields still empty: ' + report.invalid.join(', '))
    if (!submit) return finish('needs_user', 'no submit control found')

    const before = await pageState(page)
    submitted = true
    // Lift the submit guard for this one click (live runs only; a dry run returned above).
    await withTimeout(page.evaluate((k) => { window[k] = true }, guardKey), 3000, null)
    log('clicking submit')
    try {
      await submit.click({ timeout: 5000, noWaitAfter: true })
    } catch (e) {
      log('submit click error:', e && e.message)
    }

    const deadline = Date.now() + 20000
    let errorSince = 0
    for (;;) {
      if (done) return
      await new Promise((r) => setTimeout(r, 400))
      const st = await pageState(page)
      const timedOut = Date.now() >= deadline
      const out = classifyOutcome({
        urlBefore: before.url,
        urlAfter: st.url,
        bodyTextBefore: before.text,
        bodyText: st.text,
        invalidCount: st.formPresent ? st.invalidCount : 0,
        errorText: st.formPresent ? st.errors : '',
        captcha: st.captcha,
        timedOut,
      })
      if (out.status === 'applied') return finish('applied', null)
      if (out.status === 'needs_user' && out.reason.startsWith('validation errors') && !timedOut) {
        // Async forms can flash errors; act only when they persist.
        if (!errorSince) errorSince = Date.now()
        if (Date.now() - errorSince < 2500) continue
      } else if (out.status === 'pending') {
        errorSince = 0
        continue
      }
      return finish(out.status, out.reason)
    }
  } catch (e) {
    log('error:', e && e.stack ? e.stack : e)
    if (submitted) return finish('needs_user', 'error after clicking submit; outcome unknown')
    return finish('failed', e && e.message ? e.message.split('\n')[0] : String(e))
  }
}

// Read back what the page now holds for each filled field.
async function readBack(page, fills, byId) {
  const ids = fills.map((f) => f.id)
  const values = await withTimeout(
    page.evaluate((ids) => {
      const out = {}
      for (const id of ids) {
        const els = Array.from(document.querySelectorAll(`[data-hl-id="${id}"]`))
        const el = els[0]
        if (!el) continue
        const tag = el.tagName.toLowerCase()
        const type = (el.getAttribute('type') || '').toLowerCase()
        if (tag === 'select') {
          const o = el.selectedOptions && el.selectedOptions[0]
          out[id] = { value: o && o.value !== '' ? o.textContent.replace(/\s+/g, ' ').trim() : '' }
        } else if (type === 'radio') {
          const c = els.find((r) => r.checked)
          out[id] = { value: c ? c.getAttribute('data-hl-opt') || '' : '' }
        } else if (type === 'checkbox') {
          out[id] = { value: el.checked ? 'true' : 'false' }
        } else if (type === 'file') {
          const f = el.files && el.files[0]
          out[id] = f ? { value: f.name, file: { name: f.name, size: f.size } } : { value: '' }
        } else {
          out[id] = { value: el.value }
        }
      }
      return out
    }, ids),
    5000,
    {},
  )
  return ids.map((id) => {
    const f = byId.get(id)
    const v = values[id] || { value: '' }
    const item = { id, label: f ? f.label || f.name : id, value: v.value }
    if (v.file) item.file = v.file
    return item
  })
}

// Labels of required fields that are still empty or fail HTML validation.
async function invalidLabels(page, fields) {
  const ids = await withTimeout(
    page.evaluate((req) => {
      const bad = []
      for (const id of req) {
        const els = Array.from(document.querySelectorAll(`[data-hl-id="${id}"]`))
        const el = els[0]
        if (!el) continue
        const tag = el.tagName.toLowerCase()
        const type = (el.getAttribute('type') || '').toLowerCase()
        let empty
        if (type === 'radio') empty = !els.some((r) => r.checked)
        else if (type === 'checkbox') empty = !el.checked
        else if (type === 'file') empty = !(el.files && el.files.length)
        else empty = String(el.value || '').trim() === ''
        if (empty || (el.willValidate && !el.checkValidity())) bad.push(id)
      }
      return bad
    }, fields.filter((f) => f.required).map((f) => f.id)),
    5000,
    [],
  )
  const byId = new Map(fields.map((f) => [f.id, f]))
  return ids.map((id) => (byId.get(id) ? byId.get(id).label || byId.get(id).name : id))
}

async function controlText(loc) {
  return withTimeout(
    loc.evaluate((el) => String(el.innerText || el.value || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()),
    3000,
    '',
  )
}

async function findSubmit(page) {
  const inForm = page.locator(
    '[data-hl-root] button[type="submit"], [data-hl-root] input[type="submit"], form[data-hl-root] button:not([type])',
  )
  const n = await withTimeout(inForm.count(), 5000, 0)
  for (let i = 0; i < n; i++) {
    const el = inForm.nth(i)
    if (await withTimeout(el.isVisible(), 2000, false)) return el
  }
  const byText = page
    .locator('[data-hl-root] button, [data-hl-root] [role="button"], button, [role="button"]')
    .filter({ hasText: /^\s*(submit( application)?|send application|apply|submit your application)\s*$/i })
  const m = await withTimeout(byText.count(), 5000, 0)
  for (let i = 0; i < m; i++) {
    const el = byText.nth(i)
    if (await withTimeout(el.isVisible(), 2000, false)) return el
  }
  return null
}

async function pageState(page) {
  const url = page.url()
  let captcha = false
  try {
    captcha = await hasCaptcha(page)
  } catch {
    /* navigating */
  }
  const info = await withTimeout(
    page.evaluate(() => {
      const text = document.body ? document.body.innerText : ''
      const root = document.querySelector('[data-hl-root]')
      const formPresent = !!(root && root.getClientRects().length && root.querySelector('input,select,textarea'))
      const errs = Array.from(
        document.querySelectorAll('[role="alert"], .error, .errors, .field-error, .invalid-feedback, [class*="error-message"]'),
      )
        .filter((el) => el.getClientRects().length)
        .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
      const invalidCount = document.querySelectorAll('[aria-invalid="true"]').length
      return { text, formPresent, invalidCount, errors: errs.slice(0, 3).join('; ') }
    }),
    5000,
    { text: '', formPresent: true, invalidCount: 0, errors: '' },
  )
  return { url, captcha, text: info.text, formPresent: info.formPresent, invalidCount: info.invalidCount, errors: info.errors }
}

module.exports = { classifyOutcome, isLoginUrl, isCaptchaUrl, isCaptchaText, isPrivateHost, requestVerdict, CONFIRM_TEXT }

if (require.main === module) {
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.on(sig, () => {
      log('received', sig)
      if (shutdownHook) shutdownHook('terminated by ' + sig)
      else process.exit(0)
    })
  }
  listenStdin()
  main().catch((e) => {
    log('fatal:', e && e.stack ? e.stack : e)
    send({ type: 'result', status: 'failed', reason: 'fatal: ' + (e && e.message), screenshot: null, submitted: false, blocked: 0, filled: [], submitControl: { found: false, text: '' }, invalid: [] })
    process.exit(0)
  })
}
