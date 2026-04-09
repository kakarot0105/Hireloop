"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Label } from "@/components/ui";

interface Job {
  title: string;
  company: string;
  location: string;
  url: string;
}

export default function SearchPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);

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

  async function handleSearch() {
    if (!title.trim()) return;
    setLoading(true);
    setError("");
    setJobs([]);
    setSearched(false);

    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), location: location.trim() }),
      });

      if (!res.ok) {
        const err = await res.json();
        setError(err.error || "Search failed");
        return;
      }

      const data = await res.json();
      setJobs(data.jobs || []);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  function handleEvaluate(job: Job) {
    router.push(`/evaluate?url=${encodeURIComponent(job.url)}`);
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Search Jobs</h1>
        <p className="text-ctp-subtext0 mt-1">
          Search LinkedIn for jobs posted in the last 24 hours
        </p>
      </div>

      <div className="flex gap-3 mb-8">
        <div className="flex-1">
          <Label htmlFor="title">Job Title</Label>
          <input
            id="title"
            type="text"
            placeholder="e.g. Senior Software Engineer"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            disabled={loading}
            className="w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 disabled:opacity-50"
          />
        </div>
        <div className="flex-1">
          <Label htmlFor="location">Location</Label>
          <input
            id="location"
            type="text"
            placeholder="e.g. Remote, New York"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            disabled={loading}
            className="w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 disabled:opacity-50"
          />
        </div>
        <div className="flex items-end">
          <Button onClick={handleSearch} disabled={loading || !title.trim()}>
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-ctp-base border-t-transparent rounded-full animate-spin" />
                Searching...
              </span>
            ) : (
              "Search"
            )}
          </Button>
        </div>
      </div>

      {error && <p className="text-ctp-red text-sm mb-4">{error}</p>}

      {searched && jobs.length === 0 && (
        <p className="text-ctp-subtext0 text-center py-12">
          No jobs found. Try different keywords or location.
        </p>
      )}

      <div className="space-y-3">
        {jobs.map((job, i) => (
          <Card key={i} className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="font-semibold text-ctp-text truncate">{job.title}</h3>
              <p className="text-sm text-ctp-subtext1 mt-0.5">
                {job.company}
                {job.location && (
                  <span className="text-ctp-subtext0"> · {job.location}</span>
                )}
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              <a
                href={job.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-ctp-mauve hover:underline"
              >
                View
              </a>
              <Button size="sm" onClick={() => handleEvaluate(job)}>
                Evaluate
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
