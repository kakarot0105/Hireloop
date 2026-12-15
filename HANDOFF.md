# HANDOFF

STATUS: IN PROGRESS

## Goal
Make Hireloop work for a new tester with no setup: they sign up and can use it without adding any AI key. Do it by sharing the site owner's free AI keys across several providers on the server, then update the privacy page so it names every AI service a resume can reach. Add the result to the open tester-fix pull request. Repo: this git worktree of kakarot0105/Hireloop (Next.js 14, TypeScript strict with target es2017 so no regex lookbehind and no String.matchAll).

HARD RULES (never break any of these):
- Never push to, merge into or commit on `main`, never merge any pull request, never deploy (merging to main deploys hireloop.cloud).
- Never send anything to a real career site or submit a real job application.
- Never print, log, copy or commit an API key, a password or the contents of any .env file. Tests use fake keys only.
- Never edit files in /Users/bulmanik/Documents/GitHub/Hireloop (the main checkout) or the other hl-fix-* worktrees.
- No new npm packages. No paid AI: only free tiers. Keep the LLM7 keyless service in the free pool (do not set AUTOPILOT_SHARED_KEYLESS=0 anywhere).
- If you cannot verify a provider's base URL or model id from its official docs, keep it configurable through an environment variable and list it as unverified in the pull request.
- Commit messages and the pull request must not name any AI model. End every commit message with a blank line and then: Co-Authored-By: Claude <noreply@anthropic.com>

The owner's decisions: keep all AI services; testers should not need their own keys; the owner adds his free keys himself on the live site, through the app's own AI keys page, NOT as GitHub secrets, so he can add, change or remove them at any time without a redeploy.

STEPS
1. Read lib/ai-router.ts, lib/ai-providers.ts and the AI keys page and API (app/autopilot/keys/page.tsx, app/api/autopilot/keys/route.ts). Today a user with no keys of their own gets FREE_APPLICATIONS = 2 applications in total from a shared pool of LLM7 (keyless) plus the server's GROQ_API_KEY.
2. Owner's keys become the shared pool. The server env var HIRELOOP_OWNER_EMAIL names the owner's account (compare case-insensitively with the signed-in user's email; unset means no owner). The keys the owner saves on the normal AI keys page (stored encrypted exactly like every user's keys, never sent back to any browser) are used for every user who has no working key of their own. Shared pool order: the owner's saved keys (every provider he saved, rotating and falling back the same way the router already does for a user's own keys), then the server's GROQ_API_KEY env key if set, then LLM7 (keyless) last. A Gemini key is used for the pool only if the owner ticked its opt-in. When the owner is signed in, the AI keys page shows one plain line: "Your keys are also used for testers who have not added their own." Testers never see the owner's keys, which provider they are on, or anything about them beyond the provider names on the privacy page. Write an integration test proving a tester's run uses the owner's key and that no API route ever returns the owner's key or its last characters to another user.
   Also add Cerebras and Mistral to lib/ai-providers.ts as OpenAI-compatible providers (check base URL and free-tier model ids against their official docs; keep them overridable by env; fill in trainsOnPrompts honestly from each provider's published data policy, true when unclear) so the owner and users can add keys for them on the AI keys page.
3. Replace the lifetime limit of 2 with a daily allowance: a user with no keys of their own gets HIRELOOP_SHARED_APPS_PER_DAY tailored applications per day from the shared pool (default 5), and the whole site uses at most HIRELOOP_SHARED_DAILY_CAP per day (default 150) so the owner's free limits are not burned in one day. Count from the data the app already stores; add a migration only if needed, numbered after the existing ones. When the allowance or the cap is reached, the run stops with a clear message that says when it resets and that adding a free key lifts the limit. Update every place that shows "2 free applications" (dashboard, onboarding, keys page, landing page, emails) to the new wording. Users with their own keys are unchanged.
4. .github/workflows/deploy.yml: pass HIRELOOP_OWNER_EMAIL from a GitHub secret of that name into the server env the same way GROQ_API_KEY is passed (an empty secret must not break the deploy). Do not add GitHub secrets for provider keys. List HIRELOOP_OWNER_EMAIL and the two new limits in .env.example with placeholder values (owner@example.com).
5. Privacy page (app/privacy/page.tsx): rewrite the "AI services" part so it says, in plain short sentences, that without your own key your resume goes to the shared free services (build this list from lib/ai-providers.ts, each with whether it may use the data it receives for training, from its trainsOnPrompts flag), and that with your own keys it goes only to the services you added; Google Gemini only after its opt-in. Keep the rest of the page. Make the onboarding consent text, the AI keys page and the landing page say the same thing, and make the consent text link to /privacy.
6. Tests: unit tests in tests/ai-router.test.ts (or a new file) for the pool order, skipping providers without a server key, the per-user daily allowance, the site-wide cap and the stop message. Then all must pass: node_modules/.bin/tsc --noEmit; npm test; DATABASE_URL=postgresql://hireloop@127.0.0.1:54329/hireloop_it_main API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' npm run test:integration (apply any new migration to hireloop_it_main and hireloop_e2e first, see below); and the build:
   NEXT_PUBLIC_APP_URL=http://localhost:3000 BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET='ci-test-secret-min-32-characters-long!!' API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' DATABASE_URL=postgresql://hireloop:hireloop@localhost:5432/hireloop node node_modules/next/dist/bin/next build
   Test Postgres: Colima VM, 127.0.0.1:54329, role hireloop. Apply a migration with: colima ssh --profile default -- sudo chroot /srv/pgroot su postgres -c "psql -h 127.0.0.1 -p 54329 -U hireloop -d <db> -q" < migrations/<file>.sql
7. Browser check: start the app with HL_REPO="$(pwd)" HL_PORT=3413 bash /private/tmp/claude-501/s/657253280647/scratchpad/e2e/start-e2e.sh in the background (only GROQ_API_KEY is set there, so the pool is LLM7 plus Groq; preload blocks other outside hosts, which is fine). With Playwright (require it from career-ops/node_modules): sign up a new @example.test account, upload tests/fixtures/resume/sample.pdf in onboarding, finish with consent, press Run now WITHOUT adding any key, and check the run tailors at least one application and the page shows the daily free allowance. Open /privacy signed out and check every shared provider is listed. Save screenshots in .relay/screens/ (not committed). Stop the server.
8. Add these commits to the open draft pull request: find it with gh pr list --state open --base main --json number,headRefName, then git push origin HEAD:<headRefName> as a fast-forward (never force). Add a "Free tier with no setup" section to the pull request body with gh pr edit: what changed; that the owner adds one GitHub secret, HIRELOOP_OWNER_EMAIL (the email of his Hireloop account), and then saves his free AI keys on the live site's AI keys page; the defaults; and what is unverified. Do not merge it. If no open pull request exists, write that in HANDOFF.md and stop without pushing.
9. Then set STATUS: DONE in HANDOFF.md.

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
