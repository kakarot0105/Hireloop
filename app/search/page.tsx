"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { Button, Card, Label, Badge } from "@/components/ui";
import CareerOpsPanel from "@/components/career-ops-panel";

interface ScrapedJob {
  title: string;
  company: string;
  location: string;
  salary: string;
  url: string;
  description: string;
  job_type: string;
}

const JOB_TYPES = ["Any", "Full Time", "Contract", "C2C"];
const FREQUENCIES = ["Daily", "Weekly", "Bi-weekly"];
const COUNTRIES = [
  "Remote / Any",
  "United States",
  "Canada",
  "United Kingdom",
  "Germany",
  "India",
  "Australia",
  "France",
  "Netherlands",
  "Singapore",
  "Japan",
  "Brazil",
  "Ireland",
  "Sweden",
  "Switzerland",
  "UAE",
  "Spain",
  "Italy",
  "Poland",
  "Other",
];

export default function SearchPage() {
  const { data: session } = useSession();
  const router = useRouter();

  // Search form
  const [role, setRole] = useState("");
  const [salaryMin, setSalaryMin] = useState("");
  const [jobType, setJobType] = useState("Any");
  const [location, setLocation] = useState("");
  const [jobs, setJobs] = useState<ScrapedJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorDetails, setErrorDetails] = useState("");
  const [requiresApiKey, setRequiresApiKey] = useState(false);
  const [searched, setSearched] = useState(false);
  const [remainingFree, setRemainingFree] = useState<number | null>(null);
  const [isFreeTier, setIsFreeTier] = useState(false);

  // Career-Ops panel
  const [showCareerOps, setShowCareerOps] = useState(false);
  const [careerOpsJob, setCareerOpsJob] = useState<{ url: string; company: string; title: string } | null>(null);

  // Scheduler modal
  const [showSchedule, setShowSchedule] = useState(false);
  const [schedFrequency, setSchedFrequency] = useState("Daily");
  const [schedHour, setSchedHour] = useState(8);
  const [schedSaving, setSchedSaving] = useState(false);
  const [schedSaved, setSchedSaved] = useState(false);

  async function handleSearch() {
    if (!role.trim()) return;
    setLoading(true);
    setError("");
    setErrorDetails("");
    setRequiresApiKey(false);
    setJobs([]);
    setSearched(false);
    setShowSchedule(false);
    setSchedSaved(false);

    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: role.trim(),
          salaryMin: salaryMin ? parseInt(salaryMin) : undefined,
          jobType: jobType.toLowerCase().replace(" ", "_"),
          location: location.trim(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.message || data.error || "Search failed");
        setErrorDetails(data.details || "");
        setRequiresApiKey(data.requiresApiKey || false);
        setRemainingFree(data.remainingFreeSearches ?? null);
        return;
      }

      setJobs(data.jobs || []);
      setRemainingFree(data.remainingFreeSearches ?? null);
      setIsFreeTier(data.freeTier || false);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveSchedule() {
    setSchedSaving(true);
    try {
      const res = await fetch("/api/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: role.trim(),
          salaryMin: salaryMin ? parseInt(salaryMin) : undefined,
          jobType: jobType.toLowerCase().replace(" ", "_"),
          location: location.trim(),
          frequency: schedFrequency.toLowerCase(),
          runHour: schedHour,
        }),
      });
      if (res.ok) {
        setSchedSaved(true);
        setTimeout(() => setShowSchedule(false), 1500);
      }
    } finally {
      setSchedSaving(false);
    }
  }

  const inputClass =
    "w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 disabled:opacity-50";

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Search Jobs</h1>
        <p className="text-ctp-subtext0 mt-1">
          Searches 6+ job boards: RemoteOK, Remotive, Jobicy, JSearch, Arbeitnow, FindWork
        </p>
        {remainingFree !== null && remainingFree > 0 && (
          <Badge color="green" className="mt-2">
            {remainingFree} free search{remainingFree !== 1 ? "es" : ""} remaining
          </Badge>
        )}
        {isFreeTier && remainingFree === 0 && (
          <Badge color="red" className="mt-2">
            Free tier exhausted
          </Badge>
        )}
      </div>

      {/* Search Form */}
      <Card className="mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div>
            <Label htmlFor="role">Role *</Label>
            <input
              id="role"
              type="text"
              placeholder="e.g. Senior Software Engineer"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              disabled={loading}
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="salaryMin">Salary Min (optional)</Label>
            <input
              id="salaryMin"
              type="number"
              placeholder="e.g. 80000"
              value={salaryMin}
              onChange={(e) => setSalaryMin(e.target.value)}
              disabled={loading}
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="jobType">Job Type</Label>
            <select
              id="jobType"
              value={jobType}
              onChange={(e) => setJobType(e.target.value)}
              disabled={loading}
              className={inputClass}
            >
              {JOB_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="location">Country</Label>
            <select
              id="location"
              value={location}
              onChange={(e) => setLocation(e.target.value === "Remote / Any" ? "" : e.target.value)}
              disabled={loading}
              className={inputClass}
            >
              {COUNTRIES.map((c) => (
                <option key={c} value={c === "Remote / Any" ? "" : c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Button onClick={handleSearch} disabled={loading || !role.trim()}>
          {loading ? (
            <span className="flex items-center gap-2">
              <span className="w-4 h-4 border-2 border-ctp-base border-t-transparent rounded-full animate-spin" />
              Searching...
            </span>
          ) : (
            "Search"
          )}
        </Button>
      </Card>

      {/* Error Display */}
      {error && (
        <Card className="mb-6 border-ctp-red">
          <div className="flex items-start gap-3">
            <span className="text-ctp-red text-xl">⚠️</span>
            <div className="flex-1">
              <p className="text-ctp-red font-medium">{error}</p>
              {errorDetails && (
                <p className="text-ctp-subtext0 text-sm mt-1">{errorDetails}</p>
              )}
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

      {/* Results */}
      {searched && jobs.length === 0 && !error && (
        <p className="text-ctp-subtext0 text-center py-12">
          No jobs found. Try different keywords or location.
        </p>
      )}

      {searched && jobs.length > 0 && (
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm text-ctp-subtext0">
            Found {jobs.length} job{jobs.length !== 1 ? "s" : ""}
          </p>
          {session && (
            <Button variant="secondary" size="sm" onClick={() => setShowSchedule(true)}>
              Schedule this search
            </Button>
          )}
        </div>
      )}

      <div className="space-y-3">
        {jobs.map((job, i) => (
          <Card key={i} className="flex items-start justify-between gap-4 !p-4">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-ctp-text">{job.title}</h3>
              <p className="text-sm text-ctp-subtext1 mt-0.5">
                {job.company}
                {job.location && (
                  <span className="text-ctp-subtext0"> · {job.location}</span>
                )}
                {job.salary && (
                  <span className="text-ctp-green"> · {job.salary}</span>
                )}
              </p>
              {job.description && (
                <p className="text-xs text-ctp-subtext0 mt-1 line-clamp-2">
                  {job.description}
                </p>
              )}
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
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  router.push(`/evaluate?url=${encodeURIComponent(job.url)}`)
                }
              >
                Evaluate
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setCareerOpsJob({ url: job.url, company: job.company, title: job.title });
                  setShowCareerOps(true);
                }}
              >
                ⚡ career-ops
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {/* Career-Ops Panel */}
      <CareerOpsPanel
        open={showCareerOps}
        onClose={() => setShowCareerOps(false)}
        queuedJob={careerOpsJob}
      />

      {/* Schedule Modal */}
      {showSchedule && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-ctp-surface0 border border-ctp-surface1 rounded-xl p-6 w-full max-w-md mx-4">
            <h2 className="text-lg font-bold mb-4">Schedule this search</h2>
            <p className="text-sm text-ctp-subtext0 mb-4">
              Automatically run &quot;{role}&quot; search on a schedule.
            </p>
            <div className="space-y-4">
              <div>
                <Label>Frequency</Label>
                <select
                  value={schedFrequency}
                  onChange={(e) => setSchedFrequency(e.target.value)}
                  className={inputClass + " mt-1"}
                >
                  {FREQUENCIES.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label>Hour (0–23)</Label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={schedHour}
                  onChange={(e) => setSchedHour(parseInt(e.target.value) || 0)}
                  className={inputClass + " mt-1"}
                />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <Button
                onClick={handleSaveSchedule}
                disabled={schedSaving || schedSaved}
              >
                {schedSaved ? "Saved!" : schedSaving ? "Saving..." : "Save Schedule"}
              </Button>
              <Button
                variant="ghost"
                onClick={() => setShowSchedule(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
