import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";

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
  const body = await req.json();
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

  await pool.query(
    `UPDATE scraped_jobs SET ${updates.join(", ")}
     WHERE id = $${paramIdx++} AND user_id = $${paramIdx}`,
    values
  );

  return NextResponse.json({ success: true });
}
