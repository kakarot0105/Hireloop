"use client";

import Link from "next/link";
import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { Button, Textarea, Label, Badge, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import {
  ButtonSpinner,
  ICON,
  Icon,
  LINK_BUTTON,
  ToolsPageSkeleton,
  enter,
} from "@/components/tools-ui";

export default function CVGeneratorPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [jobDescription, setJobDescription] = useState("");
  const [cvContent, setCvContent] = useState("");
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);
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

  if (isPending) return <ToolsPageSkeleton width="max-w-5xl" />;

  if (!session) return null;

  async function handleGenerate() {
    if (!jobDescription.trim() || !cvContent.trim()) return;

    setLoading(true);
    setResult("");
    setError("");
    setRequiresApiKey(false);

    try {
      const res = await fetch("/api/generate-cv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobDescription, cvContent }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.message || data.error || "Failed to generate CV");
        setRequiresApiKey(data.requiresApiKey || false);
        setRemainingFree(data.remainingFreeCV ?? null);
        setLoading(false);
        return;
      }

      setResult(data.cv || "");
      setRemainingFree(data.remainingFreeCV ?? null);
      setIsFreeTier(data.freeTier || false);

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        setResult("Error: No response stream");
        setLoading(false);
        return;
      }

      let accumulated = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });
        setResult(accumulated);
        if (resultRef.current) {
          resultRef.current.scrollTop = resultRef.current.scrollHeight;
        }
      }
    } catch (err) {
      setResult(
        `Error: ${err instanceof Error ? err.message : "Request failed"}`
      );
    } finally {
      setLoading(false);
    }
  }

  function handleCopy() {
    navigator.clipboard.writeText(result);
  }

  const resultIsError = result.startsWith("Error:");

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <PageHeader
        className="animate-enter"
        eyebrow="Resume"
        title="CV Generator"
        subtitle="Generate a tailored, ATS-optimized CV for any job description"
      />
      {((remainingFree !== null && remainingFree > 0) || (isFreeTier && remainingFree === 0)) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {remainingFree !== null && remainingFree > 0 && (
            <Badge color="green">
              <span className="tabular-nums">{remainingFree}</span> free CV generation{remainingFree !== 1 ? "s" : ""} remaining
            </Badge>
          )}
          {isFreeTier && remainingFree === 0 && <Badge color="red">Free tier exhausted</Badge>}
        </div>
      )}

      <div {...enter(1)} className="animate-enter mt-8">
        <Panel padding="none">
          <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-2">
            <div>
              <Label htmlFor="jd">Job Description</Label>
              <Textarea
                id="jd"
                rows={12}
                placeholder="Paste the job description you want to tailor your CV for..."
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                disabled={loading}
                className="disabled:opacity-50"
              />
            </div>

            <div>
              <Label htmlFor="cv">Your Current CV</Label>
              <Textarea
                id="cv"
                rows={12}
                placeholder="Paste your current CV or experience summary..."
                value={cvContent}
                onChange={(e) => setCvContent(e.target.value)}
                disabled={loading}
                className="disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-ctp-surface1 bg-ctp-crust/40 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <p className="text-xs text-ctp-subtext0">Both fields are needed.</p>
            <Button
              onClick={handleGenerate}
              disabled={loading || !jobDescription.trim() || !cvContent.trim()}
              size="lg"
              className="w-full sm:w-auto sm:min-w-[200px]"
            >
              {loading ? <ButtonSpinner /> : <Icon d={ICON.doc} />}
              {loading ? "Generating..." : "Generate Tailored CV"}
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

        {loading && !result && (
          <div role="status" aria-label="Generating CV" className="rounded-xl border border-ctp-surface1 bg-ctp-mantle p-5 sm:p-6">
            <span className="sr-only">Generating CV...</span>
            <Skeleton variant="line" className="w-28 !h-3" />
            <Skeleton variant="line" className="mt-3 w-48 !h-6" />
            <Skeleton className="mt-6 h-48" />
          </div>
        )}

        {result && resultIsError && <Notice tone="error">{result}</Notice>}

        {result && !resultIsError && (
          <div className="animate-enter">
            <Panel
              eyebrow="Result"
              title="Tailored CV"
              action={
                <Button variant="secondary" onClick={handleCopy} className="sm:!min-h-[36px] sm:!py-1.5">
                  <Icon d={ICON.copy} />
                  Copy to clipboard
                </Button>
              }
            >
              <article className="rounded-xl border border-ctp-surface1 bg-ctp-base px-4 py-5 sm:px-8 sm:py-8">
                <pre
                  ref={resultRef}
                  className="mx-auto max-h-[600px] max-w-[72ch] overflow-y-auto whitespace-pre-wrap break-words font-sans text-[15px] leading-7 text-ctp-subtext1"
                >
                  {result}
                </pre>
              </article>
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}
