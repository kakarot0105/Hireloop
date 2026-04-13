import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'

function getCareerOpsPath() {
  return process.env.CAREER_OPS_PATH || path.join(process.cwd(), '..', '..', 'career-ops')
}

const AUTOFILL_SCRIPT = `
const { chromium } = require('playwright');
const { readFileSync } = require('fs');

const data = JSON.parse(readFileSync(process.argv[2], 'utf-8'));
const { url, fields, jobTitle, company } = data;

const LOGIN_PATTERNS = ['login', 'signin', 'sign-in', '/auth', 'accounts.', 'passport', 'oauth', 'sso', 'checkpoint'];
const SUCCESS_PATTERNS = ['thank', 'success', 'submitted', 'confirmation', 'applied', 'congrat', 'application-submitted'];
const APPLY_BTNS = ['easy apply', 'apply now', 'apply for this job', 'quick apply'];

function isLoginUrl(u) { return LOGIN_PATTERNS.some(p => u.toLowerCase().includes(p)); }
function isSuccessUrl(u) { return SUCCESS_PATTERNS.some(p => u.toLowerCase().includes(p)); }

async function fillVisible(page, fields) {
  let filled = 0;
  for (const field of fields) {
    if (field.type === 'file') continue;
    try {
      const label = field.label.toLowerCase().slice(0, 25);
      const answer = field.answer;
      let didFill = false;

      // Strategy 1: match by aria-label, placeholder, name, id
      const inputs = await page.$$('input:visible, textarea:visible, select:visible');
      for (const el of inputs) {
        const attrs = [
          (await el.getAttribute('aria-label') || '').toLowerCase(),
          (await el.getAttribute('placeholder') || '').toLowerCase(),
          (await el.getAttribute('name') || '').toLowerCase(),
          (await el.getAttribute('id') || '').toLowerCase(),
        ];
        if (!attrs.some(a => a.includes(label) || (label.length > 5 && a.includes(label.slice(0, 12))))) continue;

        const type = await el.getAttribute('type');
        if (type === 'hidden' || type === 'submit' || type === 'button') continue;

        // Skip already-filled fields
        const val = await el.inputValue().catch(() => '');
        if (val && val.trim()) { didFill = true; break; }

        const tag = await el.evaluate(e => e.tagName.toLowerCase());
        if (tag === 'select') {
          try { await el.selectOption({ label: answer }); } catch {}
          try { await el.selectOption({ value: answer }); } catch {}
        } else if (type === 'checkbox') {
          if (['yes','true','1'].includes(answer.toLowerCase())) await el.check().catch(() => {});
        } else {
          await el.fill(answer).catch(() => {});
        }
        console.log('FILLED: ' + field.label);
        filled++; didFill = true; break;
      }

      // Strategy 2: <label> text -> for -> input
      if (!didFill) {
        const labelEls = await page.$$('label');
        for (const labelEl of labelEls) {
          const text = (await labelEl.textContent() || '').toLowerCase();
          if (!text.includes(label)) continue;
          const forAttr = await labelEl.getAttribute('for');
          if (!forAttr) break;
          const el = await page.$('[id="' + forAttr + '"]');
          if (el) {
            const val = await el.inputValue().catch(() => '');
            if (!val || !val.trim()) {
              await el.fill(answer).catch(() => {});
              console.log('FILLED via label: ' + field.label);
              filled++;
            }
          }
          break;
        }
      }
    } catch {}
  }
  return filled;
}

(async () => {
  const browser = await chromium.launch({ headless: false, slowMo: 150 });
  const page = await browser.newPage();

  console.log('==================================================');
  console.log('Applying to: ' + (jobTitle || 'Job') + ' @ ' + (company || 'Company'));
  console.log('URL: ' + url);
  console.log('==================================================\\n');

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);

  // Handle login redirect
  if (isLoginUrl(page.url())) {
    console.log('Login required — please log in...');
    try {
      await page.waitForURL(u => !isLoginUrl(u), { timeout: 300000 });
      await page.waitForTimeout(2500);
      console.log('Logged in. Returning to job page...');
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(2000);
    } catch { console.log('Login timed out.'); }
  }

  // Try to click Easy Apply / Apply Now
  let clicked = false;
  for (const text of APPLY_BTNS) {
    try {
      const btn = page.getByRole('button', { name: new RegExp(text, 'i') }).first();
      if (await btn.isVisible({ timeout: 1500 })) {
        await btn.click();
        console.log('Clicked: ' + text);
        await page.waitForTimeout(1500);
        clicked = true;
        break;
      }
    } catch {}
    try {
      const link = page.getByRole('link', { name: new RegExp(text, 'i') }).first();
      if (await link.isVisible({ timeout: 500 })) {
        await link.click();
        console.log('Clicked link: ' + text);
        await page.waitForTimeout(1500);
        clicked = true;
        break;
      }
    } catch {}
  }
  if (!clicked) console.log('No apply button found — if there is a form already open, we will fill it.');

  // Poll every 2s for new/changed form fields and fill them
  console.log('\\nWatching for form fields — filling automatically as they appear.');
  console.log('Close this window when finished.\\n');

  let lastSnapshot = '';
  let totalFilled = 0;
  let closed = false;
  browser.on('disconnected', () => { closed = true; });

  while (!closed) {
    await new Promise(r => setTimeout(r, 2000));
    if (closed) break;
    try {
      if (isSuccessUrl(page.url())) {
        console.log('\\nApplication submitted! Closing in 4 seconds...');
        await new Promise(r => setTimeout(r, 4000));
        break;
      }

      // Fingerprint current visible inputs
      const snapshot = await page.evaluate(() => {
        const els = document.querySelectorAll('input:not([type=hidden]):not([type=submit]), textarea, select');
        return Array.from(els)
          .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
          .map(e => (e.getAttribute('aria-label') || e.getAttribute('name') || e.getAttribute('id') || e.tagName) + ':' + e.value)
          .join('|');
      }).catch(() => '');

      if (snapshot && snapshot !== lastSnapshot) {
        lastSnapshot = snapshot;
        await new Promise(r => setTimeout(r, 600)); // wait for animations
        const n = await fillVisible(page, fields);
        if (n > 0) {
          totalFilled += n;
          console.log('Filled ' + n + ' field(s) — total: ' + totalFilled);
        }
      }
    } catch { break; }
  }

  try { await browser.close(); } catch {}
  console.log('Done.');
  process.exit(0);
})().catch(() => process.exit(1));
`

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { jobUrl, fields, jobTitle, company } = await req.json()
  if (!jobUrl || !fields?.length) {
    return NextResponse.json({ error: 'jobUrl and fields are required' }, { status: 400 })
  }

  const careerOpsPath = getCareerOpsPath()
  const playwrightBin = path.join(careerOpsPath, 'node_modules', '.bin', 'playwright')
  if (!fs.existsSync(playwrightBin)) {
    return NextResponse.json({
      error: 'Playwright not found. Run: cd career-ops && npx playwright install chromium'
    }, { status: 500 })
  }

  const tmpDir = os.tmpdir()
  const dataFile = path.join(tmpDir, `hireloop-autofill-data-${Date.now()}.json`)
  const scriptFile = path.join(tmpDir, `hireloop-autofill-${Date.now()}.cjs`)

  fs.writeFileSync(dataFile, JSON.stringify({ url: jobUrl, fields, jobTitle, company }))
  fs.writeFileSync(scriptFile, AUTOFILL_SCRIPT)

  const child = spawn(process.execPath, [scriptFile, dataFile], {
    cwd: careerOpsPath,
    env: { ...process.env, NODE_PATH: path.join(careerOpsPath, 'node_modules') },
    detached: true,
    stdio: 'ignore',
  })
  child.unref() // fully detach — child lives/dies independently of Next.js
  child.on('exit', () => {
    try { fs.unlinkSync(dataFile) } catch {}
    try { fs.unlinkSync(scriptFile) } catch {}
  })

  return NextResponse.json({ success: true, message: 'Browser opening now' })
}
