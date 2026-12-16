-- Repair scraped_jobs tables created before migrations/001_init.sql had its
-- current form. Those tables miss columns the app reads and hold the same job
-- more than once per user, which blocked the unique index in migration 003
-- (the app's ON CONFLICT (user_id, url) needs that index to save jobs).
--
-- Safe to run again. One transaction: if any step fails, nothing changes.
-- (010 is taken by the visa filters branch.)
BEGIN;

LOCK TABLE scraped_jobs IN SHARE ROW EXCLUSIVE MODE;

ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS location TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS salary TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS job_type TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS score TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS evaluation_report TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS tailored_resume TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS cover_letter TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'new';
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS applied_at TIMESTAMPTZ;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS schedule_id uuid;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS scraped_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- Every removed duplicate is kept here in full. "Delete my account" clears it too.
CREATE TABLE IF NOT EXISTS scraped_jobs_removed_duplicates (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  kept_job_id TEXT NOT NULL,
  job JSONB NOT NULL,
  removed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Keep the copy the user did the most with, then the newest.
WITH ranked AS (
  SELECT id, user_id,
         row_number() OVER w AS n,
         first_value(id) OVER w AS kept_id
    FROM scraped_jobs
   WHERE user_id IS NOT NULL AND url IS NOT NULL
  WINDOW w AS (
    PARTITION BY user_id, url
    ORDER BY (status = 'applied' OR applied_at IS NOT NULL) IS TRUE DESC,
             (tailored_resume IS NOT NULL) DESC,
             (evaluation_report IS NOT NULL OR score IS NOT NULL) DESC,
             (notes IS NOT NULL) DESC,
             (coalesce(status, 'new') <> 'new') DESC,
             scraped_at DESC NULLS LAST,
             id
  )
), saved AS (
  INSERT INTO scraped_jobs_removed_duplicates (user_id, job_id, kept_job_id, job)
  SELECT r.user_id, r.id::text, r.kept_id::text, to_jsonb(j)
    FROM ranked r JOIN scraped_jobs j ON j.id = r.id
   WHERE r.n > 1
  RETURNING job_id
)
DELETE FROM scraped_jobs j USING saved s WHERE j.id::text = s.job_id;

CREATE INDEX IF NOT EXISTS idx_scraped_jobs_status ON scraped_jobs(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_scraped_jobs_user_url ON scraped_jobs(user_id, url);

COMMIT;
