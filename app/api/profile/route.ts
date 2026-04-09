import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.DATABASE_URL })

export async function GET(req: NextRequest) {
  const userId = req.headers.get('x-user-id') || 'anonymous'
  const { rows } = await pool.query('SELECT resume_text FROM profiles WHERE user_id = $1', [userId])
  return NextResponse.json({ resume: rows[0]?.resume_text || '' })
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || ''

  if (contentType.includes('multipart/form-data')) {
    // File upload
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const userId = formData.get('userId') as string | null

    if (!file || !userId) {
      return NextResponse.json({ error: 'Missing file or userId' }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const filename = file.name.toLowerCase()
    let text = ''

    if (filename.endsWith('.txt') || filename.endsWith('.md')) {
      text = buffer.toString('utf8')
    } else if (filename.endsWith('.pdf')) {
      // @ts-ignore
      const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default
      const data = await pdfParse(buffer)
      text = data.text
    } else if (filename.endsWith('.docx')) {
      const mammoth = await import('mammoth')
      const result = await mammoth.extractRawText({ buffer })
      text = result.value
    } else {
      return NextResponse.json({ error: 'Unsupported file type. Use PDF, DOCX, or TXT.' }, { status: 400 })
    }

    text = text.trim()
    if (!text) {
      return NextResponse.json({ error: 'Could not extract text from file' }, { status: 400 })
    }

    await pool.query(
      'INSERT INTO profiles (user_id, resume_text) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET resume_text = $2, updated_at = NOW()',
      [userId, text]
    )

    return NextResponse.json({ success: true, length: text.length })
  }

  // JSON body (paste)
  const { resumeText, userId } = await req.json()
  await pool.query(
    'INSERT INTO profiles (user_id, resume_text) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET resume_text = $2, updated_at = NOW()',
    [userId, resumeText]
  )
  return NextResponse.json({ success: true })
}
