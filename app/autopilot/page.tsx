"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Monogram,
  Notice,
  PageHeader,
  Panel,
  ScoreRing,
  SignalChip,
  Skeleton,
  StatTile,
  StatusChip,
  StatusLight,
  type StatusChipVariant,
  type StatusLightState,
} from "@/components/ui";
import { Switch } from "@/components/autopilot-ui";
import { MAX_ROW_CHIPS, signalChips, type JobSignals } from "@/lib/job-signals";
import { countNeedsYou, isTestRun, isTestRunAttempt, needsYou as rowNeedsYou } from "./needs-you";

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
  /** Read from the listing text on the server. Missing on an older response. */
  signals?: JobSignals;
}

interface Activity {
  day: string;
  today: string;
  isToday: boolean;
  counts: { applied: number; needsUser: number; failed: number; skipped: number; queued: number; used: number };
  capacityLeft: number | null;
  dailyCap: number;
  rows: Row[];
  router: {
    needsKeys: boolean;
    usingSharedPool: boolean;
    freeApplicationsLeft: number;
    sharedAppsPerDay: number;
    sharedLimitReason: "user_daily_limit" | "site_daily_cap" | null;
    hasOwnKeys: boolean;
  };
  enabled: boolean;
  hasConsent: boolean;
  onboarded: boolean;
  dryRun: boolean;
  running?: boolean;
  needsSponsorship?: boolean;
}

interface Checked {
  boards: number;
  listings: number;
  notMatching: number;
  alreadySeen: number;
  blocked: number;
  cooling: number;
  sameCompany: number;
  noRoom: number;
  noSponsorship?: number;
  contractType?: number;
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
  stoppedMessage?: string;
  remaining: number;
  checked?: Checked;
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
  quota: "Your AI services' limits for today are used up. The rest stays queued until tomorrow, or add another free key.",
  needs_keys: "No free AI services are available right now. Add a free AI key to keep going.",
  user_daily_limit: "You have used today's free applications on the shared AI services. It resets at 00:00 UTC, or add a free AI key to lift the limit.",
  site_daily_cap: "Today's shared free AI allowance across Hireloop is full. It resets at 00:00 UTC, or add your own free AI key to lift the limit.",
  key_rejected: "Your AI key was rejected. Check it on the AI keys page.",
  busy: "The AI services are busy right now. The rest stays queued and Hireloop tries again on its next run.",
  unavailable: "The AI services did not answer. The rest stays queued.",
};

/** Stops the user can fix on the AI keys page. */
const KEY_STOPS = new Set(["quota", "needs_keys", "user_daily_limit", "site_daily_cap", "key_rejected"]);

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Why a run found nothing new: what it checked and what it left out. */
function discoveryNote(c: Checked): string {
  const parts: string[] = [];
  if (c.notMatching) parts.push(`${c.notMatching} did not match your role, location or seniority filter`);
  if (c.alreadySeen) parts.push(`${c.alreadySeen} ${c.alreadySeen === 1 ? "was" : "were"} already in your list`);
  if (c.sameCompany) parts.push(`${plural(c.sameCompany, "was another job", "were other jobs")} at a company already in your queue`);
  if (c.cooling) parts.push(`${c.cooling} at companies you applied to in the last 30 days`);
  if (c.blocked) parts.push(`${c.blocked} at companies on your blocklist`);
  if (c.noSponsorship) parts.push(`${c.noSponsorship} ${c.noSponsorship === 1 ? "says" : "say"} no sponsorship`);
  if (c.contractType) parts.push(`${c.contractType} left out by your contract type setting`);
  if (c.noRoom) parts.push(`${c.noRoom} waiting for room in the queue`);
  const head = `Checked ${plural(c.listings, "listing")} on ${plural(c.boards, "company board")}`;
  return parts.length ? `${head}: ${parts.join(", ")}.` : `${head}.`;
}

function runMessage(run: RunSummary): string {
  const bits = [`${plural(run.discovered, "new job")} found`];
  if (run.tailored) bits.push(`${plural(run.tailored, "resume")} tailored`);
  if (run.applied) bits.push(`${plural(run.applied, "application")} sent`);
  if (run.dryRuns) bits.push(`${plural(run.dryRuns, "form")} filled in test mode`);
  if (run.needsUser) bits.push(`${run.needsUser} ${run.needsUser === 1 ? "needs" : "need"} you`);
  if (run.skipped) bits.push(`${run.skipped} skipped`);
  if (run.failed) bits.push(`${run.failed} failed`);
  let msg = `Run finished: ${bits.join(", ")}. ${plural(run.remaining, "application")} left in your daily application limit.`;
  if (run.checked && run.discovered === 0) msg += ` ${discoveryNote(run.checked)}`;
  if (run.boardErrors) msg += ` ${plural(run.boardErrors, "job board")} could not be read.`;
  return msg;
}

const LOW_ATS = /^Best possible ATS score \d+ is below your minimum/;

function chipFor(r: Row): StatusChipVariant {
  if (isTestRunAttempt(r)) return "dry_run";
  switch (r.status) {
    case "applied":
      return "applied";
    case "needs_user":
      return "needs_you";
    case "failed":
      return "failed";
    case "queued":
      return "queued";
    case "tailored":
      return "tailored";
    default:
      return "skipped";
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

// Every row lands in exactly one group. Test runs (dry runs) are stored with
// status needs_user but need nothing from the user, so they sit with the
// applications instead of in "Needs you".
const GROUPS: { key: string; title: string; match: (r: Row) => boolean; empty: string }[] = [
  { key: "needs", title: "Needs you", match: rowNeedsYou, empty: "Nothing is waiting on you." },
  { key: "applied", title: "Applied", match: (r) => r.status === "applied", empty: "No applications sent." },
  { key: "test", title: "Test runs", match: isTestRunAttempt, empty: "No test runs." },
  { key: "queue", title: "In the queue", match: (r) => r.status === "queued" || r.status === "tailored", empty: "The queue is empty." },
  { key: "skipped", title: "Skipped", match: (r) => r.status === "skipped", empty: "Nothing was skipped." },
];


const LABEL = "font-mono text-[11px] uppercase tracking-[0.12em] text-ctp-subtext0";
const LINK = "text-ctp-mauve underline-offset-4 hover:underline";
/** Small action under a row: 44 px tall on phones, 32 px from sm up. */
const ACTION =
  "inline-flex h-11 sm:h-8 items-center gap-1.5 rounded-lg border border-ctp-overlay0 bg-ctp-base px-3 text-xs font-medium text-ctp-subtext1 transition-colors duration-150 hover:border-ctp-mauve/60 hover:text-ctp-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve";
const ACTION_PRIMARY =
  "inline-flex h-11 sm:h-9 items-center gap-2 rounded-lg bg-ctp-peach px-3.5 text-sm font-semibold text-ctp-crust shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28)] transition-colors duration-150 hover:bg-ctp-yellow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-peach focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-mantle";
const LINK_BUTTON =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-ctp-surface2 bg-ctp-surface0 px-4 py-2.5 text-sm font-medium text-ctp-text shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)] transition-colors duration-150 hover:border-ctp-overlay0 hover:bg-ctp-surface1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-crust";

function Icon({ d, className = "h-4 w-4" }: { d: string; className?: string }) {
  return (
    <svg aria-hidden="true" className={`shrink-0 ${className}`} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
const ICON = {
  play: "M5 3.5v9l7-4.5-7-4.5Z",
  external: "M9.5 3H13v3.5M13 3 7.5 8.5M11 9.5V12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2.5",
  doc: "M4.5 2h4.6L12 4.9V13a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM6 8h4M6 10.5h4",
  image: "M3 3.5h10v9H3zM3 10.5l3-3 2.5 2.5L10.5 8 13 10.5",
  check: "m3.5 8.5 3 3 6-6.5",
  close: "m4 4 8 8M12 4l-8 8",
};

/**
 * The free shared-AI allowance as its own small line, so it is never read as
 * the user's daily application limit (a different number they set themselves).
 */
function FreeAiToday({ children }: { children: React.ReactNode }) {
  return (
    <span className="mt-2.5 flex w-fit max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border border-ctp-peach/35 bg-ctp-crust/50 px-2.5 py-1 font-mono text-xs">
      {/* Separators stay with the words before them, so a wrap never leaves one dangling. */}
      <span className="uppercase tracking-[0.12em]">
        Free AI today<span aria-hidden="true"> ·</span>
      </span>
      <span>{children},</span>
      <span>
        resets <span className="tabular-nums">00:00</span> UTC
      </span>
    </span>
  );
}

/** One cell per application allowed today: sent, tried in dry run, still free. */
function SlotBar({ cap, applied, used }: { cap: number; applied: number; used: number }) {
  const cells = Math.max(1, Math.min(50, cap));
  const sent = Math.min(applied, cells);
  const tried = Math.min(Math.max(0, used - applied), cells - sent);
  return (
    <div>
      <div className="flex gap-[3px]" aria-hidden="true">
        {Array.from({ length: cells }, (_, i) => (
          <span
            key={i}
            className={`h-2 flex-1 min-w-0 rounded-full transition-colors duration-200 ${
              i < sent ? "bg-ctp-green" : i < sent + tried ? "bg-ctp-mauve" : "bg-ctp-surface2"
            }`}
          />
        ))}
      </div>
      <p className="sr-only">
        {sent} sent, {tried} tried in dry run, {cells - sent - tried} left of {cells} today.
      </p>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ctp-subtext0">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-ctp-green" /> Sent
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-ctp-mauve" /> Tried (dry run or unconfirmed)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-ctp-surface2" /> Free
        </span>
      </div>
    </div>
  );
}

/** Bold runs inside one line of the stored resume text. */
function inline(text: string): React.ReactNode {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  if (parts.length === 1) return text;
  return parts.map((p, i) =>
    i % 2 ? (
      <strong key={i} className="font-semibold text-ctp-text">
        {p}
      </strong>
    ) : (
      p
    ),
  );
}

/** The stored resume is plain text with light markdown; set it as a readable page. */
function ResumeText({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={`u${blocks.length}`} className="my-2 space-y-1.5 pl-5 list-disc marker:text-ctp-overlay1">
        {bullets.map((b, i) => (
          <li key={i}>{inline(b)}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };
  text.split("\n").forEach((raw, i) => {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (bullet) return void bullets.push(bullet[1]);
    flush();
    if (!line.trim()) return;
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h && h[1].length === 1) {
      blocks.push(
        <h3 key={i} className="font-display text-2xl font-bold tracking-tight text-ctp-text">
          {inline(h[2])}
        </h3>,
      );
    } else if (h && h[1].length > 2) {
      blocks.push(
        <h5 key={i} className="mt-4 mb-1 font-semibold text-ctp-text">
          {inline(h[2])}
        </h5>,
      );
    } else if (h) {
      blocks.push(
        <h4 key={i} className="mt-6 mb-2 border-b border-ctp-surface1 pb-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-ctp-mauve">
          {inline(h[2])}
        </h4>,
      );
    } else if (/^\s*(-{3,}|_{3,})\s*$/.test(line)) {
      blocks.push(<hr key={i} className="my-4 border-ctp-surface1" />);
    } else {
      blocks.push(
        <p key={i} className="my-1.5 whitespace-pre-wrap">
          {inline(line)}
        </p>,
      );
    }
  });
  flush();
  return <div className="text-[15px] leading-7 text-ctp-subtext1 break-words">{blocks}</div>;
}

function ResumeModal({ id, row, onClose }: { id: string; row?: Row; onClose: () => void }) {
  const [data, setData] = useState<{ resume_md: string | null; cover_note: string | null; title: string; company: string; signals?: JobSignals } | null>(null);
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

  const shot = row?.has_screenshot ? `/api/autopilot/file?id=${id}&kind=screenshot` : null;
  const pdf = row?.has_pdf ? `/api/autopilot/file?id=${id}&kind=pdf` : null;
  const company = data?.company ?? row?.company ?? "";

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-ctp-crust/85 sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tailored resume"
        className="animate-enter w-full max-w-3xl max-h-[92vh] sm:max-h-[88vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-ctp-surface2 bg-ctp-mantle shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06),0_24px_64px_-16px_rgba(0,0,0,0.7)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-ctp-surface1 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            {company && <Monogram name={company} />}
            <div className="min-w-0">
              <h2 className={`${LABEL} !text-ctp-mauve`}>Tailored resume</h2>
              {data ? (
                <p className="truncate font-display text-lg font-semibold tracking-tight text-ctp-text">
                  {data.title}, {data.company}
                </p>
              ) : (
                !error && <Skeleton variant="line" className="mt-1.5 w-48" />
              )}
            </div>
          </div>
          <Button variant="ghost" onClick={onClose} autoFocus className="shrink-0">
            <Icon d={ICON.close} />
            Close
          </Button>
        </div>
        <div className="overflow-auto px-4 py-5 sm:px-6 sm:py-6">
          {error && <Notice tone="error">{error}</Notice>}
          {!data && !error && (
            <div role="status" aria-label="Loading" className="space-y-3">
              <span className="sr-only">Loading...</span>
              <Skeleton variant="line" className="w-1/2 !h-6" />
              <Skeleton variant="line" className="w-full" />
              <Skeleton variant="line" className="w-11/12" />
              <Skeleton variant="line" className="w-4/5" />
            </div>
          )}
          {data && (
            <div className="space-y-8">
              {data.signals && (
                <section aria-label="What the job listing says">
                  <h3 className={`${LABEL} mb-2.5`}>From the job listing</h3>
                  <ul className="flex flex-wrap gap-1.5">
                    {signalChips(data.signals).filter((c) => c.key !== "h1b").map((c) => (
                      <li key={c.key} className="flex">
                        <SignalChip tone={c.tone} label={c.label} />
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs leading-relaxed text-ctp-subtext0">
                    Read from the listing&apos;s own wording{data.signals.capExempt ? "; cap-exempt is a guess from the employer's name or description" : ""}. Check the listing before you rely on it.
                  </p>
                </section>
              )}
              {data.signals?.h1b && (
                <section aria-label="H-1B sponsor history">
                  <h3 className={`${LABEL} mb-2.5`}>H-1B history (USCIS)</h3>
                  <p className="text-sm leading-relaxed text-ctp-text">
                    USCIS lists <span className="font-mono">{data.signals.h1b.approvals.toLocaleString("en-US")}</span> H-1B approvals (new and continuing) in fiscal year {data.signals.h1b.fiscalYear} for &ldquo;{data.signals.h1b.employer}&rdquo;.
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-ctp-subtext0">
                    Matched by company name only, so check it is the same employer. Past sponsorship does not promise this job will sponsor; what the listing says comes first.
                  </p>
                </section>
              )}
              <article className="rounded-xl border border-ctp-surface1 bg-ctp-base px-5 py-6 sm:px-8 sm:py-8">
                <div className="mx-auto max-w-[68ch]">
                  {data.resume_md ? (
                    <ResumeText text={data.resume_md} />
                  ) : (
                    <p className="text-sm text-ctp-subtext0">No tailored resume was stored for this job.</p>
                  )}
                </div>
              </article>
              {pdf && (
                <a href={pdf} target="_blank" rel="noopener" className={ACTION}>
                  <Icon d={ICON.doc} />
                  PDF
                </a>
              )}
              {data.cover_note && (
                <section>
                  <h3 className={`${LABEL} mb-3`}>Cover note</h3>
                  <div className="border-l-2 border-ctp-mauve/60 pl-4 sm:pl-5">
                    <p className="max-w-[68ch] whitespace-pre-wrap text-[15px] leading-7 text-ctp-subtext1">{data.cover_note}</p>
                  </div>
                </section>
              )}
              {shot && (
                <section>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className={LABEL}>{row && isTestRun(row) ? "Filled form (screenshot)" : "Screenshot"}</h3>
                    <a href={shot} target="_blank" rel="noopener" className={`${LINK} text-sm`}>
                      Open full size
                    </a>
                  </div>
                  <div className="max-h-[70vh] overflow-auto rounded-xl border border-ctp-surface1 bg-ctp-crust">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={shot} alt={`Filled application form for ${data.title} at ${data.company}`} loading="lazy" className="block w-full" />
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function rowTime(r: Row): { iso: string; text: string } | null {
  const iso = r.status === "applied" && r.applied_at ? r.applied_at : r.updated_at;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return { iso, text: d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
}

function RowItem({
  r,
  priority,
  needsSponsorship,
  onResume,
}: {
  r: Row;
  priority?: boolean;
  needsSponsorship?: boolean;
  onResume: (id: string) => void;
}) {
  const job = safeUrl(r.url);
  // Stated facts always show; "not stated" only for people who need sponsorship.
  const chips = signalChips(r.signals, { showNotStated: !!needsSponsorship }).slice(0, MAX_ROW_CHIPS);
  const apply = safeUrl(r.apply_url) || job;
  const needsYou = rowNeedsYou(r);
  const testRun = isTestRunAttempt(r);
  const time = rowTime(r);

  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      {needsYou && apply && (
        <a href={apply} target="_blank" rel="noopener noreferrer" className={ACTION_PRIMARY}>
          Open the job page to apply
          <Icon d={ICON.external} />
        </a>
      )}
      {!needsYou && job && (
        <a href={job} target="_blank" rel="noopener noreferrer" className={ACTION}>
          <Icon d={ICON.external} className="h-3.5 w-3.5" />
          Job page
        </a>
      )}
      {r.has_resume && (
        <button type="button" onClick={() => onResume(r.id)} className={ACTION}>
          <Icon d={ICON.doc} className="h-3.5 w-3.5" />
          {r.status === "applied" ? "Resume sent" : "Tailored resume"}
        </button>
      )}
      {r.has_pdf && (
        <a href={`/api/autopilot/file?id=${r.id}&kind=pdf`} target="_blank" rel="noopener" className={ACTION}>
          PDF
        </a>
      )}
      {r.has_screenshot && (
        <a href={`/api/autopilot/file?id=${r.id}&kind=screenshot`} target="_blank" rel="noopener" className={ACTION}>
          <Icon d={ICON.image} className="h-3.5 w-3.5" />
          {isTestRun(r) ? "Filled form (screenshot)" : "Screenshot"}
        </a>
      )}
    </div>
  );

  const detail = (
    <>
      {r.reason && <p className="text-sm leading-relaxed text-ctp-subtext0 break-words">{r.reason}</p>}
      {r.status === "skipped" && r.reason && LOW_ATS.test(r.reason) && (
        <p className="text-sm">
          <Link href="/onboarding?step=4" className={LINK}>
            Lower your minimum ATS score
          </Link>{" "}
          <span className="text-ctp-subtext0">to bring it back on the next run.</span>
        </p>
      )}
    </>
  );

  return (
    <li className="relative px-4 py-4 sm:px-5 sm:py-5 transition-colors duration-150 hover:bg-ctp-base/60">
      {priority && needsYou && <span aria-hidden="true" className="absolute inset-y-4 left-0 w-[2px] rounded-r bg-ctp-peach" />}
      <div className="flex items-start gap-3 sm:gap-4">
        <Monogram name={r.company} />
        <div className="min-w-0 flex-1">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {job ? (
                <a href={job} target="_blank" rel="noopener noreferrer" className="-my-2.5 py-2.5 font-medium text-ctp-text underline-offset-4 hover:underline break-words">
                  {r.title}
                </a>
              ) : (
                <span className="font-medium break-words">{r.title}</span>
              )}
              <StatusChip status={chipFor(r)} label={testRun ? "Test run" : undefined} />
            </div>
            <p className="mt-0.5 text-sm text-ctp-subtext0 break-words">
              {r.company}
              {r.location ? `, ${r.location}` : ""}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-3 font-mono text-xs tabular-nums text-ctp-subtext0">
              {time && <time dateTime={time.iso}>{time.text}</time>}
              <span>Match {r.match_score ?? "-"}</span>
              <span className="sr-only">ATS {r.ats_score ?? "-"}</span>
            </p>
            {chips.length > 0 && (
              <ul aria-label="From the job listing" className="mt-2 flex flex-wrap gap-1.5">
                {chips.map((c) => (
                  <li key={c.key} className="flex">
                    <SignalChip tone={c.tone} label={c.label} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <ScoreRing score={r.ats_score} />
      </div>
      {/* Full width on phones, aligned under the title from sm up. */}
      <div className="mt-3 space-y-2.5 sm:pl-14">
        {priority ? (
          <>
            {actions}
            {detail}
          </>
        ) : (
          <>
            {detail}
            {actions}
          </>
        )}
      </div>
    </li>
  );
}

/** Same outline as the loaded page, so nothing jumps when the data arrives. */
function DashboardSkeleton() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10" role="status" aria-label="Loading">
      <Skeleton variant="line" className="w-24 !h-3" />
      <Skeleton variant="line" className="mt-3 w-64 !h-9" />
      <Skeleton variant="line" className="mt-3 w-80 max-w-full" />
      <Skeleton className="mt-8 h-28" />
      <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[104px]" />
        ))}
      </div>
      <Skeleton className="mt-4 h-24" />
      <Skeleton className="mt-8 h-64" />
    </div>
  );
}

const enter = (i: number) => ({ style: { animationDelay: `${i * 50}ms` } });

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

  // A run started elsewhere (another tab or the 15-minute job): refresh until it ends.
  const otherRun = !!data?.running && !running;
  useEffect(() => {
    if (!otherRun) return;
    const t = setInterval(() => load(day), 5000);
    return () => clearInterval(t);
  }, [otherRun, day, load]);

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

  if (!data && !error) return <DashboardSkeleton />;

  const busy = running || otherRun;
  // Counted from the rows, not counts.needsUser + counts.failed: the API counts
  // every needs_user row, test runs included.
  const waiting = data ? countNeedsYou(data.rows) : 0;

  // One sentence of state for the control strip.
  let light: StatusLightState = "idle";
  let state = "Paused";
  let stateNote = "Turn the switch on to let it run every 15 minutes.";
  if (data) {
    if (busy) {
      light = "running";
      state = "Running now";
      stateNote = "Checking job boards, tailoring resumes and filling forms.";
    } else if (!data.onboarded) {
      light = "needs_you";
      state = "Not set up yet";
      stateNote = "Finish setup to turn it on.";
    } else if (!data.enabled) {
      // defaults above
    } else if (data.router.needsKeys) {
      light = "needs_you";
      state = "Waiting for an AI service";
      stateNote = "Nothing new is tailored until one is available.";
    } else if (data.isToday && waiting > 0) {
      light = "needs_you";
      state = `${waiting} ${waiting === 1 ? "needs" : "need"} you`;
      stateNote = "On. Checks for new jobs every 15 minutes.";
    } else {
      light = "ok";
      state = "On";
      stateNote = "Checks for new jobs every 15 minutes.";
    }
  }

  const freeLeft = data?.router.freeApplicationsLeft ?? 0;
  const freeTotal = data?.router.sharedAppsPerDay ?? 0;
  const showFree = !!data && data.router.usingSharedPool && freeTotal > 0;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <PageHeader
        className="animate-enter"
        eyebrow="Job applications"
        title="Run Hireloop"
        badge={data?.dryRun ? <Badge color="mauve">Dry run</Badge> : undefined}
        subtitle={
          data?.dryRun
            ? "Forms are filled to check them, but nothing is submitted."
            : "Applies to matching jobs for you, within your daily limit."
        }
        actions={
          data ? (
            <>
              <Link href="/autopilot/keys" className={LINK_BUTTON}>
                AI keys
              </Link>
              <Link href="/onboarding?step=2" className={LINK_BUTTON}>
                Settings
              </Link>
            </>
          ) : undefined
        }
      />

      {/* Control strip */}
      {data && (
        <div {...enter(1)} className="animate-enter mt-8">
          <Panel padding="none" tone={light === "needs_you" ? "peach" : light === "running" ? "green" : "default"} className="transition-colors duration-200">
            <div className="flex flex-col gap-5 p-5 sm:p-6 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-4 sm:gap-5 min-w-0">
                <div className="flex flex-col items-center gap-1.5 shrink-0">
                  <Switch size="lg" checked={data.enabled} onChange={toggle} disabled={toggling} label="Run Hireloop on or off" />
                  <span className={`font-mono text-[11px] uppercase tracking-[0.14em] ${data.enabled ? "text-ctp-green" : "text-ctp-subtext0"}`}>
                    {data.enabled ? "On" : "Off"}
                  </span>
                </div>
                <div className="min-w-0" aria-live="polite">
                  <div className="flex items-center gap-2.5">
                    <StatusLight state={light} />
                    <p className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-ctp-text">{state}</p>
                  </div>
                  <p className="mt-1 text-sm text-ctp-subtext0">{stateNote}</p>
                </div>
              </div>
              <Button size="lg" onClick={runNow} disabled={busy || !data.enabled} className="w-full md:w-auto md:min-w-[148px] shrink-0">
                {busy ? (
                  <span aria-hidden="true" className="h-4 w-4 rounded-full border-2 border-ctp-crust/40 border-t-ctp-crust animate-spin" />
                ) : (
                  <Icon d={ICON.play} />
                )}
                {busy ? "Running..." : "Run now"}
              </Button>
            </div>
          </Panel>
        </div>
      )}

      <div className="mt-4 space-y-3 empty:hidden">
        {error && <Notice tone="error">{error}</Notice>}
        {running && (
          <Notice>Hireloop is checking job boards, tailoring resumes and filling forms. This can take a few minutes.</Notice>
        )}
        {otherRun && <Notice>A run is going. This page updates when it finishes.</Notice>}
        {data && data.onboarded && !data.enabled && (
          <Notice>Run Hireloop is off. Turn the switch on to let it run every 15 minutes, or to use Run now.</Notice>
        )}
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
            {data.router.sharedLimitReason === "user_daily_limit" ? (
              <>
                You have used today&apos;s {data.router.sharedAppsPerDay} free{" "}
                {data.router.sharedAppsPerDay === 1 ? "application" : "applications"} on the shared AI services. It
                resets at 00:00 UTC, or{" "}
                <Link href="/autopilot/keys" className="underline font-medium">
                  add a free AI key
                </Link>{" "}
                to lift the limit.
                <FreeAiToday>
                  <span>
                    <span className="tabular-nums">{Math.max(0, freeTotal - freeLeft)}</span> of{" "}
                    <span className="tabular-nums">{freeTotal}</span> used
                  </span>
                </FreeAiToday>
              </>
            ) : data.router.sharedLimitReason === "site_daily_cap" ? (
              <>
                Today&apos;s shared free AI allowance across Hireloop is full. It resets at 00:00 UTC, or{" "}
                <Link href="/autopilot/keys" className="underline font-medium">
                  add your own free AI key
                </Link>{" "}
                to lift the limit.
                <FreeAiToday>
                  <span>shared pool full</span>
                </FreeAiToday>
              </>
            ) : (
              <>
                No free AI services are available right now. Hireloop is paused until you{" "}
                <Link href="/autopilot/keys" className="underline font-medium">
                  add a free AI key
                </Link>
                .
              </>
            )}
          </Notice>
        )}
        {runError && <Notice tone="error">{runError}</Notice>}
        {run && (
          <Notice tone={run.ran && !run.stopped ? "ok" : "warn"}>
            {run.ran ? (
              <>
                {runMessage(run)}
                {run.stopped && ` ${run.stoppedMessage || STOPPED[run.stopped] || ""}`}
                {run.stopped && KEY_STOPS.has(run.stopped) && (
                  <>
                    {" "}
                    <Link href="/autopilot/keys" className="underline font-medium">
                      Open AI keys
                    </Link>
                  </>
                )}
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
          <div {...enter(2)} className="animate-enter mt-10 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <h2 className="font-display text-xl font-semibold tracking-tight text-ctp-text">
              {data.isToday ? "Today" : new Date(`${data.day}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" })}
              <span className="ml-3 font-mono text-xs font-normal tabular-nums tracking-normal text-ctp-subtext0">UTC day {data.day}</span>
            </h2>
            <div className="flex items-center gap-2">
              <label htmlFor="day" className={`${LABEL} whitespace-nowrap`}>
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
                className="!w-auto font-mono tabular-nums [color-scheme:dark]"
              />
              {!data.isToday && (
                <Button variant="ghost" onClick={() => { setDay(data.today); load(data.today); }}>
                  Today
                </Button>
              )}
            </div>
          </div>

          <div {...enter(3)} className="animate-enter mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatTile label="Applied" value={data.counts.applied} tone="green" />
            <StatTile label="Needs you" value={waiting} tone={waiting ? "peach" : "default"} />
            <StatTile label="Skipped" value={data.counts.skipped} />
            <StatTile label={data.isToday ? "Queued now" : "Queued"} value={data.counts.queued} tone="blue" />
          </div>

          {(data.isToday || showFree) && (
            <div {...enter(4)} className="animate-enter mt-3 sm:mt-4">
              <Panel>
                <div className={`grid gap-6 ${data.isToday && showFree ? "md:grid-cols-2 md:gap-8" : ""}`}>
                  {data.isToday && (
                    <div>
                      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <p className={LABEL}>Your daily application limit</p>
                        <p className="text-sm">
                          <span className="font-display text-2xl font-bold tabular-nums text-ctp-text">{data.capacityLeft}</span>
                          <span className="text-ctp-subtext0">
                            {" "}
                            of <span className="font-mono tabular-nums">{data.dailyCap}</span> left today
                          </span>
                        </p>
                      </div>
                      <SlotBar cap={data.dailyCap} applied={data.counts.applied} used={data.counts.used} />
                      <p className="mt-2 text-xs leading-relaxed text-ctp-subtext0">
                        Your own setting: how many applications Hireloop may send in a day.{" "}
                        <Link href="/onboarding?step=4" className={LINK}>
                          Change it
                        </Link>
                      </p>
                    </div>
                  )}
                  {showFree && (
                    <div className={data.isToday ? "md:border-l md:border-ctp-surface1 md:pl-8" : ""}>
                      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <p className={LABEL}>Free AI today</p>
                        <p className="text-sm">
                          <span className="font-display text-2xl font-bold tabular-nums text-ctp-text">{freeLeft}</span>
                          <span className="text-ctp-subtext0"> of <span className="font-mono tabular-nums">{freeTotal}</span> left</span>
                        </p>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-ctp-surface2" aria-hidden="true">
                        <div
                          className={`h-full rounded-full transition-[width] duration-200 ${freeLeft ? "bg-ctp-mauve" : "bg-ctp-peach"}`}
                          style={{ width: `${Math.max(0, Math.min(100, (freeLeft / freeTotal) * 100))}%` }}
                        />
                      </div>
                      {!data.router.needsKeys && (
                        <p className="mt-3 text-xs leading-relaxed text-ctp-subtext0">
                          {data.router.freeApplicationsLeft} of {data.router.sharedAppsPerDay} free{" "}
                          {data.router.sharedAppsPerDay === 1 ? "application" : "applications"} left today on the shared AI services
                          (resets at 00:00 UTC).{" "}
                          <Link href="/autopilot/keys" className={LINK}>
                            Add your own free keys
                          </Link>{" "}
                          to lift the limit.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </Panel>
            </div>
          )}

          {/* Rows */}
          <div {...enter(5)} className="animate-enter mt-10 space-y-8">
            {data.rows.length === 0 ? (
              <EmptyState
                icon={
                  <svg aria-hidden="true" className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <circle cx="12" cy="12" r="4.5" />
                    <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
                  </svg>
                }
                title={data.isToday ? "Ready when you are" : "A quiet day"}
                description={
                  data.isToday
                    ? data.enabled
                      ? "Nothing yet today. Hireloop checks for new jobs every 15 minutes."
                      : "Nothing yet today. Turn on Run Hireloop to start."
                    : "Nothing happened on this day."
                }
                action={
                  !data.isToday ? (
                    <Button variant="secondary" onClick={() => { setDay(data.today); load(data.today); }}>
                      Back to today
                    </Button>
                  ) : !data.onboarded ? (
                    <Link href="/onboarding" className={LINK_BUTTON}>
                      Finish setup
                    </Link>
                  ) : data.enabled ? (
                    <Button variant="secondary" onClick={runNow} disabled={busy}>
                      <Icon d={ICON.play} />
                      {busy ? "Running..." : "Run now"}
                    </Button>
                  ) : (
                    <Button onClick={() => toggle(true)} disabled={toggling}>
                      Turn on Run Hireloop
                    </Button>
                  )
                }
              />
            ) : (
              GROUPS.map((g) => {
                const rows = data.rows.filter(g.match);
                const needs = g.key === "needs";
                if (!rows.length && !needs) return null;
                return (
                  <section key={g.key} aria-labelledby={`g-${g.key}`}>
                    <div className="mb-3 flex items-center gap-2.5">
                      {needs && <StatusLight size="sm" state={rows.length ? "needs_you" : "ok"} />}
                      <h3 id={`g-${g.key}`} className={`${LABEL} ${needs && rows.length ? "!text-ctp-peach" : ""}`}>
                        {g.title} <span className="tabular-nums">({rows.length})</span>
                      </h3>
                      <span aria-hidden="true" className="h-px flex-1 bg-ctp-surface1" />
                    </div>
                    {rows.length ? (
                      <ul
                        className={`divide-y divide-ctp-surface1 overflow-hidden rounded-xl border bg-ctp-mantle shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)] ${
                          needs ? "border-ctp-peach/45" : "border-ctp-surface1"
                        }`}
                      >
                        {rows.map((r) => (
                          <RowItem key={r.id} r={r} priority={needs} needsSponsorship={data.needsSponsorship} onResume={setResumeId} />
                        ))}
                      </ul>
                    ) : (
                      <p className="flex items-center gap-2 text-sm text-ctp-subtext0">
                        <Icon d={ICON.check} className="h-4 w-4 text-ctp-green" />
                        {g.empty}
                      </p>
                    )}
                  </section>
                );
              })
            )}
          </div>
        </>
      )}

      {resumeId && <ResumeModal id={resumeId} row={data?.rows.find((r) => r.id === resumeId)} onClose={() => setResumeId(null)} />}
    </div>
  );
}
