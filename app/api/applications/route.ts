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

  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT * FROM applications WHERE user_id = $1 ORDER BY created_at DESC`,
    [session.user.id]
  );

  return new Response(JSON.stringify({ applications: rows }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const body = await request.json();
  const pool = getPool();

  // Upsert the user row so the foreign key is always satisfied
  await pool.query(
    `INSERT INTO users (id, email, name) VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name`,
    [session.user.id, session.user.email ?? null, session.user.name ?? null]
  );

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
      body.status ?? "Evaluada",
      body.job_description ?? null,
      body.evaluation_report ?? null,
      body.cv_content ?? null,
    ]
  );

  return new Response(JSON.stringify({ application: rows[0] }), {
    status: 201,
    headers: { "Content-Type": "application/json" },
  });
}
