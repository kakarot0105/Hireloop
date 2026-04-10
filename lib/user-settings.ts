import { getPool } from "@/lib/db";
import { decryptKey } from "@/lib/ai";

// Helper to get user's API key
export async function getUserApiKey(
  userId: string,
  keyType: "ai" | "firecrawl" | "apify" | "anthropic"
): Promise<string | null> {
  const pool = getPool();
  const column =
    keyType === "ai"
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
    return decryptKey(rows[0][column]);
  } catch {
    return null;
  }
}

// Helper to get user's AI provider settings
export async function getUserAISettings(userId: string): Promise<{
  provider: string;
  model: string | null;
  apiKey: string | null;
}> {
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
      apiKey = decryptKey(rows[0].ai_api_key_encrypted);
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
