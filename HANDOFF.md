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
(nothing yet)

## Next steps
(first agent: break the goal into small steps and list them here)

## Decisions
(none yet)

## Ruled out
(nothing yet)

## How to run tests
(unknown yet)

## Notes for the next agent
(none yet)

## Relay log
