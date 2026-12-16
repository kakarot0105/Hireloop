"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Application } from "@/types";
import {
  Badge,
  EmptyState,
  Monogram,
  PageHeader,
  Panel,
  Skeleton,
  StatTile,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import {
  INSET,
  KitIcon,
  LABEL,
  LINK_BUTTON,
  LINK_PRIMARY,
  SectionRule,
  SegTabs,
  enter,
} from "@/components/settings-kit";

interface ScrapedJob {
  id: string;
  role: string;
  company: string;
  location: string;
  salary: string;
  url: string;
  score: string | null;
  status: string;
  created_at: string;
  is_scraped: boolean;
  has_tailored_resume: boolean;
}

interface UsageData {
  searches: { used: number; limit: number };
  tailored_resumes: { used: number; limit: number };
  evaluations: { used: number; limit: number };
  cv_generations: { used: number; limit: number };
  interview_prep?: { used: number; limit: number };
}

function scoreColor(
  score: string | null
): "green" | "yellow" | "peach" | "red" | "default" {
  if (!score) return "default";
  const num = parseFloat(score);
  if (isNaN(num)) {
    const s = score.toUpperCase();
    if (s === "A") return "green";
    if (s === "B") return "yellow";
    if (s === "C") return "peach";
    return "red";
  }
  if (num >= 4.5) return "green";
  if (num >= 4.0) return "yellow";
  if (num >= 3.5) return "peach";
  return "red";
}

function statusColor(
  status: string
): "green" | "yellow" | "blue" | "red" | "mauve" | "default" {
  const s = status.toLowerCase();
  if (s === "offer") return "green";
  if (s === "interview" || s === "responded" || s === "tailored") return "blue";
  if (s === "applied") return "mauve";
  if (s === "rejected" || s === "discarded") return "red";
  if (s === "evaluated" || s === "evaluada") return "yellow";
  if (s === "new") return "default";
  return "default";
}

export default function DashboardPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [applications, setApplications] = useState<Application[]>([]);
  const [scrapedJobs, setScrapedJobs] = useState<ScrapedJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"all" | "scraped">("all");
  const [usage, setUsage] = useState<UsageData | null>(null);

  useEffect(() => {
    if (!isPending && !session) {
      router.push("/");
    }
  }, [isPending, session, router]);

  useEffect(() => {
    if (session) {
      Promise.all([
        fetch("/api/applications").then((r) => r.json()),
        fetch("/api/usage").then((r) => r.json()).catch(() => null),
      ]).then(([appData, usageData]) => {
        setApplications(appData.applications || []);
        setScrapedJobs(appData.scrapedJobs || []);
        if (usageData?.usage) setUsage(usageData.usage);
        setLoading(false);
      }).catch(() => setLoading(false));
    }
  }, [session]);

  // Combine both for display
  const allItems = [
    ...applications.map((a) => ({
      ...a,
      is_scraped: false,
      has_tailored_resume: false,
    })),
    ...scrapedJobs,
  ].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const displayItems = activeTab === "all" ? allItems : scrapedJobs;

  const stats = {
    total: allItems.length,
    scraped: scrapedJobs.length,
    tailored: scrapedJobs.filter((a) => a.has_tailored_resume).length,
    applied: allItems.filter(
      (a) => a.status?.toLowerCase() === "applied"
    ).length,
    interview: allItems.filter(
      (a) => a.status?.toLowerCase() === "interview"
    ).length,
    offers: allItems.filter(
      (a) => a.status?.toLowerCase() === "offer"
    ).length,
  };

  if (isPending || (session && loading)) {
    return <DashboardSkeleton />;
  }

  if (!session) return null;

  const tiles: { label: string; value: number; tone: "default" | "mauve" | "green" | "peach" | "blue" }[] = [
    { label: "Total Jobs", value: stats.total, tone: "default" },
    { label: "From Search", value: stats.scraped, tone: "blue" },
    { label: "Resumes Ready", value: stats.tailored, tone: "default" },
    { label: "Applied", value: stats.applied, tone: "mauve" },
    { label: "Interviews", value: stats.interview, tone: "peach" },
    { label: "Offers", value: stats.offers, tone: "green" },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <PageHeader
        className="animate-enter"
        eyebrow="Overview"
        title="Dashboard"
        subtitle="Your job search at a glance"
        actions={
          <>
            <Link href="/search" className={`${LINK_BUTTON} flex-1 sm:flex-none`}>
              <KitIcon name="search" className="h-4 w-4 text-ctp-subtext0" />
              Search Jobs
            </Link>
            <Link href="/interview-prep" className={`${LINK_BUTTON} flex-1 sm:flex-none`}>
              Interview Prep
            </Link>
            <Link href="/applications" className={`${LINK_PRIMARY} w-full sm:w-auto`}>
              View Applications
              <KitIcon name="arrow" className="h-4 w-4" />
            </Link>
          </>
        }
      />

      {/* Stats */}
      <div className="animate-enter mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4" {...enter(1)}>
        {tiles.map((t) => (
          <StatTile key={t.label} label={t.label} value={t.value} tone={t.value ? t.tone : "default"} />
        ))}
      </div>

      {/* Free Tier Usage */}
      {usage && (
        <div className="animate-enter mt-4" {...enter(2)}>
          <Panel>
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <p className={LABEL}>Allowance</p>
                <h2 className="mt-0.5 font-display text-lg font-semibold tracking-tight text-ctp-text">Free Tier Usage</h2>
              </div>
              <Link
                href="/settings"
                className="-my-1.5 inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded text-sm font-medium text-ctp-mauve transition-colors duration-150 hover:text-ctp-lavender focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve sm:min-h-0 sm:py-1.5"
              >
                Add API Keys
                <KitIcon name="arrow" className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: "Searches", data: usage.searches },
                { label: "Tailored Resumes", data: usage.tailored_resumes },
                { label: "Evaluations", data: usage.evaluations },
                { label: "CV Generations", data: usage.cv_generations },
                ...(usage.interview_prep
                  ? [{ label: "Interview Prep", data: usage.interview_prep }]
                  : []),
              ].map((item) => {
                const remaining = item.data.limit - item.data.used;
                const pct = (item.data.used / item.data.limit) * 100;
                return (
                  <div key={item.label} className="min-w-0">
                    <div className="mb-2 flex items-baseline justify-between gap-3 text-xs">
                      <span className="truncate text-ctp-subtext0">{item.label}</span>
                      <span
                        className={`shrink-0 font-mono tabular-nums ${remaining === 0 ? "font-medium text-ctp-red" : "text-ctp-subtext1"}`}
                      >
                        {remaining}/{item.data.limit} left
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-ctp-surface2">
                      <div
                        className={`h-full rounded-full transition-[width] duration-200 ${
                          pct >= 100 ? "bg-ctp-red" : pct >= 60 ? "bg-ctp-peach" : "bg-ctp-green"
                        }`}
                        style={{ width: `${Math.min(pct, 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      )}

      {/* Tabs */}
      <div className="animate-enter mt-10" {...enter(3)}>
        <SectionRule label="Jobs" className="mb-4" />
        <SegTabs
          label="Which jobs to show"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            { key: "all", label: "All Jobs", icon: "list", count: stats.total },
            { key: "scraped", label: "From Search", icon: "search", count: stats.scraped },
          ]}
          className="w-full sm:w-auto"
        />
      </div>

      {/* Table */}
      <div className="animate-enter mt-4" {...enter(4)}>
        {displayItems.length === 0 ? (
          <EmptyState
            icon={<KitIcon name={activeTab === "scraped" ? "search" : "doc"} className="h-6 w-6" />}
            title={activeTab === "scraped" ? "No jobs from search yet" : "No applications yet"}
            description={
              activeTab === "scraped"
                ? "Run a search to find jobs!"
                : "Upload your resume, then search for jobs to fill this list."
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/profile" className={LINK_BUTTON}>
                  <KitIcon name="upload" className="h-4 w-4 text-ctp-subtext0" />
                  Upload Resume
                </Link>
                <Link href="/search" className={LINK_PRIMARY}>
                  <KitIcon name="search" className="h-4 w-4" />
                  Search Jobs
                </Link>
              </div>
            }
          />
        ) : (
          <>
            {/* Phones and tablets: one row per job. */}
            <ul
              role="list"
              className={`lg:hidden divide-y divide-ctp-surface1 overflow-hidden rounded-xl border border-ctp-surface1 bg-ctp-mantle ${INSET}`}
            >
              {displayItems.map((item, i) => (
                <li key={item.id || i} className="flex gap-3 p-4">
                  <Monogram name={item.company || "?"} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words font-medium leading-snug text-ctp-text">{item.role || "—"}</p>
                        <p className="mt-0.5 break-words text-sm text-ctp-subtext0">{item.company || "—"}</p>
                      </div>
                      <span className="shrink-0 pt-0.5 font-mono text-[11px] tabular-nums text-ctp-subtext0">
                        {new Date(item.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge color={statusColor(item.status)} size="sm">
                        {item.status}
                      </Badge>
                      <Badge color={scoreColor(item.score)} size="sm">
                        <span className="text-[10px] uppercase tracking-[0.1em]">Score</span>
                        {item.score || "—"}
                      </Badge>
                      {item.is_scraped && <Badge color="blue" size="sm">Auto</Badge>}
                      {item.has_tailored_resume && <Badge color="green" size="sm">Ready</Badge>}
                    </div>
                    <RowActions item={item} className="mt-3" />
                  </div>
                </li>
              ))}
            </ul>

            {/* Wider screens: the table. */}
            <div className="hidden lg:block">
              <Table>
                <TableHeader>
                  <tr>
                    <TableHead className="w-12">#</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Score</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Actions</TableHead>
                  </tr>
                </TableHeader>
                <TableBody>
                  {displayItems.map((item, i) => (
                    <TableRow key={item.id || i}>
                      <TableCell className="font-mono text-xs tabular-nums !text-ctp-subtext0">
                        {String(i + 1).padStart(2, "0")}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs tabular-nums !text-ctp-subtext0">
                        {new Date(item.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-3">
                          <Monogram name={item.company || "?"} size="sm" />
                          <span className="min-w-0">{item.company || "—"}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          {item.role || "—"}
                          {item.is_scraped && (
                            <Badge color="blue" size="sm">Auto</Badge>
                          )}
                          {item.has_tailored_resume && (
                            <Badge color="green" size="sm">Ready</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge color={scoreColor(item.score)}>
                          {item.score || "—"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge color={statusColor(item.status)}>{item.status}</Badge>
                      </TableCell>
                      <TableCell>
                        <RowActions item={item} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Small action in a row: 44 px tall on phones, 32 px from md up (as on Run Hireloop). */
const ACTION =
  "inline-flex h-11 md:h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-ctp-overlay0 bg-ctp-base px-3 text-xs font-medium text-ctp-subtext1 transition-colors duration-150 hover:border-ctp-mauve/60 hover:text-ctp-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve";

type DashItem = (Application & { is_scraped: boolean; has_tailored_resume: boolean }) | ScrapedJob;

/** View (for search results) and View Report (when an evaluation exists), same as before. */
function RowActions({ item, className = "" }: { item: DashItem; className?: string }) {
  const hasView = item.is_scraped;
  const hasReport = "evaluation_report" in item && !!item.evaluation_report;
  if (!hasView && !hasReport) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {hasView && (
        <Link href="/applications" className={ACTION}>
          <KitIcon name="doc" className="h-3.5 w-3.5" />
          {item.has_tailored_resume ? "View Resume" : "View"}
        </Link>
      )}
      {"evaluation_report" in item && item.evaluation_report && (
        <button
          type="button"
          className={ACTION}
          onClick={() => {
            const w = window.open("", "_blank");
            if (w) {
              w.document.write(
                `<pre style="background:#1e1e2e;color:#cdd6f4;padding:2rem;font-family:monospace;white-space:pre-wrap;">${item.evaluation_report}</pre>`
              );
            }
          }}
        >
          View Report
          <KitIcon name="external" className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/** Same outline as the loaded page, so nothing jumps when the data arrives. */
function DashboardSkeleton() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10" role="status" aria-label="Loading">
      <Skeleton variant="line" className="w-20 !h-3" />
      <Skeleton variant="line" className="mt-3 w-48 !h-9" />
      <Skeleton variant="line" className="mt-3 w-64 max-w-full" />
      <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-[104px]" />
        ))}
      </div>
      <Skeleton className="mt-4 h-36" />
      <Skeleton className="mt-10 h-[54px] w-full sm:w-80" />
      <Skeleton className="mt-4 h-64" />
    </div>
  );
}
