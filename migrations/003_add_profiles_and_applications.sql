-- Add profiles table (stores user's uploaded resume + preferences)
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL UNIQUE,
  resume_text TEXT,
  target_role TEXT,
  preferred_locations TEXT,
  experience_level TEXT DEFAULT 'entry',
  desired_salary TEXT,
  skills TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON profiles(user_id);

-- Add applications table (manual job evaluations)
CREATE TABLE IF NOT EXISTS applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  company TEXT,
  role TEXT,
  score TEXT,
  status TEXT DEFAULT 'evaluated',
  job_description TEXT,
  evaluation_report TEXT,
  cv_content TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_applications_user_id ON applications(user_id);

-- Add tailor_count to user_usage (tracks free tailored resumes)
ALTER TABLE user_usage ADD COLUMN IF NOT EXISTS tailor_count INTEGER DEFAULT 0;

-- Add interview_prep_count to user_usage
ALTER TABLE user_usage ADD COLUMN IF NOT EXISTS interview_prep_count INTEGER DEFAULT 0;

-- Add schedule_id to scraped_jobs (used by scheduled search runner)
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS schedule_id uuid;

-- Prevent duplicate jobs per user (same URL = same job)
CREATE UNIQUE INDEX IF NOT EXISTS idx_scraped_jobs_user_url ON scraped_jobs(user_id, url);

-- Add notes and applied_at to scraped_jobs
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS applied_at TIMESTAMPTZ;

-- Add profile preference columns if profiles already exists
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS target_role TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS preferred_locations TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS experience_level TEXT DEFAULT 'entry';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS desired_salary TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS skills TEXT;
