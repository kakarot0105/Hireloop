// Daily Autopilot digest email. Pure: plain Node can load it
// (node --experimental-strip-types). Only `import type` from project files.
// Every value from DigestData is escaped: company, title and reason come from
// public job feeds. Inline styles only, because email clients drop <style>.
import type { DigestData, DigestRow } from './autopilot'

export interface RenderedDigest {
  subject: string
  html: string
  text: string
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Only http(s) links are kept; anything else becomes '#'. */
export function safeHref(url: string): string {
  try {
    const u = new URL(String(url || ''))
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString()
  } catch {
    // fall through
  }
  return '#'
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
const INK = '#1e1e2e'
const MUTED = '#5c5f77'
const RULE = '#dce0e8'

interface Group {
  key: 'applied' | 'needs-you' | 'test-runs' | 'skipped'
  title: string
  empty: string
  accent: string
  rows: DigestRow[]
}

function rowHtml(r: DigestRow): string {
  const score = r.ats_score == null ? '' : `ATS ${escapeHtml(r.ats_score)}`
  const reason = r.reason ? `<div style="color:${MUTED};font-size:13px;margin-top:2px">${escapeHtml(r.reason)}</div>` : ''
  return (
    `<tr data-row="${escapeHtml(r.id)}">` +
    `<td style="padding:10px 0;border-top:1px solid ${RULE};vertical-align:top">` +
    `<a href="${escapeHtml(safeHref(r.url))}" style="color:${INK};font-weight:600;text-decoration:underline">${escapeHtml(r.title)}</a>` +
    `<div style="color:${MUTED};font-size:14px">${escapeHtml(r.company)}</div>` +
    reason +
    `</td>` +
    `<td style="padding:10px 0 10px 12px;border-top:1px solid ${RULE};vertical-align:top;text-align:right;white-space:nowrap;color:${MUTED};font-size:13px">${score}</td>` +
    `</tr>`
  )
}

function groupHtml(g: Group): string {
  const body = g.rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${g.rows.map(rowHtml).join('')}</table>`
    : `<p style="margin:0;color:${MUTED};font-size:14px">${escapeHtml(g.empty)}</p>`
  return (
    `<div data-group="${g.key}" style="margin:0 0 28px">` +
    `<h2 style="margin:0 0 8px;font-size:17px;color:${INK};border-left:4px solid ${g.accent};padding-left:8px">` +
    `${escapeHtml(g.title)} <span data-count="${g.key}" style="color:${MUTED};font-weight:400">(${g.rows.length})</span></h2>` +
    body +
    `</div>`
  )
}

function rowText(r: DigestRow): string {
  const bits = [`- ${r.company}: ${r.title}`]
  if (r.ats_score != null) bits.push(`(ATS ${r.ats_score})`)
  let line = bits.join(' ')
  if (r.reason) line += `\n  ${r.reason}`
  line += `\n  ${safeHref(r.url)}`
  return line
}

export function renderDigest(data: DigestData): RenderedDigest {
  const applied = Array.isArray(data.applied) ? data.applied : []
  const needsUser = Array.isArray(data.needsUser) ? data.needsUser : []
  const skipped = Array.isArray(data.skipped) ? data.skipped : []
  const testRuns = Array.isArray(data.testRuns) ? data.testRuns : []
  const appUrl = String(data.appUrl || '').replace(/\/+$/, '')
  const dashboard = safeHref(`${appUrl}/autopilot`)
  const day = String(data.day || '')

  const parts = [
    `${applied.length} applied`,
    plural(needsUser.length, 'needs you', 'need you'),
    `${skipped.length} skipped`,
  ]
  if (testRuns.length) parts.splice(2, 0, plural(testRuns.length, 'test run', 'test runs'))
  const subject = `Hireloop ${day}${data.dryRun ? ' (dry run)' : ''}: ${parts.join(', ')}`.replace(/[\r\n]+/g, ' ')

  const groups: Group[] = [
    { key: 'applied', title: 'Applied', empty: 'Nothing was sent today.', accent: '#40a02b', rows: applied },
    { key: 'needs-you', title: 'Needs you', empty: 'Nothing is waiting on you.', accent: '#df8e1d', rows: needsUser },
    ...(testRuns.length
      ? [{ key: 'test-runs' as const, title: 'Test runs (filled, not submitted)', empty: '', accent: '#7287fd', rows: testRuns }]
      : []),
    { key: 'skipped', title: 'Skipped', empty: 'Nothing was skipped.', accent: '#8c8fa1', rows: skipped },
  ]

  const dryNote = data.dryRun
    ? `<p data-dry-run="1" style="margin:0 0 20px;padding:10px 12px;background:#fdf3d8;border:1px solid #f0d48a;border-radius:6px;font-size:14px;color:${INK}">` +
      'Dry run: forms were filled to check them, but nothing was submitted to any employer.</p>'
    : ''

  const greeting = data.name ? `Hi ${escapeHtml(data.name)},` : 'Hi,'
  const html =
    `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#eff1f5">` +
    `<div style="max-width:600px;margin:0 auto;padding:24px 20px;background:#ffffff;${FONT};color:${INK};line-height:1.5">` +
    `<p style="margin:0 0 4px;font-size:14px;color:${MUTED}">Hireloop daily summary, ${escapeHtml(day)}</p>` +
    `<p style="margin:0 0 20px;font-size:16px">${greeting} here is what Hireloop did today.</p>` +
    dryNote +
    groups.map(groupHtml).join('') +
    `<p style="margin:0 0 20px;font-size:14px;color:${MUTED}">Still queued: ${escapeHtml(data.queuedCount)}. ` +
    `Room left today: ${escapeHtml(data.capacityLeft)}.</p>` +
    `<p style="margin:0"><a href="${escapeHtml(dashboard)}" style="display:inline-block;padding:10px 16px;background:#8839ef;color:#ffffff;border-radius:6px;text-decoration:none;font-weight:600">Open Hireloop</a></p>` +
    `</div></body></html>`

  const textGroups = groups
    .map((g) => `${g.title} (${g.rows.length})\n${g.rows.length ? g.rows.map(rowText).join('\n') : g.empty}`)
    .join('\n\n')
  const text = [
    `Hireloop daily summary, ${day}`,
    data.dryRun ? 'Dry run: forms were filled to check them, but nothing was submitted to any employer.' : '',
    textGroups,
    `Still queued: ${data.queuedCount}. Room left today: ${data.capacityLeft}.`,
    `Open Hireloop: ${dashboard}`,
  ]
    .filter(Boolean)
    .join('\n\n')

  return { subject, html, text }
}
