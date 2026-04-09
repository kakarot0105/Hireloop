import { NextRequest, NextResponse } from 'next/server'
import Groq from 'groq-sdk'

export async function POST(req: NextRequest) {
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
  const { jobDescription, userResume } = await req.json()

  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    messages: [
      {
        role: 'system',
        content: `You are an expert resume writer. Rewrite the candidate's resume tailored for this specific job.
- Mirror keywords from the job description for ATS optimization
- Strengthen bullet points with quantified achievements where possible
- Keep all information truthful
- Format as clean markdown with sections: Summary, Experience, Skills, Education`
      },
      {
        role: 'user',
        content: `JOB DESCRIPTION:\n${jobDescription}\n\nORIGINAL RESUME:\n${userResume}`
      }
    ],
    max_tokens: 4096,
    temperature: 0.4
  })

  return NextResponse.json({ cv: completion.choices[0].message.content })
}
