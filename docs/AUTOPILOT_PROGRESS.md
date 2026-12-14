# Autopilot build progress

Work order: `docs/AUTOPILOT_BUILD.md`. Branch: `autopilot`. Nothing here touches
`main`, nothing is deployed, and no real job application is sent.

Status values: `done`, `in progress`, `blocked`, `not started`.

| Phase | Status |
|---|---|
| 0 Setup | done |
| 1 AI router | done |
| 2 ATS engine | done |
| 3 Job sources | done |
| 4 Automatic submit | done |
| 5 Onboarding, keys, dashboard, email | done |
| 6 Landing page | done |
| 7 Rust job-fetching service (optional) | not started |

Finished: no.

## Phase 0: setup (done)

Commit `a500ae3`.

Checked:
- `migrations/001` to `005` applied twice in a row on a throwaway Postgres 16
  with `ON_ERROR_STOP=1`: no errors either time.
- By hand on that database: the unique keys reject duplicates
  (`company_boards`, `auto_applications`), the `status` and `ats` checks reject
  unknown values, `autopilot_settings` defaults are off / 20 / 80 / 60, and the
  `ai_usage_daily` upsert adds up.
- `npx tsc --noEmit`, `npm run build`, `npm test` (5 tests) all pass.

Notes:
- `npm test` uses a glob (`"tests/**/*.test.ts"`), not the bare `tests/` folder
  in the brief. Node 22 no longer accepts a folder for `--test`; it fails.
- Two additions to the brief's table list: `auto_applications` also stores
  `description` and `location` (so a queued row can be tailored later without
  fetching the board again), and `user_ai_keys` has `base_url` and `model` for
  the custom provider slot.

Unverified: the CI workflow change (Node 22 plus a test step) has not run on
GitHub yet; CI only runs on pull requests and on `main`.

## Phase 1: AI router (done)

Files: `lib/ai-providers.ts`, `lib/ai-router.ts` (pure), `lib/ai-router-db.ts`
(Postgres wiring), `tests/ai-router.test.ts`,
`tests/integration/ai-router-db.itest.ts`, `tests/helpers/` and the
`test:integration` script.

Checked:
- `node --experimental-strip-types --test tests/ai-router.test.ts`: 30 pass.
  Covers routing order per task, strong-only tasks never using a fast-only
  source, exhausted and over-limit skipping, the two-free-applications switch,
  429 classification, cooldowns, SSRF checks on the custom URL, env overrides.
- `npm run test:integration` against a throwaway Postgres 16: 3 pass (usage
  upsert, exhausted mark, encrypted key storage, key status never returns the
  key, router state across the free switch).
- `npx tsc --noEmit`, `npm run build`, `npm test` (127 tests) pass.

Unverified: every provider base URL, model id and limit (no real keys used;
all are env-overridable via `AI_BASEURL_<ID>`, `AI_MODEL_STRONG_<ID>`,
`AI_MODEL_FAST_<ID>`). Gemini model ids are the least certain. Kilo is left
out (needs an account key). An independent security review was started but cut
off by a usage limit; it is still to do.

## Phase 2: ATS engine (done)

Files: `lib/ats.ts`, `lib/tailor.ts`, `tests/ats.test.ts`,
`tests/tailor.test.ts`, `tests/fixtures/ats/`.

Checked:
- `node --experimental-strip-types --test tests/ats.test.ts tests/tailor.test.ts`:
  28 pass. Three pairs: strong fit (score 97), weak fit (achievable 30, skipped
  before any AI call), fabricated skill (Kubernetes and Terraform caught).
  A second run over a stored draft makes zero AI calls.
- Truthfulness gate is stricter than the brief: it rejects any skill from the
  built-in dictionary that the base resume lacks, even if the job post never
  mentions it, and any number or percentage not in the base resume. It checks
  the cover note too.
- `npx tsc --noEmit`, `npm run build`, `npm test` pass.

Unverified: prompt behaviour with a real model; keyword extraction tuned on
the fixture job posts only. A skill that is in neither the dictionary nor the
job post cannot be detected. An independent review was cut off by a usage
limit and is still to do.

## Phase 3: job sources (done)

Files: `lib/job-sources.ts`, `tests/job-sources.test.ts`,
`tests/fixtures/feeds/` (one recorded feed per ATS, golden outputs,
`match-cases.json` for the Phase 7 port), `app/api/autopilot/boards/route.ts`,
`migrations/006_autopilot_boards_seed.sql`.

Checked:
- `node --experimental-strip-types --test tests/job-sources.test.ts`: 24 pass
  (parsers against goldens, malformed input, HTML to text, token validation,
  16 match-score cases for role, location and seniority, 30-minute cache,
  one failed board does not fail the batch).
- Starter list: 31 boards (17 Greenhouse, 6 Lever, 8 Ashby), each fetched once
  on 2026-12-14 and returning jobs; 404s and empty boards dropped.
- Seed applied twice to the test database: 31 rows, then 0.
- `npx tsc --noEmit`, `npm run build`, `npm test` pass.

Unverified: the boards route was not exercised with a real session; board
contents change over time. Ashby `isRemote` is ignored when `workplaceType`
is present, because real feeds set it on hybrid jobs.

## Phase 4: automatic submit (done)

Files: `lib/form-fill.ts`, `lib/auto-submit.ts`, `career-ops/auto-submit.cjs`,
`lib/resume-pdf.ts` (moved out of the generate-pdf route, now HTML-escaped),
`lib/autopilot.ts` (pure orchestration), `lib/autopilot-server.ts` (Postgres
wiring), `app/api/autopilot/run/route.ts`, `migrations/007_autopilot_run.sql`,
cron line in `scripts/setup-cron.sh`, tests and `tests/fixtures/forms/`.

Checked:
- `tests/form-fill.test.ts` + `tests/auto-submit.test.ts`: 34 pass. The script
  fills the Greenhouse-, Lever- and Ashby-style fixture pages on 127.0.0.1 in
  dry run (values read back, PDF attached); CAPTCHA frame, login redirect and
  unanswered required select give `needs_user`; the fixture server saw no POST.
- `tests/autopilot.test.ts`: 41 pass (cap, cooldown, blocklist, one job per
  company, quota stop leaves rows queued, zero AI calls on re-run, form-answer
  cache, unconfirmed submits never retried, digest once a day).
- `npm run test:integration` (Postgres 16): 8 pass, including one end-to-end
  dry-run application through the real tailor, PDF render and browser script
  against a local fixture with no network, and a second run with zero AI calls.
- Migration 007 applied twice without errors.
- `npx tsc --noEmit`, `npm run build`, `npm test` (168 tests) pass.

Unverified: the live submit path (click, wait, read confirmation) has never
run; by rule no test turns dry run off. Real ATS form markup, iframe-embedded
forms and custom dropdowns are not handled or tested. Dry runs count against
the daily cap and become `needs_user` rows. Independent safety review of the
submit script was cut off by a usage limit and is still to do.

## Phase 5: onboarding, keys, dashboard, email (done)

Files: `app/onboarding/page.tsx`, `app/autopilot/page.tsx`,
`app/autopilot/keys/page.tsx`, `app/api/autopilot/{settings,keys,activity,file}`,
`lib/digest.ts`, `lib/autopilot-validate.ts`, `lib/resume-contacts.ts`,
`lib/autopilot-api.ts`, `components/autopilot-ui.tsx`, nav link, register now
redirects to `/onboarding`, digest wired into `sendDigestEmail`.

Checked:
- `tests/digest.test.ts` (three groups, counts, escaping, dry-run note) and
  `tests/autopilot-validate.test.ts`: 19 pass.
- Built app run locally against the test database with seeded rows in every
  status: every page rendered (desktop and mobile screenshots), no page
  errors. File route serves the owner's PDF and screenshot and gives 404 for
  another user's row, a bad id, a symlink escape or a `..` path. Keys GET
  never contains a key. A fake custom key fails with a clear message without
  contacting any real provider. Settings are clamped; enabling needs consent.
  Sign-up lands on `/onboarding`. Seeded data was removed afterwards.
- `npx tsc --noEmit`, `npm run build`, `npm test` (189), integration (8) pass.

Unverified: real Resend delivery, saving a real provider key, drag-and-drop
with a real PDF in the browser, "Run now" against a live run. GitHub/Google
sign-up still lands on `/dashboard` (only email sign-up was changed).

Phase 4 follow-up (commit `8f80126`): an independent safety review found 2
high and 4 medium issues (private-address requests possible on live runs,
negated sponsorship questions answered backwards, sensitive fields fillable,
popups, an Apply pre-click that could hit a submit button, auto-submitting
pages). All fixed with tests; 204 unit tests pass.

## Phase 6: landing page (done)

Files: `components/hero-scene.tsx` (hand-written 3D canvas, no library),
`app/page.tsx` (now a server component).

Checked:
- Hero chunk is 7,163 bytes minified (3,587 gzipped), under the 15 kB limit;
  route `/` First Load JS went from 111 kB to 110 kB.
- Reduced motion: one still frame, identical one second apart; it switches
  back to animation when the setting changes.
- JavaScript off: headline, Start button and all sections render.
- Pauses off screen. No console errors on desktop, mobile, reduced motion and
  no-JS runs. Frontend design skill used; only existing `ctp-*` colours.
- `npx tsc --noEmit`, `npm run build`, `npm test` pass.

Unverified: Safari and Firefox, real-device frame rate, the signed-in
redirect with a real session.

## Work in the tree that is not committed yet

Phases 1, 2, 3, the form-filling half of 4, and 6 are being built at the same
time on separate files, and will be committed one phase at a time, in order,
each only after its own checks pass. If a later pass finds these files
uncommitted, they are unfinished work from this list, not stray files:

- Phase 1: `lib/ai-providers.ts`, `lib/ai-router.ts`, `lib/ai-router-db.ts`,
  `tests/ai-router.test.ts`, `tests/integration/ai-router-db.itest.ts`.
- Phase 2: `lib/ats.ts`, `lib/tailor.ts`, `tests/ats.test.ts`,
  `tests/tailor.test.ts`, `tests/fixtures/ats/`.
- Phase 3: `lib/job-sources.ts`, `tests/job-sources.test.ts`,
  `tests/fixtures/feeds/`, `app/api/autopilot/boards/route.ts`,
  `migrations/006_autopilot_boards_seed.sql`. Built; waiting for review and
  for Phases 1 and 2 to be committed first.
- Phase 4 (part): `lib/resume-pdf.ts` and the slimmed
  `app/api/career-ops/generate-pdf/route.ts` (done, tests pass),
  `lib/form-fill.ts`, `lib/auto-submit.ts`, `career-ops/auto-submit.cjs`,
  `tests/form-fill.test.ts`, `tests/auto-submit.test.ts`,
  `tests/fixtures/forms/`. Still to do: `lib/autopilot.ts`, the run route and
  the cron line.
- Phase 6: built in a scratch checkout outside the repo
  (`components/hero-scene.tsx`, `app/page.tsx`); copied in when it passes.
- Shared: `tests/helpers/` (lets integration tests load `@/` imports in plain
  Node) and the `test:integration` script in `package.json`.

## Decisions taken so far (also going into the final report)

- Dry run is the default everywhere. A real submit needs `AUTOPILOT_DRY_RUN=0`
  and `NODE_ENV=production`. The brief only defaults dry run on in development;
  this is stricter so a deploy cannot start sending applications by itself.
- Any CAPTCHA on the form, visible or invisible, makes the job `needs_user`.
  The script never clicks submit on such a page.
- Kilo is not a built-in provider: its gateway needs an account key and
  publishes no free tier (checked against its docs on 2026-12-14). LLM7's
  keyless endpoint answered a test request the same day.
- Groq's free tier no longer serves the Llama models the old code defaults to;
  the router uses `openai/gpt-oss-120b` and `openai/gpt-oss-20b`.
