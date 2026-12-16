import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";
import { UUID_RE } from "@/lib/api-input";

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
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  const pool = getPool();

  const result = await pool.query(
    `UPDATE scraped_jobs SET status = 'applied', applied_at = now(), updated_at = now()
     WHERE id = $1 AND user_id = $2`,
    [id, session.user.id]
  );
  if (!result.rowCount) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
