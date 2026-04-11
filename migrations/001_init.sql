-- User settings for API keys
CREATE TABLE IF NOT EXISTS user_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL UNIQUE,
  
  -- AI Provider settings
  ai_provider TEXT DEFAULT 'groq',
  ai_model TEXT,
  ai_api_key_encrypted TEXT, -- AES-256 encrypted
  
  -- Job Scraping (choose one: Firecrawl OR Apify)
  firecrawl_api_key_encrypted TEXT,
  apify_api_key_encrypted TEXT,
  
  -- Anthropic for evaluations
  anthropic_api_key_encrypted TEXT,
  
  -- Notifications
  email_notifications BOOLEAN DEFAULT true,
  
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_settings_user_id ON user_settings(user_id);

-- User usage tracking (for freemium model)
CREATE TABLE IF NOT EXISTS user_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL UNIQUE,
  search_count INTEGER DEFAULT 0,
  cv_generate_count INTEGER DEFAULT 0,
  evaluate_count INTEGER DEFAULT 0,
  free_tier_used BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_usage_user_id ON user_usage(user_id);

-- Scraped jobs table (for job search)
CREATE TABLE IF NOT EXISTS scraped_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  company TEXT,
  location TEXT,
  salary TEXT,
  job_type TEXT,
  url TEXT NOT NULL,
  description TEXT,
  
  -- Evaluation & tailoring
  score TEXT, -- A-F grade
  evaluation_report TEXT,
  tailored_resume TEXT,
  cover_letter TEXT,
  
  -- Status
  status TEXT DEFAULT 'new', -- new, evaluated, tailored, applied, discarded
  
  scraped_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scraped_jobs_user_id ON scraped_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_scraped_jobs_status ON scraped_jobs(status);

-- Scheduled searches
CREATE TABLE IF NOT EXISTS scheduled_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  salary_min INTEGER,
  job_type TEXT,
  location TEXT,
  frequency TEXT NOT NULL, -- daily, weekly, bi-weekly
  run_hour INTEGER NOT NULL DEFAULT 8,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_searches_user_id ON scheduled_searches(user_id);
CREATE INDEX IF NOT EXISTS idx_scheduled_searches_next_run ON scheduled_searches(next_run_at) WHERE is_active = true;

-- Legacy table name (for compatibility)
CREATE TABLE IF NOT EXISTS job_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  salary_min INTEGER,
  job_type TEXT,
  location TEXT,
  frequency TEXT NOT NULL,
  run_hour INTEGER NOT NULL DEFAULT 8,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(user_id, is_read) WHERE is_read = false;
