-- Autopilot: hands-off job agent.
-- Every statement is idempotent (IF NOT EXISTS) because the deploy script
-- re-runs all migrations on each deploy.

-- A user's own free AI keys, one row per provider. Keys are AES-256-CBC
-- encrypted with lib/ai.ts encryptKey and are never returned to the browser.
-- base_url and model are only used by the "custom" provider slot.
CREATE TABLE IF NOT EXISTS user_ai_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  key_encrypted TEXT NOT NULL,
  base_url TEXT,
  model TEXT,
  last_ok_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_ai_keys_user_provider
  ON user_ai_keys (user_id, provider);

-- Requests and tokens spent per source per UTC day. owner is a user id, or
-- '__shared__' for the shared starter pool (keyless endpoints, server key).
CREATE TABLE IF NOT EXISTS ai_usage_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner TEXT NOT NULL,
  provider TEXT NOT NULL,
  day DATE NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  tokens INTEGER NOT NULL DEFAULT 0,
  exhausted BOOLEAN NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_usage_daily_owner_provider_day
  ON ai_usage_daily (owner, provider, day);

-- Per-user Autopilot switches and guardrails. Autopilot stays off until the
-- user gives consent in onboarding (enabled = true AND consent_at IS NOT NULL).
CREATE TABLE IF NOT EXISTS autopilot_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL UNIQUE,
  enabled BOOLEAN NOT NULL DEFAULT false,
  consent_at TIMESTAMPTZ,
  daily_cap INTEGER NOT NULL DEFAULT 20,
  min_ats INTEGER NOT NULL DEFAULT 80,
  min_match INTEGER NOT NULL DEFAULT 60,
  blocklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  gemini_opt_in BOOLEAN NOT NULL DEFAULT false,
  last_digest_on DATE,
  onboarded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Company career boards to read jobs from. A NULL user_id marks the shared
-- starter list; a user's own boards carry their user id.
CREATE TABLE IF NOT EXISTS company_boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  ats TEXT NOT NULL CHECK (ats IN ('greenhouse', 'lever', 'ashby')),
  token TEXT NOT NULL,
  company TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_company_boards_ats_token_user
  ON company_boards (ats, token, (COALESCE(user_id, '')));

CREATE INDEX IF NOT EXISTS idx_company_boards_user_id ON company_boards (user_id);

-- One row per job Autopilot has considered for a user. Each AI step stores its
-- result here so a retry resumes from the last finished step instead of
-- paying for the same call twice. description and location are kept so a
-- queued row can be tailored later without fetching the board again.
CREATE TABLE IF NOT EXISTS auto_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  job_id TEXT,
  company TEXT NOT NULL,
  title TEXT NOT NULL,
  location TEXT,
  url TEXT NOT NULL,
  apply_url TEXT,
  ats TEXT,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'tailored', 'applied', 'needs_user', 'skipped', 'failed')),
  reason TEXT,
  match_score INTEGER,
  ats_score INTEGER,
  tries INTEGER NOT NULL DEFAULT 0,
  resume_md TEXT,
  cover_note TEXT,
  pdf_path TEXT,
  screenshot_path TEXT,
  tokens_used INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  applied_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_auto_applications_user_url
  ON auto_applications (user_id, url);

CREATE INDEX IF NOT EXISTS idx_auto_applications_user_status
  ON auto_applications (user_id, status);

CREATE INDEX IF NOT EXISTS idx_auto_applications_user_created
  ON auto_applications (user_id, created_at);

CREATE INDEX IF NOT EXISTS idx_auto_applications_user_company_applied
  ON auto_applications (user_id, company, applied_at);

-- Answers to open-ended application questions, keyed by a hash of the
-- normalised question so the same question is only sent to AI once per user.
CREATE TABLE IF NOT EXISTS form_answer_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  question_hash TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_form_answer_cache_user_hash
  ON form_answer_cache (user_id, question_hash);
