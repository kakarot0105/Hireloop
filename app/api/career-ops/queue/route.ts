import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import fs from 'fs'
import path from 'path'

function getCareerOpsPath() {
  return process.env.CAREER_OPS_PATH || path.join(process.cwd(), '..', '..', 'career-ops')
}

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { url, company, title } = await req.json()
  if (!url) return NextResponse.json({ error: 'URL is required' }, { status: 400 })

  const careerOpsPath = getCareerOpsPath()
  const pipelinePath = path.join(careerOpsPath, 'data', 'pipeline.md')

  if (!fs.existsSync(pipelinePath)) {
    return NextResponse.json({ error: `career-ops pipeline.md not found at ${pipelinePath}` }, { status: 404 })
  }

  const line = `- [ ] ${url} | ${company || 'Unknown'} | ${title || 'Unknown'}`

  let content = fs.readFileSync(pipelinePath, 'utf-8')

  // Check for duplicates
  if (content.includes(url)) {
    return NextResponse.json({ success: true, duplicate: true, message: 'Already in pipeline' })
  }

  // Insert after "## Pending" section header
  if (content.includes('## Pending')) {
    content = content.replace('## Pending\n', `## Pending\n${line}\n`)
  } else {
    content += `\n${line}\n`
  }

  fs.writeFileSync(pipelinePath, content, 'utf-8')

  return NextResponse.json({ success: true, message: 'Job added to career-ops pipeline' })
}
