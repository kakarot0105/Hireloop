# Hireloop — AI-Powered Job Search Command Center

> For students and job seekers: upload your resume once, search for jobs, and apply with AI-tailored resumes using the career-ops panel. 5 free uses, then bring your own API key.

---

## Quick Start (Development)

```bash
# 1. Install dependencies
npm install --legacy-peer-deps

# 2. Set up environment (copy and fill in)
cp .env.example .env

# 3. Run database migrations (PostgreSQL required)
psql $DATABASE_URL < migrations/001_init.sql
psql $DATABASE_URL < migrations/002_add_missing_columns.sql
psql $DATABASE_URL < migrations/003_add_profiles_and_applications.sql
psql $DATABASE_URL < migrations/004_better_auth.sql

# 3b. career-ops (PDF + autofill)
npm run setup:career-ops

# 4. Start dev server
npm run dev
```

### Required Environment Variables

```env
DATABASE_URL=postgresql://user:password@localhost:5432/hireloop
BETTER_AUTH_SECRET=your-secret-key-min-32-chars
BETTER_AUTH_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000
API_KEY_ENCRYPTION_KEY=your-32-char-encryption-key
CRON_SECRET=your-cron-secret

# AI (at least one required for free tier)
GROQ_API_KEY=gsk_...

# Job scraping (optional — fallback scrapers work without keys)
APIFY_API_KEY=apify_api_...

# Optional
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
FIRECRAWL_API_KEY=fc_...
RESEND_API_KEY=re_...

# career-ops integration (defaults to ./career-ops in this repo)
CAREER_OPS_PATH=/absolute/path/to/career-ops

# Free tier: unset = testing limits (999). production = live caps of 5.
# HIRELOOP_FREE_TIER_LIMITS=production
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 14 (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS (Catppuccin Mocha dark theme) |
| Auth | Better Auth (email/password + GitHub/Google OAuth) |
| Database | PostgreSQL (via `pg` Pool singleton) |
| AI | Groq (default/free), OpenAI, Anthropic |
| Scraping | Apify (LinkedIn, Glassdoor, Google Jobs), Remotive, Jobicy, RemoteOK, Arbeitnow, FindWork |
| Browser Automation | Playwright (via career-ops node_modules) |
| Form Scraping | Firecrawl (or plain fetch fallback) |

---

## User Flow

```
Register → Upload Resume (Profile) → Search Jobs
    → Click "⚡ career-ops" on a job
    → Generate Tailored Resume (on-demand, only when ready to apply)
    → Download PDF
    → Analyze Application Form (AI generates field answers)
    → Auto-Fill in Browser (Playwright opens headed Chromium)
    → Review form → Click Submit
    → Track Status (Applied/Interview/Offer)
```

**Important:** Tailoring is on-demand only. It is NOT triggered automatically on search — only when the user explicitly clicks "Generate Tailored Resume" in the career-ops panel. This avoids wasting tokens on jobs the user doesn't intend to apply to.

---

## Architecture Overview

### Pages (app/)

| Route | File | Purpose |
|-------|------|---------|
| `/` | `app/page.tsx` | Landing page |
| `/login` | `app/login/page.tsx` | Login (email + GitHub OAuth) |
| `/register` | `app/register/page.tsx` | Registration → redirects to /profile |
| `/profile` | `app/profile/page.tsx` | Resume upload + job preferences |
| `/dashboard` | `app/dashboard/page.tsx` | Stats overview, free tier usage bars, job table |
| `/search` | `app/search/page.tsx` | Job search + results. Each job has View, Evaluate, ⚡ career-ops buttons |
| `/applications` | `app/applications/page.tsx` | Saved jobs with Resume, Evaluate, ⚡ Apply (career-ops), status tracking, notes |
| `/cv-generator` | `app/cv-generator/page.tsx` | Manual CV generation from job description |
| `/evaluate` | `app/evaluate/page.tsx` | AI job evaluation (A-F scoring), pre-fills URL from query param |
| `/settings` | `app/settings/page.tsx` | API key management (AES-256-CBC encrypted) |

### API Routes (app/api/)

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/auth/[...all]` | * | Better Auth catch-all |
| `/api/profile` | GET/POST | Resume + preferences CRUD |
| `/api/search` | POST | Job search (Apify → Remotive → Jobicy fallback). Saves jobs to `scraped_jobs`. Does NOT auto-tailor. |
| `/api/tailor/[jobId]` | POST | Generate tailored resume + cover letter for a saved job (on-demand) |
| `/api/scraped-jobs` | GET | List user's scraped jobs |
| `/api/scraped-jobs/[id]/applied` | POST | Mark job as applied |
| `/api/scraped-jobs/[id]/status` | PATCH | Update job status + notes |
| `/api/evaluate` | POST | AI job evaluation |
| `/api/generate-cv` | POST | Manual CV generation |
| `/api/interview-prep` | POST | AI interview questions + suggested answers |
| `/api/applications` | GET/POST | Manual applications CRUD |
| `/api/usage` | GET | Free tier usage stats |
| `/api/settings` | GET/POST | User settings (encrypted API keys) |
| `/api/schedule` | GET/POST | Scheduled search management |
| `/api/schedule/run` | GET | Execute due scheduled searches (cron) |
| `/api/notifications` | GET/POST | User notifications |
| `/api/notifications/read` | POST | Mark notifications as read |
| `/api/career-ops/job` | GET `?url=` | Fetch tailored resume + profile for a job by URL |
| `/api/career-ops/generate-pdf` | POST | Render resume markdown → HTML → PDF via career-ops Playwright |
| `/api/career-ops/analyze-form` | POST | Scrape application page, AI generates per-field answers + cover letter |
| `/api/career-ops/autofill` | POST | Spawn headed Playwright browser, fill form fields, leave open for user |
| `/api/career-ops/queue` | POST | Add job URL to career-ops pipeline.md |
| `/api/career-ops/stream` | GET (SSE) | Stream career-ops file changes (reports, PDFs, pipeline) live |
| `/api/career-ops/reports` | GET/POST | List or read career-ops report files |

### Core Libraries (lib/)

| File | Purpose |
|------|---------|
| `lib/auth.ts` | Better Auth config (PostgreSQL + social providers) |
| `lib/auth-client.ts` | Client-side auth hooks (useSession, signIn, signOut) |
| `lib/db.ts` | PostgreSQL connection pool (singleton via `getPool()`) |
| `lib/ai.ts` | AI client factory + AES-256-CBC key encryption/decryption |
| `lib/usage.ts` | Freemium usage tracking |
| `lib/user-settings.ts` | Retrieve + decrypt user API keys from DB |

### Components

| File | Purpose |
|------|---------|
| `components/nav.tsx` | Navigation bar |
| `components/ui.tsx` | Design system (Button, Card, Badge, Table, etc.) |
| `components/session-provider.tsx` | Auth session context |
| `components/career-ops-panel.tsx` | **Main apply panel** — tabbed UI with Apply flow (resume → PDF → form analysis → auto-fill) and Pipeline (SSE live stream of career-ops file activity) |

### Database Schema

| Table | Key Columns |
|-------|-------------|
| `profiles` | `user_id` (unique), `resume_text`, `target_role`, `preferred_locations`, `experience_level`, `desired_salary`, `skills` |
| `user_settings` | `user_id`, encrypted API keys, `ai_provider`, `ai_model` |
| `user_usage` | `user_id`, `search_count`, `cv_generate_count`, `evaluate_count`, `tailor_count`, `interview_prep_count` |
| `scraped_jobs` | `user_id`, `title`, `company`, `url` (unique per user), `tailored_resume`, `cover_letter`, `status`, `notes`, `applied_at`, `score` |
| `job_schedules` | `user_id`, `role`, `location`, `frequency`, `next_run_at` |
| `notifications` | `user_id`, `message`, `link`, `is_read` |
| `applications` | `user_id`, `company`, `role`, `score`, `evaluation_report`, `cv_content` |

---

## career-ops Integration

career-ops ships vendored under `./career-ops` (or set `CAREER_OPS_PATH` to an external checkout; legacy fallback: `../../career-ops`).

### What career-ops provides
- `generate-pdf.mjs` — Playwright script that renders HTML → PDF
- `templates/cv-template.html` — resume HTML template
- `node_modules/.bin/playwright` — Playwright binary (Chromium)
- `cv.md` — user's base CV (optional fallback)
- `pipeline.md` — job queue file
- `reports/` — evaluation reports
- `output/` — generated PDFs

### career-ops panel apply flow
1. User clicks "⚡ career-ops" (Search page) or "⚡ Apply" (Applications page) on a job
2. Panel opens, auto-fetches tailored resume from `scraped_jobs` via `GET /api/career-ops/job?url=`
3. If no resume yet → "Generate Tailored Resume" → `POST /api/tailor/{id}` → re-fetches on success
4. "Download PDF" → `POST /api/career-ops/generate-pdf` → streams PDF binary to browser download
5. "Analyze Form" → `POST /api/career-ops/analyze-form` → fetches application page (Firecrawl or plain fetch) → AI generates field-by-field answers + cover letter
6. "⚡ Auto-Fill in Browser" → `POST /api/career-ops/autofill` → spawns fully detached headed Chromium → auto-clicks Easy Apply button → polls DOM every 2s for new fields → fills as they appear → closes on success URL or manual window close

### Autofill browser behavior
- Spawned with `spawn(..., { detached: true })` + `child.unref()` — fully independent of Next.js
- Script ends with `process.exit(0)` — no zombie processes
- Detects login redirects by URL pattern, waits for login, then navigates back to job URL
- Polls DOM snapshot every 2s — handles modals (LinkedIn Easy Apply), multi-step forms, full-page forms
- Skips already-filled fields to avoid overwriting manual edits
- Closes automatically when URL matches success patterns (thank/submitted/confirmation/etc.) with 4s delay
- Also closes cleanly when user manually closes the browser window

---

## Freemium Model

| Feature | Free Limit | Provider |
|---------|-----------|----------|
| Job Searches | 5 | Apify/Remotive/Jobicy |
| Tailored Resumes | 5 | Groq (server key) |
| Job Evaluations | 5 | Groq |
| CV Generations | 5 | Groq |
| Interview Prep | 5 | Groq |

After free tier exhausted → user must add their own API key in Settings.

**⚠️ TESTING MODE:** Limits default to 999. Set `HIRELOOP_FREE_TIER_LIMITS=production` to enforce caps of 5 (single source of truth in `lib/usage.ts`).

---

## Key Implementation Details

### On-Demand Tailoring
- Tailoring is triggered ONLY when user clicks "Generate Tailored Resume" in the career-ops panel
- Search saves jobs to `scraped_jobs` but does NOT trigger tailoring (removed to avoid wasting tokens)
- Tailoring prompt is detailed: mirrors JD keywords, quantifies achievements, 8192 max tokens, outputs resume + `---COVER LETTER---` separator
- After tailoring, panel re-fetches the job to display the new resume immediately

### Job Search Pipeline
1. `POST /api/search` — tries scrapers in priority order (Apify → RemoteOK → Remotive → Jobicy → Arbeitnow → FindWork)
2. Results scored by `scoreJob()` (0–100) based on title/keyword match
3. Filtered by `matchesLocation()` with `COUNTRY_ALIASES` map (US states, UK cities, etc.)
4. Filtered by job type (with aliases: c2c→contract, full_time→full-time)
5. Filtered by salary min (jobs with no salary info are kept)
6. Saved to `scraped_jobs` (deduplicated by `user_id + url`)

### API Key Security
- All user API keys encrypted with **AES-256-CBC** before storage
- Encryption key: `API_KEY_ENCRYPTION_KEY` env var (falls back to `BETTER_AUTH_SECRET`)
- Keys decrypted only at time of use in `lib/user-settings.ts`

### Auth Flow
- Middleware (`middleware.ts`) checks `better-auth.session_token` cookie
- Public routes: `/`, `/login`, `/register`, `/api/auth/*`
- All other routes require authentication

---

## Deployment

### VPS
```bash
npm run build
npm start  # port 3000, set up Nginx for SSL
```

### Cron for Scheduled Searches
```bash
# Run every hour — uses CRON_SECRET env var
0 * * * * curl -s -H "x-cron-secret: $CRON_SECRET" http://localhost:3000/api/schedule/run
```

---

## File Structure

```
Hireloop/
├── app/
│   ├── layout.tsx
│   ├── page.tsx                        # Landing page
│   ├── globals.css
│   ├── login/page.tsx
│   ├── register/page.tsx
│   ├── profile/page.tsx
│   ├── dashboard/page.tsx
│   ├── search/page.tsx                 # Search + career-ops panel trigger
│   ├── applications/page.tsx
│   ├── cv-generator/page.tsx
│   ├── evaluate/page.tsx
│   ├── settings/
│   └── api/
│       ├── auth/[...all]/route.ts
│       ├── profile/route.ts
│       ├── search/route.ts             # Saves jobs, NO auto-tailoring
│       ├── tailor/[jobId]/route.ts     # On-demand tailoring
│       ├── scraped-jobs/route.ts
│       ├── scraped-jobs/[id]/applied/route.ts
│       ├── scraped-jobs/[id]/status/route.ts
│       ├── evaluate/route.ts
│       ├── generate-cv/route.ts
│       ├── interview-prep/route.ts
│       ├── applications/route.ts
│       ├── usage/route.ts
│       ├── settings/route.ts
│       ├── schedule/route.ts
│       ├── schedule/run/route.ts
│       ├── notifications/route.ts
│       ├── notifications/read/route.ts
│       └── career-ops/
│           ├── job/route.ts            # GET ?url= → tailored resume + profile
│           ├── generate-pdf/route.ts   # POST → PDF binary via career-ops
│           ├── analyze-form/route.ts   # POST → AI form field answers
│           ├── autofill/route.ts       # POST → headed Playwright browser
│           ├── queue/route.ts          # POST → add to career-ops pipeline.md
│           ├── stream/route.ts         # GET SSE → live career-ops file events
│           └── reports/route.ts        # GET/POST → career-ops report files
├── components/
│   ├── nav.tsx
│   ├── ui.tsx
│   ├── session-provider.tsx
│   └── career-ops-panel.tsx           # Apply panel (resume→PDF→analyze→autofill)
├── lib/
│   ├── auth.ts
│   ├── auth-client.ts
│   ├── db.ts
│   ├── ai.ts
│   ├── usage.ts
│   └── user-settings.ts
├── migrations/
│   ├── 001_init.sql
│   ├── 002_add_missing_columns.sql
│   └── 003_add_profiles_and_applications.sql
├── middleware.ts
├── AGENTS.md                           # This file — project reference
├── tailwind.config.ts
├── next.config.mjs
└── package.json
```
