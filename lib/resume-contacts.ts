// Pulls contact details out of resume text with plain regexes, for the
// onboarding prefill. No imports, so the browser and plain Node can load it.

export interface ResumeContacts {
  email?: string
  phone?: string
  linkedin?: string
  github?: string
  website?: string
}

function withScheme(u: string): string {
  return /^https?:\/\//i.test(u) ? u : `https://${u}`
}

function trimUrl(u: string): string {
  return u.replace(/[).,;:'"\]>]+$/, '')
}

export function extractContacts(text: string): ResumeContacts {
  const t = String(text || '').slice(0, 20000)
  const out: ResumeContacts = {}

  const email = t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)
  if (email) out.email = email[0]

  const linkedin = t.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9_%-]+\/?/i)
  if (linkedin) out.linkedin = withScheme(trimUrl(linkedin[0]))

  const github = t.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9-]{1,39}(?![A-Za-z0-9-])/i)
  if (github) out.github = withScheme(trimUrl(github[0]))

  // Phone: 7 to 15 digits with common separators, optional + and country code.
  for (const m of t.matchAll(/(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?\d[\d\s.-]{5,16}\d/g)) {
    const digits = m[0].replace(/\D/g, '')
    if (digits.length < 7 || digits.length > 15) continue
    // Skip year ranges such as 2019-2023.
    if (/^\d{4}\s*[-.]\s*\d{4}$/.test(m[0].trim())) continue
    out.phone = m[0].trim()
    break
  }

  // Website: the first other http(s) URL or bare domain that is not email, LinkedIn or GitHub.
  for (const m of t.matchAll(/(?:https?:\/\/)?(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?:\/[^\s)]*)?/g)) {
    const raw = trimUrl(m[0])
    const idx = m.index ?? 0
    if (idx > 0 && t[idx - 1] === '@') continue
    if (/linkedin\.com|github\.com/i.test(raw)) continue
    if (out.email && out.email.includes(raw)) continue
    if (!/^https?:\/\//i.test(raw) && !/\.(com|io|dev|me|net|org|app|co|site|page|xyz|tech|ai)(\/|$)/i.test(raw)) continue
    out.website = withScheme(raw)
    break
  }
  return out
}

/** "Ada Lovelace King" -> { first: "Ada", last: "Lovelace King" }. */
export function splitFullName(name: string): { first: string; last: string } {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return { first: '', last: '' }
  return { first: parts[0], last: parts.slice(1).join(' ') }
}
