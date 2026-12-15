# Autopilot build report

Branch: `autopilot`. Work order: `docs/AUTOPILOT_BUILD.md`. Day-by-day status:
`docs/AUTOPILOT_PROGRESS.md`.

Nothing was pushed to `main`, nothing was deployed, and no job application was
sent anywhere. Every form-filling test ran in dry run against pages served on
`127.0.0.1`. No real API key was used.

## Result at a glance

| Phase | Status |
|---|---|
| 0 Setup | done |
| 1 AI router | done |
| 2 ATS engine | done (truthfulness gate tightened after review) |
| 3 Job sources | done |
| 4 Automatic submit | done (safety review fixes applied) |
| 5 Onboarding, keys, dashboard, email | done |
| 6 Landing page | done |
| 7 Rust job-fetching service (optional) | not attempted: no Rust toolchain on this machine |

Final checks on the last code commit (`c64e1f3`): `npx tsc --noEmit` clean,
`npm run build` exit 0, `npm test` 211 of 211 passing, and
`npm run test:integration` 8 of 8 passing against Postgres 16.

## What was built, per phase

**Phase 0, setup.** `migrations/005_autopilot.sql` (all six tables, idempotent).
Node's built-in test runner (`npm test`), `tests/` excluded from tsc, CI on
Node 22 with a test step. Later phases added `migrations/006` (starter boards)
and `migrations/007` (run bookkeeping columns).

**Phase 1, AI router.** `lib/ai-providers.ts` (Groq, NVIDIA NIM, OpenRouter,
Gemini opt-in, Cloudflare Workers AI, keyless LLM7, custom slot),
`lib/ai-router.ts` (pure: candidate order per task, strong-only tasks, daily
quota and exhaustion, 429 classification, two free shared-pool applications
then own keys only, SSRF checks for custom URLs), `lib/ai-router-db.ts`
(`routeChat`, `testKey`, encrypted key storage, usage table).

**Phase 2, ATS engine.** `lib/ats.ts` (keyword extraction, 70/15/15 scoring,
achievable score, unsupported-claim and invented-number checks),
`lib/tailor.ts` (one tailor call, at most two rewrites, every step stored, no
AI call when a draft is already stored).

**Phase 3, job sources.** `lib/job-sources.ts` (Greenhouse, Lever, Ashby
parsers, HTML to text, integer match score, 20 s timeout, 30-minute cache),
31 verified starter boards, `/api/autopilot/boards` (list, add after a test
fetch, remove).

**Phase 4, automatic submit.** `lib/form-fill.ts` (field to answer, never
guesses yes/no or selects, declines demographics, leaves sensitive fields to
the user), `career-ops/auto-submit.cjs` (headless Chromium, JSON lines,
CAPTCHA and login detection, request filter, auto-submit guard),
`lib/auto-submit.ts` (driver), `lib/resume-pdf.ts` (moved out of the
generate-pdf route), `lib/autopilot.ts` + `lib/autopilot-server.ts` (run loop
with cap, 30-day cooldown, blocklist, batched and cached form answers, digest
timing), `/api/autopilot/run` (cron GET and session POST), 15-minute cron line.

**Phase 5, user interface.** `/onboarding` (four steps), registration redirect,
`/autopilot/keys` (one card per provider, key tested before saving, capacity
meter, Gemini opt-in), `/autopilot` (today, history, links to resume, PDF and
screenshot, on/off, Run now, key banner), nav link, `lib/digest.ts`, routes
`/api/autopilot/settings|keys|activity|file`.

**Phase 6, landing page.** `components/hero-scene.tsx` (hand-written 3D canvas,
about 7 kB) and a server-rendered `app/page.tsx`.

## Verification (commands and results)

All run on 2026-12-14 on this machine.

- `npm test` (Node test runner, type stripping): 211 of 211 pass. Includes 30
  router tests, 35 ATS and tailor tests, 24 job-source tests, 51 form-fill and
  browser tests, 41 run-loop tests, digest and validation tests.
- `npm run test:integration` with a throwaway Postgres 16 (migrations 001-007
  applied, each run twice to prove they are idempotent): 8 of 8 pass,
  including one full dry-run application: a real tailor with a fake model, a
  real PDF render, the real browser script against a local Greenhouse-style
  page, no network, and a second run that makes zero AI calls.
- Form filling: the script filled the Greenhouse-, Lever- and Ashby-style
  fixture pages (values read back, PDF attached) and reported `needs_user` for
  the CAPTCHA, login-redirect and unanswered-select fixtures. The fixture
  server received zero POST requests across the whole suite.
- `npx tsc --noEmit`: clean. `npm run build`: exit 0; hero chunk 7,163 bytes
  minified (3,587 gzipped).
- Phase 5 pages: the built app ran locally against the test database with
  seeded rows in every status; each page rendered at desktop and mobile size
  with no page errors; the file route served only the owner's files; the keys
  API never returned a key.
- Phase 6: reduced-motion still frame identical one second apart; headline and
  Start button visible with JavaScript off.
- Independent reviews (separate reviewer agents): Phase 1 security, Phase 2
  truthfulness, Phase 3 code, Phase 4 safety. Fixes applied are listed under
  "Deviations". Phase 2's review found that a tool name outside the built-in
  skill list (for example Pulumi or Prisma) could slip into a tailored resume;
  that was fixed in `c64e1f3` and is now tested with 13 such names. Phases 5
  and 6 were checked in the browser but had no separate code review.

## Not verified

- Live submission on real Greenhouse, Lever and Ashby forms. The click,
  wait-for-confirmation path has never run, by rule.
- Every provider base URL, model id and limit. They come from the providers'
  docs as read on 2026-12-14; no real key was used. Gemini's model ids are the
  least certain. All are overridable with `AI_BASEURL_<ID>`,
  `AI_MODEL_STRONG_<ID>`, `AI_MODEL_FAST_<ID>`.
- The starter company list beyond one successful fetch each on 2026-12-14.
- Email delivery through Resend (only the HTML is tested).
- Saving a real provider key, drag-and-drop upload of a real PDF, Run now
  against a live run, GitHub/Google sign-up (still lands on `/dashboard`).
- Safari and Firefox rendering of the landing page.
- The CI workflow change has not run on GitHub yet.

## Deviations from the brief, and why

1. `npm test` uses `"tests/**/*.test.ts"`, not `tests/`: Node 22 rejects a
   folder for `--test`.
2. Extra columns: `auto_applications.description`, `location`, `attempted_at`,
   `dry_run`; `user_ai_keys.base_url`, `model`; `autopilot_settings.remote_ok`,
   `exclude_seniority`. Needed to tailor queued rows later, for the custom AI
   slot, and to count dry runs.
3. Kilo is not a built-in provider: its gateway needs an account key and has
   no published free tier. LLM7 is the keyless provider. Its data policy is
   unpublished, which onboarding says; `AUTOPILOT_SHARED_KEYLESS=0` turns it
   off.
4. Groq's old Llama models left the free tier; the router uses
   `openai/gpt-oss-120b` and `openai/gpt-oss-20b`. The older `lib/ai.ts` still
   defaults to `llama-3.3-70b-versatile` and was left alone.
5. Dry run is stricter than the brief: a real submit needs
   `AUTOPILOT_DRY_RUN=0` and `NODE_ENV=production`. Dry runs count against the
   daily cap and end as `needs_user` ("form filled but not submitted").
6. Any CAPTCHA, visible or invisible, gives `needs_user`. So do negated yes/no
   questions ("Do you NOT require sponsorship?") and sensitive fields (SSN,
   card, password-like labels).
7. The truthfulness gate is stricter than the brief: besides job keywords it
   rejects any skill, tool or other proper name the base resume lacks (not
   only a built-in list), and any number, percentage, number word or
   multiplier ("doubled", "3x") not in the base resume. It checks the resume,
   the cover note and AI-drafted form answers. The cost: an unusual word the AI
   capitalises can cause one extra rewrite, or send a form to "Needs you".
8. A submit that may have been sent but was not confirmed is never retried and
   counts as applied for the cap and cooldown.
9. Apply forms are only opened on Greenhouse, Lever and Ashby hosts (plus
   `AUTOPILOT_APPLY_HOSTS`); other sites become `needs_user`. The browser
   blocks private and metadata addresses on every request and redirect.
10. Resume PDF rendering now escapes HTML.
11. Phase 7 was not attempted (no Rust toolchain; installing one was not done
    unattended).
12. Pre-existing, not changed: `lib/ai.ts` falls back to a built-in secret if
    `API_KEY_ENCRYPTION_KEY` and `BETTER_AUTH_SECRET` are both unset, and uses
    AES-CBC without authentication. Set the env var; consider AES-GCM later.
13. Known small gaps left: Lever jobs use only the primary location for
    matching; re-adding an existing board does not rename it; custom AI URLs
    have a DNS-rebinding window (mitigated by https on 443 only).

## How to test it

1. Apply the migrations (each is safe to run again):

   ```bash
   for f in migrations/00{1,2,3,4,5,6,7}_*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 < "$f"; done
   ```

2. Environment (see `.env.example`): `DATABASE_URL`, `BETTER_AUTH_SECRET`,
   `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `API_KEY_ENCRYPTION_KEY`,
   `CRON_SECRET`, `CAREER_OPS_PATH`. For the free pool: `GROQ_API_KEY`. For
   email: `RESEND_API_KEY`, `HIRELOOP_EMAIL_FROM`. Keep `AUTOPILOT_DRY_RUN=1`.
3. Install the browser once: `npm run setup:career-ops`.
4. Run the checks: `npm test`, then with a test database
   `DATABASE_URL=... API_KEY_ENCRYPTION_KEY=... npm run test:integration`.
5. Dry-run application: `npm run dev`, register, finish onboarding (resume,
   role, answers, tick consent), optionally remove all starter boards and add
   one board of your choice on `/autopilot`, then press **Run now**. The job
   appears under "Needs you" with "Dry run: the form was filled but not
   submitted"; open the screenshot to see the filled form. Dry run never
   clicks submit.
6. Cron (on the server, later): `bash scripts/setup-cron.sh` installs the
   15-minute call to `/api/autopilot/run`.

## Needed from Nikhil before going live

- A free Groq key for the shared pool (`GROQ_API_KEY`).
- A Resend key and a verified sender address (`RESEND_API_KEY`,
  `HIRELOOP_EMAIL_FROM`).
- One real test application on a job you pick, first in dry run (check the
  screenshot), then once live with `AUTOPILOT_DRY_RUN=0` in production.
