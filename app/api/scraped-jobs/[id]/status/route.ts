import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";
import { UUID_RE, readJsonObject } from "@/lib/api-input";

// PATCH /api/scraped-jobs/[id]/status - Update job status and notes
export async function PATCH(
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
  const body = await readJsonObject(req);
  if (!body) {
    return NextResponse.json({ error: "Send a JSON object" }, { status: 400 });
  }
  const pool = getPool();

  const updates: string[] = [];
  const values: any[] = [];
  let paramIdx = 1;

  if (body.status !== undefined) {
    updates.push(`status = $${paramIdx++}`);
    values.push(body.status);
    // Also set applied_at if marking as applied
    if (body.status === "applied") {
      updates.push(`applied_at = COALESCE(applied_at, now())`);
    }
  }

  if (body.notes !== undefined) {
    updates.push(`notes = $${paramIdx++}`);
    values.push(body.notes);
  }

  if (updates.length === 0) {
    return NextResponse.json({ error: "No fields to update" }, { status: 400 });
  }

  updates.push("updated_at = now()");
  values.push(id, session.user.id);

  const result = await pool.query(
    `UPDATE scraped_jobs SET ${updates.join(", ")}
     WHERE id = $${paramIdx++} AND user_id = $${paramIdx}`,
    values
  );
  if (!result.rowCount) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
