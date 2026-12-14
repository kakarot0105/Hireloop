import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { escapeHtml, renderResumeToHtml, renderResumePdf, ResumePdfError } from '../lib/resume-pdf.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const careerOpsPath = path.join(here, '..', 'career-ops')
const TEMPLATE = '<html lang="{{LANG}}"><head><title>{{NAME}} — Resume</title></head><body>\n</body></html>'

test('renders headings, bullets and paragraphs into the template', () => {
  const html = renderResumeToHtml(
    '# Priya Shah\n\n## Experience\n### Engineer, Acme\n- Built **fast** APIs\n- Cut costs\n\nPlain line',
    'Priya Shah',
    TEMPLATE
  )
  assert.match(html, /<html lang="en">/)
  assert.match(html, /<title>Priya Shah — Resume<\/title>/)
  assert.match(html, /<body><div class="resume"><h1>Priya Shah<\/h1>/)
  assert.match(html, /<h2 class="section-title">Experience<\/h2>/)
  assert.match(html, /<h3>Engineer, Acme<\/h3>/)
  assert.match(html, /<ul><li>Built <strong>fast<\/strong> APIs<\/li><li>Cut costs<\/li><\/ul>/)
  assert.match(html, /<p>Plain line<\/p>/)
  assert.doesNotMatch(html, /\{\{/)
})

test('escapes markup in the resume and in the name', () => {
  const html = renderResumeToHtml(
    '# A <script>alert(1)</script>\n- uses <img src=x onerror=alert(1)> & "quotes"',
    'Eve </title><script>x</script>',
    TEMPLATE
  )
  assert.doesNotMatch(html, /<script>/)
  assert.doesNotMatch(html, /<img/)
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(html, /&amp; &quot;quotes&quot;/)
  assert.equal(escapeHtml(`<a href='x'>&</a>`), '&lt;a href=&#39;x&#39;&gt;&amp;&lt;/a&gt;')
})

test('dollar signs in the resume are kept as written', () => {
  const html = renderResumeToHtml("- Saved $1 million, $& more and $' again", 'Pat', TEMPLATE)
  assert.match(html, /<li>Saved \$1 million, \$&amp; more and \$&#39; again<\/li>/)
})

test('a list is closed before a heading that follows it', () => {
  const html = renderResumeToHtml('- one\n## Next', 'Pat', TEMPLATE)
  assert.match(html, /<ul><li>one<\/li><\/ul><h2 class="section-title">Next<\/h2>/)
})

test('reports a missing template clearly', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hireloop-pdf-'))
  try {
    await assert.rejects(
      renderResumePdf({ careerOpsPath: dir, resumeText: '# X', name: 'X', outputPath: path.join(dir, 'x.pdf') }),
      (err: unknown) => err instanceof ResumePdfError && err.code === 'template_missing'
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

const hasPlaywright = fs.existsSync(path.join(careerOpsPath, 'node_modules', 'playwright'))

test('writes a real PDF with the vendored Playwright', { skip: !hasPlaywright && 'career-ops Playwright is not installed' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hireloop-pdf-'))
  try {
    const out = path.join(dir, 'nested', 'resume.pdf')
    const written = await renderResumePdf({
      careerOpsPath,
      resumeText: '# Priya Shah\n\n## Summary\nBackend engineer.\n\n## Experience\n- Built APIs',
      name: 'Priya Shah',
      outputPath: out,
    })
    assert.equal(written, out)
    const bytes = fs.readFileSync(out)
    assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-')
    assert.ok(bytes.length > 1000)
    assert.ok(!fs.existsSync(out.replace(/\.pdf$/, '.html')), 'temporary HTML file should be removed')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
