// Resume markdown -> HTML -> PDF, shared by the career-ops panel route and
// Autopilot. Only Node built-ins are imported so the tests can load this file
// directly; the caller passes the career-ops folder in.
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

export type ResumePdfErrorCode = 'template_missing' | 'script_missing' | 'render_failed'

export class ResumePdfError extends Error {
  code: ResumePdfErrorCode
  hint: string

  constructor(code: ResumePdfErrorCode, message: string, hint = '') {
    super(message)
    this.name = 'ResumePdfError'
    this.code = code
    this.hint = hint
  }
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Resume text comes from the user or from an AI model, so it is always
// escaped before it reaches the browser that prints the PDF. The only inline
// markup kept is **bold**.
function inline(text: string): string {
  return escapeHtml(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
}

// Render resume markdown into the career-ops HTML template. Understands
// "# ", "## ", "### ", "- " bullets, **bold** and plain paragraphs.
export function renderResumeToHtml(resumeText: string, name: string, template: string): string {
  const lines = resumeText.split('\n')
  let html = ''
  let inList = false
  const closeList = () => {
    if (inList) {
      html += '</ul>'
      inList = false
    }
  }

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      closeList()
      html += '<br>'
      continue
    }
    if (trimmed.startsWith('# ')) {
      closeList()
      html += `<h1>${inline(trimmed.slice(2))}</h1>`
    } else if (trimmed.startsWith('## ')) {
      closeList()
      html += `<h2 class="section-title">${inline(trimmed.slice(3))}</h2>`
    } else if (trimmed.startsWith('### ')) {
      closeList()
      html += `<h3>${inline(trimmed.slice(4))}</h3>`
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      if (!inList) {
        html += '<ul>'
        inList = true
      }
      html += `<li>${inline(trimmed.slice(2))}</li>`
    } else {
      closeList()
      html += `<p>${inline(trimmed)}</p>`
    }
  }
  closeList()

  // Function replacers keep "$" sequences in the resume from being read as
  // replacement patterns.
  const safeName = escapeHtml(name)
  return template
    .replace('{{NAME}}', () => safeName)
    .replace('{{LANG}}', 'en')
    .replace(/\{\{[A-Z_]+\}\}/g, '') // clear unused placeholders
    .replace('<body>', () => `<body><div class="resume">${html}</div>`)
}

export interface RenderResumePdfInput {
  careerOpsPath: string
  resumeText: string
  name: string
  // Absolute path of the PDF to write. Its folder is created if needed.
  outputPath: string
  format?: 'letter' | 'a4'
  timeoutMs?: number
}

// Writes the PDF with the vendored career-ops Playwright script and returns
// its path. Throws ResumePdfError.
export async function renderResumePdf(input: RenderResumePdfInput): Promise<string> {
  const { careerOpsPath, resumeText, name, outputPath } = input
  const templatePath = path.join(careerOpsPath, 'templates', 'cv-template.html')
  const generateScript = path.join(careerOpsPath, 'generate-pdf.mjs')

  if (!fs.existsSync(templatePath)) {
    throw new ResumePdfError(
      'template_missing',
      'career-ops template not found',
      `Expected ${templatePath}. Set CAREER_OPS_PATH or use the vendored ./career-ops package.`
    )
  }
  if (!fs.existsSync(generateScript)) {
    throw new ResumePdfError(
      'script_missing',
      'career-ops generate-pdf.mjs not found',
      `Expected ${generateScript}`
    )
  }

  const template = fs.readFileSync(templatePath, 'utf-8')
  const renderedHtml = renderResumeToHtml(resumeText, name, template)

  const pdfPath = path.resolve(outputPath)
  fs.mkdirSync(path.dirname(pdfPath), { recursive: true })
  const htmlPath = pdfPath.replace(/\.pdf$/i, '') + '.html'
  fs.writeFileSync(htmlPath, renderedHtml, 'utf-8')

  try {
    await execFileAsync(
      process.execPath,
      [generateScript, htmlPath, pdfPath, `--format=${input.format || 'letter'}`],
      { cwd: careerOpsPath, timeout: input.timeoutMs ?? 30000 }
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    throw new ResumePdfError('render_failed', 'PDF generation failed', message)
  } finally {
    if (fs.existsSync(htmlPath)) fs.unlinkSync(htmlPath)
  }

  if (!fs.existsSync(pdfPath)) {
    throw new ResumePdfError('render_failed', 'PDF generation failed', 'No PDF was written')
  }
  return pdfPath
}
