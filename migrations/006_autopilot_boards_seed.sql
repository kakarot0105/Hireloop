-- Autopilot: shared starter list of company job boards (user_id NULL).
-- Safe to run repeatedly: the unique index on (ats, token, COALESCE(user_id, ''))
-- from 005_autopilot.sql makes a second run insert nothing.
--
-- Every token below returned HTTP 200 with at least one job from its public
-- board API on 2026-12-14 (Greenhouse boards-api, Lever postings API, Ashby
-- posting API). Boards close or move; the app treats a failing board as an
-- error entry and keeps going.
INSERT INTO company_boards (user_id, ats, token, company) VALUES
  (NULL, 'greenhouse', 'airbnb', 'Airbnb'),
  (NULL, 'greenhouse', 'stripe', 'Stripe'),
  (NULL, 'greenhouse', 'figma', 'Figma'),
  (NULL, 'greenhouse', 'discord', 'Discord'),
  (NULL, 'greenhouse', 'cloudflare', 'Cloudflare'),
  (NULL, 'greenhouse', 'gitlab', 'GitLab'),
  (NULL, 'greenhouse', 'robinhood', 'Robinhood'),
  (NULL, 'greenhouse', 'duolingo', 'Duolingo'),
  (NULL, 'greenhouse', 'pinterest', 'Pinterest'),
  (NULL, 'greenhouse', 'reddit', 'Reddit'),
  (NULL, 'greenhouse', 'databricks', 'Databricks'),
  (NULL, 'greenhouse', 'lyft', 'Lyft'),
  (NULL, 'greenhouse', 'instacart', 'Instacart'),
  (NULL, 'greenhouse', 'peloton', 'Peloton'),
  (NULL, 'greenhouse', 'sweetgreen', 'Sweetgreen'),
  (NULL, 'greenhouse', 'everlane', 'Everlane'),
  (NULL, 'greenhouse', 'glossier', 'Glossier'),
  (NULL, 'lever', 'palantir', 'Palantir'),
  (NULL, 'lever', 'zoox', 'Zoox'),
  (NULL, 'lever', 'veeva', 'Veeva Systems'),
  (NULL, 'lever', 'matchgroup', 'Match Group'),
  (NULL, 'lever', 'toptal', 'Toptal'),
  (NULL, 'lever', 'jumpcloud', 'JumpCloud'),
  (NULL, 'ashby', 'openai', 'OpenAI'),
  (NULL, 'ashby', 'notion', 'Notion'),
  (NULL, 'ashby', 'ramp', 'Ramp'),
  (NULL, 'ashby', 'linear', 'Linear'),
  (NULL, 'ashby', 'supabase', 'Supabase'),
  (NULL, 'ashby', 'posthog', 'PostHog'),
  (NULL, 'ashby', 'zapier', 'Zapier'),
  (NULL, 'ashby', 'replit', 'Replit')
ON CONFLICT DO NOTHING;
