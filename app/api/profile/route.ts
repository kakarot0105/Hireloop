import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";

export async function GET() {
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const result = await getPool().query(
    "SELECT resume_text, updated_at FROM profiles WHERE user_id = $1",
    [session.user.id]
  );

  return new Response(
    JSON.stringify({ resume_text: result.rows[0]?.resume_text || "" }),
    { headers: { "Content-Type": "application/json" } }
  );
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const { resume_text } = await request.json();

  await getPool().query(
    `INSERT INTO profiles (user_id, resume_text, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (user_id) DO UPDATE SET resume_text = $2, updated_at = NOW()`,
    [session.user.id, resume_text || ""]
  );

  return new Response(JSON.stringify({ ok: true }), {
    headers: { "Content-Type": "application/json" },
  });
}
