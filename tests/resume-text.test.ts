import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { extractResumeText, looksBinary } from '../lib/resume-text.ts'

const fixture = (name: string) => fs.readFileSync(path.join(import.meta.dirname, 'fixtures', name))

test('reads a real PDF with pdf-parse v2 and drops its page markers', async () => {
  const r = await extractResumeText('Resume.PDF', fixture('resume/sample.pdf'))
  assert.ok('text' in r, JSON.stringify(r))
  assert.match(r.text, /Priya Raman/)
  assert.match(r.text, /Northwind Labs/)
  assert.doesNotMatch(r.text, /-- \d+ of \d+ --/)
})

test('reads text and markdown files', async () => {
  const r = await extractResumeText('cv.md', Buffer.from('# Priya Raman\n\nGo, Python\n\n\n\n\nPostgreSQL\n'))
  assert.deepEqual(r, { text: '# Priya Raman\n\nGo, Python\n\nPostgreSQL' })
})

test('refuses files that are not what their name says, with a message', async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
  const asPdf = await extractResumeText('resume.pdf', png)
  assert.ok('error' in asPdf && /isn't a PDF/.test(asPdf.error))
  const asTxt = await extractResumeText('resume.txt', png)
  assert.ok('error' in asTxt && /doesn't look like text/.test(asTxt.error))
  const broken = await extractResumeText('resume.pdf', Buffer.from('%PDF-1.7\nthis is not really a pdf'))
  assert.ok('error' in broken && /couldn't read/.test(broken.error))
  const docx = await extractResumeText('resume.docx', Buffer.from('not a zip'))
  assert.ok('error' in docx && /couldn't read/.test(docx.error))
  const png2 = await extractResumeText('photo.png', png)
  assert.ok('error' in png2 && /Unsupported file type/.test(png2.error))
})

test('an empty or whitespace-only file asks for another file', async () => {
  for (const body of ['', '   \n\t ']) {
    const r = await extractResumeText('resume.txt', Buffer.from(body))
    assert.ok('error' in r && /any text/.test(r.error))
  }
})

test('looksBinary: NUL bytes or mostly invalid UTF-8 are binary; Telugu and emoji are text', () => {
  assert.equal(looksBinary(Buffer.from('abc\u0000def')), true)
  assert.equal(looksBinary(Buffer.from([0xff, 0xfe, 0xfd, 0xfc, 0xfb, 0x41])), true)
  assert.equal(looksBinary(Buffer.from('ప్రియ రామన్ 🚀 软件工程师')), false)
})
