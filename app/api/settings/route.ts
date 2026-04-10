import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";
import { encryptKey, decryptKey } from "@/lib/ai";

const encrypt = encryptKey;
const decrypt = decryptKey;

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
  const {
    aiProvider,
    aiModel,
    aiApiKey,
    firecrawlApiKey,
    apifyApiKey,
    anthropicApiKey,
    emailNotifications,
  } = body;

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

// Helper to get user's API key
export async function getUserApiKey(userId: string, keyType: "ai" | "firecrawl" | "apify" | "anthropic"): Promise<string | null> {
  const pool = getPool();
  const column = keyType === "ai" 
    ? "ai_api_key_encrypted" 
    : keyType === "firecrawl" 
    ? "firecrawl_api_key_encrypted" 
    : keyType === "apify"
    ? "apify_api_key_encrypted"
    : "anthropic_api_key_encrypted";
  
  const { rows } = await pool.query(
    `SELECT ${column} FROM user_settings WHERE user_id = $1`,
    [userId]
  );

  if (rows.length === 0 || !rows[0][column]) {
    return null;
  }

  try {
    return decrypt(rows[0][column]);
  } catch {
    return null;
  }
}

// Helper to get user's AI provider settings
export async function getUserAISettings(userId: string): Promise<{ provider: string; model: string | null; apiKey: string | null }> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT ai_provider, ai_model, ai_api_key_encrypted FROM user_settings WHERE user_id = $1`,
    [userId]
  );

  if (rows.length === 0) {
    return { provider: "groq", model: null, apiKey: null };
  }

  let apiKey = null;
  if (rows[0].ai_api_key_encrypted) {
    try {
      apiKey = decrypt(rows[0].ai_api_key_encrypted);
    } catch {
      apiKey = null;
    }
  }

  return {
    provider: rows[0].ai_provider || "groq",
    model: rows[0].ai_model,
    apiKey,
  };
}
