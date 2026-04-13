import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import fs from 'fs'
import path from 'path'

function getCareerOpsPath() {
  return process.env.CAREER_OPS_PATH || path.join(process.cwd(), '..', '..', 'career-ops')
}

export async function GET(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const careerOpsPath = getCareerOpsPath()
  const reportsDir = path.join(careerOpsPath, 'reports')
  const outputDir = path.join(careerOpsPath, 'output')

  if (!fs.existsSync(reportsDir)) {
    return NextResponse.json({ reports: [], pdfs: [], trackerRows: [] })
  }

  // List all reports
  const reports = fs.readdirSync(reportsDir)
    .filter(f => f.endsWith('.md'))
    .map(f => {
      const stat = fs.statSync(path.join(reportsDir, f))
      // Parse filename: {###}-{company-slug}-{YYYY-MM-DD}.md
      const match = f.match(/^(\d+)-(.+)-(\d{4}-\d{2}-\d{2})\.md$/)
      return {
        filename: f,
        num: match?.[1] || '',
        slug: match?.[2] || '',
        date: match?.[3] || '',
        mtime: stat.mtimeMs,
      }
    })
    .sort((a, b) => b.mtime - a.mtime)

  // List all PDFs
  const pdfs = fs.existsSync(outputDir)
    ? fs.readdirSync(outputDir)
        .filter(f => f.endsWith('.pdf'))
        .map(f => {
          const stat = fs.statSync(path.join(outputDir, f))
          return { filename: f, mtime: stat.mtimeMs }
        })
        .sort((a, b) => b.mtime - a.mtime)
    : []

  // Read tracker rows from applications.md
  const trackerPath = path.join(careerOpsPath, 'data', 'applications.md')
  let trackerRows: object[] = []
  if (fs.existsSync(trackerPath)) {
    const content = fs.readFileSync(trackerPath, 'utf-8')
    const rows = content.split('\n').filter(l => l.startsWith('|') && !l.includes('---') && !l.includes('# ') && !l.includes('Company'))
    trackerRows = rows.map(row => {
      const cols = row.split('|').map(c => c.trim()).filter(Boolean)
      return {
        num: cols[0],
        date: cols[1],
        company: cols[2],
        role: cols[3],
        score: cols[4],
        status: cols[5],
        pdf: cols[6],
        report: cols[7],
        notes: cols[8],
      }
    })
  }

  return NextResponse.json({ reports, pdfs, trackerRows })
}

// Read a specific report's content
export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { filename } = await req.json()
  if (!filename || filename.includes('..')) {
    return NextResponse.json({ error: 'Invalid filename' }, { status: 400 })
  }

  const careerOpsPath = getCareerOpsPath()
  const filePath = path.join(careerOpsPath, 'reports', filename)

  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: 'Report not found' }, { status: 404 })
  }

  const content = fs.readFileSync(filePath, 'utf-8')
  return NextResponse.json({ content })
}
