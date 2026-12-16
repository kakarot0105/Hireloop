// Reads the text of an uploaded resume (PDF, DOCX, TXT or MD) for /api/profile.

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
export const MAX_RESUME_CHARS = 30000

/** Text of an uploaded resume, or a message for the user. Never throws. */
export async function extractResumeText(name: string, buffer: Buffer): Promise<{ text: string } | { error: string }> {
  const filename = name.toLowerCase()
  let text = ''
  try {
    if (filename.endsWith('.txt') || filename.endsWith('.md')) {
      if (looksBinary(buffer)) return { error: "That file doesn't look like text. Upload a PDF, DOCX, TXT or MD file." }
      text = buffer.toString('utf8')
    } else if (filename.endsWith('.pdf')) {
      if (buffer.subarray(0, 1024).indexOf('%PDF-') === -1) {
        return { error: "That file isn't a PDF. Export your resume as a PDF again, or upload a DOCX or TXT file." }
      }
      // pdf-parse v2: a class with getText(); the v1 default-function API is gone.
      const { PDFParse } = await import('pdf-parse')
      const parser = new PDFParse({ data: new Uint8Array(buffer) })
      try {
        text = (await parser.getText()).text
      } finally {
        await parser.destroy().catch(() => {})
      }
      // v2 marks page breaks with lines like "-- 1 of 2 --".
      text = text.replace(/^-- \d+ of \d+ --$/gm, '')
    } else if (filename.endsWith('.docx')) {
      const mammoth = await import('mammoth')
      text = (await mammoth.extractRawText({ buffer })).value
    } else {
      return { error: 'Unsupported file type. Use PDF, DOCX, TXT or MD.' }
    }
  } catch (e) {
    console.warn('profile upload: could not read', filename.split('.').pop(), 'file:', e instanceof Error ? e.message : e)
    return { error: "We couldn't read that file. If it's a scanned or protected PDF, upload a DOCX or TXT version instead." }
  }
  // Postgres text cannot hold NUL characters.
  text = text.replace(/\u0000/g, '').replace(/\n{3,}/g, '\n\n').trim()
  if (!text) return { error: "We couldn't find any text in that file. If it's a scanned PDF, upload a DOCX or TXT version instead." }
  return { text }
}

/** True for files with NUL bytes or mostly non-text bytes (an image renamed .txt). */
export function looksBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 8192)
  if (sample.indexOf(0) !== -1) return true
  const text = sample.toString('utf8')
  const bad = (text.match(/\uFFFD/g) || []).length
  return text.length > 0 && bad / text.length > 0.1
}
