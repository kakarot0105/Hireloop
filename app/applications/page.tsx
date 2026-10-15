"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Badge } from "@/components/ui";
import CareerOpsPanel from "@/components/career-ops-panel";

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
  { value: "new", label: "New", color: "default" as const },
  { value: "saved", label: "Saved", color: "blue" as const },
  { value: "applied", label: "Applied", color: "green" as const },
  { value: "interview", label: "Interview", color: "mauve" as const },
  { value: "offer", label: "Offer 🎉", color: "green" as const },
  { value: "rejected", label: "Rejected", color: "red" as const },
];

function scoreColor(
  score: string | null
): "green" | "blue" | "yellow" | "peach" | "red" | "default" {
  if (!score) return "default";
  const s = score.toUpperCase();
  if (s === "A") return "green";
  if (s === "B") return "blue";
  if (s === "C") return "yellow";
  if (s === "D") return "peach";
  if (s === "F") return "red";
  return "default";
}

function getStatusBadge(status: string | null, hasTailored: boolean) {
  if (status === "applied")
    return { label: "Applied ✓", color: "green" as const };
  if (status === "interview")
    return { label: "Interview", color: "mauve" as const };
  if (status === "offer") return { label: "Offer 🎉", color: "green" as const };
  if (status === "rejected")
    return { label: "Rejected", color: "red" as const };
  if (status === "saved") return { label: "Saved", color: "blue" as const };
  if (hasTailored) return { label: "Resume Ready", color: "blue" as const };
  return { label: "Pending", color: "default" as const };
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

  if (isPending) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session) return null;

  const filtered = jobs.filter((j) => {
    if (tab === "ready") return j.has_tailored && j.status !== "applied" && j.status !== "interview" && j.status !== "offer" && j.status !== "rejected";
    if (tab === "applied") return j.status === "applied";
    if (tab === "interview") return j.status === "interview";
    if (tab === "offer") return j.status === "offer";
    if (tab === "rejected") return j.status === "rejected";
    return true;
  });

  const tabs: { key: Tab; label: string; count: number; emoji: string }[] = [
    { key: "all", label: "All", count: jobs.length, emoji: "📋" },
    {
      key: "ready",
      label: "Ready",
      count: jobs.filter((j) => j.has_tailored && !["applied", "interview", "offer", "rejected"].includes(j.status || "")).length,
      emoji: "📄",
    },
    { key: "applied", label: "Applied", count: jobs.filter((j) => j.status === "applied").length, emoji: "✅" },
    { key: "interview", label: "Interview", count: jobs.filter((j) => j.status === "interview").length, emoji: "🎤" },
    { key: "offer", label: "Offers", count: jobs.filter((j) => j.status === "offer").length, emoji: "🎉" },
    { key: "rejected", label: "Rejected", count: jobs.filter((j) => j.status === "rejected").length, emoji: "❌" },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Applications</h1>
          <p className="text-ctp-subtext0 mt-1">
            Your scraped jobs with tailored resumes — copy, apply, and track
          </p>
        </div>
        {jobs.length > 0 && (
          <a href="/api/applications/export">
            <Button size="sm" variant="secondary">
              Export CSV
            </Button>
          </a>
        )}
      </div>

      {/* Copied Toast */}
      {copied && (
        <div className="fixed top-4 right-4 z-50 bg-ctp-green text-ctp-base px-4 py-2 rounded-lg shadow-lg text-sm font-medium animate-pulse">
          ✓ {copied} copied!
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-ctp-surface1 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-2 text-sm font-medium rounded-t-lg transition-colors -mb-px border-b-2 whitespace-nowrap flex items-center gap-1.5 ${
              tab === t.key
                ? "border-ctp-mauve text-ctp-mauve"
                : "border-transparent text-ctp-subtext0 hover:text-ctp-text"
            }`}
          >
            <span>{t.emoji}</span>
            {t.label}
            <span className="text-xs bg-ctp-surface1 px-1.5 py-0.5 rounded-full">
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="text-center py-12">
          <p className="text-ctp-subtext0 mb-4">
            {tab === "all"
              ? "No jobs yet. Run a search to get started!"
              : `No ${tab} jobs yet.`}
          </p>
          {tab === "all" && (
            <a href="/search">
              <Button>Search Jobs →</Button>
            </a>
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((job) => {
            const badge = getStatusBadge(job.status, job.has_tailored);
            return (
              <Card key={job.id} className="!p-4 bg-ctp-surface0/30 hover:bg-ctp-surface0/50 transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-ctp-text">
                        {job.title}
                      </h3>
                      {job.score && (
                        <Badge color={scoreColor(job.score)}>
                          Score: {job.score}
                        </Badge>
                      )}
                      <Badge color={badge.color}>{badge.label}</Badge>
                    </div>
                    <p className="text-sm text-ctp-subtext1 mt-0.5">
                      {job.company}
                      {job.location && (
                        <span className="text-ctp-subtext0">
                          {" "}
                          · {job.location}
                        </span>
                      )}
                      {job.salary && (
                        <span className="text-ctp-green">
                          {" "}
                          · {job.salary}
                        </span>
                      )}
                    </p>
                    {job.applied_at && (
                      <p className="text-xs text-ctp-subtext0 mt-1">
                        Applied {new Date(job.applied_at).toLocaleDateString()}
                      </p>
                    )}
                    {job.notes && (
                      <p className="text-xs text-ctp-subtext0 mt-1 italic border-l-2 border-ctp-surface2 pl-2">
                        📝 {job.notes}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2 shrink-0 flex-wrap sm:justify-end items-center w-full sm:w-auto mt-2 sm:mt-0 pt-3 sm:pt-0 border-t border-ctp-surface1 sm:border-0">
                    {/* View Resume */}
                    {job.has_tailored && (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="flex-1 sm:flex-none"
                        onClick={() => setViewJob(job)}
                      >
                        Resume
                      </Button>
                    )}

                    {/* Evaluate */}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => router.push(`/evaluate?url=${encodeURIComponent(job.url)}`)}
                    >
                      Evaluate
                    </Button>

                    {/* Interview Prep */}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        router.push(`/interview-prep?jobId=${encodeURIComponent(job.id)}`)
                      }
                    >
                      Prep
                    </Button>

                    {/* career-ops */}
                    <Button
                      size="sm"
                      onClick={() => {
                        setCareerOpsJob({ url: job.url, company: job.company, title: job.title });
                        setShowCareerOps(true);
                      }}
                    >
                      ⚡ Apply
                    </Button>

                    {/* Status Dropdown */}
                    <select
                      value={job.status || "new"}
                      onChange={(e) => updateStatus(job.id, e.target.value)}
                      className="text-xs px-2 py-1.5 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text focus:outline-none focus:ring-1 focus:ring-ctp-mauve/50"
                    >
                      {STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Career-Ops Panel */}
      <CareerOpsPanel
        open={showCareerOps}
        onClose={() => setShowCareerOps(false)}
        queuedJob={careerOpsJob}
      />

      {/* Resume Modal */}
      {viewJob && (
        <div className="fixed inset-0 bg-black/60 flex items-start justify-center z-50 overflow-y-auto py-8">
          <div className="bg-ctp-surface0 border border-ctp-surface1 rounded-xl w-full max-w-3xl mx-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 border-b border-ctp-surface1">
              <div>
                <h2 className="font-bold text-lg">
                  {viewJob.title}
                </h2>
                <p className="text-sm text-ctp-subtext0">
                  {viewJob.company}
                  {viewJob.location && ` · ${viewJob.location}`}
                </p>
              </div>
              <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center w-full sm:w-auto mt-3 sm:mt-0 justify-end">
                <a
                  href={viewJob.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto"
                >
                  <Button size="sm" className="w-full sm:w-auto">
                    Apply Now ↗
                  </Button>
                </a>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setViewJob(null)}
                >
                  ✕
                </Button>
              </div>
            </div>
              <div className="p-4 sm:p-6 space-y-6">
                {viewJob.tailored_resume && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-3 gap-2">
                      <h3 className="text-sm font-semibold text-ctp-subtext0 uppercase tracking-wide">
                        Tailored Resume
                      </h3>
                      <div className="flex flex-wrap gap-1.5 w-full sm:w-auto">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          copyToClipboard(viewJob.tailored_resume!, "Resume")
                        }
                        className="flex-1 sm:flex-none"
                      >
                        {copied === "Resume" ? "✓ Copied!" : "📋 Copy"}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          downloadAsPDF(viewJob.tailored_resume!, viewJob.title, viewJob.company)
                        }
                      >
                        📥 PDF
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          downloadAsTxt(viewJob.tailored_resume!, `Resume_${viewJob.company.replace(/\s+/g, "_")}.txt`)
                        }
                      >
                        📄 TXT
                      </Button>
                    </div>
                  </div>
                  <pre className="whitespace-pre-wrap text-sm bg-ctp-base rounded-lg p-4 border border-ctp-surface1 overflow-x-auto max-h-96 overflow-y-auto">
                    {viewJob.tailored_resume}
                  </pre>
                </div>
              )}
              {viewJob.cover_letter && (
                <div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-3 gap-2">
                    <h3 className="text-sm font-semibold text-ctp-subtext0 uppercase tracking-wide">
                      Cover Letter
                    </h3>
                    <div className="flex flex-wrap gap-1.5 w-full sm:w-auto">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          copyToClipboard(viewJob.cover_letter!, "Cover Letter")
                        }
                        className="flex-1 sm:flex-none"
                      >
                        {copied === "Cover Letter" ? "✓ Copied!" : "📋 Copy"}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          downloadAsPDF(viewJob.cover_letter!, `Cover Letter - ${viewJob.title}`, viewJob.company)
                        }
                      >
                        📥 PDF
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          downloadAsTxt(viewJob.cover_letter!, `CoverLetter_${viewJob.company.replace(/\s+/g, "_")}.txt`)
                        }
                      >
                        📄 TXT
                      </Button>
                    </div>
                  </div>
                  <pre className="whitespace-pre-wrap text-sm bg-ctp-base rounded-lg p-4 border border-ctp-surface1 overflow-x-auto max-h-96 overflow-y-auto">
                    {viewJob.cover_letter}
                  </pre>
                </div>
              )}

              {/* Notes Section */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-ctp-subtext0 uppercase tracking-wide">
                    📝 Notes
                  </h3>
                  {editingNotes !== viewJob.id && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingNotes(viewJob.id);
                        setNoteDraft(viewJob.notes || "");
                      }}
                    >
                      {viewJob.notes ? "Edit" : "Add Note"}
                    </Button>
                  )}
                </div>
                {editingNotes === viewJob.id ? (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Interview date, contact info, things to remember..."
                      className="w-full px-3 py-2 rounded-lg bg-ctp-base border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 text-sm"
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => {
                          saveNotes(viewJob.id, noteDraft);
                          setViewJob({ ...viewJob, notes: noteDraft });
                        }}
                      >
                        Save Note
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingNotes(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : viewJob.notes ? (
                  <p className="text-sm text-ctp-subtext1 bg-ctp-base rounded-lg p-3 border border-ctp-surface1 italic">
                    {viewJob.notes}
                  </p>
                ) : (
                  <p className="text-xs text-ctp-subtext0 italic">
                    No notes yet — click &quot;Add Note&quot; to save interview
                    dates, contacts, etc.
                  </p>
                )}
              </div>

              {/* Quick Actions */}
              <div className="flex items-center gap-2 pt-4 border-t border-ctp-surface1">
                <span className="text-sm text-ctp-subtext0">Status:</span>
                <select
                  value={viewJob.status || "new"}
                  onChange={(e) => {
                    updateStatus(viewJob.id, e.target.value);
                    setViewJob({ ...viewJob, status: e.target.value });
                  }}
                  className="text-sm px-3 py-1.5 rounded-lg bg-ctp-base border border-ctp-surface1 text-ctp-text focus:outline-none focus:ring-1 focus:ring-ctp-mauve/50"
                >
                  {STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                {viewJob.status !== "applied" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      updateStatus(viewJob.id, "applied");
                      setViewJob({ ...viewJob, status: "applied" });
                    }}
                  >
                    ✓ Mark Applied
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
