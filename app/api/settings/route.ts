import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";
import { encryptKey } from "@/lib/ai";

const encrypt = encryptKey;

// Get user settings
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT ai_provider, ai_model, email_notifications, 
            CASE WHEN ai_api_key_encrypted IS NOT NULL THEN true ELSE false END as has_ai_key,
            CASE WHEN firecrawl_api_key_encrypted IS NOT NULL THEN true ELSE false END as has_firecrawl_key,
            CASE WHEN apify_api_key_encrypted IS NOT NULL THEN true ELSE false END as has_apify_key,
            CASE WHEN anthropic_api_key_encrypted IS NOT NULL THEN true ELSE false END as has_anthropic_key
     FROM user_settings WHERE user_id = $1`,
    [session.user.id]
  );

  if (rows.length === 0) {
    return NextResponse.json({ settings: null });
  }

  return NextResponse.json({ settings: rows[0] });
}

// Save user settings
export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  // Accept canonical names and legacy aliases from older clients
  const aiProvider = body.aiProvider ?? body.provider;
  const aiModel = body.aiModel ?? body.model;
  const aiApiKey = body.aiApiKey ?? body.apiKey;
  const firecrawlApiKey = body.firecrawlApiKey;
  const apifyApiKey = body.apifyApiKey;
  const anthropicApiKey = body.anthropicApiKey;
  const emailNotifications = body.emailNotifications;

  const pool = getPool();

  // Build dynamic query
  const updates: string[] = [];
  const values: any[] = [];
  let paramIndex = 1;

  if (aiProvider !== undefined) {
    updates.push(`ai_provider = $${paramIndex++}`);
    values.push(aiProvider);
  }
  if (aiModel !== undefined) {
    updates.push(`ai_model = $${paramIndex++}`);
    values.push(aiModel);
  }
  if (aiApiKey) {
    updates.push(`ai_api_key_encrypted = $${paramIndex++}`);
    values.push(encrypt(aiApiKey));
  }
  if (firecrawlApiKey) {
    updates.push(`firecrawl_api_key_encrypted = $${paramIndex++}`);
    values.push(encrypt(firecrawlApiKey));
  }
  if (apifyApiKey) {
    updates.push(`apify_api_key_encrypted = $${paramIndex++}`);
    values.push(encrypt(apifyApiKey));
  }
  if (anthropicApiKey) {
    updates.push(`anthropic_api_key_encrypted = $${paramIndex++}`);
    values.push(encrypt(anthropicApiKey));
  }
  if (emailNotifications !== undefined) {
    updates.push(`email_notifications = $${paramIndex++}`);
    values.push(emailNotifications);
  }

  if (updates.length === 0) {
    return NextResponse.json({ success: true });
  }

  // Columns list for INSERT (before adding updated_at)
  const columns = updates.map((u) => u.split("=")[0].trim());
  const insertPlaceholders = values.map((_, i) => `$${i + 2}`).join(", ");

  updates.push(`updated_at = now()`);

  await pool.query(
    `INSERT INTO user_settings (user_id, ${columns.join(", ")})
     VALUES ($1, ${insertPlaceholders})
     ON CONFLICT (user_id)
     DO UPDATE SET ${updates.join(", ")}`,
    [session.user.id, ...values]
  );

  return NextResponse.json({ success: true });
}
