-- Daily shared-pool allowance tracking: records when an application was
-- tailored and whether it used the shared pool (so users with their own keys
-- do not count toward the site-wide daily shared cap). Safe to run twice.

ALTER TABLE auto_applications ADD COLUMN IF NOT EXISTS tailored_at TIMESTAMPTZ;
ALTER TABLE auto_applications ADD COLUMN IF NOT EXISTS tailored_shared BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_auto_applications_user_tailored_at
  ON auto_applications (user_id, tailored_at)
  WHERE tailored_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_auto_applications_shared_tailored_at
  ON auto_applications (tailored_at)
  WHERE tailored_shared = true AND tailored_at IS NOT NULL;
