import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { ensureCareerOpsLayout, getCareerOpsPath } from '@/lib/career-ops'
import { renderResumePdf, ResumePdfError } from '@/lib/resume-pdf'
import fs from 'fs'
import path from 'path'

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { resumeText, company, role } = await req.json()
  if (!resumeText) return NextResponse.json({ error: 'resumeText is required' }, { status: 400 })

  const careerOpsPath = getCareerOpsPath()
  ensureCareerOpsLayout(careerOpsPath)

  const slug = `${company || 'job'}-${role || 'resume'}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
  const date = new Date().toISOString().slice(0, 10)
  const pdfPath = path.join(careerOpsPath, 'output', `cv-${slug}-${date}.pdf`)

  try {
    await renderResumePdf({
      careerOpsPath,
      resumeText,
      name: session.user.name || 'Candidate',
      outputPath: pdfPath,
    })

    // Return PDF as download
    const pdfBuffer = fs.readFileSync(pdfPath)
    return new Response(pdfBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="cv-${slug}-${date}.pdf"`,
      }
    })
  } catch (err) {
    if (err instanceof ResumePdfError && err.code !== 'render_failed') {
      return NextResponse.json({ error: err.message, hint: err.hint }, { status: 404 })
    }
    const details = err instanceof ResumePdfError ? err.hint : err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: 'PDF generation failed', details }, { status: 500 })
  }
}
