# HANDOFF

STATUS: IN PROGRESS

## Goal
fix login page

Owner's words: "fix login page". Context from diagnosis (do not re-diagnose from scratch):

PROBLEM. On the live site (hireloop.cloud) every sign-up and sign-in fails with HTTP 500 and an empty body: POST /api/auth/sign-in/email with an unknown email returns 500 instead of 401, and POST /api/auth/sign-in/social for github returns 500, while an unknown provider returns a normal 404. Pages load fine. So the app cannot use its Postgres database. The login page UI is not the cause.

LIKELY CAUSE. .github/workflows/deploy.yml builds DATABASE_URL from the GitHub secret DB_PASSWORD, which does not exist, so the URL has an empty password, and the role was created with `CREATE USER hireloop WITH PASSWORD ''` (Postgres clears an empty password, so password login is refused). Second possible cause: tables are created by the postgres admin and the hireloop role has no rights (this branch already adds GRANTs after migrations).

WHAT TO BUILD (this branch is PR #8's branch tip; work only in this repo):
1. In the server script of .github/workflows/deploy.yml, stop depending on the DB_PASSWORD secret. On the server: if /var/www/hireloop/.db_password does not exist, generate a random password (e.g. `openssl rand -hex 24`), write it there with mode 600 (root only). Every deploy: make sure the role and database exist (create if missing, even when psql was already installed), run `ALTER ROLE hireloop WITH LOGIN PASSWORD '<that password>'` as the postgres admin, and write DATABASE_URL in .env.production.local with that password. Never echo the password or the DATABASE_URL into the log. Make sure the hireloop database exists and is reachable on localhost:5432. The GitHub build step may keep a dummy DATABASE_URL (the build does not need a live database); check that it still builds.
2. Keep the existing GRANT block. Extend the existing "DB check" so that, connecting as the app's own user with the app's DATABASE_URL, it also reads the Better Auth tables ("user", session, account, verification) and prints a clear pass or `::warning::` fail line without printing secrets. Add a second check after the pm2 restart: curl the local app's POST /api/auth/sign-in/email with an unknown @example.test email and print whether it returned 401 (good) or 500 (bad) as a pass/`::warning::` line. Do not create accounts.
3. So this cannot hide again: make GET /api/health report a real database check (`databaseReachable`: run `SELECT 1` and a read of the "user" table with a short timeout; never include error text, paths or connection strings in the response). Add or update unit tests.
4. On the login and register pages (app/login, app/register, components/auth-shell.tsx or wherever the forms are), when the auth request fails with a 5xx or an empty/non-JSON body, show a clear message such as "Sign-in is temporarily unavailable. Please try again in a few minutes." instead of nothing or a raw error. Keep the existing design. Check in a browser on the local dev server that normal sign-up, sign-in and a wrong password still behave correctly.

HOW TO TEST. A test Postgres is at 127.0.0.1:54329 (role hireloop, no password, databases hireloop_e2e and hireloop_it_verify). Unit tests: `npm test`. Typecheck: `node_modules/.bin/tsc --noEmit`. Integration: `DATABASE_URL=postgresql://hireloop@127.0.0.1:54329/hireloop_it_verify API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' npm run test:integration`. Build: `NEXT_PUBLIC_APP_URL=http://localhost:3000 BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET='ci-test-secret-min-32-characters-long!!' API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' DATABASE_URL=postgresql://hireloop:hireloop@localhost:5432/hireloop node node_modules/next/dist/bin/next build`. Run `bash -n` on the extracted server script. Use /usr/bin/grep and /usr/bin/sed (the shell has a rewriting hook).

HARD RULES.
- Never push to main, never merge anything, never deploy, never trigger the deploy workflow.
- Do not contact hireloop.cloud or the production server at all, and do not create or change GitHub secrets.
- No real keys, tokens or passwords in code, tests, commits or logs. Do not read or print .env.local.
- No new runtime packages. Do not change user-visible wording of "Run Hireloop".
- No model names in commits. Commit trailer: Co-Authored-By: Claude <noreply@anthropic.com>
- When done: all checks above pass, commit, push this cerebral/... branch to origin (not main, do not open or edit a pull request), and write in HANDOFF.md what was changed, what was verified and what could not be verified without the real server.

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
