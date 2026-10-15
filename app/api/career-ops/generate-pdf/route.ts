import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { ensureCareerOpsLayout, getCareerOpsPath } from '@/lib/career-ops'
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

// Render resume markdown into career-ops HTML template
function renderResumeToHtml(resumeText: string, name: string, template: string): string {
  // Parse markdown resume into HTML sections
  const lines = resumeText.split('\n')
  let html = ''
  let inList = false

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      if (inList) { html += '</ul>'; inList = false }
      html += '<br>'
      continue
    }
    if (trimmed.startsWith('# ')) {
      html += `<h1>${trimmed.slice(2)}</h1>`
    } else if (trimmed.startsWith('## ')) {
      if (inList) { html += '</ul>'; inList = false }
      html += `<h2 class="section-title">${trimmed.slice(3)}</h2>`
    } else if (trimmed.startsWith('### ')) {
      html += `<h3>${trimmed.slice(4)}</h3>`
    } else if (trimmed.startsWith('**') && trimmed.endsWith('**')) {
      html += `<p><strong>${trimmed.slice(2, -2)}</strong></p>`
    } else if (trimmed.startsWith('- ')) {
      if (!inList) { html += '<ul>'; inList = true }
      html += `<li>${trimmed.slice(2)}</li>`
    } else {
      if (inList) { html += '</ul>'; inList = false }
      html += `<p>${trimmed}</p>`
    }
  }
  if (inList) html += '</ul>'

  // Inject into template
  return template
    .replace('{{NAME}}', name)
    .replace('{{LANG}}', 'en')
    .replace(/\{\{[A-Z_]+\}\}/g, '') // clear unused placeholders
    .replace('<body>', `<body><div class="resume">${html}</div>`)
}

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { resumeText, company, role } = await req.json()
  if (!resumeText) return NextResponse.json({ error: 'resumeText is required' }, { status: 400 })

  const careerOpsPath = getCareerOpsPath()
  ensureCareerOpsLayout(careerOpsPath)
  const templatePath = path.join(careerOpsPath, 'templates', 'cv-template.html')
  const generateScript = path.join(careerOpsPath, 'generate-pdf.mjs')
  const outputDir = path.join(careerOpsPath, 'output')

  if (!fs.existsSync(templatePath)) {
    return NextResponse.json({
      error: 'career-ops template not found',
      hint: `Expected ${templatePath}. Set CAREER_OPS_PATH or use the vendored ./career-ops package.`,
    }, { status: 404 })
  }
  if (!fs.existsSync(generateScript)) {
    return NextResponse.json({
      error: 'career-ops generate-pdf.mjs not found',
      hint: `Expected ${generateScript}`,
    }, { status: 404 })
  }

  const template = fs.readFileSync(templatePath, 'utf-8')
  const name = session.user.name || 'Candidate'
  const renderedHtml = renderResumeToHtml(resumeText, name, template)

  // Write temp HTML file
  const slug = `${company || 'job'}-${role || 'resume'}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
  const date = new Date().toISOString().slice(0, 10)
  const htmlPath = path.join(outputDir, `cv-${slug}-${date}.html`)
  const pdfPath = path.join(outputDir, `cv-${slug}-${date}.pdf`)

  fs.writeFileSync(htmlPath, renderedHtml, 'utf-8')

  try {
    // Use career-ops Playwright to generate PDF
    const nodePath = process.execPath
    await execFileAsync(nodePath, [generateScript, htmlPath, pdfPath, '--format=letter'], {
      cwd: careerOpsPath,
      timeout: 30000,
    })

    // Clean up HTML
    fs.unlinkSync(htmlPath)

    // Return PDF as download
    const pdfBuffer = fs.readFileSync(pdfPath)
    return new Response(pdfBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="cv-${slug}-${date}.pdf"`,
      }
    })
  } catch (err: any) {
    fs.existsSync(htmlPath) && fs.unlinkSync(htmlPath)
    return NextResponse.json({ error: 'PDF generation failed', details: err.message }, { status: 500 })
  }
}
