"use client"

import React, { useEffect, useRef, useState } from "react"
import { Button, Notice, Skeleton, StatusLight } from "@/components/ui"
import { ButtonSpinner, ICON, Icon, LABEL } from "@/components/tools-ui"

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
    .replace(/^# (.+)$/gm, '<h1 class="font-display text-lg font-semibold tracking-tight text-ctp-text mt-4 mb-2 first:mt-0">$1</h1>')
    .replace(/^## (.+)$/gm, '<h2 class="font-mono text-[11px] uppercase tracking-[0.12em] text-ctp-mauve mt-5 mb-1.5">$1</h2>')
    .replace(/^### (.+)$/gm, '<h3 class="text-sm font-semibold text-ctp-text mt-3 mb-1">$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong class="text-ctp-text">$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code class="bg-ctp-surface0 px-1 rounded text-ctp-peach font-mono text-xs">$1</code>')
    .replace(/^- (.+)$/gm, '<li class="text-sm text-ctp-subtext1 ml-4 list-disc marker:text-ctp-overlay2">$1</li>')
    .replace(/(<li[^>]*>.*?<\/li>\n?)+/gm, (list) => `<ul class="my-1.5 space-y-1">${list}</ul>`)
    .replace(/^(?!<[htulicode])(.+)$/gm, '<p class="text-sm leading-relaxed text-ctp-subtext1 my-1">$1</p>')
    .replace(/^---$/gm, '<hr class="border-ctp-surface1 my-4" />')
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
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [open, onClose])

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
    <div className="fixed inset-0 z-[70] flex">
      {/* Backdrop */}
      <div className="flex-1 bg-ctp-crust/80" onClick={onClose} />

      {/* Panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="career-ops"
        className="animate-enter flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-ctp-surface2 bg-ctp-mantle shadow-[inset_1px_0_0_0_rgba(205,214,244,0.04),-24px_0_64px_-16px_rgba(0,0,0,0.7)]"
      >

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-ctp-surface1 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ctp-mauve/30 bg-ctp-mauve/15 text-ctp-mauve"
            >
              <Icon d={ICON.bolt} className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <h2 className="font-display text-lg font-semibold tracking-tight text-ctp-text">career-ops</h2>
                <StatusLight size="sm" state={connected ? "ok" : "idle"} label={connected ? "Connected" : "Not connected"} className="[&>span:last-child]:text-xs" />
              </div>
              {queuedJob && (
                <p className="truncate text-sm text-ctp-subtext0">
                  {queuedJob.title} · {queuedJob.company}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-ctp-subtext0 transition-colors duration-150 hover:bg-ctp-surface0/70 hover:text-ctp-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve"
          >
            <Icon d={ICON.close} />
            Close
          </button>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="career-ops views" className="flex gap-1 border-b border-ctp-surface1 px-2 sm:px-4">
          {(["apply", "pipeline"] as const).map(t => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`relative min-h-[44px] px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ctp-mauve ${
                tab === t ? "text-ctp-text" : "text-ctp-subtext0 hover:text-ctp-text"
              }`}
            >
              {t === "apply" ? "Apply" : "Pipeline"}
              <span
                aria-hidden="true"
                className={`absolute inset-x-3 bottom-0 h-0.5 rounded-full transition-colors duration-150 ${tab === t ? "bg-ctp-mauve" : "bg-transparent"}`}
              />
            </button>
          ))}
        </div>

        {/* ── APPLY TAB ── */}
        {tab === "apply" && (
          <div className="flex-1 divide-y divide-ctp-surface1 overflow-y-auto overscroll-contain px-4 sm:px-6">

            {/* Step 1: Resume */}
            <section className="py-5">
              <StepHead n={1} title="Tailored Resume" />
              {jobLoading && (
                <div role="status" aria-label="Loading resume" className="space-y-2.5">
                  <p className="text-sm text-ctp-subtext0">Loading resume…</p>
                  <Skeleton variant="line" className="w-full" />
                  <Skeleton variant="line" className="w-11/12" />
                  <Skeleton variant="line" className="w-3/4" />
                </div>
              )}
              {jobError && !jobLoading && (
                <Notice tone="error" title={jobError}>
                  {jobError.toLowerCase().includes("not found") && (
                    <p className="text-ctp-subtext1">
                      This job wasn&apos;t saved to your account. Try searching for it again so it gets saved automatically.
                    </p>
                  )}
                  {jobError.toLowerCase().includes("resume") && (
                    <p className="text-ctp-subtext1">
                      Go to <strong className="text-ctp-text">Profile</strong> and upload your resume first.
                    </p>
                  )}
                </Notice>
              )}
              {!jobLoading && hasResume && (
                <>
                  {/* Sub-tab: resume / cover letter */}
                  <div role="group" aria-label="Document" className="mb-3 inline-flex rounded-lg border border-ctp-surface1 bg-ctp-crust p-1">
                    {(["resume", "cover"] as const).map(v => (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={resumeView === v}
                        onClick={() => setResumeView(v)}
                        className={`h-11 rounded-md px-3.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve sm:h-8 ${
                          resumeView === v
                            ? "bg-ctp-surface0 text-ctp-text shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)]"
                            : "text-ctp-subtext0 hover:text-ctp-text"
                        }`}
                      >
                        {v === "resume" ? "Resume" : "Cover Letter"}
                      </button>
                    ))}
                  </div>

                  <div className="max-h-72 overflow-y-auto rounded-xl border border-ctp-surface1 bg-ctp-base px-4 py-4 break-words sm:px-5">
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
                      <p className="text-sm text-ctp-subtext0">
                        Cover letter will appear here after you run &quot;Analyze Form&quot; below.
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <Button
                      variant="secondary"
                      onClick={handleGeneratePdf}
                      disabled={pdfLoading}
                      className="sm:!min-h-[36px] sm:!py-1.5"
                    >
                      {pdfLoading ? <ButtonSpinner tone="mauve" /> : <Icon d={pdfDone ? ICON.check : ICON.download} />}
                      {pdfLoading ? "Generating…" : pdfDone ? "PDF Downloaded" : "Download PDF"}
                    </Button>
                    {pdfDone && (
                      <span className="font-mono text-xs text-ctp-green">Saved to career-ops/output/</span>
                    )}
                  </div>
                </>
              )}
              {!jobLoading && !hasResume && !jobError && (
                <div className="space-y-3 rounded-xl border border-dashed border-ctp-surface2 bg-ctp-crust/40 px-4 py-4">
                  <p className="text-sm text-ctp-subtext0">
                    No tailored resume yet.{" "}
                    {jobData
                      ? "Click below to generate one using your profile resume."
                      : "This job wasn't saved — search for it again to save it first."}
                  </p>
                  {jobData && (
                    <>
                      {tailorError && (
                        <p role="alert" className="text-sm text-ctp-red">{tailorError}</p>
                      )}
                      <Button
                        onClick={handleTailor}
                        disabled={tailorLoading}
                        className="w-full sm:w-auto"
                      >
                        {tailorLoading ? <ButtonSpinner /> : <Icon d={ICON.doc} />}
                        {tailorLoading ? "Generating resume…" : "Generate Tailored Resume"}
                      </Button>
                    </>
                  )}
                </div>
              )}
            </section>

            {/* Step 2: Form Analysis */}
            <section className="py-5">
              <StepHead
                n={2}
                title="Analyze Application Form"
                action={
                  <Button
                    onClick={handleAnalyzeForm}
                    disabled={analyzeLoading}
                    className="sm:!min-h-[36px] sm:!py-1.5"
                  >
                    {analyzeLoading && <ButtonSpinner />}
                    {analyzeLoading ? "Analyzing…" : analyzeResult ? "Re-Analyze" : "Analyze Form"}
                  </Button>
                }
              />

              {analyzeError && (
                <Notice tone="error" className="mb-3">
                  {analyzeError}
                </Notice>
              )}

              {analyzeResult && (
                <>
                  {analyzeResult.summary && (
                    <Notice tone="success" className="mb-3">
                      {analyzeResult.summary}
                    </Notice>
                  )}
                  <ul className="max-h-72 divide-y divide-ctp-surface1 overflow-y-auto rounded-xl border border-ctp-surface1 bg-ctp-base">
                    {analyzeResult.fields.map((f, i) => (
                      <li key={i} className="px-4 py-3">
                        <div className="mb-1 flex items-start justify-between gap-3">
                          <span className="min-w-0 text-sm font-medium text-ctp-text break-words">{f.label}</span>
                          <span className="shrink-0 rounded border border-ctp-surface2 bg-ctp-surface0 px-1.5 py-0.5 font-mono text-[11px] text-ctp-subtext1">
                            {f.type}
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed text-ctp-subtext1 break-words">{f.answer}</p>
                        {f.notes && (
                          <p className="mt-1.5 flex items-start gap-1.5 text-xs text-ctp-peach">
                            <Icon d={ICON.alert} className="mt-px h-3.5 w-3.5" />
                            <span className="min-w-0 break-words">{f.notes}</span>
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {!analyzeResult && !analyzeLoading && (
                <p className="text-sm leading-relaxed text-ctp-subtext0">
                  Fetches the application page and generates ready-to-paste answers for every field using your resume.
                </p>
              )}
              {!analyzeResult && analyzeLoading && (
                <div role="status" aria-label="Analyzing form" className="space-y-2.5">
                  <Skeleton variant="line" className="w-full" />
                  <Skeleton variant="line" className="w-5/6" />
                  <Skeleton variant="line" className="w-2/3" />
                </div>
              )}
            </section>

            {/* Step 3: Auto-Fill */}
            <section className="py-5">
              <StepHead n={3} title="Auto-Fill & Submit" />
              {analyzeResult ? (
                <div className="space-y-3">
                  <p className="text-sm leading-relaxed text-ctp-subtext0">
                    Opens a real browser, fills <span className="font-mono tabular-nums text-ctp-text">{analyzeResult.fields.length}</span> field{analyzeResult.fields.length !== 1 ? "s" : ""}, then waits for you to review and click Submit.
                  </p>
                  {autofillDone ? (
                    <Notice tone="success">
                      Browser opened — review the form and click Submit when ready.
                    </Notice>
                  ) : (
                    <Button
                      onClick={handleAutofill}
                      disabled={autofillLoading}
                      className="w-full sm:w-auto"
                    >
                      {autofillLoading ? <ButtonSpinner /> : <Icon d={ICON.bolt} />}
                      {autofillLoading ? "Opening browser…" : "Auto-Fill in Browser"}
                    </Button>
                  )}
                </div>
              ) : (
                <p className="text-sm text-ctp-subtext0">
                  Run &quot;Analyze Form&quot; first to generate field answers.
                </p>
              )}
            </section>
          </div>
        )}

        {/* ── PIPELINE TAB ── */}
        {tab === "pipeline" && (
          <div className="flex flex-1 flex-col overflow-hidden sm:flex-row">
            {/* Left: list + log */}
            <div className="flex max-h-[50%] shrink-0 flex-col border-b border-ctp-surface1 sm:max-h-none sm:w-60 sm:border-b-0 sm:border-r">
              {/* Queue button */}
              {queuedJob && (
                <div className="border-b border-ctp-surface1 p-3">
                  <Button onClick={handleQueueJob} disabled={!!queueStatus} className="w-full sm:!min-h-[36px] sm:!py-1.5">
                    {!queueStatus && <Icon d={ICON.plus} />}
                    {queueStatus || "Add to Pipeline"}
                  </Button>
                  {queueStatus === "Added!" && (
                    <p className="mt-2 text-xs text-ctp-green">
                      Run <code className="rounded bg-ctp-surface0 px-1 font-mono">/career-ops pipeline</code>
                    </p>
                  )}
                  {pipeline && (
                    <p className="mt-2 font-mono text-xs tabular-nums text-ctp-subtext0">
                      {pipeline.pending} pending · {pipeline.done} done
                    </p>
                  )}
                </div>
              )}

              {/* Reports */}
              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className={`${LABEL} border-b border-ctp-surface1 px-3 py-2.5`}>
                  Reports (<span className="tabular-nums">{reports.length}</span>)
                </div>
                {reports.length === 0 ? (
                  <div className="px-3 py-4 text-center text-sm text-ctp-subtext0">
                    No reports yet.
                  </div>
                ) : (
                  reports.map((r) => (
                    <button
                      key={r.filename}
                      type="button"
                      onClick={() => setActiveReport(r)}
                      aria-pressed={activeReport?.filename === r.filename}
                      className={`flex min-h-[44px] w-full items-center border-b border-ctp-surface1/60 px-3 text-left text-sm transition-colors duration-150 hover:bg-ctp-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ctp-mauve ${
                        activeReport?.filename === r.filename ? "bg-ctp-surface0 text-ctp-mauve" : "text-ctp-text"
                      }`}
                    >
                      <span className="truncate">{r.filename.replace(/\.md$/, "")}</span>
                    </button>
                  ))
                )}
              </div>

              {/* PDFs */}
              {pdfs.length > 0 && (
                <div className="max-h-24 overflow-y-auto border-t border-ctp-surface1">
                  <div className={`${LABEL} px-3 py-2`}>
                    PDFs
                  </div>
                  {pdfs.map((p) => (
                    <div key={p.filename} className="flex items-center gap-1.5 px-3 py-1 text-xs text-ctp-green">
                      <Icon d={ICON.check} className="h-3.5 w-3.5" />
                      <span className="truncate">{p.filename}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Log */}
              <div
                ref={logRef}
                role="log"
                aria-label="career-ops events"
                className="h-28 shrink-0 overflow-y-auto border-t border-ctp-surface1 bg-ctp-crust px-3 py-2 font-mono"
              >
                {events.map((e, i) => (
                  <div key={i} className={`text-[11px] leading-5 break-words ${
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
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 break-words sm:px-5">
              {activeReport ? (
                <div
                  className="max-w-none"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(activeReport.content) }}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center px-2 py-8 text-center">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-ctp-surface1 bg-ctp-base text-ctp-mauve shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)]">
                    <Icon d={ICON.bolt} className="h-6 w-6" />
                  </div>
                  <p className="font-display text-base font-semibold text-ctp-text">Waiting for career-ops</p>
                  <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-ctp-subtext0">
                    Add a job to the pipeline, then run{" "}
                    <code className="rounded bg-ctp-surface0 px-1 font-mono text-xs text-ctp-peach">/career-ops pipeline</code>{" "}
                    in your terminal.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function StepHead({ n, title, action }: { n: number; title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex min-h-[44px] items-center gap-3">
      <span
        aria-hidden="true"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-ctp-mauve/45 bg-ctp-crust font-mono text-[11px] font-semibold tabular-nums text-ctp-mauve"
      >
        {n}
      </span>
      <h3 className="min-w-0 flex-1 font-display text-base font-semibold tracking-tight text-ctp-text">
        <span className="sr-only">Step {n}: </span>
        {title}
      </h3>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
