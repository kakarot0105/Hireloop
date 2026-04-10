"use client";

import Link from "next/link";
import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { Button, Card, Textarea, Label, Badge } from "@/components/ui";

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

  if (isPending) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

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
      }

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

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">CV Generator</h1>
        <p className="text-ctp-subtext0 mt-1">
          Generate a tailored, ATS-optimized CV for any job description
        </p>
        {remainingFree !== null && remainingFree > 0 && (
          <Badge color="green" className="mt-2">
            {remainingFree} free CV generation{remainingFree !== 1 ? "s" : ""} remaining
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
          <Label htmlFor="jd">Job Description</Label>
          <Textarea
            id="jd"
            rows={10}
            placeholder="Paste the job description you want to tailor your CV for..."
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            disabled={loading}
          />
        </div>

        <div>
          <Label htmlFor="cv">Your Current CV</Label>
          <Textarea
            id="cv"
            rows={10}
            placeholder="Paste your current CV or experience summary..."
            value={cvContent}
            onChange={(e) => setCvContent(e.target.value)}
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
          onClick={handleGenerate}
          disabled={loading || !jobDescription.trim() || !cvContent.trim()}
          size="lg"
          className="w-full sm:w-auto"
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <span className="w-4 h-4 border-2 border-ctp-base border-t-transparent rounded-full animate-spin" />
              Generating...
            </span>
          ) : (
            "Generate Tailored CV"
          )}
        </Button>

        {result && (
          <Card className="mt-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Tailored CV</h2>
              <Button variant="secondary" size="sm" onClick={handleCopy}>
                Copy to clipboard
              </Button>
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
