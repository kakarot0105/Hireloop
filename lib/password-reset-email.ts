// Password reset email, sent with Resend like the daily digest
// (lib/autopilot-server.ts). Never throws: the caller must answer the same
// way whether or not the address has an account.
import { Resend } from 'resend'

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

export function renderResetEmail(url: string): { subject: string; html: string; text: string } {
  const subject = 'Reset your Hireloop password'
  const text = [
    'Someone asked to reset the password for your Hireloop account.',
    '',
    `Open this link to choose a new password: ${url}`,
    '',
    'The link works for one hour. If you did not ask for this, ignore this email; your password stays the same.',
  ].join('\n')
  const safe = escapeHtml(url)
  const html = `<p>Someone asked to reset the password for your Hireloop account.</p>
<p><a href="${safe}">Choose a new password</a></p>
<p>Or copy this link into your browser:<br>${safe}</p>
<p>The link works for one hour. If you did not ask for this, ignore this email; your password stays the same.</p>`
  return { subject, html, text }
}

/** True when the email was handed to Resend. */
export async function sendPasswordResetEmail(to: string, url: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY
  const from = process.env.HIRELOOP_EMAIL_FROM
  if (!key || key === 're_placeholder' || !from) {
    console.warn('auth: RESEND_API_KEY or HIRELOOP_EMAIL_FROM is not set; password reset email not sent')
    return false
  }
  try {
    const { subject, html, text } = renderResetEmail(url)
    const { error } = await new Resend(key).emails.send({ from, to, subject, html, text })
    if (error) {
      console.error('auth: password reset email failed:', error.message)
      return false
    }
    return true
  } catch (err) {
    console.error('auth: password reset email failed:', err instanceof Error ? err.message : err)
    return false
  }
}
