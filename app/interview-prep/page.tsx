"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Label, Monogram, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import { Select } from "@/components/autopilot-ui";
import Link from "next/link";
import {
  ButtonSpinner,
  ICON,
  Icon,
  LINK,
  LINK_BUTTON,
  SectionLabel,
  ToolsPageSkeleton,
  enter,
} from "@/components/tools-ui";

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

  if (isPending) return <ToolsPageSkeleton width="max-w-3xl" />;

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
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <PageHeader
        className="animate-enter"
        eyebrow="Practice"
        title="Interview Prep"
        subtitle="Role-specific questions, STAR prompts, and talking points from your resume"
      />

      <div {...enter(1)} className="animate-enter mt-8">
        <Panel padding="none">
          <div className="p-5 sm:p-6">
            <Label htmlFor="prep-job">Select a saved job</Label>
            <Select
              id="prep-job"
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              disabled={jobsLoading || jobs.length === 0}
              className="disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {jobsLoading && jobs.length === 0 ? (
                <option value="">Loading saved jobs…</option>
              ) : jobs.length === 0 ? (
                <option value="">No saved jobs — search first</option>
              ) : (
                jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} @ {j.company}
                    {j.status ? ` (${j.status})` : ""}
                  </option>
                ))
              )}
            </Select>
            {!jobsLoading && jobs.length === 0 && (
              <p className="mt-1.5 text-xs text-ctp-subtext0">
                Jobs you find on{" "}
                <Link href="/search" className={LINK}>
                  Search
                </Link>{" "}
                are saved here.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2 border-t border-ctp-surface1 bg-ctp-crust/40 p-5 sm:flex-row sm:flex-wrap sm:items-center sm:p-6">
            <Button onClick={handleGenerate} disabled={loading || !jobId} className="sm:min-w-[160px]">
              {loading ? <ButtonSpinner /> : <Icon d={ICON.chat} />}
              {loading ? "Generating…" : "Generate Prep"}
            </Button>
            <div className="grid grid-cols-2 gap-2 sm:ml-auto sm:flex">
              <Link href="/applications" className={LINK_BUTTON}>
                Applications
              </Link>
              <Link href="/profile" className={LINK_BUTTON}>
                Update Resume
              </Link>
            </div>
          </div>
        </Panel>
      </div>

      <div {...enter(2)} className="animate-enter mt-4 space-y-4 empty:hidden">
        {error && (
          <Notice tone="error">
            {error}
            {requiresApiKey && (
              <span className="block mt-3">
                <Link href="/settings" className={LINK_BUTTON}>
                  <Icon d={ICON.key} />
                  Add an API key in Settings
                </Link>
              </span>
            )}
          </Notice>
        )}
      </div>

      {loading && (
        <div role="status" aria-label="Generating interview prep" className="mt-8 space-y-4">
          <span className="sr-only">Generating interview prep...</span>
          <Skeleton variant="line" className="w-56 !h-6" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-ctp-surface1 bg-ctp-mantle p-5 sm:p-6">
              <Skeleton variant="line" className="w-32 !h-3" />
              <Skeleton variant="line" className="mt-4 w-full" />
              <Skeleton variant="line" className="mt-2.5 w-11/12" />
              <Skeleton variant="line" className="mt-2.5 w-4/5" />
            </div>
          ))}
        </div>
      )}

      {prep && (
        <div className="mt-10 space-y-4">
          <div className="animate-enter flex items-center gap-3">
            {meta.company && <Monogram name={meta.company} />}
            <div className="min-w-0">
              <h2 className="font-display text-xl font-semibold tracking-tight text-ctp-text break-words sm:text-2xl">
                {meta.job_title || "Interview"}
              </h2>
              {meta.company && <p className="text-sm text-ctp-subtext0 break-words">{meta.company}</p>}
            </div>
          </div>

          <Section i={1} title="Role questions" items={prep.role_questions} />
          <Section i={2} title="Behavioral (STAR)" items={prep.behavioral_questions} />
          <Section i={3} title="Company / culture" items={prep.company_questions} />
          <Section i={4} title="Suggested talking points" items={prep.suggested_answers} />
          <Section i={5} title="Tips" items={prep.tips} accent />
        </div>
      )}
    </div>
  );
}

function Section({
  i,
  title,
  items,
  accent,
}: {
  i: number;
  title: string;
  items: string[];
  accent?: boolean;
}) {
  if (!items?.length) return null;
  return (
    <div {...enter(i)} className="animate-enter">
      <Panel tone={accent ? "green" : "default"}>
        <SectionLabel as="h3" tone={accent ? "green" : "mauve"} className="mb-4">
          {title} <span className="tabular-nums text-ctp-subtext0">({items.length})</span>
        </SectionLabel>
        <ol role="list" className="space-y-3.5">
          {items.map((item, n) => (
            <li key={n} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border bg-ctp-crust font-mono text-[11px] font-semibold tabular-nums ${
                  accent ? "border-ctp-green/45 text-ctp-green" : "border-ctp-surface2 text-ctp-subtext1"
                }`}
              >
                {n + 1}
              </span>
              <p className="min-w-0 text-[15px] leading-relaxed text-ctp-subtext1 break-words">{item}</p>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}

export default function InterviewPrepPage() {
  return (
    <Suspense fallback={<ToolsPageSkeleton width="max-w-3xl" />}>
      <InterviewPrepForm />
    </Suspense>
  );
}
