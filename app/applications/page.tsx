"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Badge } from "@/components/ui";

interface ScrapedJob {
  id: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  url: string;
  score: string | null;
  status: string | null; // from tailored_applications
  tailored_resume?: string;
  cover_letter?: string;
  scraped_at: string;
  has_tailored: boolean;
}

function scoreColor(score: string | null): "green" | "blue" | "yellow" | "peach" | "red" | "default" {
  if (!score) return "default";
  const s = score.toUpperCase();
  if (s === "A") return "green";
  if (s === "B") return "blue";
  if (s === "C") return "yellow";
  if (s === "D") return "peach";
  if (s === "F") return "red";
  return "default";
}

function statusColor(status: string | null, hasTailored: boolean): "green" | "blue" | "default" {
  if (status === "applied") return "green";
  if (hasTailored) return "blue";
  return "default";
}

type Tab = "all" | "ready" | "applied";

export default function ApplicationsPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [jobs, setJobs] = useState<ScrapedJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("all");
  const [viewJob, setViewJob] = useState<ScrapedJob | null>(null);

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

  async function markApplied(jobId: string) {
    await fetch(`/api/scraped-jobs/${jobId}/applied`, { method: "POST" });
    setJobs((prev) =>
      prev.map((j) => (j.id === jobId ? { ...j, status: "applied" } : j))
    );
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
    if (tab === "ready") return j.has_tailored && j.status !== "applied";
    if (tab === "applied") return j.status === "applied";
    return true;
  });

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "all", label: "All", count: jobs.length },
    { key: "ready", label: "Ready", count: jobs.filter((j) => j.has_tailored && j.status !== "applied").length },
    { key: "applied", label: "Applied", count: jobs.filter((j) => j.status === "applied").length },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Applications</h1>
        <p className="text-ctp-subtext0 mt-1">All scraped jobs and their tailored applications</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-ctp-surface1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors -mb-px border-b-2 ${
              tab === t.key
                ? "border-ctp-mauve text-ctp-mauve"
                : "border-transparent text-ctp-subtext0 hover:text-ctp-text"
            }`}
          >
            {t.label}
            <span className="ml-1.5 text-xs bg-ctp-surface1 px-1.5 py-0.5 rounded-full">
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
        <p className="text-ctp-subtext0 text-center py-12">
          {tab === "all"
            ? "No jobs yet. Run a search to get started."
            : `No ${tab} jobs.`}
        </p>
      ) : (
        <div className="space-y-3">
          {filtered.map((job) => (
            <Card key={job.id} className="!p-4 flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold text-ctp-text">{job.title}</h3>
                  {job.score && (
                    <Badge color={scoreColor(job.score)}>
                      Score: {job.score}
                    </Badge>
                  )}
                  <Badge color={statusColor(job.status, job.has_tailored)}>
                    {job.status === "applied"
                      ? "Applied"
                      : job.has_tailored
                      ? "Ready"
                      : "Pending"}
                  </Badge>
                </div>
                <p className="text-sm text-ctp-subtext1 mt-0.5">
                  {job.company}
                  {job.location && (
                    <span className="text-ctp-subtext0"> · {job.location}</span>
                  )}
                  {job.salary && (
                    <span className="text-ctp-green"> · {job.salary}</span>
                  )}
                </p>
              </div>
              <div className="flex gap-2 shrink-0 flex-wrap justify-end">
                {job.has_tailored && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setViewJob(job)}
                  >
                    View Resume
                  </Button>
                )}
                {job.status !== "applied" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => markApplied(job.id)}
                  >
                    Mark Applied
                  </Button>
                )}
                <a
                  href={job.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-ctp-mauve hover:underline flex items-center"
                >
                  Open
                </a>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Resume Modal */}
      {viewJob && (
        <div className="fixed inset-0 bg-black/60 flex items-start justify-center z-50 overflow-y-auto py-8">
          <div className="bg-ctp-surface0 border border-ctp-surface1 rounded-xl w-full max-w-3xl mx-4">
            <div className="flex items-center justify-between p-4 border-b border-ctp-surface1">
              <h2 className="font-bold text-lg">
                Tailored Resume — {viewJob.title}
              </h2>
              <Button variant="ghost" size="sm" onClick={() => setViewJob(null)}>
                Close
              </Button>
            </div>
            <div className="p-6 space-y-6">
              {viewJob.tailored_resume && (
                <div>
                  <h3 className="text-sm font-semibold text-ctp-subtext0 uppercase tracking-wide mb-2">
                    Tailored Resume
                  </h3>
                  <pre className="whitespace-pre-wrap text-sm bg-ctp-base rounded-lg p-4 border border-ctp-surface1 overflow-x-auto">
                    {viewJob.tailored_resume}
                  </pre>
                </div>
              )}
              {viewJob.cover_letter && (
                <div>
                  <h3 className="text-sm font-semibold text-ctp-subtext0 uppercase tracking-wide mb-2">
                    Cover Letter
                  </h3>
                  <pre className="whitespace-pre-wrap text-sm bg-ctp-base rounded-lg p-4 border border-ctp-surface1 overflow-x-auto">
                    {viewJob.cover_letter}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
