"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Badge, Button, Card, Input } from "@/components/ui";
import { Notice, Spinner, Switch } from "@/components/autopilot-ui";

type Status = "queued" | "tailored" | "applied" | "needs_user" | "skipped" | "failed";

interface Row {
  id: string;
  company: string;
  title: string;
  location: string | null;
  url: string;
  apply_url: string | null;
  status: Status;
  reason: string | null;
  match_score: number | null;
  ats_score: number | null;
  dry_run: boolean;
  updated_at: string;
  applied_at: string | null;
  has_resume: boolean;
  has_pdf: boolean;
  has_screenshot: boolean;
}

interface Activity {
  day: string;
  today: string;
  isToday: boolean;
  counts: { applied: number; needsUser: number; failed: number; skipped: number; queued: number; used: number };
  capacityLeft: number | null;
  dailyCap: number;
  rows: Row[];
  router: { needsKeys: boolean; usingSharedPool: boolean; freeApplicationsLeft: number; hasOwnKeys: boolean };
  enabled: boolean;
  hasConsent: boolean;
  onboarded: boolean;
  dryRun: boolean;
}

interface RunSummary {
  ran: boolean;
  reason: string | null;
  discovered: number;
  boardErrors: number;
  tailored: number;
  applied: number;
  dryRuns: number;
  needsUser: number;
  skipped: number;
  failed: number;
  stopped: string | null;
  remaining: number;
  error?: string;
}

const SKIP_REASONS: Record<string, string> = {
  disabled: "Run Hireloop is off. Turn it on first.",
  no_consent: "Hireloop needs your consent first.",
  locked: "A run is already going. Try again in a few minutes.",
  no_resume: "Add your resume first.",
  no_role: "Add a target role first.",
};

const STOPPED: Record<string, string> = {
  quota: "The free AI limits for today are used up; the rest stays queued.",
  needs_keys: "Your free applications are used. Add a key to keep going.",
  unavailable: "The AI services did not answer; the rest stays queued.",
};

function statusBadge(r: Row) {
  if (r.status === "needs_user" && r.dry_run) return <Badge color="mauve">Dry run</Badge>;
  switch (r.status) {
    case "applied":
      return <Badge color="green">Applied</Badge>;
    case "needs_user":
      return <Badge color="yellow">Needs you</Badge>;
    case "failed":
      return <Badge color="red">Failed</Badge>;
    case "queued":
      return <Badge color="blue">Queued</Badge>;
    case "tailored":
      return <Badge color="blue">Resume ready</Badge>;
    default:
      return <Badge>Skipped</Badge>;
  }
}

function safeUrl(u: string | null): string | null {
  if (!u) return null;
  try {
    const x = new URL(u);
    return x.protocol === "https:" || x.protocol === "http:" ? x.toString() : null;
  } catch {
    return null;
  }
}

const GROUPS: { key: string; title: string; match: (r: Row) => boolean; empty: string }[] = [
  { key: "needs", title: "Needs you", match: (r) => r.status === "needs_user" || r.status === "failed", empty: "Nothing is waiting on you." },
  { key: "applied", title: "Applied", match: (r) => r.status === "applied", empty: "No applications sent." },
  { key: "queue", title: "In the queue", match: (r) => r.status === "queued" || r.status === "tailored", empty: "The queue is empty." },
  { key: "skipped", title: "Skipped", match: (r) => r.status === "skipped", empty: "Nothing was skipped." },
];

/** One cell per application allowed today: sent, tried in dry run, still free. */
function SlotBar({ cap, applied, used }: { cap: number; applied: number; used: number }) {
  const cells = Math.max(1, Math.min(50, cap));
  const sent = Math.min(applied, cells);
  const tried = Math.min(Math.max(0, used - applied), cells - sent);
  return (
    <div>
      <div className="flex gap-1" aria-hidden="true">
        {Array.from({ length: cells }, (_, i) => (
          <span
            key={i}
            className={`h-6 flex-1 min-w-0 rounded-sm ${
              i < sent ? "bg-ctp-green" : i < sent + tried ? "bg-ctp-mauve/70" : "border border-ctp-surface1 bg-ctp-base"
            }`}
          />
        ))}
      </div>
      <p className="sr-only">
        {sent} sent, {tried} tried in dry run, {cells - sent - tried} left of {cells} today.
      </p>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ctp-subtext0">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-ctp-green" /> Sent
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-ctp-mauve/70" /> Tried (dry run or unconfirmed)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-ctp-surface1" /> Free
        </span>
      </div>
    </div>
  );
}

function ResumeModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [data, setData] = useState<{ resume_md: string | null; cover_note: string | null; title: string; company: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/autopilot/activity?id=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setData(d.row))
      .catch(() => setError("Could not load this resume."));
  }, [id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ctp-base/80 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tailored resume"
        className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-xl border border-ctp-surface1 bg-ctp-surface0 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-ctp-surface1 px-5 py-4">
          <div>
            <h2 className="font-semibold">Tailored resume</h2>
            {data && (
              <p className="text-sm text-ctp-subtext0">
                {data.title}, {data.company}
              </p>
            )}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} autoFocus>
            Close
          </Button>
        </div>
        <div className="overflow-auto px-5 py-4">
          {error && <Notice tone="error">{error}</Notice>}
          {!data && !error && <p className="text-sm text-ctp-subtext0">Loading...</p>}
          {data && (
            <>
              <pre className="whitespace-pre-wrap font-sans text-sm text-ctp-text leading-relaxed">
                {data.resume_md || "No tailored resume was stored for this job."}
              </pre>
              {data.cover_note && (
                <div className="mt-6 border-t border-ctp-surface1 pt-4">
                  <h3 className="text-sm font-semibold mb-2">Cover note</h3>
                  <p className="whitespace-pre-wrap text-sm text-ctp-subtext0">{data.cover_note}</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function RowItem({ r, onResume }: { r: Row; onResume: (id: string) => void }) {
  const job = safeUrl(r.url);
  const apply = safeUrl(r.apply_url) || job;
  const needsYou = r.status === "needs_user" || r.status === "failed";
  const link = "text-ctp-mauve hover:underline";
  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {job ? (
              <a href={job} target="_blank" rel="noopener noreferrer" className="font-medium text-ctp-text hover:underline">
                {r.title}
              </a>
            ) : (
              <span className="font-medium">{r.title}</span>
            )}
            {statusBadge(r)}
          </div>
          <p className="text-sm text-ctp-subtext0">
            {r.company}
            {r.location ? `, ${r.location}` : ""}
          </p>
          {r.reason && <p className="text-sm text-ctp-subtext0 mt-1">{r.reason}</p>}
        </div>
        <div className="flex sm:flex-col gap-3 sm:gap-0.5 sm:text-right text-xs text-ctp-subtext0 shrink-0">
          <span>Match {r.match_score ?? "-"}</span>
          <span>ATS {r.ats_score ?? "-"}</span>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {needsYou && apply && (
          <a href={apply} target="_blank" rel="noopener noreferrer" className="font-medium text-ctp-yellow hover:underline">
            Open the job page to apply
          </a>
        )}
        {!needsYou && job && (
          <a href={job} target="_blank" rel="noopener noreferrer" className={link}>
            Job page
          </a>
        )}
        {r.has_resume && (
          <button type="button" onClick={() => onResume(r.id)} className={link}>
            {r.status === "applied" || r.dry_run ? "Resume sent" : "Tailored resume"}
          </button>
        )}
        {r.has_pdf && (
          <a href={`/api/autopilot/file?id=${r.id}&kind=pdf`} target="_blank" rel="noopener" className={link}>
            PDF
          </a>
        )}
        {r.has_screenshot && (
          <a href={`/api/autopilot/file?id=${r.id}&kind=screenshot`} target="_blank" rel="noopener" className={link}>
            Screenshot
          </a>
        )}
      </div>
    </li>
  );
}

export default function AutopilotPage() {
  const router = useRouter();
  const [day, setDay] = useState("");
  const [data, setData] = useState<Activity | null>(null);
  const [error, setError] = useState("");
  const [toggling, setToggling] = useState(false);
  const [running, setRunning] = useState(false);
  const [run, setRun] = useState<RunSummary | null>(null);
  const [runError, setRunError] = useState("");
  const [resumeId, setResumeId] = useState<string | null>(null);

  const load = useCallback(
    async (d: string) => {
      setError("");
      try {
        const res = await fetch(`/api/autopilot/activity${d ? `?day=${encodeURIComponent(d)}` : ""}`);
        if (res.status === 401) return router.push("/login");
        const json = await res.json();
        if (!res.ok) return setError(json.error || "Could not load activity.");
        setData(json);
        if (!d) setDay(json.day);
      } catch {
        setError("Could not load activity. Check your connection.");
      }
    },
    [router],
  );

  useEffect(() => {
    load("");
  }, [load]);

  async function toggle(next: boolean) {
    if (!data) return;
    if (next && !data.hasConsent) {
      router.push("/onboarding?step=4");
      return;
    }
    setToggling(true);
    try {
      const res = await fetch("/api/autopilot/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setError(json.error || "Could not change the switch.");
      else setData({ ...data, enabled: json.settings.enabled });
    } finally {
      setToggling(false);
    }
  }

  async function runNow() {
    setRunning(true);
    setRun(null);
    setRunError("");
    try {
      const res = await fetch("/api/autopilot/run", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setRunError(json.error || "The run failed.");
      else setRun(json);
      await load(day);
    } catch {
      setRunError("The run failed. Check your connection.");
    } finally {
      setRunning(false);
    }
  }

  if (!data && !error) return <Spinner />;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold">Run Hireloop</h1>
            {data?.dryRun && <Badge color="yellow">Dry run</Badge>}
          </div>
          <p className="text-ctp-subtext0 mt-1">
            {data?.dryRun
              ? "Forms are filled to check them, but nothing is submitted."
              : "Applies to matching jobs for you, within your daily limit."}
          </p>
        </div>
        {data && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-lg border border-ctp-surface1 bg-ctp-surface0 px-3 py-1.5">
              <span className="text-sm">{data.enabled ? "On" : "Off"}</span>
              <Switch checked={data.enabled} onChange={toggle} disabled={toggling} label="Run Hireloop on or off" />
            </div>
            <Button onClick={runNow} disabled={running || !data.enabled}>
              {running ? "Running..." : "Run now"}
            </Button>
            <Link href="/autopilot/keys">
              <Button variant="secondary">AI keys</Button>
            </Link>
            <Link href="/onboarding?step=2">
              <Button variant="secondary">Settings</Button>
            </Link>
          </div>
        )}
      </div>

      <div className="mt-6 space-y-3">
        {error && <Notice tone="error">{error}</Notice>}
        {data && !data.onboarded && (
          <Notice tone="warn">
            Run Hireloop is not set up yet.{" "}
            <Link href="/onboarding" className="underline">
              Finish setup
            </Link>{" "}
            to turn it on.
          </Notice>
        )}
        {data?.router.needsKeys && (
          <Notice tone="warn">
            Your two free applications are used. Hireloop is paused until you{" "}
            <Link href="/autopilot/keys" className="underline font-medium">
              add a free AI key
            </Link>
            .
          </Notice>
        )}
        {data && !data.router.needsKeys && data.router.usingSharedPool && (
          <Notice>
            {data.router.freeApplicationsLeft} free {data.router.freeApplicationsLeft === 1 ? "application" : "applications"} left on
            the shared AI services. After that, add your own{" "}
            <Link href="/autopilot/keys" className="text-ctp-mauve hover:underline">
              free keys
            </Link>
            .
          </Notice>
        )}
        {runError && <Notice tone="error">{runError}</Notice>}
        {run && (
          <Notice tone={run.ran ? "ok" : "warn"}>
            {run.ran ? (
              <>
                Run finished: {run.discovered} new jobs found, {run.tailored} resumes tailored, {run.applied} sent
                {run.dryRuns ? `, ${run.dryRuns} dry runs` : ""}, {run.needsUser} need you, {run.skipped} skipped
                {run.failed ? `, ${run.failed} failed` : ""}. {run.remaining} left today.
                {run.boardErrors ? ` ${run.boardErrors} job boards could not be read.` : ""}
                {run.stopped ? ` ${STOPPED[run.stopped] || ""}` : ""}
              </>
            ) : (
              SKIP_REASONS[run.reason || ""] || "Nothing to do right now."
            )}
          </Notice>
        )}
      </div>

      {data && (
        <>
          {/* Day */}
          <div className="mt-8 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {data.isToday ? "Today" : new Date(`${data.day}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" })}
              <span className="ml-2 text-sm font-normal text-ctp-subtext0">UTC day {data.day}</span>
            </h2>
            <div className="flex items-center gap-2">
              <label htmlFor="day" className="text-sm text-ctp-subtext0 whitespace-nowrap">
                Show day
              </label>
              <Input
                id="day"
                type="date"
                value={day}
                max={data.today}
                onChange={(e) => {
                  setDay(e.target.value);
                  if (e.target.value) load(e.target.value);
                }}
                className="w-auto py-1.5 [color-scheme:dark]"
              />
              {!data.isToday && (
                <Button variant="ghost" size="sm" onClick={() => { setDay(data.today); load(data.today); }}>
                  Today
                </Button>
              )}
            </div>
          </div>

          {data.isToday && (
            <Card className="mt-4">
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <p className="text-sm text-ctp-subtext0">Daily limit {data.dailyCap}</p>
                <p className="text-sm">
                  <span className="text-2xl font-bold text-ctp-text">{data.capacityLeft}</span>
                  <span className="text-ctp-subtext0"> left today</span>
                </p>
              </div>
              <SlotBar cap={data.dailyCap} applied={data.counts.applied} used={data.counts.used} />
            </Card>
          )}

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Applied", value: data.counts.applied, color: "text-ctp-green" },
              { label: "Needs you", value: data.counts.needsUser + data.counts.failed, color: "text-ctp-yellow" },
              { label: "Skipped", value: data.counts.skipped, color: "text-ctp-subtext0" },
              { label: data.isToday ? "Queued now" : "Queued", value: data.counts.queued, color: "text-ctp-blue" },
            ].map((s) => (
              <Card key={s.label} className="p-4">
                <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                <div className="text-sm text-ctp-subtext0">{s.label}</div>
              </Card>
            ))}
          </div>

          {/* Rows */}
          <div className="mt-8 space-y-6">
            {data.rows.length === 0 ? (
              <Card className="text-center py-10">
                <p className="text-ctp-subtext0">
                  {data.isToday
                    ? data.enabled
                      ? "Nothing yet today. Hireloop checks for new jobs every 15 minutes."
                      : "Nothing yet today. Turn on Run Hireloop to start."
                    : "Nothing happened on this day."}
                </p>
              </Card>
            ) : (
              GROUPS.map((g) => {
                const rows = data.rows.filter(g.match);
                if (!rows.length && g.key !== "needs") return null;
                return (
                  <section key={g.key} aria-labelledby={`g-${g.key}`}>
                    <h3 id={`g-${g.key}`} className="text-sm font-semibold text-ctp-subtext0 mb-2">
                      {g.title} <span className="font-normal">({rows.length})</span>
                    </h3>
                    {rows.length ? (
                      <ul className="divide-y divide-ctp-surface1 rounded-xl border border-ctp-surface1 bg-ctp-base">
                        {rows.map((r) => (
                          <RowItem key={r.id} r={r} onResume={setResumeId} />
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-ctp-overlay0">{g.empty}</p>
                    )}
                  </section>
                );
              })
            )}
          </div>
        </>
      )}

      {resumeId && <ResumeModal id={resumeId} onClose={() => setResumeId(null)} />}
    </div>
  );
}
