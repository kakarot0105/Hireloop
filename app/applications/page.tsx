"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Button,
  EmptyState,
  Monogram,
  PageHeader,
  StatusChip,
  Textarea,
  type StatusChipVariant,
} from "@/components/ui";
import { Select } from "@/components/autopilot-ui";
import CareerOpsPanel from "@/components/career-ops-panel";
import {
  ACTION,
  ACTION_ACCENT,
  GradeMark,
  ICON,
  Icon,
  LABEL,
  LINK_BUTTON,
  LINK_BUTTON_PRIMARY,
  ROW_LIST,
  RowSkeleton,
  SectionLabel,
  ToolsDialog,
  ToolsPageSkeleton,
  enter,
} from "@/components/tools-ui";

interface ScrapedJob {
  id: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  url: string;
  score: string | null;
  status: string | null;
  tailored_resume?: string;
  cover_letter?: string;
  notes?: string;
  applied_at?: string;
  scraped_at: string;
  has_tailored: boolean;
}

const STATUSES = [
  { value: "new", label: "New" },
  { value: "saved", label: "Saved" },
  { value: "applied", label: "Applied" },
  { value: "interview", label: "Interview" },
  { value: "offer", label: "Offer" },
  { value: "rejected", label: "Rejected" },
];

function getStatusChip(status: string | null, hasTailored: boolean): { status: StatusChipVariant; label: string } {
  if (status === "applied") return { status: "applied", label: "Applied" };
  if (status === "interview") return { status: "dry_run", label: "Interview" };
  if (status === "offer") return { status: "applied", label: "Offer" };
  if (status === "rejected") return { status: "rejected", label: "Rejected" };
  if (status === "saved") return { status: "queued", label: "Saved" };
  if (hasTailored) return { status: "tailored", label: "Resume Ready" };
  return { status: "skipped", label: "Pending" };
}

type Tab = "all" | "ready" | "applied" | "interview" | "offer" | "rejected";

export default function ApplicationsPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [jobs, setJobs] = useState<ScrapedJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("all");
  const [viewJob, setViewJob] = useState<ScrapedJob | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [editingNotes, setEditingNotes] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [showCareerOps, setShowCareerOps] = useState(false);
  const [careerOpsJob, setCareerOpsJob] = useState<{ url: string; company: string; title: string } | null>(null);

  useEffect(() => {
    if (!isPending && !session) router.push("/");
  }, [isPending, session, router]);

  useEffect(() => {
    if (!session) return;
    fetchJobs();
  }, [session]);

  const closeView = useCallback(() => setViewJob(null), []);

  async function fetchJobs() {
    setLoading(true);
    try {
      const res = await fetch("/api/scraped-jobs");
      const data = await res.json();
      setJobs(data.jobs || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  async function updateStatus(jobId: string, status: string) {
    await fetch(`/api/scraped-jobs/${jobId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setJobs((prev) =>
      prev.map((j) =>
        j.id === jobId
          ? { ...j, status, ...(status === "applied" ? { applied_at: new Date().toISOString() } : {}) }
          : j
      )
    );
  }

  async function saveNotes(jobId: string, notes: string) {
    await fetch(`/api/scraped-jobs/${jobId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes }),
    });
    setJobs((prev) =>
      prev.map((j) => (j.id === jobId ? { ...j, notes } : j))
    );
    setEditingNotes(null);
  }

  async function copyToClipboard(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    }
  }

  function downloadAsTxt(text: string, filename: string) {
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadAsPDF(text: string, title: string, company: string) {
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!DOCTYPE html>
<html><head><title>${title} - ${company}</title>
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; max-width: 700px; margin: 40px auto; padding: 20px; color: #1a1a2e; line-height: 1.6; font-size: 14px; }
  h1 { font-size: 18px; border-bottom: 2px solid #6c5ce7; padding-bottom: 8px; margin-bottom: 16px; }
  pre { white-space: pre-wrap; word-wrap: break-word; font-family: inherit; }
  @media print { body { margin: 0; padding: 20px; } }
</style></head><body>
<h1>${title} — ${company}</h1>
<pre>${text.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</pre>
<script>window.print();</script>
</body></html>`);
    w.document.close();
  }

  if (isPending) return <ToolsPageSkeleton width="max-w-5xl" />;

  if (!session) return null;

  const filtered = jobs.filter((j) => {
    if (tab === "ready") return j.has_tailored && j.status !== "applied" && j.status !== "interview" && j.status !== "offer" && j.status !== "rejected";
    if (tab === "applied") return j.status === "applied";
    if (tab === "interview") return j.status === "interview";
    if (tab === "offer") return j.status === "offer";
    if (tab === "rejected") return j.status === "rejected";
    return true;
  });

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "all", label: "All", count: jobs.length },
    {
      key: "ready",
      label: "Ready",
      count: jobs.filter((j) => j.has_tailored && !["applied", "interview", "offer", "rejected"].includes(j.status || "")).length,
    },
    { key: "applied", label: "Applied", count: jobs.filter((j) => j.status === "applied").length },
    { key: "interview", label: "Interview", count: jobs.filter((j) => j.status === "interview").length },
    { key: "offer", label: "Offers", count: jobs.filter((j) => j.status === "offer").length },
    { key: "rejected", label: "Rejected", count: jobs.filter((j) => j.status === "rejected").length },
  ];
  const activeTab = tabs.find((t) => t.key === tab);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <PageHeader
        className="animate-enter"
        eyebrow="Tracker"
        title="Applications"
        subtitle="Your scraped jobs with tailored resumes — copy, apply, and track"
        actions={
          jobs.length > 0 ? (
            <a href="/api/applications/export" className={LINK_BUTTON}>
              <Icon d={ICON.download} />
              Export CSV
            </a>
          ) : undefined
        }
      />

      {/* Copied toast */}
      {copied && (
        <div
          role="status"
          className="animate-enter fixed bottom-4 left-4 right-4 z-[80] flex items-center gap-2 rounded-xl border border-ctp-green/45 bg-ctp-mantle px-4 py-3 text-sm font-medium text-ctp-green shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06),0_16px_40px_-12px_rgba(0,0,0,0.7)] sm:left-auto sm:bottom-6 sm:right-6"
        >
          <Icon d={ICON.check} />
          {copied} copied!
        </div>
      )}

      {/* Filter strip */}
      <div {...enter(1)} className="animate-enter mt-8">
        <div
          role="group"
          aria-label="Filter applications"
          className="grid grid-cols-3 gap-1 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-1 shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)] sm:flex"
        >
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                aria-pressed={active}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve sm:flex-1 ${
                  active
                    ? "bg-ctp-surface0 text-ctp-text shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)]"
                    : "text-ctp-subtext0 hover:bg-ctp-base hover:text-ctp-text"
                }`}
              >
                {t.label}
                <span
                  className={`font-mono text-xs tabular-nums ${active ? "text-ctp-mauve" : "text-ctp-subtext0"}`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div {...enter(2)} className="animate-enter mt-6">
        {loading ? (
          <RowSkeleton rows={4} label="Loading applications" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Icon d={tab === "all" ? ICON.search : ICON.doc} className="h-6 w-6" />}
            title={tab === "all" ? "No applications yet" : `Nothing under ${activeTab?.label ?? tab}`}
            description={
              tab === "all"
                ? "No jobs yet. Run a search to get started!"
                : `No ${tab} jobs yet.`
            }
            action={
              tab === "all" ? (
                <Link href="/search" className={LINK_BUTTON_PRIMARY}>
                  Search Jobs
                  <Icon d={ICON.arrow} />
                </Link>
              ) : undefined
            }
          />
        ) : (
          <section aria-labelledby="apps-list">
            <SectionLabel id="apps-list" className="mb-3">
              {activeTab?.label ?? "All"} <span className="tabular-nums">({filtered.length})</span>
            </SectionLabel>
            <ul className={ROW_LIST}>
              {filtered.map((job) => {
                const chip = getStatusChip(job.status, job.has_tailored);
                return (
                  <li key={job.id} className="px-4 py-4 transition-colors duration-150 hover:bg-ctp-base/60 sm:px-5 sm:py-5">
                    <div className="flex items-start gap-3 sm:gap-4">
                      <Monogram name={job.company} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <h3 className="font-medium text-ctp-text break-words">{job.title}</h3>
                          <StatusChip status={chip.status} label={chip.label} />
                        </div>
                        <p className="mt-0.5 text-sm text-ctp-subtext0 break-words">
                          <span className="text-ctp-subtext1">{job.company}</span>
                          {job.location && <> · {job.location}</>}
                          {job.salary && <span className="text-ctp-green"> · {job.salary}</span>}
                        </p>
                        {job.applied_at && (
                          <p className="mt-1 font-mono text-xs tabular-nums text-ctp-subtext0">
                            Applied <time dateTime={job.applied_at}>{new Date(job.applied_at).toLocaleDateString()}</time>
                          </p>
                        )}
                        {job.notes && (
                          <p className="mt-2 flex items-start gap-2 border-l-2 border-ctp-surface2 pl-2.5 text-sm text-ctp-subtext0 break-words">
                            <Icon d={ICON.note} className="mt-0.5 h-3.5 w-3.5" />
                            <span className="min-w-0">{job.notes}</span>
                          </p>
                        )}
                      </div>
                      {job.score && <GradeMark grade={job.score} />}
                    </div>

                    {/* Full width on phones, aligned under the title from sm up. */}
                    <div className="mt-3 flex flex-wrap items-center gap-2 sm:pl-14">
                      {job.has_tailored && (
                        <button type="button" className={`${ACTION} flex-1 sm:flex-none`} onClick={() => setViewJob(job)}>
                          <Icon d={ICON.doc} className="h-3.5 w-3.5" />
                          Resume
                        </button>
                      )}
                      <button
                        type="button"
                        className={`${ACTION} flex-1 sm:flex-none`}
                        onClick={() => router.push(`/evaluate?url=${encodeURIComponent(job.url)}`)}
                      >
                        <Icon d={ICON.gauge} className="h-3.5 w-3.5" />
                        Evaluate
                      </button>
                      <button
                        type="button"
                        className={`${ACTION} flex-1 sm:flex-none`}
                        onClick={() => router.push(`/interview-prep?jobId=${encodeURIComponent(job.id)}`)}
                      >
                        <Icon d={ICON.chat} className="h-3.5 w-3.5" />
                        Prep
                      </button>
                      <button
                        type="button"
                        className={`${ACTION_ACCENT} flex-1 sm:flex-none`}
                        onClick={() => {
                          setCareerOpsJob({ url: job.url, company: job.company, title: job.title });
                          setShowCareerOps(true);
                        }}
                      >
                        <Icon d={ICON.bolt} className="h-3.5 w-3.5" />
                        Apply
                      </button>
                      <label className="flex w-full items-center gap-2.5 sm:ml-auto sm:w-auto">
                        <span className={LABEL}>Status</span>
                        <Select
                          value={job.status || "new"}
                          onChange={(e) => updateStatus(job.id, e.target.value)}
                          className="flex-1 sm:!w-36 sm:flex-none sm:!min-h-[36px] sm:!py-1.5"
                        >
                          {STATUSES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </Select>
                      </label>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      {/* Career-Ops Panel */}
      <CareerOpsPanel
        open={showCareerOps}
        onClose={() => setShowCareerOps(false)}
        queuedJob={careerOpsJob}
      />

      {/* Resume Modal */}
      {viewJob && (
        <ToolsDialog
          label={`Tailored resume: ${viewJob.title}`}
          onClose={closeView}
          header={
            <div className="flex min-w-0 items-center gap-3">
              <Monogram name={viewJob.company} className="hidden sm:inline-flex" />
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold tracking-tight text-ctp-text break-words">
                  {viewJob.title}
                </h2>
                <p className="text-sm text-ctp-subtext0 break-words">
                  {viewJob.company}
                  {viewJob.location && ` · ${viewJob.location}`}
                </p>
              </div>
            </div>
          }
        >
          <div className="space-y-8">
            <a
              href={viewJob.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`${LINK_BUTTON_PRIMARY} w-full sm:w-auto`}
            >
              Apply Now
              <Icon d={ICON.external} />
            </a>

            {viewJob.tailored_resume && (
              <section>
                <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <SectionLabel as="h3" className="flex-1" tone="mauve">
                    Tailored Resume
                  </SectionLabel>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={`${ACTION} flex-1 sm:flex-none`}
                      onClick={() => copyToClipboard(viewJob.tailored_resume!, "Resume")}
                    >
                      <Icon d={copied === "Resume" ? ICON.check : ICON.copy} className="h-3.5 w-3.5" />
                      {copied === "Resume" ? "Copied!" : "Copy"}
                    </button>
                    <button
                      type="button"
                      className={`${ACTION} flex-1 sm:flex-none`}
                      onClick={() => downloadAsPDF(viewJob.tailored_resume!, viewJob.title, viewJob.company)}
                    >
                      <Icon d={ICON.download} className="h-3.5 w-3.5" />
                      PDF
                    </button>
                    <button
                      type="button"
                      className={`${ACTION} flex-1 sm:flex-none`}
                      onClick={() =>
                        downloadAsTxt(viewJob.tailored_resume!, `Resume_${viewJob.company.replace(/\s+/g, "_")}.txt`)
                      }
                    >
                      <Icon d={ICON.doc} className="h-3.5 w-3.5" />
                      TXT
                    </button>
                  </div>
                </div>
                <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-ctp-surface1 bg-ctp-base p-4 font-sans text-sm leading-relaxed text-ctp-subtext1 sm:p-5">
                  {viewJob.tailored_resume}
                </pre>
              </section>
            )}

            {viewJob.cover_letter && (
              <section>
                <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <SectionLabel as="h3" className="flex-1" tone="mauve">
                    Cover Letter
                  </SectionLabel>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={`${ACTION} flex-1 sm:flex-none`}
                      onClick={() => copyToClipboard(viewJob.cover_letter!, "Cover Letter")}
                    >
                      <Icon d={copied === "Cover Letter" ? ICON.check : ICON.copy} className="h-3.5 w-3.5" />
                      {copied === "Cover Letter" ? "Copied!" : "Copy"}
                    </button>
                    <button
                      type="button"
                      className={`${ACTION} flex-1 sm:flex-none`}
                      onClick={() =>
                        downloadAsPDF(viewJob.cover_letter!, `Cover Letter - ${viewJob.title}`, viewJob.company)
                      }
                    >
                      <Icon d={ICON.download} className="h-3.5 w-3.5" />
                      PDF
                    </button>
                    <button
                      type="button"
                      className={`${ACTION} flex-1 sm:flex-none`}
                      onClick={() =>
                        downloadAsTxt(viewJob.cover_letter!, `CoverLetter_${viewJob.company.replace(/\s+/g, "_")}.txt`)
                      }
                    >
                      <Icon d={ICON.doc} className="h-3.5 w-3.5" />
                      TXT
                    </button>
                  </div>
                </div>
                <div className="border-l-2 border-ctp-mauve/60 pl-4 sm:pl-5">
                  <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-sans text-[15px] leading-7 text-ctp-subtext1">
                    {viewJob.cover_letter}
                  </pre>
                </div>
              </section>
            )}

            {/* Notes */}
            <section>
              <div className="mb-3 flex items-center gap-3">
                <SectionLabel as="h3" className="flex-1">
                  Notes
                </SectionLabel>
                {editingNotes !== viewJob.id && (
                  <button
                    type="button"
                    className={ACTION}
                    onClick={() => {
                      setEditingNotes(viewJob.id);
                      setNoteDraft(viewJob.notes || "");
                    }}
                  >
                    <Icon d={viewJob.notes ? ICON.note : ICON.plus} className="h-3.5 w-3.5" />
                    {viewJob.notes ? "Edit" : "Add Note"}
                  </button>
                )}
              </div>
              {editingNotes === viewJob.id ? (
                <div className="space-y-3">
                  <label htmlFor="job-notes" className="sr-only">
                    Notes
                  </label>
                  <Textarea
                    id="job-notes"
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Interview date, contact info, things to remember..."
                  />
                  <div className="flex gap-2">
                    <Button
                      onClick={() => {
                        saveNotes(viewJob.id, noteDraft);
                        setViewJob({ ...viewJob, notes: noteDraft });
                      }}
                    >
                      Save Note
                    </Button>
                    <Button variant="ghost" onClick={() => setEditingNotes(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : viewJob.notes ? (
                <p className="whitespace-pre-wrap break-words rounded-xl border border-ctp-surface1 bg-ctp-base p-4 text-sm leading-relaxed text-ctp-subtext1">
                  {viewJob.notes}
                </p>
              ) : (
                <p className="text-sm text-ctp-subtext0">
                  No notes yet — click &quot;Add Note&quot; to save interview
                  dates, contacts, etc.
                </p>
              )}
            </section>

            {/* Quick Actions */}
            <div className="flex flex-col gap-3 border-t border-ctp-surface1 pt-5 sm:flex-row sm:items-center">
              <label className="flex flex-1 items-center gap-3">
                <span className={LABEL}>Status:</span>
                <Select
                  value={viewJob.status || "new"}
                  onChange={(e) => {
                    updateStatus(viewJob.id, e.target.value);
                    setViewJob({ ...viewJob, status: e.target.value });
                  }}
                  className="flex-1 sm:!w-44 sm:flex-none"
                >
                  {STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </label>
              {viewJob.status !== "applied" && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    updateStatus(viewJob.id, "applied");
                    setViewJob({ ...viewJob, status: "applied" });
                  }}
                >
                  <Icon d={ICON.check} />
                  Mark Applied
                </Button>
              )}
            </div>
          </div>
        </ToolsDialog>
      )}
    </div>
  );
}
