import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { ensureCareerOpsLayout, getCareerOpsPath } from '@/lib/career-ops'
import fs from 'fs'
import path from 'path'

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { url, company, title } = await req.json()
  if (!url) return NextResponse.json({ error: 'URL is required' }, { status: 400 })

  const careerOpsPath = getCareerOpsPath()
  ensureCareerOpsLayout(careerOpsPath)
  const pipelinePath = path.join(careerOpsPath, 'data', 'pipeline.md')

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
