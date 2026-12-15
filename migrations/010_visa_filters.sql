-- Visa-friendly job filters for Run Hireloop. Safe to run twice.
--   skip_no_sponsorship: leave out listings that say they do not sponsor
--     visas. Only applies to users whose saved answer "sponsorship" is "yes".
--   contract_filter: include_all | only_c2c | exclude_c2c | exclude_all_contract
--     (checked by the settings API).
--   prefer_cap_exempt: queue likely H-1B cap-exempt employers first.

ALTER TABLE autopilot_settings ADD COLUMN IF NOT EXISTS skip_no_sponsorship BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE autopilot_settings ADD COLUMN IF NOT EXISTS contract_filter TEXT NOT NULL DEFAULT 'include_all';
ALTER TABLE autopilot_settings ADD COLUMN IF NOT EXISTS prefer_cap_exempt BOOLEAN NOT NULL DEFAULT false;
