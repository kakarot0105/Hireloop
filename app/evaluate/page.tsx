"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, Suspense } from "react";
import { Button, Card, Textarea, Label } from "@/components/ui";

interface Evaluation {
  score: string;
  summary: string;
  pros: string[];
  cons: string[];
  salary: string;
  recommendation: string;
}

const scoreColors: Record<string, string> = {
  A: "bg-ctp-green text-ctp-base",
  B: "bg-ctp-blue text-ctp-base",
  C: "bg-ctp-yellow text-ctp-base",
  D: "bg-ctp-peach text-ctp-base",
  F: "bg-ctp-red text-ctp-base",
};

function EvaluateContent() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [jobUrl, setJobUrl] = useState(searchParams.get("url") || "");
  const [jobDescription, setJobDescription] = useState("");
  const [userResume, setUserResume] = useState("");
  const [result, setResult] = useState<Evaluation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isPending && !session) {
      router.push("/");
    }
  }, [isPending, session, router]);

  // Load saved resume on mount
  useEffect(() => {
    if (!session?.user?.id) return;
    fetch("/api/profile", { headers: { "x-user-id": session.user.id } })
      .then((r) => r.json())
      .then((data) => { if (data.resume) setUserResume(data.resume); })
      .catch(() => {});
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
    if (!jobUrl.trim() && !jobDescription.trim()) return;
    setLoading(true);
    setResult(null);
    setError("");

    try {
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobUrl: jobUrl.trim() || undefined,
          jobDescription: jobDescription.trim() || undefined,
          userResume: userResume.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        setError(err.error || "Evaluation failed");
        return;
      }

      const data = await res.json();
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  function handleGenerateCV() {
    if (!result) return;
    const jd = jobDescription || jobUrl;
    router.push(`/cv-generator?jd=${encodeURIComponent(jd)}`);
  }

  const canEvaluate = jobUrl.trim() || jobDescription.trim();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Evaluate Job Offer</h1>
        <p className="text-ctp-subtext0 mt-1">
          Paste a job URL or description to get an A–F evaluation
        </p>
      </div>

      <div className="space-y-6">
        <div>
          <Label htmlFor="jobUrl">Job URL</Label>
          <input
            id="jobUrl"
            type="url"
            placeholder="https://linkedin.com/jobs/view/..."
            value={jobUrl}
            onChange={(e) => setJobUrl(e.target.value)}
            disabled={loading}
            className="w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 disabled:opacity-50"
          />
        </div>

        <div>
          <Label htmlFor="jd">Or paste Job Description</Label>
          <Textarea
            id="jd"
            rows={8}
            placeholder="Paste the full job description here..."
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            disabled={loading}
          />
        </div>

        <div>
          <Label htmlFor="resume">
            Your Resume{" "}
            <span className="text-ctp-subtext0 font-normal">
              (auto-loaded from profile)
            </span>
          </Label>
          <Textarea
            id="resume"
            rows={4}
            placeholder="Your resume will be loaded from your profile, or paste it here..."
            value={userResume}
            onChange={(e) => setUserResume(e.target.value)}
            disabled={loading}
          />
        </div>

        <Button
          onClick={handleEvaluate}
          disabled={loading || !canEvaluate}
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

        {error && (
          <p className="text-ctp-red text-sm">{error}</p>
        )}

        {result && (
          <Card className="mt-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span
                  className={`inline-flex items-center justify-center w-12 h-12 rounded-xl text-2xl font-bold ${
                    scoreColors[result.score] || "bg-ctp-surface1 text-ctp-text"
                  }`}
                >
                  {result.score}
                </span>
              </div>
              <Button variant="secondary" size="sm" onClick={handleGenerateCV}>
                Generate Tailored CV
              </Button>
            </div>

            <p className="text-ctp-text">{result.summary}</p>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <h3 className="text-sm font-semibold text-ctp-green mb-2">Pros</h3>
                <ul className="space-y-1">
                  {result.pros.map((p, i) => (
                    <li key={i} className="text-sm text-ctp-subtext1 flex gap-2">
                      <span className="text-ctp-green mt-0.5">+</span>
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ctp-red mb-2">Cons</h3>
                <ul className="space-y-1">
                  {result.cons.map((c, i) => (
                    <li key={i} className="text-sm text-ctp-subtext1 flex gap-2">
                      <span className="text-ctp-red mt-0.5">−</span>
                      {c}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="border-t border-ctp-surface1 pt-4 space-y-2">
              <p className="text-sm">
                <span className="text-ctp-subtext0">Salary: </span>
                <span className="text-ctp-text font-medium">{result.salary}</span>
              </p>
              <p className="text-sm">
                <span className="text-ctp-subtext0">Recommendation: </span>
                <span className="text-ctp-text">{result.recommendation}</span>
              </p>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function EvaluatePage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" /></div>}>
      <EvaluateContent />
    </Suspense>
  );
}
