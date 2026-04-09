import { NextRequest, NextResponse } from 'next/server'
import { getPool } from '@/lib/db'
import { generateText } from '@/lib/ai'

export async function POST(
  req: NextRequest,
  { params }: { params: { jobId: string } }
) {
  const pool = getPool()
  const { jobId } = params

  // Get job details
  const { rows: jobRows } = await pool.query(
    'SELECT * FROM scraped_jobs WHERE id = $1',
    [jobId]
  )
  if (!jobRows[0]) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }
  const job = jobRows[0]

  // Get user's resume
  const { rows: profileRows } = await pool.query(
    'SELECT resume_text FROM profiles WHERE user_id = $1',
    [job.user_id]
  )
  const resumeText = profileRows[0]?.resume_text
  if (!resumeText) {
    // No resume — mark pending and skip
    return NextResponse.json({ skipped: 'no resume' })
  }

  // Check if tailored_application already exists
  const { rows: existing } = await pool.query(
    'SELECT id FROM tailored_applications WHERE job_id = $1',
    [jobId]
  )
  if (existing[0]) {
    return NextResponse.json({ skipped: 'already exists' })
  }

  try {
    const jobDesc = [
      job.title,
      job.company,
      job.location,
      job.description,
    ]
      .filter(Boolean)
      .join('\n')

    const prompt = `You are a professional resume writer. Given the job description and the candidate's resume, create:
1. A tailored resume (in markdown) optimized for this specific role
2. A compelling cover letter

Job Description:
${jobDesc}

Candidate's Resume:
${resumeText}

Respond with exactly this format:
---RESUME---
[tailored resume in markdown]
---COVER_LETTER---
[cover letter]`

    const response = await generateText(job.user_id, prompt)

    const resumeMatch = response.match(/---RESUME---([\s\S]*?)---COVER_LETTER---/)
    const coverMatch = response.match(/---COVER_LETTER---([\s\S]*)$/)

    const tailoredResume = resumeMatch ? resumeMatch[1].trim() : response
    const coverLetter = coverMatch ? coverMatch[1].trim() : ''

    // Score the match
    const scorePrompt = `Rate this candidate's resume fit for the job on a scale A-F (A=excellent, F=very poor match). Respond with only a single letter grade.

Job: ${jobDesc.slice(0, 500)}
Resume: ${resumeText.slice(0, 500)}`

    const score = (await generateText(job.user_id, scorePrompt)).trim().charAt(0).toUpperCase()
    const validScore = ['A', 'B', 'C', 'D', 'F'].includes(score) ? score : 'C'

    // Save tailored application
    await pool.query(
      `INSERT INTO tailored_applications (user_id, job_id, tailored_resume, cover_letter, status)
       VALUES ($1,$2,$3,$4,'ready')`,
      [job.user_id, jobId, tailoredResume, coverLetter]
    )

    // Update job score
    await pool.query(
      'UPDATE scraped_jobs SET score = $1 WHERE id = $2',
      [validScore, jobId]
    )

    return NextResponse.json({ success: true, score: validScore })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
