# Hireloop

Hireloop — Your AI-powered job search command center. Search jobs, evaluate offers, and generate tailored CVs with your own API keys.

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-14-black?style=flat&logo=next.js" />
  <img src="https://img.shields.io/badge/TypeScript-5.0-blue?style=flat&logo=typescript" />
  <img src="https://img.shields.io/badge/Tailwind-Catppuccin-green?style=flat" />
  <img src="https://img.shields.io/badge/Better--Auth-1.0-orange?style=flat" />
</p>

## Features

- **🔍 Smart Job Search** — Scrape LinkedIn & Indeed simultaneously
- **📝 Tailored CVs** — Generate ATS-optimized resumes for each job
- **⚡ Job Evaluation** — Get A-F scores with pros/cons analysis
- **🤖 Auto-Tailoring** — Every saved job gets a custom resume
- **⏰ Scheduled Searches** — Automated daily/weekly job searches
- **🔐 Bring Your Own Keys** — Use your own AI provider API keys
- **🎁 Free Tier** — 5 free searches, CVs, and evaluations to get started

## Freemium Model

**Free Tier (No API key required):**
- 5 job searches
- 5 CV generations
- 5 job evaluations

**After Free Tier:**
Add your own API keys in Settings to continue:
- Any AI provider (Groq, OpenAI, Anthropic, Kimi, etc.)
- Any job scraper (Firecrawl, Apify)
- Unlimited usage with your own keys

## Tech Stack

- **Framework:** Next.js 14 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS (Catppuccin Mocha theme)
- **Auth:** Better Auth (email/password + OAuth)
- **Database:** PostgreSQL (any provider: Supabase, Railway, Neon, local)
- **AI Providers:** Groq, OpenAI, Anthropic, Kimi/Moonshot (bring your own)
- **Job Scraping:** Firecrawl, Apify

## Quick Start

### 1. Database Setup

You need a PostgreSQL database. Options:
- **Supabase:** Create free project at [supabase.com](https://supabase.com)
- **Railway:** `railway add postgres`
- **Local:** `brew install postgresql`

Run the migrations:
```bash
psql $DATABASE_URL < supabase/migrations/001_init.sql
```

### 2. Environment Variables

Copy the example and fill in your values:

```bash
cp .env.local.example .env.local
```

Required variables:
```env
# Database
DATABASE_URL=postgresql://user:password@localhost:5432/hireloop

# Auth
BETTER_AUTH_SECRET=$(openssl rand -base64 32)
BETTER_AUTH_URL=http://localhost:3000

# API Key Encryption (generate once)
API_KEY_ENCRYPTION_KEY=$(openssl rand -base64 32)
```

Optional server defaults (users can override with their own keys):
```env
GROQ_API_KEY=gsk_xxx
ANTHROPIC_API_KEY=sk-ant-xxx
FIRECRAWL_API_KEY=fc_xxx
```

### 3. Install & Run

```bash
npm install --legacy-peer-deps
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### 4. First Time Setup

1. **Register** a new account
2. **Go to Settings** → Add your API keys:
   - Groq API key (free tier available)
   - Firecrawl API key (500 credits free/month)
   - Optional: Anthropic for advanced evaluations
3. **Search for jobs** — Try "Senior Software Engineer" in "Remote"
4. **View Applications** — See auto-tailored resumes for each job

## Deployment

### VPS (Recommended)

1. **Clone repo on your VPS**
2. **Set environment variables**
3. **Run migrations:**
   ```bash
   psql $DATABASE_URL < supabase/migrations/001_init.sql
   ```
4. **Build & start:**
   ```bash
   npm ci --legacy-peer-deps
   npm run build
   npm start
   ```

### GitHub Actions → VPS

Add these secrets to your GitHub repo:
- `DATABASE_URL`
- `BETTER_AUTH_SECRET`
- `API_KEY_ENCRYPTION_KEY`
- `SSH_PRIVATE_KEY`
- `VPS_HOST`

### Vercel (Serverless)

1. Push to GitHub
2. Import to Vercel
3. Add environment variables
4. Deploy

⚠️ **Note:** Scheduled searches need a cron job on VPS (Vercel has timeout limits).

## API Providers

Users can bring their own API keys:

| Provider | Use Case | Free Tier |
|----------|----------|-----------|
| **Groq** | CV generation, job evaluation | ✅ 14k tokens/min |
| **Firecrawl** | Job scraping (LinkedIn & Indeed) | ✅ 500 credits/month |
| **Apify** | Job scraping (LinkedIn Jobs Scraper) | ✅ $5 credits/month |
| **Anthropic** | Advanced evaluations | ❌ Pay per use |
| **OpenAI** | Alternative to Groq | ❌ Pay per use |
| **Kimi** | Alternative (Moonshot) | ❌ Pay per use |

## Database Schema

Core tables:
- `applications` — Manual job evaluations
- `scraped_jobs` — Jobs from search with auto-tailored resumes
- `user_settings` — User API keys (encrypted)
- `scheduled_searches` — Automated search configs
- `notifications` — User notifications

See `supabase/migrations/001_init.sql` for full schema.

## Architecture

```
User → Next.js App → Better Auth → PostgreSQL
                ↓
         User API Keys (encrypted)
                ↓
    ┌───────────┼───────────┐
    ↓           ↓           ↓
   Groq    Firecrawl   Anthropic
    ↓           ↓           ↓
 Tailored   Job Search   Evaluation
   CVs
```

## License

MIT

---

Built with ❤️ for job seekers who want to apply smarter, not harder.
