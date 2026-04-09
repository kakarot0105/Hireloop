"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card, Input, Label } from "@/components/ui";

interface JobResult {
  title: string;
  company: string;
  location: string;
  url: string;
  snippet: string;
}

export default function SearchPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [results, setResults] = useState<JobResult[]>([]);
  const [fallbackUrl, setFallbackUrl] = useState("");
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

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;

    setLoading(true);
    setError("");
    setResults([]);
    setSearched(false);

    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, location }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Search failed");
      } else {
        setResults(data.jobs || []);
        setFallbackUrl(data.fallbackUrl || "");
        setSearched(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Search Jobs</h1>
        <p className="text-ctp-subtext0 mt-1">
          Search LinkedIn for open positions and evaluate them with AI
        </p>
      </div>

      <form onSubmit={handleSearch} className="mb-8">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Label htmlFor="title">Job Title</Label>
            <Input
              id="title"
              placeholder="e.g. Senior Software Engineer"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={loading}
            />
          </div>
          <div className="flex-1">
            <Label htmlFor="location">Location (optional)</Label>
            <Input
              id="location"
              placeholder="e.g. Berlin, Remote"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              disabled={loading}
            />
          </div>
          <div className="flex items-end">
            <Button
              type="submit"
              disabled={loading || !title.trim()}
              size="lg"
              className="w-full sm:w-auto"
            >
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
      </form>

      {error && (
        <Card className="mb-6 border-ctp-red/30 bg-ctp-red/5">
          <p className="text-ctp-red text-sm">{error}</p>
        </Card>
      )}

      {searched && results.length === 0 && !error && (
        <Card className="text-center py-12">
          <p className="text-ctp-subtext0 mb-4">No results found via scraping.</p>
          {fallbackUrl && (
            <a
              href={fallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-ctp-mauve hover:underline text-sm"
            >
              View results on LinkedIn →
            </a>
          )}
        </Card>
      )}

      {results.length > 0 && (
        <div className="space-y-4">
          <p className="text-sm text-ctp-subtext0">{results.length} jobs found</p>
          {results.map((job, i) => (
            <Card key={i} className="hover:border-ctp-mauve/50 transition-colors">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-ctp-text truncate">{job.title}</h3>
                  <div className="flex items-center gap-2 mt-1 text-sm text-ctp-subtext0">
                    {job.company && <span>{job.company}</span>}
                    {job.company && job.location && <span>·</span>}
                    {job.location && <span>{job.location}</span>}
                  </div>
                  {job.snippet && (
                    <p className="mt-2 text-xs text-ctp-overlay1 line-clamp-2">{job.snippet}</p>
                  )}
                </div>
                <div className="flex gap-2 shrink-0">
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button variant="secondary" size="sm">View</Button>
                  </a>
                  <Link
                    href={`/evaluate?url=${encodeURIComponent(job.url)}`}
                  >
                    <Button size="sm">Evaluate</Button>
                  </Link>
                </div>
              </div>
            </Card>
          ))}

          {fallbackUrl && (
            <p className="text-center text-sm text-ctp-subtext0">
              <a
                href={fallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-ctp-mauve hover:underline"
              >
                See all results on LinkedIn →
              </a>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
