"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import Link from "next/link";
import { Badge, Button, EmptyState, Input, Label, Monogram, Notice, Panel, PageHeader } from "@/components/ui";
import { Select } from "@/components/autopilot-ui";
import CareerOpsPanel from "@/components/career-ops-panel";
import {
  ACTION,
  ACTION_ACCENT,
  ButtonSpinner,
  ICON,
  Icon,
  LINK_BUTTON,
  ROW_LIST,
  RowSkeleton,
  SectionLabel,
  ToolsDialog,
  enter,
} from "@/components/tools-ui";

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

  const closeSchedule = useCallback(() => setShowSchedule(false), []);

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

      const data = await res.json().catch(() => null);
      if (!data) {
        setError("The search took too long or the server did not answer. Please try again.");
        return;
      }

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

  const idle = !loading && !error && !searched;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <PageHeader
        className="animate-enter"
        eyebrow="Job boards"
        title="Search Jobs"
        subtitle="Searches 6+ job boards: RemoteOK, Remotive, Jobicy, JSearch, Arbeitnow, FindWork"
      />
      {((remainingFree !== null && remainingFree > 0) || (isFreeTier && remainingFree === 0)) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {remainingFree !== null && remainingFree > 0 && (
            <Badge color="green">
              <span className="tabular-nums">{remainingFree}</span> free search{remainingFree !== 1 ? "es" : ""} remaining
            </Badge>
          )}
          {isFreeTier && remainingFree === 0 && <Badge color="red">Free tier exhausted</Badge>}
        </div>
      )}

      {/* Search Form */}
      <div {...enter(1)} className="animate-enter mt-8">
        <Panel>
          <div>
            <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="role">Role *</Label>
                <Input
                  id="role"
                  type="text"
                  placeholder="e.g. Senior Software Engineer"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  disabled={loading}
                  className="disabled:opacity-50"
                />
              </div>
              <div>
                <Label htmlFor="salaryMin">Salary Min (optional)</Label>
                <Input
                  id="salaryMin"
                  type="number"
                  placeholder="e.g. 80000"
                  value={salaryMin}
                  onChange={(e) => setSalaryMin(e.target.value)}
                  disabled={loading}
                  className="font-mono tabular-nums disabled:opacity-50"
                />
              </div>
              <div>
                <Label htmlFor="jobType">Job Type</Label>
                <Select
                  id="jobType"
                  value={jobType}
                  onChange={(e) => setJobType(e.target.value)}
                  disabled={loading}
                  className="disabled:opacity-50"
                >
                  {JOB_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="location">Country</Label>
                <Select
                  id="location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value === "Remote / Any" ? "" : e.target.value)}
                  disabled={loading}
                  className="disabled:opacity-50"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c === "Remote / Any" ? "" : c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="mt-6 flex flex-col gap-3 border-t border-ctp-surface1 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-ctp-subtext0">Results are saved to Applications.</p>
              <Button onClick={handleSearch} disabled={loading || !role.trim()} className="w-full sm:w-auto sm:min-w-[140px]">
                {loading ? <ButtonSpinner /> : <Icon d={ICON.search} />}
                {loading ? "Searching..." : "Search"}
              </Button>
            </div>
          </div>
        </Panel>
      </div>

      <div {...enter(2)} className="animate-enter mt-6 space-y-4">
        {/* Error Display */}
        {error && (
          <Notice tone="error" title={error}>
            {errorDetails && (
              <p className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-ctp-subtext1">
                {errorDetails}
              </p>
            )}
            {requiresApiKey && (
              <Link href="/settings" className={`${LINK_BUTTON} mt-3`}>
                <Icon d={ICON.key} />
                Go to Settings
                <Icon d={ICON.arrow} />
              </Link>
            )}
          </Notice>
        )}

        {loading && <RowSkeleton rows={3} label="Searching job boards" />}

        {idle && (
          <EmptyState
            icon={<Icon d={ICON.search} className="h-6 w-6" />}
            title="Results show up here"
            description="Enter a role and press Search. Each job you find can be evaluated or sent to career-ops."
          />
        )}

        {/* Results */}
        {searched && jobs.length === 0 && !error && (
          <EmptyState
            icon={<Icon d={ICON.search} className="h-6 w-6" />}
            title="No matches"
            description="No jobs found. Try different keywords or location."
          />
        )}

        {searched && jobs.length > 0 && (
          <section aria-labelledby="results-label">
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center">
              <SectionLabel id="results-label" className="flex-1">
                Found <span className="tabular-nums">{jobs.length}</span> job{jobs.length !== 1 ? "s" : ""}
              </SectionLabel>
              {session && (
                <button type="button" className={ACTION} onClick={() => setShowSchedule(true)}>
                  <Icon d={ICON.calendar} className="h-3.5 w-3.5" />
                  Schedule this search
                </button>
              )}
            </div>
            <ul className={ROW_LIST}>
              {jobs.map((job, i) => (
                <li key={i} className="px-4 py-4 transition-colors duration-150 hover:bg-ctp-base/60 sm:px-5 sm:py-5">
                  <div className="flex items-start gap-3 sm:gap-4">
                    <Monogram name={job.company} />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-medium text-ctp-text break-words">{job.title}</h3>
                      <p className="mt-0.5 text-sm text-ctp-subtext0 break-words">
                        <span className="text-ctp-subtext1">{job.company}</span>
                        {job.location && <> · {job.location}</>}
                        {job.salary && <span className="text-ctp-green"> · {job.salary}</span>}
                      </p>
                      {job.description && (
                        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ctp-subtext0 break-words">
                          {job.description}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 sm:pl-14">
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${ACTION} flex-1 sm:flex-none`}
                    >
                      <Icon d={ICON.external} className="h-3.5 w-3.5" />
                      View
                    </a>
                    <button
                      type="button"
                      className={`${ACTION} flex-1 sm:flex-none`}
                      onClick={() => router.push(`/evaluate?url=${encodeURIComponent(job.url)}`)}
                    >
                      <Icon d={ICON.gauge} className="h-3.5 w-3.5" />
                      Evaluate
                    </button>
                    <button
                      type="button"
                      className={`${ACTION_ACCENT} w-full sm:w-auto`}
                      onClick={() => {
                        setCareerOpsJob({ url: job.url, company: job.company, title: job.title });
                        setShowCareerOps(true);
                      }}
                    >
                      <Icon d={ICON.bolt} className="h-3.5 w-3.5" />
                      career-ops
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* Career-Ops Panel */}
      <CareerOpsPanel
        open={showCareerOps}
        onClose={() => setShowCareerOps(false)}
        queuedJob={careerOpsJob}
      />

      {/* Schedule Modal */}
      {showSchedule && (
        <ToolsDialog
          label="Schedule this search"
          onClose={closeSchedule}
          size="md"
          header={
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ctp-mauve">Schedule</p>
              <h2 className="font-display text-lg font-semibold tracking-tight text-ctp-text">Schedule this search</h2>
            </div>
          }
        >
          <p className="text-sm text-ctp-subtext0 break-words">
            Automatically run &quot;{role}&quot; search on a schedule.
          </p>
          <div className="mt-5 space-y-4">
            <div>
              <Label htmlFor="sched-frequency">Frequency</Label>
              <Select
                id="sched-frequency"
                value={schedFrequency}
                onChange={(e) => setSchedFrequency(e.target.value)}
              >
                {FREQUENCIES.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sched-hour">Hour (0–23)</Label>
              <Input
                id="sched-hour"
                type="number"
                min={0}
                max={23}
                value={schedHour}
                onChange={(e) => setSchedHour(parseInt(e.target.value) || 0)}
                className="font-mono tabular-nums"
              />
            </div>
          </div>
          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-ctp-surface1 pt-5 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setShowSchedule(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveSchedule} disabled={schedSaving || schedSaved}>
              {schedSaving ? <ButtonSpinner /> : schedSaved ? <Icon d={ICON.check} /> : null}
              {schedSaved ? "Saved!" : schedSaving ? "Saving..." : "Save Schedule"}
            </Button>
          </div>
        </ToolsDialog>
      )}
    </div>
  );
}
