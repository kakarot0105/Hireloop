"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Card, Badge } from "@/components/ui";
import Link from "next/link";

interface JobOption {
  id: string;
  title: string;
  company: string;
  status: string | null;
}

interface PrepResult {
  role_questions: string[];
  behavioral_questions: string[];
  company_questions: string[];
  suggested_answers: string[];
  tips: string[];
}

function InterviewPrepForm() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [jobs, setJobs] = useState<JobOption[]>([]);
  const [jobId, setJobId] = useState(searchParams.get("jobId") || "");
  const [loading, setLoading] = useState(false);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [error, setError] = useState("");
  const [requiresApiKey, setRequiresApiKey] = useState(false);
  const [prep, setPrep] = useState<PrepResult | null>(null);
  const [meta, setMeta] = useState<{ job_title?: string; company?: string }>({});

  useEffect(() => {
    if (!isPending && !session) router.push("/login");
  }, [isPending, session, router]);

  useEffect(() => {
    if (!session) return;
    const preselected = searchParams.get("jobId") || "";
    fetch("/api/scraped-jobs")
      .then((r) => r.json())
      .then((d) => {
        const list: JobOption[] = (d.jobs || []).map(
          (j: { id: string; title: string; company: string; status: string | null }) => ({
            id: j.id,
            title: j.title,
            company: j.company,
            status: j.status,
          })
        );
        setJobs(list);
        setJobId((current) => {
          if (current && list.some((j) => j.id === current)) return current;
          if (preselected && list.some((j) => j.id === preselected)) return preselected;
          return list[0]?.id || "";
        });
      })
      .catch(() => {})
      .finally(() => setJobsLoading(false));
  }, [session, searchParams]);

  if (isPending) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session) return null;

  async function handleGenerate() {
    if (!jobId) return;
    setLoading(true);
    setError("");
    setRequiresApiKey(false);
    setPrep(null);

    try {
      const res = await fetch("/api/interview-prep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || data.error || "Failed to generate prep");
        setRequiresApiKey(Boolean(data.requiresApiKey));
        return;
      }
      setPrep(data.prep);
      setMeta({ job_title: data.job_title, company: data.company });
    } catch {
      setError("Network error — try again");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Interview Prep</h1>
        <p className="text-ctp-subtext0 mt-1">
          Role-specific questions, STAR prompts, and talking points from your resume
        </p>
      </div>

      <Card className="space-y-4 mb-6">
        <label className="block text-sm text-ctp-subtext1">
          Select a saved job
          <select
            value={jobId}
            onChange={(e) => setJobId(e.target.value)}
            disabled={jobsLoading || jobs.length === 0}
            className="mt-1 w-full px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text focus:outline-none focus:ring-1 focus:ring-ctp-mauve/50"
          >
            {jobs.length === 0 ? (
              <option value="">No saved jobs — search first</option>
            ) : (
              jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} @ {j.company}
                  {j.status ? ` (${j.status})` : ""}
                </option>
              ))
            )}
          </select>
        </label>

        <div className="flex flex-wrap gap-2">
          <Button onClick={handleGenerate} disabled={loading || !jobId}>
            {loading ? "Generating…" : "Generate Prep"}
          </Button>
          <Link href="/applications">
            <Button variant="secondary">Applications</Button>
          </Link>
          <Link href="/profile">
            <Button variant="secondary">Update Resume</Button>
          </Link>
        </div>

        {error && (
          <div className="text-sm text-ctp-red bg-ctp-red/10 border border-ctp-red/30 rounded-lg px-3 py-2">
            {error}
            {requiresApiKey && (
              <span className="block mt-1">
                <Link href="/settings" className="underline text-ctp-mauve">
                  Add an API key in Settings
                </Link>
              </span>
            )}
          </div>
        )}
      </Card>

      {prep && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-semibold">
              {meta.job_title || "Interview"} 
            </h2>
            {meta.company && <Badge color="blue">{meta.company}</Badge>}
          </div>

          <Section title="Role questions" items={prep.role_questions} />
          <Section title="Behavioral (STAR)" items={prep.behavioral_questions} />
          <Section title="Company / culture" items={prep.company_questions} />
          <Section title="Suggested talking points" items={prep.suggested_answers} />
          <Section title="Tips" items={prep.tips} accent />
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  items,
  accent,
}: {
  title: string;
  items: string[];
  accent?: boolean;
}) {
  if (!items?.length) return null;
  return (
    <Card>
      <h3
        className={`text-sm font-semibold mb-3 ${
          accent ? "text-ctp-green" : "text-ctp-mauve"
        }`}
      >
        {title}
      </h3>
      <ol className="space-y-2 list-decimal list-inside">
        {items.map((item, i) => (
          <li key={i} className="text-sm text-ctp-subtext1 leading-relaxed">
            {item}
          </li>
        ))}
      </ol>
    </Card>
  );
}

export default function InterviewPrepPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <InterviewPrepForm />
    </Suspense>
  );
}
