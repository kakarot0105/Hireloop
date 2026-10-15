import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { ensureCareerOpsLayout, getCareerOpsPath } from '@/lib/career-ops'
import fs from 'fs'
import path from 'path'

export const dynamic = 'force-dynamic'

function getRecentReports(reportsDir: string): object[] {
  if (!fs.existsSync(reportsDir)) return []
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000 // last 7 days
  return fs.readdirSync(reportsDir)
    .filter(f => f.endsWith('.md'))
    .map(f => {
      const fullPath = path.join(reportsDir, f)
      const stat = fs.statSync(fullPath)
      return { filename: f, mtime: stat.mtimeMs, fullPath }
    })
    .filter(f => f.mtime > cutoff)
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 10)
    .map(({ filename, fullPath }) => {
      try {
        const content = fs.readFileSync(fullPath, 'utf-8')
        return { type: 'report', filename, content }
      } catch {
        return null
      }
    })
    .filter(Boolean) as object[]
}

function getRecentPdfs(outputDir: string): object[] {
  if (!fs.existsSync(outputDir)) return []
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000
  return fs.readdirSync(outputDir)
    .filter(f => f.endsWith('.pdf'))
    .map(f => {
      const stat = fs.statSync(path.join(outputDir, f))
      return { filename: f, mtime: stat.mtimeMs }
    })
    .filter(f => f.mtime > cutoff)
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 10)
    .map(({ filename }) => ({ type: 'pdf', filename }))
}

export async function GET(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const careerOpsPath = getCareerOpsPath()
  ensureCareerOpsLayout(careerOpsPath)
  const reportsDir = path.join(careerOpsPath, 'reports')
  const outputDir = path.join(careerOpsPath, 'output')

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    start(controller) {
      const send = (data: object) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
        } catch {
          // client disconnected
        }
      }

      // Send existing recent reports + pdfs on connect
      send({ type: 'connected', careerOpsPath })
      getRecentReports(reportsDir).forEach(r => send(r))
      getRecentPdfs(outputDir).forEach(p => send(p))

      const watchers: fs.FSWatcher[] = []

      // Watch reports dir for new/changed .md files
      if (fs.existsSync(reportsDir)) {
        const watcher = fs.watch(reportsDir, (event, filename) => {
          if (!filename || !filename.endsWith('.md')) return
          const fullPath = path.join(reportsDir, filename)
          setTimeout(() => {
            try {
              if (!fs.existsSync(fullPath)) return
              const content = fs.readFileSync(fullPath, 'utf-8')
              send({ type: 'report', filename, content })
            } catch {}
          }, 500) // small delay to ensure file is fully written
        })
        watchers.push(watcher)
      } else {
        send({ type: 'warning', message: `career-ops reports/ not found at ${reportsDir}` })
      }

      // Watch output dir for new PDFs
      if (fs.existsSync(outputDir)) {
        const watcher = fs.watch(outputDir, (event, filename) => {
          if (!filename || !filename.endsWith('.pdf')) return
          send({ type: 'pdf', filename })
        })
        watchers.push(watcher)
      }

      // Watch pipeline.md for changes (shows when job is processed)
      const pipelinePath = path.join(careerOpsPath, 'data', 'pipeline.md')
      if (fs.existsSync(pipelinePath)) {
        const watcher = fs.watch(pipelinePath, () => {
          try {
            const content = fs.readFileSync(pipelinePath, 'utf-8')
            const pending = (content.match(/^- \[ \]/gm) || []).length
            const done = (content.match(/^- \[x\]/gm) || []).length
            send({ type: 'pipeline', pending, done })
          } catch {}
        })
        watchers.push(watcher)
      }

      // Keepalive ping every 15s
      const keepalive = setInterval(() => {
        send({ type: 'ping', timestamp: new Date().toISOString() })
      }, 15000)

      req.signal.addEventListener('abort', () => {
        clearInterval(keepalive)
        watchers.forEach(w => { try { w.close() } catch {} })
        try { controller.close() } catch {}
      })
    }
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    }
  })
}
