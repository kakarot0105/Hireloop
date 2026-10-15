import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { headers } from 'next/headers'
import { getPool } from '@/lib/db'

export async function GET(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT resume_text, target_role, preferred_locations, experience_level, desired_salary, skills FROM profiles WHERE user_id = $1',
    [userId]
  );
  const profile = rows[0] || {};
  return NextResponse.json({
    resume: profile.resume_text || '',
    target_role: profile.target_role || '',
    preferred_locations: profile.preferred_locations || '',
    experience_level: profile.experience_level || 'entry',
    desired_salary: profile.desired_salary || '',
    skills: profile.skills || '',
  });
}

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  const contentType = req.headers.get('content-type') || ''
  const pool = getPool();

  if (contentType.includes('multipart/form-data')) {
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const formData = await req.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json({ error: 'Missing file' }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const filename = file.name.toLowerCase()
    let text = ''

    if (filename.endsWith('.txt') || filename.endsWith('.md')) {
      text = buffer.toString('utf8')
    } else if (filename.endsWith('.pdf')) {
      // @ts-ignore
      const pdfParse = (await import('pdf-parse')).default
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
      [session.user.id, text]
    )

    return NextResponse.json({ success: true, length: text.length })
  }

  // JSON body (paste + preferences)
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json()
  // Accept camelCase (UI) and snake_case aliases
  const resumeText = body.resumeText ?? body.resume_text ?? body.resume ?? ''
  const targetRole = body.targetRole ?? body.target_role ?? ''
  const preferredLocations = body.preferredLocations ?? body.preferred_locations ?? ''
  const experienceLevel = body.experienceLevel ?? body.experience_level ?? 'entry'
  const desiredSalary = body.desiredSalary ?? body.desired_salary ?? ''
  const skills = body.skills ?? ''

  await pool.query(
    `INSERT INTO profiles (user_id, resume_text, target_role, preferred_locations, experience_level, desired_salary, skills)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id) DO UPDATE SET
       resume_text = $2,
       target_role = $3,
       preferred_locations = $4,
       experience_level = $5,
       desired_salary = $6,
       skills = $7,
       updated_at = NOW()`,
    [
      session.user.id,
      resumeText,
      targetRole,
      preferredLocations,
      experienceLevel,
      desiredSalary,
      skills,
    ]
  )
  return NextResponse.json({ success: true })
}
