"use client"

import { useEffect, useRef, useState } from "react"
import { Button, Badge } from "@/components/ui"

// ─── Types ────────────────────────────────────────────────────────────────────

interface FormField {
  label: string
  type: string
  answer: string
  notes?: string
}

interface AnalyzeResult {
  fields: FormField[]
  coverLetter: string
  summary: string
}

interface JobData {
  id: number
  title: string
  company: string
  url: string
  tailored_resume?: string
  cover_letter?: string
}

interface ReportEvent {
  type: "report"
  filename: string
  content: string
}

interface PdfEvent {
  type: "pdf"
  filename: string
}

interface PipelineEvent {
  type: "pipeline"
  pending: number
  done: number
}

interface StreamEvent {
  type: "connected" | "report" | "pdf" | "pipeline" | "ping" | "warning"
  [key: string]: unknown
}

interface QueuedJob {
  url: string
  company: string
  title: string
}

interface CareerOpsPanelProps {
  open: boolean
  onClose: () => void
  queuedJob?: QueuedJob | null
}

// ─── Markdown renderer ────────────────────────────────────────────────────────

function renderMarkdown(md: string): string {
  return md
    .replace(/^# (.+)$/gm, '<h1 class="text-lg font-bold text-ctp-mauve mt-4 mb-2">$1</h1>')
    .replace(/^## (.+)$/gm, '<h2 class="text-base font-bold text-ctp-blue mt-4 mb-1">$1</h2>')
    .replace(/^### (.+)$/gm, '<h3 class="text-sm font-semibold text-ctp-lavender mt-3 mb-1">$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong class="text-ctp-text">$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code class="bg-ctp-surface1 px-1 rounded text-ctp-peach text-xs">$1</code>')
    .replace(/^- (.+)$/gm, '<li class="text-xs text-ctp-subtext1 ml-4 list-disc">$1</li>')
    .replace(/(<li[^>]*>.*?<\/li>\n?)+/gm, (list) => `<ul class="my-1">${list}</ul>`)
    .replace(/^(?!<[htulicode])(.+)$/gm, '<p class="text-xs text-ctp-subtext0 my-0.5">$1</p>')
    .replace(/^---$/gm, '<hr class="border-ctp-surface1 my-3" />')
}

// ─── Main component ────────────────────────────────────────────────────────────

export default function CareerOpsPanel({ open, onClose, queuedJob }: CareerOpsPanelProps) {
  const [tab, setTab] = useState<"apply" | "pipeline">("apply")

  // Apply flow state
  const [jobData, setJobData] = useState<JobData | null>(null)
  const [jobLoading, setJobLoading] = useState(false)
  const [jobError, setJobError] = useState<string | null>(null)
  const [tailorLoading, setTailorLoading] = useState(false)
  const [tailorError, setTailorError] = useState<string | null>(null)

  const [resumeView, setResumeView] = useState<"resume" | "cover">("resume")
  const [pdfLoading, setPdfLoading] = useState(false)
  const [pdfDone, setPdfDone] = useState(false)

  const [analyzeLoading, setAnalyzeLoading] = useState(false)
  const [analyzeResult, setAnalyzeResult] = useState<AnalyzeResult | null>(null)
  const [analyzeError, setAnalyzeError] = useState<string | null>(null)

  const [autofillLoading, setAutofillLoading] = useState(false)
  const [autofillDone, setAutofillDone] = useState(false)

  // Pipeline / SSE state
  const [events, setEvents] = useState<StreamEvent[]>([])
  const [reports, setReports] = useState<ReportEvent[]>([])
  const [pdfs, setPdfs] = useState<PdfEvent[]>([])
  const [pipeline, setPipeline] = useState<{ pending: number; done: number } | null>(null)
  const [activeReport, setActiveReport] = useState<ReportEvent | null>(null)
  const [connected, setConnected] = useState(false)
  const [queueStatus, setQueueStatus] = useState<string | null>(null)

  const eventSourceRef = useRef<EventSource | null>(null)
  const logRef = useRef<HTMLDivElement>(null)

  // ── Fetch job + resume when panel opens ─────────────────────────────────────
  useEffect(() => {
    if (!open || !queuedJob?.url) return
    setJobData(null)
    setJobError(null)
    setAnalyzeResult(null)
    setPdfDone(false)
    setAutofillDone(false)
    setJobLoading(true)

    fetch(`/api/career-ops/job?url=${encodeURIComponent(queuedJob.url)}`)
      .then(r => r.json())
      .then(data => {
        if (data.error) setJobError(data.error)
        else setJobData(data.job)
      })
      .catch(() => setJobError("Failed to load job data"))
      .finally(() => setJobLoading(false))
  }, [open, queuedJob?.url])

  // ── SSE stream ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return
    const es = new EventSource("/api/career-ops/stream")
    eventSourceRef.current = es

    es.onmessage = (e) => {
      try {
        const data: StreamEvent = JSON.parse(e.data)
        if (data.type === "connected") {
          setConnected(true)
          setEvents(prev => [...prev, { type: "connected", message: "Connected to career-ops" }])
        }
        if (data.type === "report") {
          const report = data as unknown as ReportEvent
          setReports(prev => {
            const exists = prev.find(r => r.filename === report.filename)
            if (!exists) setEvents(p => [...p, { type: "report", message: `Report: ${report.filename}` }])
            if (exists) return prev.map(r => r.filename === report.filename ? report : r)
            return [report, ...prev]
          })
          setActiveReport(report)
        }
        if (data.type === "pdf") {
          const pdf = data as unknown as PdfEvent
          setPdfs(prev => {
            if (prev.find(p => p.filename === pdf.filename)) return prev
            setEvents(p => [...p, { type: "pdf", message: `PDF: ${pdf.filename}` }])
            return [pdf, ...prev]
          })
        }
        if (data.type === "pipeline") {
          const pl = data as unknown as PipelineEvent
          setPipeline({ pending: pl.pending, done: pl.done })
        }
        if (data.type === "warning") {
          setEvents(prev => [...prev, data])
        }
      } catch {}
    }
    es.onerror = () => {
      setConnected(false)
      setEvents(prev => [...prev, { type: "warning", message: "Stream disconnected…" }])
    }
    return () => { es.close(); eventSourceRef.current = null }
  }, [open])

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [events])

  // ── Actions ─────────────────────────────────────────────────────────────────

  async function handleGeneratePdf() {
    if (!jobData?.tailored_resume || !queuedJob) return
    setPdfLoading(true)
    setPdfDone(false)
    try {
      const res = await fetch("/api/career-ops/generate-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeText: jobData.tailored_resume,
          company: queuedJob.company,
          role: queuedJob.title,
        }),
      })
      if (res.ok) {
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `cv-${queuedJob.company}-${queuedJob.title}.pdf`.toLowerCase().replace(/[^a-z0-9.]+/g, "-")
        a.click()
        URL.revokeObjectURL(url)
        setPdfDone(true)
      } else {
        const data = await res.json()
        setJobError(data.error || "PDF generation failed")
      }
    } catch {
      setJobError("PDF generation failed")
    } finally {
      setPdfLoading(false)
    }
  }

  async function handleTailor() {
    if (!jobData?.id) return
    setTailorLoading(true)
    setTailorError(null)
    try {
      const res = await fetch(`/api/tailor/${jobData.id}`, { method: "POST" })
      const data = await res.json()
      if (!res.ok) {
        setTailorError(data.message || data.error || `HTTP ${res.status}`)
      } else {
        // Re-fetch job data to get the new resume
        const jobRes = await fetch(`/api/career-ops/job?url=${encodeURIComponent(queuedJob!.url)}`)
        const jobJson = await jobRes.json()
        if (jobJson.job) setJobData(jobJson.job)
      }
    } catch (e: any) {
      setTailorError("Tailoring failed: " + (e?.message || String(e)))
    } finally {
      setTailorLoading(false)
    }
  }

  async function handleAnalyzeForm() {
    if (!queuedJob) return
    setAnalyzeLoading(true)
    setAnalyzeError(null)
    try {
      const res = await fetch("/api/career-ops/analyze-form", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobUrl: queuedJob.url,
          jobTitle: queuedJob.title,
          company: queuedJob.company,
          tailoredResume: jobData?.tailored_resume,
        }),
      })
      const data = await res.json()
      if (!res.ok) setAnalyzeError((data.error || "Analysis failed") + (data.details ? ": " + data.details : ""))
      else setAnalyzeResult(data)
    } catch (e: any) {
      setAnalyzeError("Analysis failed: " + (e?.message || String(e)))
    } finally {
      setAnalyzeLoading(false)
    }
  }

  async function handleAutofill() {
    if (!queuedJob || !analyzeResult?.fields?.length) return
    setAutofillLoading(true)
    setAutofillDone(false)
    try {
      const res = await fetch("/api/career-ops/autofill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobUrl: queuedJob.url,
          fields: analyzeResult.fields,
          jobTitle: queuedJob.title,
          company: queuedJob.company,
        }),
      })
      const data = await res.json()
      if (res.ok) setAutofillDone(true)
      else setAnalyzeError(data.error || "Auto-fill failed")
    } catch {
      setAnalyzeError("Auto-fill failed")
    } finally {
      setAutofillLoading(false)
    }
  }

  async function handleQueueJob() {
    if (!queuedJob) return
    setQueueStatus("Queuing...")
    try {
      const res = await fetch("/api/career-ops/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(queuedJob),
      })
      const data = await res.json()
      if (data.duplicate) setQueueStatus("Already in pipeline")
      else if (data.success) {
        setQueueStatus("Added!")
        setEvents(prev => [...prev, { type: "connected", message: `Queued: ${queuedJob.title}` }])
      } else setQueueStatus(data.error || "Failed")
    } catch {
      setQueueStatus("Failed")
    }
  }

  if (!open) return null

  const hasResume = !!(jobData?.tailored_resume)
  const hasCoverLetter = !!(jobData?.cover_letter || analyzeResult?.coverLetter)

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div className="flex-1 bg-black/40" onClick={onClose} />

      {/* Panel */}
      <div className="w-full max-w-2xl bg-ctp-base border-l border-ctp-surface1 flex flex-col h-full overflow-hidden shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-ctp-surface1 bg-ctp-mantle">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-bold text-ctp-mauve">⚡ career-ops</span>
              <span className={`w-2 h-2 rounded-full shrink-0 ${connected ? "bg-ctp-green" : "bg-ctp-red"}`} />
            </div>
            {queuedJob && (
              <div className="text-xs text-ctp-subtext0 truncate mt-0.5">
                {queuedJob.title} · {queuedJob.company}
              </div>
            )}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>✕</Button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-ctp-surface1 bg-ctp-mantle">
          {(["apply", "pipeline"] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm font-medium transition-colors capitalize ${
                tab === t
                  ? "text-ctp-mauve border-b-2 border-ctp-mauve"
                  : "text-ctp-subtext0 hover:text-ctp-text"
              }`}
            >
              {t === "apply" ? "Apply" : "Pipeline"}
            </button>
          ))}
        </div>

        {/* ── APPLY TAB ── */}
        {tab === "apply" && (
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">

            {/* Step 1: Resume */}
            <section>
              <h2 className="text-xs font-semibold text-ctp-subtext0 uppercase tracking-wider mb-2">
                Step 1 — Tailored Resume
              </h2>
              {jobLoading && (
                <div className="text-xs text-ctp-subtext0 flex items-center gap-2">
                  <span className="w-3 h-3 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
                  Loading resume…
                </div>
              )}
              {jobError && !jobLoading && (
                <div className="text-xs bg-ctp-surface0 rounded-lg px-3 py-2 space-y-1">
                  <p className="text-ctp-red">{jobError}</p>
                  {jobError.toLowerCase().includes("not found") && (
                    <p className="text-ctp-subtext0">
                      This job wasn&apos;t saved to your account. Try searching for it again so it gets saved automatically.
                    </p>
                  )}
                  {jobError.toLowerCase().includes("resume") && (
                    <p className="text-ctp-subtext0">
                      Go to <strong className="text-ctp-text">Profile</strong> and upload your resume first.
                    </p>
                  )}
                </div>
              )}
              {!jobLoading && hasResume && (
                <>
                  {/* Sub-tab: resume / cover letter */}
                  <div className="flex gap-1 mb-2">
                    {(["resume", "cover"] as const).map(v => (
                      <button
                        key={v}
                        onClick={() => setResumeView(v)}
                        className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                          resumeView === v
                            ? "bg-ctp-mauve text-ctp-base border-ctp-mauve"
                            : "border-ctp-surface1 text-ctp-subtext0 hover:border-ctp-mauve"
                        }`}
                      >
                        {v === "resume" ? "Resume" : "Cover Letter"}
                      </button>
                    ))}
                  </div>

                  <div className="bg-ctp-surface0 rounded-lg p-3 max-h-64 overflow-y-auto text-xs leading-relaxed">
                    {resumeView === "resume" ? (
                      <div
                        dangerouslySetInnerHTML={{
                          __html: renderMarkdown(jobData?.tailored_resume || "")
                        }}
                      />
                    ) : hasCoverLetter ? (
                      <div
                        dangerouslySetInnerHTML={{
                          __html: renderMarkdown(
                            jobData?.cover_letter || analyzeResult?.coverLetter || ""
                          )
                        }}
                      />
                    ) : (
                      <p className="text-ctp-subtext0">
                        Cover letter will appear here after you run "Analyze Form" below.
                      </p>
                    )}
                  </div>

                  <div className="mt-2 flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={handleGeneratePdf}
                      disabled={pdfLoading}
                    >
                      {pdfLoading ? (
                        <span className="flex items-center gap-1">
                          <span className="w-3 h-3 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
                          Generating…
                        </span>
                      ) : pdfDone ? "✅ PDF Downloaded" : "Download PDF"}
                    </Button>
                    {pdfDone && (
                      <span className="text-xs text-ctp-green">Saved to career-ops/output/</span>
                    )}
                  </div>
                </>
              )}
              {!jobLoading && !hasResume && !jobError && (
                <div className="bg-ctp-surface0 rounded-lg px-3 py-3 space-y-2">
                  <p className="text-xs text-ctp-subtext0">
                    No tailored resume yet.{" "}
                    {jobData
                      ? "Click below to generate one using your profile resume."
                      : "This job wasn't saved — search for it again to save it first."}
                  </p>
                  {jobData && (
                    <>
                      {tailorError && (
                        <p className="text-xs text-ctp-red">{tailorError}</p>
                      )}
                      <Button
                        size="sm"
                        onClick={handleTailor}
                        disabled={tailorLoading}
                      >
                        {tailorLoading ? (
                          <span className="flex items-center gap-1">
                            <span className="w-3 h-3 border-2 border-ctp-base border-t-transparent rounded-full animate-spin" />
                            Generating resume…
                          </span>
                        ) : "Generate Tailored Resume"}
                      </Button>
                    </>
                  )}
                </div>
              )}
            </section>

            {/* Divider */}
            <hr className="border-ctp-surface1" />

            {/* Step 2: Form Analysis */}
            <section>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-xs font-semibold text-ctp-subtext0 uppercase tracking-wider">
                  Step 2 — Analyze Application Form
                </h2>
                <Button
                  size="sm"
                  onClick={handleAnalyzeForm}
                  disabled={analyzeLoading}
                >
                  {analyzeLoading ? (
                    <span className="flex items-center gap-1">
                      <span className="w-3 h-3 border-2 border-ctp-base border-t-transparent rounded-full animate-spin" />
                      Analyzing…
                    </span>
                  ) : analyzeResult ? "Re-Analyze" : "Analyze Form"}
                </Button>
              </div>

              {analyzeError && (
                <div className="text-xs text-ctp-red bg-ctp-surface0 rounded-lg px-3 py-2 mb-2">
                  {analyzeError}
                </div>
              )}

              {analyzeResult && (
                <>
                  {analyzeResult.summary && (
                    <div className="text-xs text-ctp-green bg-ctp-surface0 rounded-lg px-3 py-2 mb-3">
                      {analyzeResult.summary}
                    </div>
                  )}
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {analyzeResult.fields.map((f, i) => (
                      <div key={i} className="bg-ctp-surface0 rounded-lg px-3 py-2">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-medium text-ctp-text">{f.label}</span>
                          <span className="text-[10px] text-ctp-subtext0 bg-ctp-surface1 px-1.5 py-0.5 rounded">
                            {f.type}
                          </span>
                        </div>
                        <p className="text-xs text-ctp-subtext1 leading-relaxed">{f.answer}</p>
                        {f.notes && (
                          <p className="text-[10px] text-ctp-yellow mt-1">⚠ {f.notes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              {!analyzeResult && !analyzeLoading && (
                <p className="text-xs text-ctp-subtext0">
                  Fetches the application page and generates ready-to-paste answers for every field using your resume.
                </p>
              )}
            </section>

            {/* Divider */}
            <hr className="border-ctp-surface1" />

            {/* Step 3: Auto-Fill */}
            <section>
              <h2 className="text-xs font-semibold text-ctp-subtext0 uppercase tracking-wider mb-2">
                Step 3 — Auto-Fill &amp; Submit
              </h2>
              {analyzeResult ? (
                <div className="space-y-2">
                  <p className="text-xs text-ctp-subtext0">
                    Opens a real browser, fills {analyzeResult.fields.length} field{analyzeResult.fields.length !== 1 ? "s" : ""}, then waits for you to review and click Submit.
                  </p>
                  {autofillDone ? (
                    <div className="text-xs text-ctp-green bg-ctp-surface0 rounded-lg px-3 py-2">
                      ✅ Browser opened — review the form and click Submit when ready.
                    </div>
                  ) : (
                    <Button
                      onClick={handleAutofill}
                      disabled={autofillLoading}
                    >
                      {autofillLoading ? (
                        <span className="flex items-center gap-2">
                          <span className="w-4 h-4 border-2 border-ctp-base border-t-transparent rounded-full animate-spin" />
                          Opening browser…
                        </span>
                      ) : "⚡ Auto-Fill in Browser"}
                    </Button>
                  )}
                </div>
              ) : (
                <p className="text-xs text-ctp-subtext0">
                  Run "Analyze Form" first to generate field answers.
                </p>
              )}
            </section>
          </div>
        )}

        {/* ── PIPELINE TAB ── */}
        {tab === "pipeline" && (
          <div className="flex flex-1 overflow-hidden">
            {/* Left: list + log */}
            <div className="w-52 border-r border-ctp-surface1 flex flex-col">
              {/* Queue button */}
              {queuedJob && (
                <div className="px-3 py-2 border-b border-ctp-surface1">
                  <Button size="sm" onClick={handleQueueJob} disabled={!!queueStatus} className="w-full">
                    {queueStatus || "Add to Pipeline"}
                  </Button>
                  {queueStatus === "Added!" && (
                    <p className="text-[10px] text-ctp-green mt-1">
                      Run <code className="bg-ctp-surface1 px-1 rounded">/career-ops pipeline</code>
                    </p>
                  )}
                  {pipeline && (
                    <p className="text-[10px] text-ctp-subtext0 mt-1">
                      {pipeline.pending} pending · {pipeline.done} done
                    </p>
                  )}
                </div>
              )}

              {/* Reports */}
              <div className="flex-1 overflow-y-auto">
                <div className="px-3 py-2 text-xs font-semibold text-ctp-subtext0 uppercase tracking-wider border-b border-ctp-surface1">
                  Reports ({reports.length})
                </div>
                {reports.length === 0 ? (
                  <div className="px-3 py-4 text-xs text-ctp-subtext0 text-center">
                    No reports yet.
                  </div>
                ) : (
                  reports.map((r) => (
                    <button
                      key={r.filename}
                      onClick={() => setActiveReport(r)}
                      className={`w-full text-left px-3 py-2 text-xs border-b border-ctp-surface0 hover:bg-ctp-surface0 transition-colors ${
                        activeReport?.filename === r.filename ? "bg-ctp-surface1 text-ctp-mauve" : "text-ctp-text"
                      }`}
                    >
                      <div className="truncate">{r.filename.replace(/\.md$/, "")}</div>
                    </button>
                  ))
                )}
              </div>

              {/* PDFs */}
              {pdfs.length > 0 && (
                <div className="border-t border-ctp-surface1 max-h-24 overflow-y-auto">
                  <div className="px-3 py-1.5 text-xs font-semibold text-ctp-subtext0 uppercase tracking-wider">
                    PDFs
                  </div>
                  {pdfs.map((p) => (
                    <div key={p.filename} className="px-3 py-1 text-xs text-ctp-green truncate">
                      ✅ {p.filename}
                    </div>
                  ))}
                </div>
              )}

              {/* Log */}
              <div
                ref={logRef}
                className="h-28 overflow-y-auto border-t border-ctp-surface1 bg-ctp-mantle px-2 py-1 font-mono"
              >
                {events.map((e, i) => (
                  <div key={i} className={`text-[10px] leading-4 ${
                    e.type === "report" ? "text-ctp-green" :
                    e.type === "pdf" ? "text-ctp-blue" :
                    e.type === "warning" ? "text-ctp-red" :
                    e.type === "pipeline" ? "text-ctp-yellow" :
                    "text-ctp-subtext0"
                  }`}>
                    {String(e.message || e.type)}
                  </div>
                ))}
              </div>
            </div>

            {/* Right: report content */}
            <div className="flex-1 overflow-y-auto px-4 py-3">
              {activeReport ? (
                <div
                  className="prose prose-sm max-w-none"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(activeReport.content) }}
                />
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-center text-ctp-subtext0">
                  <div className="text-4xl mb-3">⚡</div>
                  <div className="text-sm font-medium mb-1">Waiting for career-ops</div>
                  <div className="text-xs max-w-xs">
                    Add a job to the pipeline, then run{" "}
                    <code className="bg-ctp-surface1 px-1 rounded text-ctp-peach">/career-ops pipeline</code>{" "}
                    in your terminal.
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
