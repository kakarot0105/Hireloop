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

// POST /api/scraped-jobs/[id]/applied - Mark job as applied
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const pool = getPool();

  await pool.query(
    `UPDATE scraped_jobs SET status = 'applied', updated_at = now()
     WHERE id = $1 AND user_id = $2`,
    [id, session.user.id]
  );

  return NextResponse.json({ success: true });
}
