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
- Step 2a (settings, storage, selection; UI still to do): three visa-filter settings wired end to end except the forms.
  - `migrations/010_visa_filters.sql` (new): `autopilot_settings.skip_no_sponsorship BOOLEAN DEFAULT true`, `contract_filter TEXT DEFAULT 'include_all'`, `prefer_cap_exempt BOOLEAN DEFAULT false`. Already applied to `hireloop_it_main` and `hireloop_e2e`.
  - `lib/autopilot-validate.ts`: `CONTRACT_FILTERS`, `ContractFilter`, `asContractFilter`; `SettingsInput` + `parseSettingsInput` accept `skipNoSponsorship` (boolean), `contractFilter` (enum, 400 on anything else), `preferCapExempt` (boolean).
  - `lib/autopilot.ts`: `Settings` has the three fields; `Deps.jobSignals` (required); `SelectInput.visa` (optional); new exports `visaFiltersFor`, `visaSkip`, `VisaFilters`, `SignalsFn`, `NO_SPONSORSHIP_REASON`, `CONTRACT_TYPE_REASONS`; `DiscoveryStats` has `noSponsorship` and `contractType`; `selectNewJobs` filters, counts and sorts cap-exempt first; the processing loop re-checks queued/tailored rows.
  - `lib/autopilot-server.ts`: `pgStore.getSettings` reads the columns; `buildDeps` passes `jobSignals: detectJobSignals`.
  - `lib/autopilot-api.ts`: `SettingsView` returns `skipNoSponsorship`, `contractFilter`, `preferCapExempt` (so GET /api/autopilot/settings already returns them).
  - `app/api/autopilot/settings/route.ts`: PUT stores the three columns.
  - `app/autopilot/page.tsx`: `Checked` type and `discoveryNote` add "N say no sponsorship" and "N left out by your contract type setting".
  - Tests: `tests/autopilot.test.ts` (+6 tests), `tests/autopilot-validate.test.ts` (+1), `tests/integration/autopilot-server.itest.ts` (defaults asserted). Results: `tsc --noEmit` clean, `npm test` 315/315, `npm run test:integration` 15/15.
- Step 2b (forms): the three visa settings are now editable. Only `app/onboarding/page.tsx` changed: imports `CONTRACT_FILTERS`, `asContractFilter`, `ContractFilter`; new `CONTRACT_FILTER_LABELS`; state `skipNoSponsorship` / `contractFilter` / `preferCapExempt` loaded from GET `/api/autopilot/settings` and sent in the PUT body in `finish()`; a new "Visa and contract filters" fieldset at the bottom of step 2 (two `Switch` rows and one `Select`). Results: `tsc --noEmit` clean, `npm test` 315/315. Not yet looked at in a browser (that is the browser-check step). Step 2 of the goal is now complete.

## Next steps
1. H-1B sponsor history: check `HANDOFF.md` for `OWNER APPROVED USCIS DOWNLOAD: yes`. Currently absent — if still absent, skip downloading USCIS data, leave a clear note in `HANDOFF.md` and the PR body that Step 3 waits for the owner's OK; if present, download the latest two FY files from `uscis.gov` into `.relay/data/`, build `data/h1b-employers.json`, and add exact normalized company-name matching + tests.
2. Show job signal chips on Run Hireloop dashboard rows (max 3 chips per row using shared `StatusChip` styles in `components/ui.tsx`) and full signal details in the application detail view (`"Sponsors visas"` / `"No sponsorship"` / `"Sponsorship not stated"`, `"C2C"` / `"W2 only"` / `"Contract"`, `"Likely cap-exempt (<reason>)"`, and H-1B count if Step 3 ran).
3. Run all required checks: `node_modules/.bin/tsc --noEmit`, `npm test`, apply any new migration to `hireloop_it_main` and `hireloop_e2e` (010 is already applied to both), `npm run test:integration`, and `next build`.
4. Browser check: also look at the new "Visa and contract filters" block in onboarding step 2 at 375 and 1280 px (not yet seen in a browser). Copy `/private/tmp/claude-501/s/657253280647/scratchpad/e2e/fixture-server.mjs` to `.relay/scripts/fixture-server.mjs`, add the two fixture jobs ("we are unable to sponsor visas" and "C2C welcome"), run on port 4412, start the app (`HL_REPO="$(pwd)" HL_PORT=3417 FIXTURE_PORT=4412` if preload supports it, else add an integration test for selection logic), sign up an `@example.test` account needing sponsorship, run, and screenshot the dashboard at 375px and 1280px into `.relay/screens/`.
5. Push this branch to `origin`, open ONE draft PR targeting PR #8's head branch (`gh pr view 8 --json headRefName`), and set `STATUS: DONE` in `HANDOFF.md`.

## Decisions
- `lib/job-signals.ts` exports pure functions (`detectSponsorship`, `detectContractType`, `detectCapExempt`, `detectJobSignals`) with zero project runtime imports and erasable TypeScript only so `node --experimental-strip-types` loads it directly like `lib/job-sources.ts` and `lib/form-fill.ts`.
- `CapExemptReason` returns `'university' | 'university hospital' | 'nonprofit research' | 'government lab'` (or `null`) so the UI can render `"Likely cap-exempt (<reason>)"` directly (matching `"Likely cap-exempt (university)"` in Step 4).
- In `detectSponsorship`, `"no"` patterns are evaluated before `"yes"` patterns so explicit denials (`"not eligible for visa sponsorship"`, `"unable to sponsor"`) and citizenship/clearance requirements always win over positive substrings.
- In `detectContractType`, non-employment `"contract"` phrases (`"contract negotiation"`, `"smart contract"`, `"Contract Manager"`, `"vendor contracts"`, etc.) are stripped on a working copy before matching contract role signals, and `w2_only` patterns (`"W2 only, no C2C"`, `"no third parties"`) are checked before `c2c`.
- In `detectCapExempt`, `university hospital` is checked before generic `university` so `"Duke University Hospital"` and `"University of Washington Medical Center"` resolve to `'university hospital'`. Degree-requirement mentions of `"university or college"` in descriptions are ignored unless phrased as employer identity.
- Visa filters are injected, not imported: `lib/autopilot.ts` may only `import type` from project files, so the detector comes in as `Deps.jobSignals` (wired to `detectJobSignals` in `buildDeps`) and `SelectInput.visa.signals`. `SelectInput.visa` is optional so callers that pass none behave exactly as before.
- `skip_no_sponsorship` is stored as its own column defaulting to `true`, and only takes effect when `answers.sponsorship === 'yes'` (`visaFiltersFor`). That gives "on by default for users who need sponsorship" with no backfill, and it follows the answer if the user changes it later.
- Only an explicit "no" is skipped. Sponsorship "unknown" (not stated) is always kept, so nothing is dropped on a guess.
- Contract filter meanings (`visaSkip`): `only_c2c` keeps only listings detected as `c2c`; `exclude_c2c` drops `c2c`; `exclude_all_contract` drops `c2c` and `contract`. `w2_only` is NOT dropped by `exclude_all_contract`, because the `w2_only` detector also fires on "no third parties / no agencies" lines that ordinary full-time postings carry.
- The visa filters run after the role/location match in `selectNewJobs`, so `noSponsorship` / `contractType` count only jobs that otherwise fit (a non-matching job is counted once, as `notMatching`), and the regexes run on far fewer listings.
- The filters are also re-checked in the processing loop (like blocklist and cooldown), so rows queued before the user changed a setting are marked skipped with a plain reason (`NO_SPONSORSHIP_REASON`, `CONTRACT_TYPE_REASONS[...]`) instead of being tailored and filled.
- "Prefer likely cap-exempt" sorts those employers first when filling free queue slots (`selectNewJobs` ranking, ahead of match score). It does not drop anything.
- No CHECK constraint on `contract_filter`: migrations are re-run on every deploy and must be idempotent, and `ADD CONSTRAINT` has no `IF NOT EXISTS`. The settings API validates on write and both readers fall back to `include_all` via `asContractFilter`.
- The dashboard note wording was added in this step (it is the stats' only reader): "N say no sponsorship", "N left out by your contract type setting".
- Run Hireloop has no settings form of its own: the "Settings" button on `app/autopilot/page.tsx` (line ~721) links to `/onboarding?step=2`, and the page's only settings write is the on/off switch. So the onboarding step 2 form IS the Run Hireloop settings form, and adding the fields there covers both places the goal names. No second form was built.
- The "skip no-sponsorship jobs" switch is always shown and enabled in step 2, not hidden when the sponsorship answer is not "yes". The sponsorship answer is asked in step 3, after this step, so on first setup it is still empty; hiding the switch would hide it from exactly the new users it is for. Its helper text says when it applies and changes with the answer ("Used because you answered Yes..." / "Used only when you answer Yes ... in the next step"). The server already ignores the setting unless the answer is "yes" (`visaFiltersFor`).
- The two booleans use the `Switch` row pattern of "Remote jobs are fine" in the same step (bordered row, title, helper text), and the contract setting uses the shared `Select` with a `Label`, so the block matches the rest of step 2.
- Contract option labels live in `CONTRACT_FILTER_LABELS` in the onboarding page, typed `Record<ContractFilter, string>`, so adding a value to `CONTRACT_FILTERS` fails the typecheck until it gets a label.
- The cap-exempt helper text says Hireloop guesses from the employer name and listing and that the user should check it, to keep to the "only likely, never a fact" rule.
- The three settings are saved with everything else by `finish()` on step 4 (the form's single save), not on change; that is how every other step 2 field works.

## Ruled out
- Regex lookbehind (`(?<=...)` / `(?<!...)`), `String.prototype.matchAll`, `/s` flag, and named capture groups: ruled out because `tsconfig.json` has `"target": "es2017"`.
- Matching bare `sponsor` / `sponsors` / `sponsorship` for `"yes"`, or bare `do not .* sponsorship` for `"no"`: ruled out because they false-positive on `"we do not require sponsorship"` and event/executive sponsor roles.
- Matching bare `Institute` in company names for `'nonprofit research'`: ruled out because for-profit companies like `"SAS Institute"` would false-positive; require `"Research Institute"` / `"Research Foundation"` or explicit nonprofit research phrasing.
- Importing `detectJobSignals` at runtime inside `lib/autopilot.ts`: ruled out, the file's header rule is `import type` only from project files (plain-Node loading in tests); injected through `Deps` instead.
- A `CHECK (contract_filter IN (...))` constraint or a Postgres enum in migration 010: ruled out, not idempotent without a `DO` block and the other settings columns have none; validated in `parseSettingsInput`.
- Storing the three settings inside the `answers` JSON: ruled out, `sanitizeAnswers` is for form answers and a change to `answers` re-queues "Needs your answer" rows in the settings route.
- Treating `w2_only` as a contract role for `exclude_all_contract`: ruled out (see Decisions), it would drop full-time jobs that only say "no agencies".
- Re-ordering `store.listWork` so cap-exempt rows are also processed first: not done. It would need the signal stored on the row or a `Store` interface change; the preference currently only decides which jobs get the free queue slots. Worth revisiting only if the chips step ends up storing signals on rows.
- A separate settings panel on the Run Hireloop dashboard for the three filters: ruled out, the dashboard deliberately sends all settings edits to onboarding (see Decisions); a second form would duplicate load/save logic.
- Putting the "skip no-sponsorship" switch in step 3 next to the "Need visa sponsorship?" answer: ruled out, the goal says onboarding step 2, and the dashboard's "Settings" link lands on step 2.
- `next lint` as an extra check: ruled out, the repo has no ESLint config and the command only opens an interactive setup prompt (it wrote nothing). Use `tsc` and the build.

## How to run tests
- Typecheck: `node_modules/.bin/tsc --noEmit` (requires `BypassSandbox: true` in this worktree because `node_modules` is a symlink to `../Hireloop/node_modules`)
- Pure `job-signals` tests (runs inside sandbox): `node --experimental-strip-types --test tests/job-signals.test.ts`
- All unit tests: `npm test` (requires `BypassSandbox: true` due to symlinked `node_modules`)
- Integration tests (need the local Postgres in colima; migration 010 is already applied to `hireloop_it_main` and `hireloop_e2e`): `DATABASE_URL=postgresql://hireloop@127.0.0.1:54329/hireloop_it_main API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' npm run test:integration` (outside the sandbox)
- Apply a migration to a local test DB: `colima ssh --profile default -- sudo chroot /srv/pgroot su postgres -c "psql -h 127.0.0.1 -p 54329 -U hireloop -d <db> -q" < migrations/<file>.sql`

## Notes for the next agent
- `OWNER APPROVED USCIS DOWNLOAD: yes` is NOT at the end of `HANDOFF.md`, so Step 3 should be skipped unless the owner adds that line before Step 3 runs.
- `node_modules` in this worktree is a symlink pointing to `/Users/bulmanik/Documents/GitHub/Hireloop/node_modules`. Commands reading `node_modules` (like `tsc` or `npm test` across all test files) hit sandbox permission errors unless run with `BypassSandbox: true`.
- Keep all pure `lib/` modules loadable by `node --experimental-strip-types` (no `@/` path aliases, only `import type` for project types, erasable TS only, ES2017 regexes only).
- Step 2 touchpoints already located: `lib/autopilot.ts` (settings & discovery/selection), `lib/autopilot-validate.ts`, `lib/autopilot-server.ts`, `migrations/` (latest is `009_shared_daily_limits.sql`), `app/onboarding/page.tsx`, `app/autopilot/page.tsx`, `components/autopilot-ui.tsx`.
- `tests/` is excluded from `tsconfig.json`, so `tsc` does not typecheck test files; a wrong field name in a test only shows up when the test runs.
- Anything that builds a `Deps` by hand must now pass `jobSignals` (the unit-test harness in `tests/autopilot.test.ts` does; `buildDeps` does). Anything that builds a `Settings` by hand needs `skip_no_sponsorship`, `contract_filter`, `prefer_cap_exempt`.
- Signals are computed from the listing text each time (`deps.jobSignals`), never stored. For the chips step: `auto_applications` rows keep `title`, `company`, `description`, so the dashboard API / detail view can call `detectJobSignals` on the row server-side with no new column.
- `RunSummary.checked` (`DiscoveryStats`) now carries `noSponsorship` and `contractType`; the dashboard's `Checked` type marks them optional because an older stored run summary may lack them.
- The browser check's two fixture jobs ("we are unable to sponsor visas", "C2C welcome") match what the unit tests use (`NO_SPONSOR`, `C2C` in `tests/autopilot.test.ts`): the first is skipped for a user whose sponsorship answer is "yes"; the second is only skipped under `exclude_c2c` / `exclude_all_contract`.
- (Superseded: the forms now show the three settings, see Done "Step 2b".)
- The new step 2 block has not been seen in a browser yet. In the browser check, the ids to drive are `#contract-filter` (select) and the two switches (`role="switch"` with aria-labels "Skip jobs that say they do not sponsor visas" and "Put likely cap-exempt employers first"). Settings are only saved by the Save button on step 4.
- `OWNER APPROVED USCIS DOWNLOAD: yes` was still absent when step 2b finished, so the next step (H-1B history) is expected to be a skip-and-note unless the owner has added the line since.

## Relay log
- 2026-12-15T07:20:04.770Z: agy -> claude (usage 99% reached the 95% threshold).
