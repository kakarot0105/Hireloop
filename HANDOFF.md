# HANDOFF

STATUS: IN PROGRESS

## Goal
Visa-friendly job filters for Hireloop: sponsorship, H-1B sponsor history, cap-exempt employers and C2C. Repo: this git worktree of kakarot0105/Hireloop (Next.js 14 App Router, Tailwind, TypeScript strict with target es2017 so no regex lookbehind and no String.matchAll, Postgres). This branch starts from the finished tester-fix and design branch (pull request #8); the new work goes into its OWN draft pull request.

HARD RULES (never break any of these):
- Never push to, merge into or commit on `main`, never merge any pull request, never deploy.
- Never send anything to a real career site or submit a real job application; test only against the local fixture boards in dev mode.
- Never print, log, copy or commit an API key, a password or the contents of any .env file.
- No new npm packages. Do not download any data file unless this task file says the owner approved it (see step 3).
- Reading job listings only through official public job-board APIs (Greenhouse, Lever, Ashby, as today). Do not add unofficial or scraped sources.
- Never invent facts about an employer: anything shown as a fact (sponsors visas, H-1B count, cap-exempt) must come from the job text or a cited public data file; otherwise show "not stated".
- Keep the design system from the design pass (see "Design notes" in the handoff history and components/ui.tsx): shared components, fonts, Catppuccin tokens, AA contrast.
- Commit messages and the pull request must not name any AI model. End every commit message with a blank line and then: Co-Authored-By: Claude <noreply@anthropic.com>

STEPS
1. Job-text signals (lib/job-signals.ts, new, pure functions with unit tests): from a job's title and description text detect
   - sponsorship: "no" (e.g. will not / unable to sponsor, no visa sponsorship, must be authorized to work without sponsorship now or in the future, US citizens only, green card holders only, active security clearance required), "yes" (will sponsor, visa sponsorship available, H-1B sponsorship, open to H-1B transfer), or "unknown";
   - contract type: "c2c" (C2C, Corp-to-Corp, Corp 2 Corp), "w2_only" (W2 only, no C2C, no third parties), "contract" (contract, contract-to-hire), or "full_time";
   - cap-exempt employer type from the company name and text: university or college, university-affiliated hospital or medical center, nonprofit research institute, government research lab; return the matched reason; otherwise null. Name patterns only flag "likely cap-exempt" and the UI must say "likely".
   Cover each phrase family and tricky negatives ("we do not require sponsorship" in a benefits line, "sponsor" meaning event sponsors, "contract" in "contract negotiation") with tests.
2. Use them in Run Hireloop (lib/autopilot.ts selection and lib/autopilot-validate.ts settings): new settings with safe defaults:
   - skip jobs that say no sponsorship when the user's existing answer `sponsorship` is "yes" (on by default for those users);
   - contract roles: include all (default) / only C2C / exclude C2C / exclude all contract;
   - prefer likely cap-exempt employers (off by default): when on, they sort first.
   Count skipped jobs in the existing discovery stats with a reason ("says no sponsorship", "contract type") so the dashboard's "why nothing matched" note explains them. Add the settings to onboarding step 2 and to the Run Hireloop settings, worded plainly, validated on the server like the other settings. Store them where the other autopilot settings are stored; add a migration numbered after the existing ones if a column is needed.
3. H-1B sponsor history: ONLY IF the line "OWNER APPROVED USCIS DOWNLOAD: yes" appears at the end of this file. Then download the USCIS H-1B Employer Data Hub files for the latest two fiscal years from uscis.gov (official source only), into .relay/data/ (not committed), and build a compact derived file data/h1b-employers.json committed to the repo: normalized employer name -> {approvals (initial + continuing), fiscalYear}, with the source URL and fiscal years in a header field. Match employers by normalized company name (strip Inc, LLC, Corp, punctuation, case) with tests, and show "Sponsored N H-1Bs in FY20xx (USCIS)" only on an exact normalized match. If the line is absent, skip this step, and write in HANDOFF.md and the pull request that it waits for the owner's OK.
4. Show it: on the Run Hireloop dashboard rows and the application detail, small chips: "Sponsors visas" / "No sponsorship" / "Sponsorship not stated", "C2C" / "W2 only" / "Contract", "Likely cap-exempt (university)", and the H-1B count when available. Use the shared StatusChip styles; keep rows uncluttered (at most three chips, the rest in the detail view).
5. Checks; all must pass: node_modules/.bin/tsc --noEmit; npm test; DATABASE_URL=postgresql://hireloop@127.0.0.1:54329/hireloop_it_main API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' npm run test:integration (apply any new migration to hireloop_it_main and hireloop_e2e first with: colima ssh --profile default -- sudo chroot /srv/pgroot su postgres -c "psql -h 127.0.0.1 -p 54329 -U hireloop -d <db> -q" < migrations/<file>.sql); and the build:
   NEXT_PUBLIC_APP_URL=http://localhost:3000 BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET='ci-test-secret-min-32-characters-long!!' API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' DATABASE_URL=postgresql://hireloop:hireloop@localhost:5432/hireloop node node_modules/next/dist/bin/next build
6. Browser check: add two fixture jobs to the local fixture boards ONLY through a copy of /private/tmp/claude-501/s/657253280647/scratchpad/e2e/fixture-server.mjs saved in .relay/scripts/ and run on port 4412 (do not edit the original), one saying "we are unable to sponsor visas" and one saying "C2C welcome"; point the app at it by starting it with HL_REPO="$(pwd)" HL_PORT=3417 and FIXTURE_PORT=4412 if the preload supports it, otherwise test the selection logic with an integration test instead. Sign up an @example.test account that needs sponsorship, run, and screenshot the dashboard at 375 and 1280 px into .relay/screens/ (not committed). Save helper scripts only in .relay/scripts/.
7. Push this branch to origin and open ONE draft pull request with base set to the pull request #8 head branch (find it with gh pr view 8 --json headRefName), title "Visa-friendly job filters: sponsorship, H-1B history, cap-exempt, C2C". In the body: what each filter does, where each fact comes from, the limits (C2C roles are rare on company career boards; most cap-exempt employers post on Workday, which Hireloop does not read), what was verified, and whether step 3 ran. End the body with "🤖 Generated with [Claude Code](https://claude.com/claude-code)". Do not merge it.
8. Then set STATUS: DONE in HANDOFF.md.

## Done
- Step 1: Added pure job-text signal detectors (`detectSponsorship`, `detectContractType`, `detectCapExempt`, `detectJobSignals`) in `lib/job-signals.ts` and unit tests in `tests/job-signals.test.ts` (16 tests passing; `tsc --noEmit` and full `npm test` 308/308 passing).

## Next steps
1. Add visa-friendly filter settings and selection/sorting logic:
   - Update `lib/autopilot-validate.ts`, `lib/autopilot.ts`, `lib/autopilot-server.ts`, and add migration `migrations/010_visa_filters.sql` for storing: skip-no-sponsorship (default on when user's `sponsorship === 'yes'`), contract filter (`include_all` / `only_c2c` / `exclude_c2c` / `exclude_all_contract`, default `include_all`), and prefer likely cap-exempt employers (default off; sorts likely cap-exempt jobs first).
   - Count skipped jobs in discovery stats with reasons (`"says no sponsorship"`, `"contract type"`) so the dashboard "why nothing matched" note explains them. Add unit tests.
2. Add the new settings (plainly worded, server-validated) to onboarding step 2 (`app/onboarding/page.tsx`) and Run Hireloop settings UI (`components/autopilot-ui.tsx` / `app/autopilot/page.tsx`).
3. H-1B sponsor history: check `HANDOFF.md` for `OWNER APPROVED USCIS DOWNLOAD: yes`. Currently absent — if still absent, skip downloading USCIS data, leave a clear note in `HANDOFF.md` and the PR body that Step 3 waits for the owner's OK; if present, download the latest two FY files from `uscis.gov` into `.relay/data/`, build `data/h1b-employers.json`, and add exact normalized company-name matching + tests.
4. Show job signal chips on Run Hireloop dashboard rows (max 3 chips per row using shared `StatusChip` styles in `components/ui.tsx`) and full signal details in the application detail view (`"Sponsors visas"` / `"No sponsorship"` / `"Sponsorship not stated"`, `"C2C"` / `"W2 only"` / `"Contract"`, `"Likely cap-exempt (<reason>)"`, and H-1B count if Step 3 ran).
5. Run all required checks: `node_modules/.bin/tsc --noEmit`, `npm test`, apply any new migration to `hireloop_it_main` and `hireloop_e2e`, `npm run test:integration`, and `next build`.
6. Browser check: copy `/private/tmp/claude-501/s/657253280647/scratchpad/e2e/fixture-server.mjs` to `.relay/scripts/fixture-server.mjs`, add the two fixture jobs ("we are unable to sponsor visas" and "C2C welcome"), run on port 4412, start the app (`HL_REPO="$(pwd)" HL_PORT=3417 FIXTURE_PORT=4412` if preload supports it, else add an integration test for selection logic), sign up an `@example.test` account needing sponsorship, run, and screenshot the dashboard at 375px and 1280px into `.relay/screens/`.
7. Push this branch to `origin`, open ONE draft PR targeting PR #8's head branch (`gh pr view 8 --json headRefName`), and set `STATUS: DONE` in `HANDOFF.md`.

## Decisions
- `lib/job-signals.ts` exports pure functions (`detectSponsorship`, `detectContractType`, `detectCapExempt`, `detectJobSignals`) with zero project runtime imports and erasable TypeScript only so `node --experimental-strip-types` loads it directly like `lib/job-sources.ts` and `lib/form-fill.ts`.
- `CapExemptReason` returns `'university' | 'university hospital' | 'nonprofit research' | 'government lab'` (or `null`) so the UI can render `"Likely cap-exempt (<reason>)"` directly (matching `"Likely cap-exempt (university)"` in Step 4).
- In `detectSponsorship`, `"no"` patterns are evaluated before `"yes"` patterns so explicit denials (`"not eligible for visa sponsorship"`, `"unable to sponsor"`) and citizenship/clearance requirements always win over positive substrings.
- In `detectContractType`, non-employment `"contract"` phrases (`"contract negotiation"`, `"smart contract"`, `"Contract Manager"`, `"vendor contracts"`, etc.) are stripped on a working copy before matching contract role signals, and `w2_only` patterns (`"W2 only, no C2C"`, `"no third parties"`) are checked before `c2c`.
- In `detectCapExempt`, `university hospital` is checked before generic `university` so `"Duke University Hospital"` and `"University of Washington Medical Center"` resolve to `'university hospital'`. Degree-requirement mentions of `"university or college"` in descriptions are ignored unless phrased as employer identity.

## Ruled out
- Regex lookbehind (`(?<=...)` / `(?<!...)`), `String.prototype.matchAll`, `/s` flag, and named capture groups: ruled out because `tsconfig.json` has `"target": "es2017"`.
- Matching bare `sponsor` / `sponsors` / `sponsorship` for `"yes"`, or bare `do not .* sponsorship` for `"no"`: ruled out because they false-positive on `"we do not require sponsorship"` and event/executive sponsor roles.
- Matching bare `Institute` in company names for `'nonprofit research'`: ruled out because for-profit companies like `"SAS Institute"` would false-positive; require `"Research Institute"` / `"Research Foundation"` or explicit nonprofit research phrasing.

## How to run tests
- Typecheck: `node_modules/.bin/tsc --noEmit` (requires `BypassSandbox: true` in this worktree because `node_modules` is a symlink to `../Hireloop/node_modules`)
- Pure `job-signals` tests (runs inside sandbox): `node --experimental-strip-types --test tests/job-signals.test.ts`
- All unit tests: `npm test` (requires `BypassSandbox: true` due to symlinked `node_modules`)

## Notes for the next agent
- `OWNER APPROVED USCIS DOWNLOAD: yes` is NOT at the end of `HANDOFF.md`, so Step 3 should be skipped unless the owner adds that line before Step 3 runs.
- `node_modules` in this worktree is a symlink pointing to `/Users/bulmanik/Documents/GitHub/Hireloop/node_modules`. Commands reading `node_modules` (like `tsc` or `npm test` across all test files) hit sandbox permission errors unless run with `BypassSandbox: true`.
- Keep all pure `lib/` modules loadable by `node --experimental-strip-types` (no `@/` path aliases, only `import type` for project types, erasable TS only, ES2017 regexes only).
- Step 2 touchpoints already located: `lib/autopilot.ts` (settings & discovery/selection), `lib/autopilot-validate.ts`, `lib/autopilot-server.ts`, `migrations/` (latest is `009_shared_daily_limits.sql`), `app/onboarding/page.tsx`, `app/autopilot/page.tsx`, `components/autopilot-ui.tsx`.

## Relay log
- 2026-12-15T07:20:04.770Z: agy -> claude (usage 99% reached the 95% threshold).
