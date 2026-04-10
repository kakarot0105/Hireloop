"use client";

import Link from "next/link";
import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Card, Textarea, Label, Input, Badge } from "@/components/ui";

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

  if (isPending) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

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

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Evaluate Job Offer</h1>
        <p className="text-ctp-subtext0 mt-1">
          Paste a job URL or description to get an A-F evaluation
        </p>
        {remainingFree !== null && remainingFree > 0 && (
          <Badge color="green" className="mt-2">
            {remainingFree} free evaluation{remainingFree !== 1 ? "s" : ""} remaining
          </Badge>
        )}
        {isFreeTier && remainingFree === 0 && (
          <Badge color="red" className="mt-2">
            Free tier exhausted
          </Badge>
        )}
      </div>

      <div className="space-y-6">
        <div>
          <Label htmlFor="url">Job URL (Firecrawl will scrape it automatically)</Label>
          <Input
            id="url"
            type="url"
            placeholder="https://www.linkedin.com/jobs/view/..."
            value={jobUrl}
            onChange={(e) => setJobUrl(e.target.value)}
            disabled={loading}
          />
        </div>

        <div>
          <Label htmlFor="jd">Job Description (paste if no URL, or to supplement)</Label>
          <Textarea
            id="jd"
            rows={10}
            placeholder="Paste the full job description here..."
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            disabled={loading}
          />
        </div>

        <div>
          <Label htmlFor="profile">
            Your Resume (auto-loaded from Profile — edit here to override)
          </Label>
          <Textarea
            id="profile"
            rows={6}
            placeholder="Paste your CV or experience summary..."
            value={userProfile}
            onChange={(e) => setUserProfile(e.target.value)}
            disabled={loading}
          />
        </div>

        {/* Error Display */}
        {error && (
          <Card className="border-ctp-red">
            <div className="flex items-start gap-3">
              <span className="text-ctp-red text-xl">⚠️</span>
              <div className="flex-1">
                <p className="text-ctp-red font-medium">{error}</p>
                {requiresApiKey && (
                  <div className="mt-3">
                    <Link href="/settings">
                      <Button variant="secondary" size="sm">
                        Go to Settings →
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </Card>
        )}

        <Button
          onClick={handleEvaluate}
          disabled={loading || (!jobDescription.trim() && !jobUrl.trim())}
          size="lg"
          className="w-full sm:w-auto"
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <span className="w-4 h-4 border-2 border-ctp-base border-t-transparent rounded-full animate-spin" />
              Evaluating...
            </span>
          ) : (
            "Evaluate"
          )}
        </Button>

        {result && (
          <Card className="mt-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Evaluation Result</h2>
              <div className="flex gap-2">
                {!saved ? (
                  <Button variant="secondary" size="sm" onClick={handleSave}>
                    Save to tracker
                  </Button>
                ) : (
                  <span className="text-sm text-ctp-green">Saved</span>
                )}
              </div>
            </div>
            <pre
              ref={resultRef}
              className="whitespace-pre-wrap text-sm leading-relaxed text-ctp-text bg-ctp-base rounded-lg p-4 max-h-[600px] overflow-y-auto border border-ctp-surface1"
            >
              {result}
            </pre>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function EvaluatePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <EvaluateForm />
    </Suspense>
  );
}
