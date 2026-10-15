import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { generateText } from '@/lib/ai'
import { getCareerOpsPath } from '@/lib/career-ops'
import { getUserApiKey } from '@/lib/user-settings'
import fs from 'fs'
import path from 'path'

function readCareerOpsCv(): string | null {
  try {
    const cvPath = path.join(getCareerOpsPath(), 'cv.md')
    return fs.existsSync(cvPath) ? fs.readFileSync(cvPath, 'utf-8') : null
  } catch { return null }
}

async function scrapeApplicationPage(jobUrl: string, firecrawlKey: string | null): Promise<string> {
  if (firecrawlKey && firecrawlKey !== 'fc_xxxx') {
    const firecrawlModule = await import('@mendable/firecrawl-js')
    const FirecrawlAppClass = (firecrawlModule as any).default || (firecrawlModule as any).FirecrawlApp
    const app = new FirecrawlAppClass({ apiKey: firecrawlKey })
    const result = await (app as any).scrapeUrl(jobUrl, { formats: ['markdown'] })
    return result?.markdown || result?.content || ''
  }

  const res = await fetch(jobUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(15000),
  })
  const html = await res.text()
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 8000)
}

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { jobUrl, jobTitle, company, jobDescription, tailoredResume, profile } = await req.json()
  if (!jobUrl) return NextResponse.json({ error: 'jobUrl is required' }, { status: 400 })

  // Prefer user's Firecrawl key, then server env, then plain fetch
  let pageContent = ''
  try {
    const userFirecrawlKey = await getUserApiKey(session.user.id, 'firecrawl')
    const firecrawlKey = userFirecrawlKey || process.env.FIRECRAWL_API_KEY || null
    pageContent = await scrapeApplicationPage(jobUrl, firecrawlKey)
  } catch (e: any) {
    pageContent = jobDescription || ''
  }

  // Use career-ops cv.md if available, otherwise fall back to profile resume
  const cvContent = readCareerOpsCv() || tailoredResume || profile?.resume_text || ''

  const prompt = `You are an expert job application assistant. A candidate is applying for a job and needs help filling out the application form.

## Job Details
**Title:** ${jobTitle || 'Unknown'}
**Company:** ${company || 'Unknown'}
**URL:** ${jobUrl}

## Candidate's Tailored Resume
${tailoredResume || cvContent || 'Not available'}

## Candidate Profile
- Target Role: ${profile?.target_role || jobTitle || 'Not specified'}
- Experience Level: ${profile?.experience_level || 'Not specified'}
- Desired Salary: ${profile?.desired_salary || 'Not specified'}
- Location: ${profile?.preferred_locations || 'Open to remote'}
- Skills: ${profile?.skills || 'See resume'}

## Application Page Content
${pageContent.slice(0, 6000)}

## Your Task
1. Identify ALL form fields and questions visible in the application page
2. For each field/question, generate a compelling, specific answer using the candidate's resume and profile
3. Be specific — reference actual experience from the resume
4. For salary questions, use the desired salary from profile
5. For "why this company/role" questions, reference specific things from the job description
6. Keep answers concise but impactful

Return a JSON object with this exact structure:
{
  "fields": [
    {
      "label": "exact question or field label",
      "type": "text|textarea|select|checkbox|file|salary",
      "answer": "the complete answer ready to paste",
      "notes": "any caveat or thing the user should verify"
    }
  ],
  "coverLetter": "a complete cover letter for this role (3-4 paragraphs)",
  "summary": "one sentence summary of fit for this role"
}

Return ONLY the JSON, no markdown code blocks.`

  try {
    const raw = await generateText(session.user.id, prompt)
    // Strip markdown code fences if present
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim()
    const parsed = JSON.parse(cleaned)
    return NextResponse.json(parsed)
  } catch (err: any) {
    if (err?.name === 'MissingAIKeyError') {
      return NextResponse.json({
        error: 'AI API key not configured',
        message: err.message,
        requiresApiKey: true,
      }, { status: 400 })
    }
    const msg = String(err?.message || err || '')
    if (/api key|unauthorized|invalid.*key|401|403|authentication/i.test(msg)) {
      return NextResponse.json({
        error: 'AI provider rejected the API key',
        message: 'Update your AI API key in Settings and try again.',
        requiresApiKey: true,
        details: msg.slice(0, 200),
      }, { status: 401 })
    }
    return NextResponse.json({ error: 'Failed to analyze form', details: err.message }, { status: 500 })
  }
}
