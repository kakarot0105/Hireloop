# Hireloop — AI-Powered Job Search Command Center

> For students and job seekers: upload your resume once, search for jobs, and get tailored resumes for every job found. 5 free uses, then bring your own API key.

---

## Quick Start (Development)

```bash
# 1. Install dependencies
npm install --legacy-peer-deps

# 2. Set up environment (copy and fill in)
cp .env.example .env.local

# 3. Run database migrations (PostgreSQL required)
psql $DATABASE_URL < migrations/001_init.sql
psql $DATABASE_URL < migrations/002_add_missing_columns.sql
psql $DATABASE_URL < migrations/003_add_profiles_and_applications.sql

# 4. Start dev server
npm run dev
```

### Required Environment Variables

```env
DATABASE_URL=postgresql://user:password@localhost:5432/hireloop
BETTER_AUTH_SECRET=your-secret-key-min-32-chars
BETTER_AUTH_URL=http://localhost:3000

# AI (at least one required for free tier)
GROQ_API_KEY=gsk_...

# Job scraping (optional — fallback scrapers work without keys)
APIFY_API_KEY=apify_api_...

# Optional
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
RESEND_API_KEY=re_...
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
| AI | Groq (default/free), OpenAI, Anthropic, Kimi/Moonshot |
| Scraping | Apify (LinkedIn, Glassdoor, Google Jobs), Remotive, Jobicy |

---

## User Flow

```
Register → Upload Resume (Profile) → Set Preferences → Search Jobs
    → Auto-Tailored Resumes for ALL results
    → Copy Resume + Apply Now → Track Status (Applied/Interview/Offer)
    → Add Notes → Interview Prep (AI-generated)
```

---

## Architecture Overview

### Pages (app/)

| Route | File | Purpose |
|-------|------|---------|
| `/` | `app/page.tsx` | Landing page (features, how-it-works) |
| `/login` | `app/login/page.tsx` | Login (email + GitHub OAuth) |
| `/register` | `app/register/page.tsx` | Registration → redirects to /profile |
| `/profile` | `app/profile/page.tsx` | **Resume upload + job preferences** (target role, skills, location, salary, experience level). Onboarding banner for new users. |
| `/dashboard` | `app/dashboard/page.tsx` | Stats overview (total/applied/interview/offers), free tier usage bars, job table |
| `/search` | `app/search/page.tsx` | Job search form + results. Triggers auto-tailoring. |
| `/applications` | `app/applications/page.tsx` | **Main work hub**: view tailored resumes, copy to clipboard, apply now button, status tracking (new→saved→applied→interview→offer/rejected), notes, tabbed filtering |
| `/cv-generator` | `app/cv-generator/page.tsx` | Manual CV generation from job description |
| `/evaluate` | `app/evaluate/page.tsx` | AI job evaluation (A-F scoring) |
| `/settings` | `app/settings/page.tsx` | API key management (encrypted with AES-256-CBC) |

### API Routes (app/api/)

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/auth/[...all]` | * | Better Auth catch-all |
| `/api/profile` | GET/POST | Resume + preferences CRUD |
| `/api/search` | POST | Job search (Apify → Remotive → Jobicy fallback) |
| `/api/tailor/[jobId]` | POST | Generate tailored resume + cover letter for a job |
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

### Core Libraries (lib/)

| File | Purpose |
|------|---------|
| `lib/auth.ts` | Better Auth config (PostgreSQL + social providers) |
| `lib/auth-client.ts` | Client-side auth hooks (useSession, signIn, signOut) |
| `lib/db.ts` | PostgreSQL connection pool (singleton via `getPool()`) |
| `lib/ai.ts` | AI client factory + AES-256-CBC key encryption/decryption |
| `lib/usage.ts` | Freemium usage tracking (search, CV, evaluate, tailor, interview prep) |
| `lib/user-settings.ts` | Retrieve + decrypt user API keys from DB |

### Database Schema

6 tables in `migrations/`:

| Table | Key Columns |
|-------|-------------|
| `profiles` | `user_id` (unique), `resume_text`, `target_role`, `preferred_locations`, `experience_level`, `desired_salary`, `skills` |
| `user_settings` | `user_id`, encrypted API keys (`ai_api_key_encrypted`, `apify_api_key_encrypted`, etc.), `ai_provider`, `ai_model` |
| `user_usage` | `user_id`, `search_count`, `cv_generate_count`, `evaluate_count`, `tailor_count`, `interview_prep_count` |
| `scraped_jobs` | `user_id`, `title`, `company`, `url` (unique per user), `tailored_resume`, `cover_letter`, `status`, `notes`, `applied_at`, `score` |
| `job_schedules` | `user_id`, `role`, `location`, `frequency`, `next_run_at` |
| `notifications` | `user_id`, `message`, `link`, `is_read` |
| `applications` | `user_id`, `company`, `role`, `score`, `evaluation_report`, `cv_content` |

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
Usage bypassed when user has their own key.

**⚠️ TESTING MODE:** Limits are currently set to 999 in `lib/usage.ts` and `app/api/tailor/[jobId]/route.ts`. Change back to 5 before production:

---

## Key Implementation Details

### Auto-Tailoring Pipeline
1. User searches for jobs → `POST /api/search`
2. Jobs saved to `scraped_jobs` table (deduplicated by `user_id + url`)
3. For each saved job, `POST /api/tailor/{jobId}` is called (non-blocking)
4. Tailor API reads resume from `profiles.resume_text` (NOT applications table)
5. AI generates tailored resume + cover letter → saved to `scraped_jobs`
6. Notification created when ready

### API Key Security
- All user API keys encrypted with **AES-256-CBC** before storage
- Encryption key: `BETTER_AUTH_SECRET` (first 32 bytes)
- Keys decrypted only at time of use in `lib/user-settings.ts`
- Never logged or returned in API responses

### Job Deduplication
- Unique constraint on `(user_id, url)` in `scraped_jobs`
- `ON CONFLICT (user_id, url) DO NOTHING` in all INSERT queries
- In-memory dedup by URL in search results before DB insert

### Auth Flow
- Middleware (`middleware.ts`) checks `better-auth.session_token` cookie
- Public routes: `/`, `/login`, `/register`, `/api/auth/*`
- All other routes require authentication
- API routes use `auth.api.getSession({ headers: await headers() })`

---

## Deployment

### VPS (Recommended)
```bash
npm run build
npm start          # Runs on port 3000
# Set up Nginx reverse proxy for SSL
```

### Cron for Scheduled Searches
```bash
# Run every hour
0 * * * * curl -s -H "x-cron-secret: hireloop_cron_2024" http://localhost:3000/api/schedule/run
```

### Important Notes
- `auth-client.ts` has a hardcoded fallback IP (`216.250.127.240`) — update or use `BETTER_AUTH_URL` env var
- Database migrations are in `migrations/` (run in order: 001, 002, 003)
- The `supabase/` folder is just for SQL files — no actual Supabase dependency

---

## File Structure

```
Hireloop/
├── app/
│   ├── layout.tsx                      # Root layout
│   ├── page.tsx                        # Landing page
│   ├── globals.css                     # Tailwind + scrollbar styles  
│   ├── login/page.tsx
│   ├── register/page.tsx
│   ├── profile/page.tsx                # Resume + preferences
│   ├── dashboard/page.tsx              # Stats + usage
│   ├── search/page.tsx                 # Job search
│   ├── applications/page.tsx           # Copy/Apply/Track hub
│   ├── cv-generator/page.tsx
│   ├── evaluate/page.tsx
│   ├── settings/
│   │   ├── page.tsx                    # Old settings (legacy)
│   │   └── settings-page-client.tsx    # New settings with tabs
│   └── api/
│       ├── auth/[...all]/route.ts
│       ├── profile/route.ts
│       ├── search/route.ts
│       ├── tailor/[jobId]/route.ts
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
│       └── notifications/read/route.ts
├── components/
│   ├── nav.tsx                         # Navigation (links: Dashboard, Profile, Search, Applications, Settings)
│   ├── ui.tsx                          # Design system (Button, Card, Badge, Table, etc.)
│   └── session-provider.tsx
├── lib/
│   ├── auth.ts                         # Better Auth config
│   ├── auth-client.ts                  # Client hooks
│   ├── db.ts                           # PG pool singleton
│   ├── ai.ts                           # AI client factory + encryption
│   ├── usage.ts                        # Usage tracking
│   └── user-settings.ts               # Decrypt user keys
├── types/index.ts                      # Application type
├── migrations/
│   ├── 001_init.sql                    # Core tables
│   ├── 002_add_missing_columns.sql     # Settings columns
│   └── 003_add_profiles_and_applications.sql  # Profiles, prefs, notes, dedup
├── middleware.ts                       # Auth guard
├── tailwind.config.ts                  # Catppuccin Mocha palette
├── next.config.mjs
└── package.json
```
