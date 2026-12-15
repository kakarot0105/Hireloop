import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { readJsonObject } from "@/lib/api-input";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pool = getPool();
  
  // Get both applications and scraped jobs
  const [appsResult, jobsResult] = await Promise.all([
    pool.query(
      `SELECT * FROM applications WHERE user_id = $1 ORDER BY created_at DESC`,
      [session.user.id]
    ),
    pool.query(
      `SELECT 
        id, title as role, company, location, salary, url, score, status,
        created_at, updated_at, true as is_scraped,
        CASE WHEN tailored_resume IS NOT NULL THEN true ELSE false END as has_tailored_resume
       FROM scraped_jobs 
       WHERE user_id = $1 
       ORDER BY created_at DESC`,
      [session.user.id]
    ),
  ]);

  return NextResponse.json({ 
    applications: appsResult.rows,
    scrapedJobs: jobsResult.rows,
  });
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Send a JSON object" }, { status: 400 });
  }
  const pool = getPool();

  const { rows } = await pool.query(
    `INSERT INTO applications
       (user_id, company, role, score, status, job_description, evaluation_report, cv_content)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING *`,
    [
      session.user.id,
      body.company ?? null,
      body.role ?? null,
      body.score ?? null,
      body.status ?? "evaluated",
      body.job_description ?? null,
      body.evaluation_report ?? null,
      body.cv_content ?? null,
    ]
  );

  return NextResponse.json({ application: rows[0] }, { status: 201 });
}
