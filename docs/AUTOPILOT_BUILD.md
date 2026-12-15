# Hireloop Autopilot: build brief

This file is the work order for building Autopilot. It is written so a coding
session can execute it phase by phase without further questions.

**How to run it:** work on the `autopilot` branch. Do one phase at a time, in
order. A phase is done only when its "Done when" check passes plus
`npx tsc --noEmit`, `npm run build` and `npm test`. Commit after each phase with
the phase name. Fix a failing phase before starting the next. Never push to
`main`, never deploy, and never submit a real job application while building.

## What Autopilot is

A hands-off job agent inside Hireloop. It asks a few questions, takes a resume,
finds jobs on company career pages, tailors and ATS-checks a resume for each
job, submits the application, and emails a daily summary. Users never pay.

## Ground rules (these override convenience)

1. **Free for users.** No card, no paid fallback. Two applications work with no
   setup; after that the user pastes their own free API keys once.
2. **Light.** Add no runtime packages. Use `fetch`, plain TypeScript, the
   Playwright already vendored in `career-ops/`, and the `resend` package
   already installed. 3D is on the landing page only, with no 3D library.
3. **Few tokens.** Each AI step runs once and its result is stored on the row.
   A retry resumes from the last finished step. Code filters before AI.
4. **Truthful.** Tailoring rewords and reorders real experience. A keyword from
   the job post may be added only if the user's own resume supports it. If the
   output contains an unsupported skill, reject it.
5. **No CAPTCHA or login breaking.** No stealth plugins, no solver services. A
   blocked form becomes `needs_user`.
6. **Off until consent.** Autopilot is disabled until the user ticks consent in
   onboarding. Daily cap default 20. One application per company per 30 days.
   Company blocklist. Minimum ATS score default 80. Minimum match score 60.

## Existing code to reuse

- `lib/ai.ts`: `encryptKey` / `decryptKey` (AES-256-CBC). Reuse for user keys.
- `lib/db.ts`: `getPool()`.
- `lib/career-ops.ts`: `getCareerOpsPath()`, `resolvePlaywrightEntry()`.
- `app/api/career-ops/generate-pdf/route.ts`: `renderResumeToHtml` and the
  `generate-pdf.mjs` call. Move both into `lib/resume-pdf.ts` and have the
  route import them.
- `app/api/career-ops/autofill/route.ts`: the headed fill script. Leave it
  working; Autopilot gets its own headless script.
- `app/api/schedule/run/route.ts`: the `CRON_SECRET` header check and the
  Resend email pattern.
- `components/ui.tsx`: Button, Card, Badge, Input, Textarea, Label, Table.
- Theme: Tailwind with Catppuccin Mocha tokens (`ctp-*`). Keep it.

## Phase 0: setup

- `migrations/005_autopilot.sql`, all `IF NOT EXISTS`:
  - `user_ai_keys(user_id, provider, key_encrypted, last_ok_at, last_error, created_at)`, unique `(user_id, provider)`.
  - `ai_usage_daily(owner, provider, day, requests, tokens, exhausted)`, unique `(owner, provider, day)`. `owner` is a user id or `__shared__`.
  - `autopilot_settings(user_id unique, enabled, consent_at, daily_cap, min_ats, min_match, blocklist jsonb, answers jsonb, gemini_opt_in, last_digest_on, onboarded_at)`.
  - `company_boards(id, user_id nullable, ats, token, company)`, unique `(ats, token, coalesce(user_id,''))`. Null `user_id` means the shared starter list.
  - `auto_applications(id, user_id, job_id, company, title, url, apply_url, ats, status, reason, match_score, ats_score, tries, resume_md, cover_note, pdf_path, screenshot_path, tokens_used, created_at, updated_at, applied_at)`, unique `(user_id, url)`. Status is one of `queued, tailored, applied, needs_user, skipped, failed`.
  - `form_answer_cache(user_id, question_hash, question, answer)`, unique `(user_id, question_hash)`.
- Tests use Node's built-in runner, no test package:
  `"test": "node --experimental-strip-types --test tests/"`. Keep each pure
  module free of `@/` imports and of runtime imports from other project files
  (`import type` is fine) so Node can load it directly. Exclude `tests/` from
  `tsconfig.json`. Set CI to Node 22 and add a test step.

## Phase 1: AI router (`lib/ai-providers.ts`, `lib/ai-router.ts`)

- `ai-providers.ts` is data only. One entry per provider: `id`, `name`,
  `baseUrl` (OpenAI-style, ends before `/chat/completions`), `models: {strong, fast}`,
  `tier` tags, `signupUrl`, three-line `steps`, `dailyRequests`, `dailyTokens`,
  `appsPerDay`, `keyless`, `trainsOnPrompts`, `note`.
  Start with: Groq, NVIDIA NIM, OpenRouter (free models), Google Gemini
  (OpenAI-compatible endpoint; opt-in because the free tier may train on
  prompts), Cloudflare Workers AI (key entered as `accountId:token`), plus
  keyless LLM7 and Kilo, plus a `custom` slot (user supplies base URL and
  model). Base URLs and model ids must be env-overridable; verify every one
  against the provider's current docs before trusting it.
- Optional env: `OMNIROUTE_URL` (tried first when set), `OLLAMA_URL` (tried
  last when set).
- `pickCandidates(task, sources, usageToday)` is pure and unit tested. Tasks:
  `tailor`, `rewrite`, `parse` want `strong` and never fall back to a
  fast-only source; `form_answer` wants `fast` first, then anything with quota.
  Skip sources marked exhausted or over their daily limit.
- Source order: until the user has two tailored applications and has no keys,
  use the shared pool (keyless endpoints, then server `GROQ_API_KEY`). After
  that, only the user's own keys. Throw `QuotaExhaustedError` when nothing is
  left; callers leave work queued.
- `routeChat({userId, task, system, user, maxTokens})` calls
  `POST {baseUrl}/chat/completions` with `fetch` and a 60 s timeout. On 429 or
  quota errors mark the source exhausted for the day and try the next. Record
  requests and tokens in `ai_usage_daily`.
- `testKey(provider, key)` makes one 5-token call and returns ok or the error.

**Done when:** unit tests cover routing order per task, strong-only fallback,
exhausted and over-limit skipping, and the two-free-applications switch.

## Phase 2: ATS engine (`lib/ats.ts`, `lib/tailor.ts`)

- `ats.ts` is pure, no AI:
  - `extractKeywords(jobText)`: skills and phrases, weighted by frequency and
    by appearing in requirement lines; a built-in list of common tech and
    business terms plus capitalised terms and 2-word phrases; stopwords out.
  - `scoreResume(resumeMd, jobText)` returns `{score 0-100, matched, missing, notes}`:
    70% weighted keyword coverage, 15% required sections present (summary,
    experience, skills, education), 15% length and format.
  - `splitSupported(missing, baseResume)` returns `{supported, unsupported}`:
    a missing keyword is supported only if it appears in the base resume.
  - `achievableScore(baseResume, jobText)`: the score if every supported
    keyword were included. If below `min_ats`, skip the job before any AI call.
  - `findUnsupportedClaims(tailoredMd, baseResume, jobText)`: job keywords
    present in the tailored resume but absent from the base resume.
  - `requirementsExcerpt(jobText, maxChars)`: the requirement and
    responsibility lines only, to shrink the prompt.
- `tailor.ts`: one `tailor` call sending the resume (cap 6,000 chars), the
  requirements excerpt (cap 2,500 chars) and the supported keywords. Output is
  resume markdown, then `---COVER NOTE---`, then a 90-word note. Score it. If
  below the bar or it has unsupported claims, send one `rewrite` call listing
  exactly what to add and what to remove. At most 2 rewrites. Still failing:
  status `skipped`, reason says why. Store `resume_md`, `cover_note`,
  `ats_score`, `tries`, `tokens_used` on the row; if `resume_md` is already
  there, do not call AI again.

**Done when:** unit tests pass on at least three sample resume and job pairs
(strong fit, weak fit, fabricated skill), and a second run of the same job
makes zero AI calls.

## Phase 3: job sources (`lib/job-sources.ts`)

- Pure parsers plus thin fetchers, 20 s timeout, results cached in memory for
  30 minutes per board:
  - Greenhouse: `https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true`
  - Lever: `https://api.lever.co/v0/postings/{token}?mode=json`
  - Ashby: `https://api.ashbyhq.com/posting-api/job-board/{token}`
- Normalise to `{ats, externalId, title, company, location, url, applyUrl, description, postedAt}`.
  Decode HTML to text.
- `matchScore(job, {targetRole, locations, remoteOk, excludeSeniority})`,
  pure, 0-100: title token overlap with the target role, location or remote
  match, penalties for excluded seniority words.
- Seed `company_boards` with a short starter list. Verify each token returns
  jobs before committing it; drop any that 404.
- Routes for the user's own boards: list, add (validate by fetching), remove.

**Done when:** parser tests pass on a recorded sample of each feed shape and
match-score tests cover role, location and seniority.

## Phase 4: automatic submit (`lib/form-fill.ts`, `career-ops/auto-submit.cjs`, `lib/autopilot.ts`)

- `form-fill.ts` is pure: `answerField(field, answers, coverNote)` maps a
  scanned field `{label, name, type, required, options}` to a value or
  `{unknown: true}`. Cover: first, last and full name, email, phone, city or
  location, LinkedIn, GitHub, website, work authorization, sponsorship,
  salary, notice period or start date, "how did you hear", cover letter text,
  resume file. Demographic questions (gender, race, veteran, disability) pick
  the "decline" option unless the user set an answer. Yes/no and select
  questions with no stored answer return unknown; never guess them.
- Open-ended required text questions go to one batched `form_answer` AI call
  with the resume, then into `form_answer_cache` by normalised question hash.
- `auto-submit.cjs`: headless Chromium, one browser per application, talks to
  the parent over stdin and stdout as JSON lines:
  1. open `applyUrl`; if redirected to a login page, report `needs_user: login`;
  2. scan visible fields and print them; note any CAPTCHA frame or challenge;
  3. read answers from stdin, fill them, attach the PDF;
  4. if `dryRun`, screenshot and stop; else click submit and wait up to 20 s
     for a confirmation page or text; validation errors, a CAPTCHA challenge
     or no confirmation report `needs_user` with the reason;
  5. always save a screenshot.
  `AUTOPILOT_DRY_RUN=1` forces dry run globally. Default it on in development.
- `autopilot.ts`: `runForUser(userId)` and `runTick()`:
  1. settings enabled with consent; remaining cap = `daily_cap` minus today's
     `applied`;
  2. discover from boards, drop blocklisted companies, companies applied to in
     the last 30 days and urls already known, keep `matchScore >= min_match`,
     insert `queued` rows;
  3. for each queued row up to `AUTOPILOT_BATCH` (default 5): achievable-score
     pre-check, tailor, render PDF, submit. `QuotaExhaustedError` stops the
     loop and leaves rows queued;
  4. once a day after `AUTOPILOT_DIGEST_HOUR_UTC` (default 23), send the
     digest and set `last_digest_on`.
- `GET /api/autopilot/run` with the `CRON_SECRET` header runs the tick; `POST`
  with a session runs it for that user. Add the cron line to
  `scripts/setup-cron.sh` at every 15 minutes.

**Done when:** unit tests pass for `answerField`; the script fills and
"submits" three local fixture pages in `tests/fixtures/` (one per form style)
served from localhost, and reports `needs_user` on fixtures with a CAPTCHA
frame, a login redirect and an unanswered required select; guardrail tests
cover cap, cooldown and blocklist. No request goes to a real career site.

## Phase 5: onboarding, keys, dashboard, email

- `/onboarding`, four steps with a progress bar: resume (drag and drop, reuse
  the profile upload), role and locations, standard answers prefilled by regex
  from the resume (email, phone, links) and the account name, then consent,
  daily cap and blocklist. Registration redirects here.
- `/autopilot/keys`: one card per provider from `ai-providers.ts` with its
  link, three steps and a paste box. Save tests the key first. A meter sums
  `appsPerDay` of working keys against a 100-a-day goal. Gemini needs the
  opt-in tick. Keys are stored encrypted and never returned to the browser.
- `/autopilot`: today first. Counts for applied, needs you, skipped, queued,
  and capacity left. Rows link to the resume sent, the PDF and the screenshot.
  "Needs you" rows open the job page. A banner asks for keys after the two
  free applications. Day picker for history. On/off switch. Add to the nav.
- `lib/digest.ts`: pure `renderDigest(data)` returning subject and HTML;
  sender from `HIRELOOP_EMAIL_FROM`.
- Routes: `/api/autopilot/settings`, `/keys`, `/activity`, `/boards`, `/file`
  (owner-checked PDF and screenshot download).

**Done when:** `npm run build` passes, each page renders with seeded data, and
a digest test checks the HTML for the three groups.

## Phase 6: landing page

- `components/hero-scene.tsx`: a canvas scene with hand-written 3D projection,
  no library. It shows the loop: a resume card travelling through tailor,
  check and apply stations and fanning out into application cards. It reacts
  to pointer and scroll, starts after first paint, pauses off screen, and
  draws one still frame when `prefers-reduced-motion` is set.
- `app/page.tsx`: headline, one Start button, three-step "how it works", the
  free-forever promise stated accurately (free AI keys, daily limits apply),
  and the guardrails. Text and button must render without JavaScript.

**Done when:** the page builds, the hero adds under 15 kB of JavaScript, and
the still fallback works.

## Phase 7 (optional): Rust job-fetching service

Attempt this only after Phases 0 to 6 are committed, pushed and passing. If it
is not finished and passing, leave it out of the branch (or behind the flag
below, off) and say so in the report. It must never break the TypeScript app.

- New folder `scout/`: a small Rust service (axum, tokio, reqwest, serde).
  One binary, no database access.
- `GET /health`, and `POST /jobs` taking `{boards: [{ats, token}]}` and
  returning the same normalised job shape as `lib/job-sources.ts`. It fetches
  all boards in parallel with a per-board 20 s timeout, one retry, and a
  30-minute in-memory cache. A failed board returns an error entry, not a
  failed request.
- Port the three feed parsers and `matchScore`. Reuse the Phase 3 sample feeds
  as Rust test fixtures so both implementations are checked against the same
  inputs and produce the same output.
- Wire-up: when `SCOUT_URL` is set, `lib/job-sources.ts` calls the service and
  falls back to the TypeScript fetchers on any error. When unset, behaviour is
  unchanged. This is the only change to the app.
- Scope limit: job fetching only. Do not port AI calls, tailoring, form
  filling or the UI to Rust.

**Done when:** `cargo build --release` and `cargo test` pass, the parity tests
match the TypeScript output on the shared fixtures, and the app's own checks
still pass with `SCOUT_URL` unset.

## Report at the end

List what was built, what was verified and how, and what was not verified.
Expect these to remain unverified until a human tests them: live submission
on real Greenhouse, Lever and Ashby forms, every provider base URL and model
id, the starter company list, and email delivery.

## Needed from Nikhil before going live

A free Groq key for the shared pool (`GROQ_API_KEY`), a Resend key and sender
address, and one real test application on a job he picks, first in dry run.
