import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";

// GET /api/notifications - Get user's notifications
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT * FROM notifications 
     WHERE user_id = $1 
     ORDER BY created_at DESC 
     LIMIT 50`,
    [session.user.id]
  );

  const unread = rows.filter((n) => !n.is_read).length;

  return NextResponse.json({ notifications: rows, unread });
}

// POST /api/notifications/read - Mark all as read
export async function POST() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pool = getPool();
  await pool.query(
    `UPDATE notifications SET is_read = true 
     WHERE user_id = $1 AND is_read = false`,
    [session.user.id]
  );

  return NextResponse.json({ success: true });
}
