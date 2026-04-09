import { NextRequest, NextResponse } from 'next/server'
import FirecrawlApp from '@mendable/firecrawl-js'
import Groq from 'groq-sdk'

export async function POST(req: NextRequest) {
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
  const { jobUrl, jobDescription, userResume } = await req.json()

  let jobText = jobDescription || ''

  // Scrape job URL if provided
  if (jobUrl && !jobDescription) {
    const firecrawl = new FirecrawlApp({ apiKey: process.env.FIRECRAWL_API_KEY! })
    const result = await firecrawl.scrape(jobUrl, { formats: ['markdown'] })
    jobText = result.markdown || ''
  }

  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    messages: [
      {
        role: 'system',
        content: `You are a career advisor. Analyze this job description against the candidate's resume.
Return ONLY valid JSON with this structure:
{"score":"A","summary":"one line summary","pros":["pro1","pro2","pro3"],"cons":["con1","con2","con3"],"salary":"estimated range","recommendation":"one line action"}`
      },
      {
        role: 'user',
        content: `JOB DESCRIPTION:\n${jobText}\n\nCANDIDATE RESUME:\n${userResume || 'No resume provided'}`
      }
    ],
    max_tokens: 1024,
    temperature: 0.3
  })

  const content = completion.choices[0].message.content || '{}'
  const jsonMatch = content.match(/\{[\s\S]*\}/)
  const evaluation = jsonMatch ? JSON.parse(jsonMatch[0]) : { score: 'C', summary: 'Unable to evaluate', pros: [], cons: [], salary: 'Unknown', recommendation: 'Review manually' }

  return NextResponse.json(evaluation)
}
