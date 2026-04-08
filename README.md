# career-ops web

Web interface for the career-ops AI job search pipeline. Evaluate job offers, track applications, and generate tailored CVs.

## Setup

### 1. Supabase

Create a [Supabase](https://supabase.com) project and run the schema in `supabase/schema.sql` via the SQL editor.

### 2. Anthropic OAuth

Register an OAuth application at [console.anthropic.com](https://console.anthropic.com) to get `ANTHROPIC_CLIENT_ID` and `ANTHROPIC_CLIENT_SECRET`. You also need an `ANTHROPIC_API_KEY` for the evaluation and CV generation endpoints.

### 3. Environment variables

Copy `.env.local.example` to `.env.local` and fill in all values:

```bash
cp .env.local.example .env.local
```

Generate a NextAuth secret:

```bash
openssl rand -base64 32
```

### 4. Run locally

```bash
npm install --legacy-peer-deps
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deploy to Vercel

1. Push the `web/` directory (or the whole repo) to GitHub.
2. Import into [Vercel](https://vercel.com). Set the root directory to `web/`.
3. Add all environment variables from `.env.local.example`.
4. Deploy.

## Tech stack

- Next.js 14 (app router)
- TypeScript
- Tailwind CSS (Catppuccin Mocha theme)
- NextAuth.js (Anthropic OAuth)
- Supabase (PostgreSQL)
- Anthropic Claude API (claude-opus-4-5)
