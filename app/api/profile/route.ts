import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { headers } from 'next/headers'
import { getPool } from '@/lib/db'
import { MAX_RESUME_CHARS, MAX_UPLOAD_BYTES, extractResumeText } from '@/lib/resume-text'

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
    const formData = await req.formData().catch(() => null)
    if (!formData) {
      return NextResponse.json({ error: 'Invalid upload' }, { status: 400 })
    }
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json({ error: 'Missing file' }, { status: 400 })
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: 'That file is too big. Upload a resume under 5 MB.' }, { status: 400 })
    }
    const buffer = Buffer.from(await file.arrayBuffer())
    const read = await extractResumeText(file.name, buffer)
    if ('error' in read) {
      return NextResponse.json({ error: read.error }, { status: 400 })
    }
    const text = read.text
    if (text.length > MAX_RESUME_CHARS) {
      return NextResponse.json(
        { error: `That resume is very long (${text.length.toLocaleString('en-US')} characters). Upload one under ${MAX_RESUME_CHARS.toLocaleString('en-US')} characters.` },
        { status: 400 },
      )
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

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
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
