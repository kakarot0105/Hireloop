-- Fix missing firecrawl_api_key_encrypted column
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS firecrawl_api_key_encrypted TEXT;

-- Also ensure other columns exist
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS ai_provider TEXT DEFAULT 'groq';
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS ai_model TEXT;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS ai_api_key_encrypted TEXT;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS apify_api_key_encrypted TEXT;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS anthropic_api_key_encrypted TEXT;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN DEFAULT true;
