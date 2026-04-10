"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Application } from "@/types";
import {
  Button,
  Card,
  Badge,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui";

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

function scoreColor(
  score: string | null
): "green" | "yellow" | "peach" | "red" | "default" {
  if (!score) return "default";
  const num = parseFloat(score);
  if (isNaN(num)) {
    // Letter grade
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

  useEffect(() => {
    if (!isPending && !session) {
      router.push("/");
    }
  }, [isPending, session, router]);

  useEffect(() => {
    if (session) {
      fetch("/api/applications")
        .then((res) => res.json())
        .then((data) => {
          setApplications(data.applications || []);
          setScrapedJobs(data.scrapedJobs || []);
          setLoading(false);
        })
        .catch(() => setLoading(false));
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
    highMatch: allItems.filter((a) => {
      if (!a.score) return false;
      const s = a.score.toUpperCase();
      return s === "A" || s === "B" || parseFloat(a.score) >= 4.0;
    }).length,
    applied: allItems.filter(
      (a) => a.status?.toLowerCase() === "applied"
    ).length,
    inProgress: allItems.filter(
      (a) =>
        a.status?.toLowerCase() === "interview" ||
        a.status?.toLowerCase() === "offer" ||
        a.status?.toLowerCase() === "tailored"
    ).length,
  };

  if (isPending || (session && loading)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session) return null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-ctp-subtext0 mt-1">
            Track your job applications and evaluations
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/search">
            <Button variant="secondary">Search Jobs</Button>
          </Link>
          <Link href="/evaluate">
            <Button>New Evaluation</Button>
          </Link>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
        <Card>
          <div className="text-2xl font-bold">{stats.total}</div>
          <div className="text-sm text-ctp-subtext0">Total</div>
        </Card>
        <Card>
          <div className="text-2xl font-bold text-ctp-blue">{stats.scraped}</div>
          <div className="text-sm text-ctp-subtext0">From Search</div>
        </Card>
        <Card>
          <div className="text-2xl font-bold text-ctp-green">
            {stats.highMatch}
          </div>
          <div className="text-sm text-ctp-subtext0">High Match</div>
        </Card>
        <Card>
          <div className="text-2xl font-bold text-ctp-mauve">{stats.applied}</div>
          <div className="text-sm text-ctp-subtext0">Applied</div>
        </Card>
        <Card>
          <div className="text-2xl font-bold text-ctp-peach">
            {stats.inProgress}
          </div>
          <div className="text-sm text-ctp-subtext0">In Progress</div>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-ctp-surface1">
        {[
          { key: "all", label: "All Items", count: stats.total },
          { key: "scraped", label: "From Search", count: stats.scraped },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key as typeof activeTab)}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors -mb-px border-b-2 ${
              activeTab === t.key
                ? "border-ctp-mauve text-ctp-mauve"
                : "border-transparent text-ctp-subtext0 hover:text-ctp-text"
            }`}
          >
            {t.label}
            <span className="ml-1.5 text-xs bg-ctp-surface1 px-1.5 py-0.5 rounded-full">
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {/* Table */}
      {displayItems.length === 0 ? (
        <Card className="text-center py-12">
          <p className="text-ctp-subtext0 mb-4">
            {activeTab === "scraped"
              ? "No jobs from search yet. Run a search to find jobs!"
              : "No applications yet"}
          </p>
          <div className="flex gap-2 justify-center">
            <Link href="/search">
              <Button variant="secondary">Search Jobs</Button>
            </Link>
            <Link href="/evaluate">
              <Button>Evaluate a Job</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>#</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Company</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Score</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayItems.map((item, i) => (
              <TableRow key={item.id || i}>
                <TableCell className="text-ctp-overlay0">{i + 1}</TableCell>
                <TableCell className="text-ctp-subtext0 whitespace-nowrap">
                  {new Date(item.created_at).toLocaleDateString()}
                </TableCell>
                <TableCell className="font-medium">
                  {item.company || "—"}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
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
                  <div className="flex gap-2">
                    {item.is_scraped && item.has_tailored_resume && (
                      <Link href="/applications">
                        <Button variant="secondary" size="sm">
                          View Resume
                        </Button>
                      </Link>
                    )}
                    {"evaluation_report" in item && item.evaluation_report && (
                      <Button
                        variant="ghost"
                        size="sm"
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
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
