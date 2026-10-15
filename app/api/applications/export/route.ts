import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";

function csvEscape(value: unknown): string {
  const s = value == null ? "" : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT title, company, location, salary, url, score, status, notes, applied_at, scraped_at
     FROM scraped_jobs
     WHERE user_id = $1
     ORDER BY scraped_at DESC`,
    [session.user.id]
  );

  const header = [
    "title",
    "company",
    "location",
    "salary",
    "url",
    "score",
    "status",
    "notes",
    "applied_at",
    "scraped_at",
  ];

  const lines = [
    header.join(","),
    ...rows.map((row) =>
      header.map((key) => csvEscape(row[key])).join(",")
    ),
  ];

  const csv = lines.join("\n");
  const date = new Date().toISOString().slice(0, 10);

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="hireloop-applications-${date}.csv"`,
    },
  });
}
