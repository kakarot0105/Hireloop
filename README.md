# Hireloop

AI-powered job search command center: upload your resume once, search jobs, and apply with on-demand tailored resumes via the career-ops panel.

## Features

- **Smart Job Search** — Apify + free scrapers (RemoteOK, Remotive, Jobicy, Arbeitnow, FindWork, …)
- **On-demand Tailored Resumes** — generated only when you click Generate in career-ops (no wasted tokens on search)
- **Job Evaluation** — A–F scores with pros/cons
- **Interview Prep** — role, behavioral, and company questions from your resume
- **career-ops Apply Flow** — PDF download → form analysis → headed Playwright autofill
- **Applications Tracker** — status, notes, CSV export
- **Scheduled Searches** — daily/weekly cron-backed runs
- **Bring Your Own Keys** — Groq / OpenAI / Anthropic (AES-256-CBC encrypted)
- **Free Tier** — limited free uses, then your own API key

## Quick Start

```bash
npm install --legacy-peer-deps
cp .env.example .env.local   # or .env

# PostgreSQL migrations
psql $DATABASE_URL < migrations/001_init.sql
psql $DATABASE_URL < migrations/002_add_missing_columns.sql
psql $DATABASE_URL < migrations/003_add_profiles_and_applications.sql
psql $DATABASE_URL < migrations/004_better_auth.sql

# career-ops (PDF + autofill)
npm run setup:career-ops

npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### Required env

```env
DATABASE_URL=postgresql://user:password@localhost:5432/hireloop
BETTER_AUTH_SECRET=your-secret-key-min-32-chars
BETTER_AUTH_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000
API_KEY_ENCRYPTION_KEY=your-32-char-encryption-key
GROQ_API_KEY=gsk_...   # free-tier AI
```

Optional: `APIFY_API_KEY`, `FIRECRAWL_API_KEY`, OAuth keys, `CAREER_OPS_PATH`, `HIRELOOP_FREE_TIER_LIMITS=production`.

See `AGENTS.md` for full architecture, routes, and apply-flow details.

## User flow

Register → Profile (resume) → Search → **career-ops** → Generate tailored resume → PDF → Analyze form → Auto-fill → Track status. Use **Interview Prep** from Applications when you land interviews.

## Tech stack

Next.js 14 · TypeScript · Tailwind (Catppuccin Mocha) · Better Auth · PostgreSQL · Groq/OpenAI/Anthropic · Playwright (career-ops)

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm start` | Serve build |
| `GET /api/health` | Liveness + career-ops readiness |
