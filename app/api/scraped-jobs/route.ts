import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";

// GET /api/scraped-jobs - Get all scraped jobs for user
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT 
      sj.*,
      CASE WHEN sj.tailored_resume IS NOT NULL THEN true ELSE false END as has_tailored
     FROM scraped_jobs sj
     WHERE sj.user_id = $1
     ORDER BY sj.scraped_at DESC`,
    [session.user.id]
  );

  return NextResponse.json({ jobs: rows });
}
