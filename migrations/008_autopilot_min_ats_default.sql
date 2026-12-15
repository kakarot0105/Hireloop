-- New users start with a minimum ATS score of 60 instead of 80: in testing,
-- 80 skipped good fits (a strong nurse resume scored 77 at best). Saved
-- settings are left alone. Safe to run more than once.
ALTER TABLE autopilot_settings ALTER COLUMN min_ats SET DEFAULT 60;
