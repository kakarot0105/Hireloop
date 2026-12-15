-- Autopilot run loop (Phase 4). Idempotent: the deploy script re-runs every
-- migration on each deploy.

-- Match preferences used when discovering jobs.
ALTER TABLE autopilot_settings ADD COLUMN IF NOT EXISTS remote_ok BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE autopilot_settings ADD COLUMN IF NOT EXISTS exclude_seniority JSONB NOT NULL DEFAULT '[]'::jsonb;

-- attempted_at: when the submit step ran (live or dry). dry_run: that run
-- filled the form without submitting. Dry runs count against the daily cap.
ALTER TABLE auto_applications ADD COLUMN IF NOT EXISTS attempted_at TIMESTAMPTZ;
ALTER TABLE auto_applications ADD COLUMN IF NOT EXISTS dry_run BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_auto_applications_user_attempted
  ON auto_applications (user_id, attempted_at);
