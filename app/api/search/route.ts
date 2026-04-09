import { NextRequest, NextResponse } from 'next/server'
import FirecrawlApp from '@mendable/firecrawl-js'

export async function POST(req: NextRequest) {
  const { title, location } = await req.json()
  const firecrawl = new FirecrawlApp({ apiKey: process.env.FIRECRAWL_API_KEY! })

  const url = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(title)}&location=${encodeURIComponent(location)}&f_TPR=r86400`

  const result = await firecrawl.scrape(url, { formats: ['markdown'] })
  const markdown = result.markdown || ''

  // Parse job listings from markdown
  const lines = markdown.split('\n')
  const jobs: Array<{title: string, company: string, location: string, url: string}> = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.includes('linkedin.com/jobs/view/') && line.includes('[')) {
      const titleMatch = line.match(/\[([^\]]+)\]/)
      const urlMatch = line.match(/\(([^)]+linkedin\.com\/jobs\/view\/[^)]+)\)/)
      const company = lines[i+1]?.replace(/^[-*]\s*/, '').trim() || ''
      const loc = lines[i+2]?.replace(/^[-*]\s*/, '').trim() || location

      if (titleMatch && urlMatch) {
        jobs.push({ title: titleMatch[1], company, location: loc, url: urlMatch[1] })
      }
    }
  }

  return NextResponse.json({ jobs: jobs.slice(0, 20) })
}
