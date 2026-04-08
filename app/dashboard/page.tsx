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

function scoreColor(
  score: string | null
): "green" | "yellow" | "peach" | "red" | "default" {
  if (!score) return "default";
  const num = parseFloat(score);
  if (isNaN(num)) return "default";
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
  if (s === "interview" || s === "responded") return "blue";
  if (s === "applied") return "mauve";
  if (s === "rejected" || s === "discarded") return "red";
  if (s === "evaluada" || s === "evaluated") return "yellow";
  return "default";
}

export default function DashboardPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);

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
          setLoading(false);
        })
        .catch(() => setLoading(false));
    }
  }, [session]);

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
        <Link href="/evaluate">
          <Button>New Evaluation</Button>
        </Link>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <Card>
          <div className="text-2xl font-bold">{applications.length}</div>
          <div className="text-sm text-ctp-subtext0">Total</div>
        </Card>
        <Card>
          <div className="text-2xl font-bold text-ctp-green">
            {
              applications.filter((a) => {
                const n = parseFloat(a.score || "0");
                return n >= 4.0;
              }).length
            }
          </div>
          <div className="text-sm text-ctp-subtext0">High Match</div>
        </Card>
        <Card>
          <div className="text-2xl font-bold text-ctp-blue">
            {
              applications.filter(
                (a) => a.status.toLowerCase() === "applied"
              ).length
            }
          </div>
          <div className="text-sm text-ctp-subtext0">Applied</div>
        </Card>
        <Card>
          <div className="text-2xl font-bold text-ctp-mauve">
            {
              applications.filter(
                (a) =>
                  a.status.toLowerCase() === "interview" ||
                  a.status.toLowerCase() === "offer"
              ).length
            }
          </div>
          <div className="text-sm text-ctp-subtext0">In Progress</div>
        </Card>
      </div>

      {/* Table */}
      {applications.length === 0 ? (
        <Card className="text-center py-12">
          <p className="text-ctp-subtext0 mb-4">No applications yet</p>
          <Link href="/evaluate">
            <Button>Evaluate your first job offer</Button>
          </Link>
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
            {applications.map((app, i) => (
              <TableRow key={app.id}>
                <TableCell className="text-ctp-overlay0">{i + 1}</TableCell>
                <TableCell className="text-ctp-subtext0 whitespace-nowrap">
                  {new Date(app.created_at).toLocaleDateString()}
                </TableCell>
                <TableCell className="font-medium">
                  {app.company || "—"}
                </TableCell>
                <TableCell>{app.role || "—"}</TableCell>
                <TableCell>
                  <Badge color={scoreColor(app.score)}>
                    {app.score || "—"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge color={statusColor(app.status)}>{app.status}</Badge>
                </TableCell>
                <TableCell>
                  {app.evaluation_report && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const w = window.open("", "_blank");
                        if (w) {
                          w.document.write(
                            `<pre style="background:#1e1e2e;color:#cdd6f4;padding:2rem;font-family:monospace;white-space:pre-wrap;">${app.evaluation_report}</pre>`
                          );
                        }
                      }}
                    >
                      View Report
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
