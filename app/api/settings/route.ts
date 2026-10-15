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

  const columns: string[] = [];
  const values: unknown[] = [];

  if (aiProvider !== undefined) {
    columns.push("ai_provider");
    values.push(aiProvider);
  }
  if (aiModel !== undefined) {
    columns.push("ai_model");
    values.push(aiModel);
  }
  if (aiApiKey) {
    columns.push("ai_api_key_encrypted");
    values.push(encrypt(aiApiKey));
  }
  if (firecrawlApiKey) {
    columns.push("firecrawl_api_key_encrypted");
    values.push(encrypt(firecrawlApiKey));
  }
  if (apifyApiKey) {
    columns.push("apify_api_key_encrypted");
    values.push(encrypt(apifyApiKey));
  }
  if (anthropicApiKey) {
    columns.push("anthropic_api_key_encrypted");
    values.push(encrypt(anthropicApiKey));
  }
  if (emailNotifications !== undefined) {
    columns.push("email_notifications");
    values.push(Boolean(emailNotifications));
  }

  if (columns.length === 0) {
    return NextResponse.json({ success: true });
  }

  // $1 = user_id; values start at $2. Use EXCLUDED.* so upsert param indexes stay correct.
  const insertPlaceholders = values.map((_, i) => `$${i + 2}`).join(", ");
  const updateSet = [
    ...columns.map((col) => `${col} = EXCLUDED.${col}`),
    "updated_at = now()",
  ].join(", ");

  try {
    await pool.query(
      `INSERT INTO user_settings (user_id, ${columns.join(", ")})
       VALUES ($1, ${insertPlaceholders})
       ON CONFLICT (user_id)
       DO UPDATE SET ${updateSet}`,
      [session.user.id, ...values]
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save settings";
    console.error("Settings save error:", err);
    return NextResponse.json({ error: "Failed to save settings", details: message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
