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
- Step 1: Updated `.github/workflows/deploy.yml` so the build step uses dummy `DATABASE_URL: postgresql://hireloop:build@localhost:5432/hireloop` (no `secrets.DB_PASSWORD`), and the VPS server script generates `/var/www/hireloop/.db_password` (`openssl rand -hex 24`, mode 600) if missing/empty, ensures PostgreSQL is running, creates the `hireloop` role and `hireloop` database on every deploy if missing, runs `ALTER ROLE hireloop WITH LOGIN PASSWORD :'db_pass'` as `postgres`, verifies `localhost:5432` TCP reachability as `hireloop`, and writes `.env.production.local` (mode 600) without logging secrets. Verified `bash -n` on extracted server scripts, `tsc --noEmit`, unit tests (272 pass, 0 fail, 20 skipped), and `next build` with dummy `DATABASE_URL`.
- Step 2: Extended `.github/workflows/deploy.yml` (kept the existing GRANT block intact): added `-v ON_ERROR_STOP=1` and `>/dev/null 2>&1` to the Autopilot DB check and added a Better Auth tables DB check connecting as `hireloop` with `APP_DB_URL` (`"user"`, `session`, `account`, `verification`), printing pass or `::warning::` without logging secrets; added a post-PM2-restart auth smoke check polling `http://localhost:3000/api/auth/sign-in/email` (up to 15s for Next.js startup) with `deploy-smoke-check@example.test` and printing pass (401) or `::warning::` (500/other). Verified YAML parsing and `bash -n` on both extracted server scripts, `tsc --noEmit`, and unit tests (`node --experimental-strip-types --test "tests/**/*.test.ts"`: 272 pass, 0 fail, 20 skipped).
- Step 3: Created `lib/health.ts` (`checkDatabaseReachable`, `buildHealthReport`) and updated `app/api/health/route.ts` so `GET /api/health` runs `SELECT 1` and `SELECT 1 FROM "user" LIMIT 1` with a 2500ms timeout (`databaseReachable`), returns HTTP 200 with `ok: true` when reachable or HTTP 503 with `ok: false` when unconfigured/unreachable/failing, and never exposes error text, file paths, or connection strings. Added unit tests in `tests/health.test.ts` (8 tests) and an integration test in `tests/integration/health.itest.ts`. Verified `node --experimental-strip-types --test "tests/**/*.test.ts"` (280 pass, 0 fail, 20 skipped), `tsc --noEmit`, and `tests/integration/health.itest.ts` against `127.0.0.1:54329` (1 pass, 0 fail).

## Next steps
1. Update login and register error handling (`app/login/page.tsx`, `app/register/page.tsx`, and/or `components/auth-shell.tsx` + a shared helper with unit tests) so 5xx or empty/non-JSON auth responses show a clear message (e.g., `"Sign-in is temporarily unavailable. Please try again in a few minutes."`) while preserving the existing design; verify normal sign-up, sign-in, wrong password, and failure handling in a browser on the local dev server, and run all required checks (`npm test`, `tsc --noEmit`, `test:integration`, `next build`, `bash -n`).

## Decisions
- Replaced `secrets.DB_PASSWORD` in `.github/workflows/deploy.yml`'s `Build app` step with the literal dummy `postgresql://hireloop:build@localhost:5432/hireloop` so Next.js build never sees an empty password in the URL or depends on a missing secret.
- Passed `$DB_PASSWORD` to `ALTER ROLE` via `psql -v db_pass="$DB_PASSWORD" << 'EOSQL'` (`:'db_pass'`) rather than inline shell interpolation inside `-c "..."` so special characters are safely SQL-quoted by `psql` and the password never appears in SQL command strings.
- Used `(umask 077 && openssl rand -hex 24 > /var/www/hireloop/.db_password)` and `umask 077` around `.env.production.local` creation (plus `chmod 600`) so neither file is ever briefly world-readable.
- Installed workspace dependencies via `npm ci --legacy-peer-deps` (`node_modules/` was absent in this fresh worktree; gitignored).
- Kept the Better Auth tables check (`"user"`, `session`, `account`, `verification`) as a separate `psql` check alongside the Autopilot tables check (both using `APP_DB_URL` with `-v ON_ERROR_STOP=1` and `>/dev/null 2>&1`) so deploy logs pinpoint which set of tables failed without ever printing connection strings or errors.
- Added a 15-second readiness retry loop (`AUTH_STATUS != "000"`) around the post-PM2-restart `curl -s --max-time 10 -o /dev/null -w '%{http_code}' ... || true` check on `http://localhost:3000/api/auth/sign-in/email` using a 26-char password (`smoke-check-not-a-password`) so PM2 startup latency or min-password validation doesn't cause false failures, and `set -e` never aborts on a connection-refused `curl` exit.
- Extracted health-check logic into pure `lib/health.ts` (no `@/` or `next/server` imports) so `tests/health.test.ts` runs under plain `node --experimental-strip-types --test` without alias hooks.
- Set `ok: databaseReachable` and HTTP status `200` when `databaseReachable` is `true` and `503` when `false`, using a 2500ms `Promise.race` timeout with `.unref()` and `.catch(() => {})` on the query promise so hung sockets/queries neither stall `/api/health` nor cause unhandled rejections.

## Ruled out
- `psql -v db_pass="$DB_PASSWORD" -c "ALTER ROLE ... :'db_pass';"` was rejected because `psql -c` does not perform `:variable` substitution (only stdin/`-f` does).
- `npm ci --offline --legacy-peer-deps` failed because `zod-to-json-schema-3.25.2.tgz` was missing from the local `~/.npm` cache; online `npm ci --legacy-peer-deps` succeeded.
- `curl ... || echo "000"` in the post-PM2 auth check was ruled out because `curl -w '%{http_code}'` already prints `000` on connection failure before exiting non-zero, so `|| echo "000"` would produce `"000\n000"`; `|| true` with `AUTH_STATUS="${AUTH_STATUS:-000}"` avoids that.
- Running a single unguarded `curl` immediately after `pm2 restart hireloop` without waiting for port 3000 was ruled out because PM2 returns before `next start` finishes binding port 3000.
- Returning HTTP 200 with `ok: true` when `databaseReachable` is `false` was ruled out because `curl -sf` and uptime monitors would still treat a broken database as healthy.
- Putting `@/` or `next/server` imports in `lib/health.ts` was ruled out because `npm test` runs without `./tests/helpers/register-alias.mjs`.

## How to run tests
- Unit tests: `node --experimental-strip-types --test "tests/**/*.test.ts"` (or `npm test` outside sandbox; inside the sandbox `npm test` exits 255 before running tests, while invoking `node` directly runs all 300 tests: 280 pass, 20 skipped).
- Typecheck: `node_modules/.bin/tsc --noEmit`
- Integration (requires `BypassSandbox: true` to reach `127.0.0.1:54329`): `DATABASE_URL=postgresql://hireloop@127.0.0.1:54329/hireloop_it_verify API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' npm run test:integration`
- Build (requires network access for `next/font/google` `fonts.googleapis.com`): `NEXT_PUBLIC_APP_URL=http://localhost:3000 BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET='ci-test-secret-min-32-characters-long!!' API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' DATABASE_URL=postgresql://hireloop:hireloop@localhost:5432/hireloop node node_modules/next/dist/bin/next build`
- Workflow server script syntax check: extract `script` fields from `.github/workflows/deploy.yml` with `ruby -ryaml`, replace `${{ ... }}` with `DUMMY_SECRET`, and pipe to `bash -n`.

## Notes for the next agent
- In this environment, `next build` fetches Google Fonts from `fonts.googleapis.com` and fails in the network-isolated sandbox (`BypassSandbox: true` is needed for `next build`).
- `psql` is not installed locally on this Mac, so server-script Postgres commands in `.github/workflows/deploy.yml` are validated statically with `bash -n` and YAML parsing; test Postgres is at `127.0.0.1:54329` for `test:integration` and `e2e` (sandbox blocks loopback TCP, so `BypassSandbox: true` is needed when running commands against `127.0.0.1:54329`).
- `app/api/health/route.ts` now queries Postgres (`SELECT 1` and `SELECT 1 FROM "user" LIMIT 1` with a 2500ms timeout) and returns 503 with `{ ok: false, databaseReachable: false }` when Postgres is unreachable.
- `app/login/page.tsx` and `app/register/page.tsx` both use `authClient` (`lib/auth-client.ts`) and `FieldError` from `components/auth-shell.tsx`. Check `app/forgot-password` / `app/reset-password` too when reviewing auth form error handling, and keep `components/auth-shell.tsx` design intact.
- `lib/auth.ts` includes `"http://localhost:3000"` in `trustedOrigins`, and `middleware.ts` bypasses `/api/auth` (`PUBLIC_PREFIXES`), so `POST http://localhost:3000/api/auth/sign-in/email` from `curl` works without cookies or extra origin headers.

## Relay log
