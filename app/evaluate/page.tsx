"use client";

import Link from "next/link";
import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Textarea, Label, Input, Badge, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import {
  ButtonSpinner,
  GradeMark,
  ICON,
  Icon,
  LABEL,
  LINK_BUTTON,
  SectionLabel,
  ToolsPageSkeleton,
  enter,
} from "@/components/tools-ui";

interface Evaluation {
  score?: unknown;
  summary?: unknown;
  pros?: unknown;
  cons?: unknown;
  salary?: unknown;
  recommendation?: unknown;
}

/** The result is kept as the same JSON text as before (Save to tracker reads it); this only reads it for display. */
function parseEvaluation(text: string): Evaluation | null {
  if (!text.trim().startsWith("{")) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Evaluation) : null;
  } catch {
    return null;
  }
}

function asText(v: unknown): string {
  if (v === null || v === undefined) return "";
  return typeof v === "string" ? v : JSON.stringify(v);
}

function asList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(asText).filter(Boolean);
  const t = asText(v);
  return t ? [t] : [];
}

function EvaluationView({ ev }: { ev: Evaluation }) {
  const score = asText(ev.score);
  const summary = asText(ev.summary);
  const pros = asList(ev.pros);
  const cons = asList(ev.cons);
  const salary = asText(ev.salary);
  const recommendation = asText(ev.recommendation);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4 sm:gap-5">
        {score && <GradeMark grade={score} size="lg" label="Fit" />}
        <div className="min-w-0 flex-1">
          <p className={LABEL}>Summary</p>
          <p className="mt-1.5 font-display text-lg font-semibold leading-snug tracking-tight text-ctp-text break-words sm:text-xl">
            {summary || "—"}
          </p>
        </div>
      </div>

      <div className="grid gap-px overflow-hidden rounded-xl border border-ctp-surface1 bg-ctp-surface1 md:grid-cols-2">
        <div className="bg-ctp-base p-4 sm:p-5">
          <SectionLabel as="h3" tone="green" className="mb-3">
            Pros <span className="tabular-nums text-ctp-subtext0">({pros.length})</span>
          </SectionLabel>
          {pros.length ? (
            <ul className="space-y-2.5">
              {pros.map((p, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed text-ctp-subtext1 break-words">
                  <Icon d={ICON.plus} className="mt-0.5 h-4 w-4 text-ctp-green" />
                  <span className="min-w-0">{p}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ctp-subtext0">None listed.</p>
          )}
        </div>
        <div className="bg-ctp-base p-4 sm:p-5">
          <SectionLabel as="h3" tone="peach" className="mb-3">
            Cons <span className="tabular-nums text-ctp-subtext0">({cons.length})</span>
          </SectionLabel>
          {cons.length ? (
            <ul className="space-y-2.5">
              {cons.map((c, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed text-ctp-subtext1 break-words">
                  <Icon d={ICON.minus} className="mt-0.5 h-4 w-4 text-ctp-peach" />
                  <span className="min-w-0">{c}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ctp-subtext0">None listed.</p>
          )}
        </div>
      </div>

      <dl className="grid gap-px overflow-hidden rounded-xl border border-ctp-surface1 bg-ctp-surface1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="bg-ctp-base p-4 sm:p-5">
          <dt className={LABEL}>Salary</dt>
          <dd className="mt-1.5 font-mono text-sm tabular-nums text-ctp-text break-words">{salary || "—"}</dd>
        </div>
        <div className="bg-ctp-base p-4 sm:p-5">
          <dt className={LABEL}>Recommendation</dt>
          <dd className="mt-1.5 text-sm leading-relaxed text-ctp-text break-words">{recommendation || "—"}</dd>
        </div>
      </dl>
    </div>
  );
}

function EvaluateForm() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [jobUrl, setJobUrl] = useState(searchParams.get("url") || "");
  const [jobDescription, setJobDescription] = useState("");
  const [userProfile, setUserProfile] = useState("");
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [requiresApiKey, setRequiresApiKey] = useState(false);
  const [remainingFree, setRemainingFree] = useState<number | null>(null);
  const [isFreeTier, setIsFreeTier] = useState(false);
  const resultRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (!isPending && !session) {
      router.push("/");
    }
  }, [isPending, session, router]);

  // Pre-load saved resume
  useEffect(() => {
    if (session) {
      fetch("/api/profile")
        .then((r) => r.json())
        .then((d) => {
          if (d.resume_text) setUserProfile(d.resume_text);
        })
        .catch(() => {});
    }
  }, [session]);

  if (isPending) return <ToolsPageSkeleton />;

  if (!session) return null;

  async function handleEvaluate() {
    if (!jobDescription.trim() && !jobUrl.trim()) return;

    setLoading(true);
    setResult("");
    setSaved(false);
    setError("");
    setRequiresApiKey(false);

    try {
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobUrl: jobUrl || undefined,
          jobDescription: jobDescription || undefined,
          userProfile: userProfile || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.message || data.error || "Evaluation failed");
        setRequiresApiKey(data.requiresApiKey || false);
        setRemainingFree(data.remainingFreeEvaluations ?? null);
        setLoading(false);
        return;
      }

      setRemainingFree(data.remainingFreeEvaluations ?? null);
      setIsFreeTier(data.freeTier || false);

      // API returns JSON (not a stream)
      const formatted = JSON.stringify(
        {
          score: data.score,
          summary: data.summary,
          pros: data.pros,
          cons: data.cons,
          salary: data.salary,
          recommendation: data.recommendation,
        },
        null,
        2
      );
      setResult(formatted);
      if (resultRef.current) {
        resultRef.current.scrollTop = resultRef.current.scrollHeight;
      }
    } catch (err) {
      setResult(
        `Error: ${err instanceof Error ? err.message : "Request failed"}`
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    // Try to parse JSON result for structured data
    let company = null;
    let role = null;
    let score = null;
    try {
      const jsonMatch = result.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        score = parsed.score || null;
        role = parsed.summary ? parsed.summary.slice(0, 60) : null;
      }
    } catch {
      // Fallback regex
      const companyMatch = result.match(/(?:company)[:\s]*([^\n|]+)/i);
      const roleMatch = result.match(/(?:role|title)[:\s]*([^\n|]+)/i);
      const scoreMatch = result.match(/"score"[:\s]*"([A-F])"/i);
      company = companyMatch?.[1]?.trim() || null;
      role = roleMatch?.[1]?.trim() || null;
      score = scoreMatch?.[1]?.trim() || null;
    }

    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company,
          role,
          score,
          job_description: jobDescription || jobUrl,
          evaluation_report: result,
        }),
      });

      if (res.ok) {
        setSaved(true);
      }
    } catch {
      // silently fail
    }
  }

  const evaluation = result ? parseEvaluation(result) : null;
  const resultIsError = !!result && !evaluation && result.startsWith("Error:");

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <PageHeader
        className="animate-enter"
        eyebrow="Fit check"
        title="Evaluate Job Offer"
        subtitle="Paste a job URL or description to get an A-F evaluation"
      />
      {((remainingFree !== null && remainingFree > 0) || (isFreeTier && remainingFree === 0)) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {remainingFree !== null && remainingFree > 0 && (
            <Badge color="green">
              <span className="tabular-nums">{remainingFree}</span> free evaluation{remainingFree !== 1 ? "s" : ""} remaining
            </Badge>
          )}
          {isFreeTier && remainingFree === 0 && <Badge color="red">Free tier exhausted</Badge>}
        </div>
      )}

      <div {...enter(1)} className="animate-enter mt-8">
        <Panel padding="none">
          <div className="space-y-6 p-5 sm:p-6">
            <div>
              <Label htmlFor="url">
                Job URL <span className="font-normal text-ctp-subtext0">(Firecrawl will scrape it automatically)</span>
              </Label>
              <Input
                id="url"
                type="url"
                placeholder="https://www.linkedin.com/jobs/view/..."
                value={jobUrl}
                onChange={(e) => setJobUrl(e.target.value)}
                disabled={loading}
                className="font-mono disabled:opacity-50"
              />
            </div>

            <div>
              <Label htmlFor="jd">
                Job Description <span className="font-normal text-ctp-subtext0">(paste if no URL, or to supplement)</span>
              </Label>
              <Textarea
                id="jd"
                rows={10}
                placeholder="Paste the full job description here..."
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                disabled={loading}
                className="disabled:opacity-50"
              />
            </div>

            <div>
              <Label htmlFor="profile">
                Your Resume <span className="font-normal text-ctp-subtext0">(auto-loaded from Profile — edit here to override)</span>
              </Label>
              <Textarea
                id="profile"
                rows={6}
                placeholder="Paste your CV or experience summary..."
                value={userProfile}
                onChange={(e) => setUserProfile(e.target.value)}
                disabled={loading}
                className="disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-ctp-surface1 bg-ctp-crust/40 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <p className="text-xs text-ctp-subtext0">Scores run from A (strong fit) to F.</p>
            <Button
              onClick={handleEvaluate}
              disabled={loading || (!jobDescription.trim() && !jobUrl.trim())}
              size="lg"
              className="w-full sm:w-auto sm:min-w-[160px]"
            >
              {loading ? <ButtonSpinner /> : <Icon d={ICON.gauge} />}
              {loading ? "Evaluating..." : "Evaluate"}
            </Button>
          </div>
        </Panel>
      </div>

      <div className="mt-6 space-y-6 empty:hidden">
        {/* Error Display */}
        {error && (
          <Notice tone="error" title={error}>
            {requiresApiKey && (
              <Link href="/settings" className={`${LINK_BUTTON} mt-2`}>
                <Icon d={ICON.key} />
                Go to Settings
                <Icon d={ICON.arrow} />
              </Link>
            )}
          </Notice>
        )}

        {loading && (
          <div role="status" aria-label="Evaluating" className="rounded-xl border border-ctp-surface1 bg-ctp-mantle p-5 sm:p-6">
            <span className="sr-only">Evaluating...</span>
            <div className="flex items-start gap-4">
              <Skeleton className="h-16 w-16 shrink-0 !rounded-2xl" />
              <div className="flex-1 space-y-2.5 pt-1">
                <Skeleton variant="line" className="w-20 !h-3" />
                <Skeleton variant="line" className="w-full !h-5" />
                <Skeleton variant="line" className="w-2/3 !h-5" />
              </div>
            </div>
            <Skeleton className="mt-6 h-32" />
          </div>
        )}

        {result && resultIsError && <Notice tone="error">{result}</Notice>}

        {result && !resultIsError && (
          <div className="animate-enter">
            <Panel
              eyebrow="Evaluation"
              title="Evaluation Result"
              action={
                !saved ? (
                  <Button variant="secondary" onClick={handleSave} className="sm:!min-h-[36px] sm:!py-1.5">
                    Save to tracker
                  </Button>
                ) : (
                  <span className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-ctp-green sm:min-h-[36px]">
                    <Icon d={ICON.check} />
                    Saved
                  </span>
                )
              }
            >
              {evaluation ? (
                <EvaluationView ev={evaluation} />
              ) : (
                <pre
                  ref={resultRef}
                  className="max-h-[600px] overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-ctp-surface1 bg-ctp-base p-4 text-sm leading-relaxed text-ctp-text"
                >
                  {result}
                </pre>
              )}
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}

export default function EvaluatePage() {
  return (
    <Suspense fallback={<ToolsPageSkeleton />}>
      <EvaluateForm />
    </Suspense>
  );
}
