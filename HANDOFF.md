# HANDOFF

STATUS: IN PROGRESS

## Goal
Design pass: make Hireloop look and feel outstanding before real users arrive. Repo: this git worktree of kakarot0105/Hireloop (Next.js 14 App Router, Tailwind, TypeScript strict with target es2017). Today the pages are plain stacks of cards and form boxes in system fonts. The goal is a distinctive, polished product that a first-time tester remembers, without changing what any page does.

HARD RULES (never break any of these):
- Never push to, merge into or commit on `main`, never merge any pull request, never deploy (merging to main deploys hireloop.cloud).
- Never send anything to a real career site or submit a real job application.
- Never print, log, copy or commit an API key, a password or the contents of any .env file.
- Never edit files in /Users/bulmanik/Documents/GitHub/Hireloop (the main checkout) or the other hl-fix-* worktrees.
- No new npm packages. next/font (part of Next) is allowed. Motion is CSS only (keyframes, transitions, animation-delay); every animation must stop under prefers-reduced-motion: reduce.
- Do not change behaviour: same routes, same API calls, same form fields and names, same validation, same data shown. Visual and layout changes only, plus better empty, loading and error states. If a test asserts on text, keep that text.
- Keep the Catppuccin Mocha dark palette (tailwind.config ctp colors). You may add Catppuccin Mocha colors that are missing (crust #11111b, mantle #181825, surface2 #585b70, overlay1 #7f849c, overlay2 #9399b2, subtext1 #bac2de, teal #94e2d5, sky #89dceb, sapphire #74c7ec, maroon #eba0ac, pink #f5c2e7, flamingo #f2cdcd, rosewater #f5e0dc). Text must meet WCAG AA contrast (4.5:1 for body text, 3:1 for large text and UI borders).
- Commit messages and the pull request must not name any AI model. End every commit message with a blank line and then: Co-Authored-By: Claude <noreply@anthropic.com>

DESIGN DIRECTION (commit to it; do not water it down into generic cards):
"Flight deck." Hireloop runs job applications on autopilot, so the signed-in app should feel like a calm, precise instrument panel: dark layered surfaces (crust, mantle, base), hairline borders, status lights, big tabular numbers, and one strong accent (mauve) with peach for "needs you" and green for "done". Refined, not busy: generous spacing, a strict 8 px grid, few colors at a time.
- Type: load with next/font/google in app/layout.tsx and expose as CSS variables used by Tailwind fontFamily: display "Bricolage Grotesque" (headings, big numbers), body "Hanken Grotesk", mono "JetBrains Mono" (counts, scores, timestamps, keys, status codes; use tabular-nums). Never Inter, Roboto, Arial or Space Grotesk. Clear scale: page titles large and tight-tracked, section labels small uppercase mono with wide tracking.
- Atmosphere: a very subtle grain overlay (inline SVG noise as a data URI in globals.css, low opacity) and one or two soft radial glows (mauve, blue) behind page headers, never behind body text. Cards are layered surfaces with a 1 px border and an inner top highlight, not drop-shadow blobs.
- Motion: one orchestrated entrance per page (sections fade and rise in with staggered animation-delay, about 40 to 60 ms apart), a breathing status light while a run is in progress, smooth 150 to 200 ms hover and focus transitions, number changes that do not jump layout. Nothing loops except the live status light.
- Build shared pieces in components/ui.tsx (or a new components/ file) and reuse them: PageHeader (eyebrow label, title, one-line subtitle, actions), Panel, StatTile (label, big mono number, small delta or note), StatusLight (idle, running, needs you, error), StatusChip, ScoreRing (SVG ring for the ATS score), Monogram (company initial in a tinted rounded square), EmptyState (icon drawn in inline SVG, one sentence, one action), Skeleton, Notice (info, warn, error, success), Stepper. Inline SVG icons only (no icon package).

PAGES (in this order; finish and screenshot each before the next):
1. Top menu (components/nav.tsx): slim bar on a translucent mantle background with backdrop blur and a hairline bottom border; wordmark in the display font; the active link marked with an accent underline that animates; "More" menu and mobile menu restyled to match. Keep everything from the last fix: no wrapping, no sideways scroll at 375, 768, 1024, 1280 px, aria attributes, Escape to close.
2. Run Hireloop dashboard (app/autopilot/page.tsx, components/autopilot-ui.tsx): a header strip with the big on/off switch, a StatusLight and one sentence of state ("Running, next check in 12 min" / "Paused" / "3 need you"), and Run now. Below it a row of StatTiles for today (found, tailored, filled, needs you) and the free daily allowance as a slim meter. Then a "Needs you" priority list (peach accent) with the action for each item up front. Then recent applications as rows with Monogram, company and role, ScoreRing, StatusChip and time, opening the existing detail view; the tailored resume, cover note and filled-form screenshot in that view get a clean reading layout. Designed empty state for a new user, skeletons while loading.
3. Onboarding (app/onboarding/page.tsx): a vertical Stepper rail on desktop (top bar on mobile) showing the four steps and progress; one focused panel per step; the resume upload as a large drop zone with clear file-type and size hints and a parsed-text preview; consent step readable and calm with the privacy link; a short, satisfying finish screen leading to the dashboard.
4. AI keys page (app/autopilot/keys/page.tsx): provider cards in a grid with a StatusLight (working, not added, rejected, opt-in needed), the steps to get a key as a numbered list, the key input in mono, Test and Save buttons with inline progress and result; a capacity summary at the top (applications per day across saved keys, plus the free daily allowance).
5. Sign in, sign up, forgot password, reset password (app/login, app/register, app/forgot-password, app/reset-password): split layout on desktop: a brand panel (wordmark, one-line promise, a small animated "resume moving through Tailor, Check, Apply" motif in CSS/SVG, the grain and glow) and the form panel; single column on mobile. Labels above inputs, visible focus rings, errors inline under the field.
6. Settings (app/settings), privacy (app/privacy), and the older pages reachable from the menu (dashboard, applications, search, profile, interview prep, evaluate, CV generator): apply the shared PageHeader, Panel, typography and spacing so nothing looks left behind. Lighter touch here; no layout rewrites of the older tools.
7. Landing page (app/page.tsx): keep its structure and the hero canvas; switch it to the new fonts, tighten spacing, and make sure it feels like the same product as the app. Change the canvas font strings in components/hero-scene.tsx to the display font variable.

CHECK AND ITERATE:
- After each page, start the app with HL_REPO="$(pwd)" HL_PORT=3413 bash /private/tmp/claude-501/s/657253280647/scratchpad/e2e/start-e2e.sh in the background (it starts local fixture job boards; Google Fonts and the Groq API are allowed, other outside hosts are blocked) and use Playwright (require it from career-ops/node_modules) to screenshot the page at 375, 768 and 1280 px wide into .relay/screens/<page>-<width>.png (not committed). For signed-in pages, sign up a new @example.test account, finish onboarding with tests/fixtures/resume/sample.pdf, and press Run now once so the dashboard has real rows. Look at every screenshot yourself and fix: text overflow or clipping, anything misaligned to the grid, sideways scroll, contrast below AA (compute it for the colors you used), tap targets under 44 px on mobile, anything that still looks like a plain default form. Iterate until each page passes. Stop the dev server between runs.
- Keep a short "Design notes" section in HANDOFF.md: fonts, tokens, shared components, and which pages are done, so the next agent continues the same direction instead of starting a new one.
- Checks; all must pass at the end: node_modules/.bin/tsc --noEmit; npm test; and the build:
  NEXT_PUBLIC_APP_URL=http://localhost:3000 BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET='ci-test-secret-min-32-characters-long!!' API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' DATABASE_URL=postgresql://hireloop:hireloop@localhost:5432/hireloop node node_modules/next/dist/bin/next build

FINISH:
1. Add the commits to the open draft pull request: find it with gh pr list --state open --base main --json number,headRefName, then git push origin HEAD:<headRefName> as a fast-forward (never force). Add a "Design pass" section to the pull request body with gh pr edit: the direction, fonts, shared components, pages changed, and that behaviour is unchanged. Do not merge it. If no open pull request exists, write that in HANDOFF.md and stop without pushing.
2. Copy the final 1280 px and 375 px screenshots of the dashboard, onboarding, AI keys, sign in and landing page to /private/tmp/claude-501/s/657253280647/scratchpad/design-shots/ (create it) so the owner can review them.
3. Then set STATUS: DONE in HANDOFF.md.

## Done
- **Step 1 — Design foundation (tokens, fonts, atmosphere, shared UI primitives):**
  - `tailwind.config.ts`: Added missing Catppuccin Mocha colors (`crust`, `mantle`, `surface2`, `overlay1`, `overlay2`, `subtext1`, `teal`, `sky`, `sapphire`, `maroon`, `pink`, `flamingo`, `rosewater`) and `fontFamily` tokens (`display`, `sans`, `mono`).
  - `app/layout.tsx`: Loaded `Bricolage_Grotesque` (`--font-display`), `Hanken_Grotesk` (`--font-sans`), and `JetBrains_Mono` (`--font-mono`) via `next/font/google`; set `bg-ctp-crust font-sans` on `<body>` and added the `.flight-grain` overlay.
  - `app/globals.css`: Added subtle inline-SVG grain overlay (`.flight-grain`), radial header glow (`.flight-header-glow`), one-shot entrance keyframes (`flight-enter`, `.animate-enter`, `.enter-delay-1`..`5`), breathing status-light animation (`.animate-status-breathe`), and `@media (prefers-reduced-motion: reduce)` reset stopping all animations and transitions.
  - `components/ui.tsx`: Refined `Button`, `Card`, `Badge`, `Textarea`, `Input`, `Label`, `Table*` to match the Flight Deck palette, hairline borders, inner top highlights, and AA contrast; added shared primitives `PageHeader`, `Panel`, `StatTile`, `StatusLight`, `StatusChip`, `ScoreRing`, `Monogram`, `EmptyState`, `Skeleton`, `Notice`, and `Stepper` (inline SVG icons only).
  - `components/autopilot-ui.tsx`: Re-exported `Notice` from `@/components/ui` and updated `Select`, `Switch`, `Checkbox`, `Spinner` to match Flight Deck tokens and focus rings.
  - Verified with `node_modules/.bin/tsc --noEmit` (pass) and `npm test` (282/282 pass).

## Next steps
1. **Top menu (`components/nav.tsx`):** Restyle as a slim translucent `mantle` bar with backdrop blur and hairline bottom border; display-font wordmark; animated accent underline on active links; restyled "More" dropdown, notification popover, and mobile menu. Verify with `start-e2e.sh` + Playwright screenshots at 375, 768, 1024, 1280 px (no wrapping, no sideways scroll, aria attributes, Escape to close, >= 44px mobile tap targets).
2. **Run Hireloop dashboard (`app/autopilot/page.tsx`, `components/autopilot-ui.tsx`):** Redesign with `PageHeader`, flight-deck header strip (big switch, `StatusLight`, state sentence, Run now), `StatTile` row (`tabular-nums`), slim daily allowance meter, "Needs you" priority list (peach accent, action up front), recent application rows with `Monogram`, `ScoreRing`, `StatusChip`, and clean reading layout inside `ResumeModal`, plus `EmptyState` and `Skeleton` loading state. Screenshot & verify at 375, 768, 1280 px (sign up `@example.test`, finish onboarding with `tests/fixtures/resume/sample.pdf`, press Run now once).
3. **Onboarding (`app/onboarding/page.tsx`):** Vertical `Stepper` rail on desktop / horizontal bar on mobile; one focused `Panel` per step; large drop zone with file-type/size hints and parsed-text preview; calm readable consent step with privacy link; concise finish confirmation screen leading to `/autopilot`. Screenshot & verify at 375, 768, 1280 px.
4. **AI keys page (`app/autopilot/keys/page.tsx`):** Capacity summary `Panel` at the top (daily apps across saved keys + free daily allowance meter) and provider cards in a grid using `StatusLight` (`ok`, `idle`, `error`, `needs_you` for opt-in), `StatusChip`, numbered setup steps, mono key input, inline test/save status. Screenshot & verify at 375, 768, 1280 px.
5. **Auth pages (`app/login/page.tsx`, `app/register/page.tsx`, `app/forgot-password/page.tsx`, `app/reset-password/page.tsx`):** Desktop split layout with Flight Deck brand panel (wordmark, one-line promise, animated CSS/SVG "resume moving through Tailor, Check, Apply" motif, grain & glow) + form panel; single column on mobile; labels above inputs, visible focus rings, inline field errors. Screenshot & verify at 375, 768, 1280 px.
6. **Settings, privacy, and older pages (`app/settings/settings-page-client.tsx`, `app/settings/delete-account-section.tsx`, `app/privacy/page.tsx`, `app/dashboard/page.tsx`, `app/applications/page.tsx`, `app/search/page.tsx`, `app/profile/page.tsx`, `app/interview-prep/page.tsx`, `app/evaluate/page.tsx`, `app/cv-generator/page.tsx`):** Light-touch pass applying `PageHeader`, `Panel`, typography (`font-display`, `font-mono tabular-nums`), and spacing without rewriting tool layouts or changing behaviour. Screenshot & verify key pages.
7. **Landing page (`app/page.tsx`, `components/hero-scene.tsx`):** Keep structure and 3D hero canvas; update canvas font strings in `components/hero-scene.tsx` to read `--font-display` / `--font-mono`; switch landing page to `font-display` / `font-sans` / `font-mono`, tighten spacing, align borders/glow with the signed-in Flight Deck. Screenshot & verify at 375, 768, 1280 px.
8. **Final verification & PR update:** Run `node_modules/.bin/tsc --noEmit`, `npm test`, and the production `next build`; copy final 1280 px and 375 px screenshots of dashboard, onboarding, AI keys, sign in, and landing page to `/private/tmp/claude-501/s/657253280647/scratchpad/design-shots/`; push to the open draft PR (fast-forward only) and add a "Design pass" section via `gh pr edit`; set `STATUS: DONE`.

## Design notes
- **Fonts (`app/layout.tsx`, `tailwind.config.ts`):** `--font-display` = `Bricolage Grotesque` (`font-display`), `--font-sans` = `Hanken Grotesk` (`font-sans`), `--font-mono` = `JetBrains Mono` (`font-mono`). Use `tabular-nums` for counts, scores, timestamps, keys, status codes.
- **Tokens & layering (`tailwind.config.ts`, `app/globals.css`):**
  - Canvas: `bg-ctp-crust` (`#11111b`)
  - Primary panel/nav surface: `bg-ctp-mantle` (`#181825`) with `border-ctp-surface1` (`#45475a`) and top inner highlight `shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)]`
  - Elevated rows / hover surface: `bg-ctp-base` (`#1e1e2e`) / `bg-ctp-surface0` (`#313244`)
  - Recessed inputs/textareas/selects: `bg-ctp-crust` with `border-ctp-overlay0/80` (3.84:1 on crust, 3.59:1 on mantle — meets WCAG AA 3:1 UI border contrast)
  - Accents: `ctp-mauve` (`#cba6f7`) primary, `ctp-peach` (`#fab387`) needs-you/warning, `ctp-green` (`#a6e3a1`) done/running, `ctp-blue` (`#89b4fa`) queued/info, `ctp-red` (`#f38ba8`) error.
  - Contrast guardrails (computed): on `base`/`surface0`, never use `overlay0` or `overlay1` for body/small text (below 4.5:1); use `subtext0` (`#a6adc8`, 7.37:1 on base / 5.65:1 on surface0) or `subtext1` (`#bac2de`). On `crust`/`mantle`, `overlay2` (`#9399b2`, >= 6.22:1) and `subtext0` (>= 7.89:1) pass AA cleanly.
- **Atmosphere & motion (`app/globals.css`):** `.flight-grain` (fixed 2.8% opacity SVG noise), `.flight-header-glow` (mauve/blue radial behind `PageHeader`), `.animate-enter` + `.enter-delay-1..5` (45–50ms staggered one-shot entrance), `.animate-status-breathe` (only on running `StatusLight`). All stop under `prefers-reduced-motion: reduce`.
- **Shared components (`components/ui.tsx`, `components/autopilot-ui.tsx`):** `PageHeader`, `Panel`, `StatTile`, `StatusLight`, `StatusChip`, `ScoreRing`, `Monogram`, `EmptyState`, `Skeleton`, `Notice`, `Stepper`, plus `Button`, `Card`, `Badge`, `Input`, `Textarea`, `Label`, `Table*`, `Select`, `Switch`, `Checkbox`, `Spinner`.
- **Pages completed:** Foundation complete; pages 1–7 pending.

## Decisions
- **Surface depth hierarchy:** Chose `crust` (`#11111b`) as page canvas, `mantle` (`#181825`) as `Panel`/`Card`/`Table` surface, `base` (`#1e1e2e`) for nested/hover rows, and `crust` with `overlay0` border for form inputs so every layer has crisp separation and >= 3:1 interactive border contrast.
- **Consolidated `Notice`:** Moved `Notice` into `components/ui.tsx` (supporting `info | warn | error | success` plus backwards-compatible `default | ok` aliases) and re-exported it from `components/autopilot-ui.tsx` so all pages share one accessible component with inline SVG icons.
- **Tap target sizing:** Standard `Button` (`md`) and `Input`/`Select` default to `min-h-[44px]` so mobile tap targets meet 44 px without per-page overrides.

## Ruled out
- Using `ctp-overlay0` or `ctp-overlay1` for small/body text on `base` or `surface0`: contrast ratios are 3.36:1 / 4.44:1 on `base` and 2.57:1 / 3.40:1 on `surface0` (below WCAG AA 4.5:1). Use `ctp-subtext0` or `ctp-subtext1` instead.
- Running `node_modules/.bin/tsc` or `npm test` inside the default terminal sandbox: `node_modules` in this worktree is a symlink to `/Users/bulmanik/Documents/GitHub/Hireloop/node_modules`, so command execution needs `BypassSandbox: true` (never edit files in `/Users/bulmanik/Documents/GitHub/Hireloop`).

## How to run tests
- Typecheck: `node_modules/.bin/tsc --noEmit` (with `BypassSandbox: true`)
- Unit tests: `npm test` (with `BypassSandbox: true`; 282 tests)
- Production build check:
  `NEXT_PUBLIC_APP_URL=http://localhost:3000 BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET='ci-test-secret-min-32-characters-long!!' API_KEY_ENCRYPTION_KEY='ci-encryption-key-32-chars-xxxx!!' DATABASE_URL=postgresql://hireloop:hireloop@localhost:5432/hireloop node node_modules/next/dist/bin/next build`
- E2E dev server for screenshots: `HL_REPO="$(pwd)" HL_PORT=3413 bash /private/tmp/claude-501/s/657253280647/scratchpad/e2e/start-e2e.sh` in background, then screenshot with Playwright from `career-ops/node_modules/playwright` into `.relay/screens/<page>-<width>.png`, stopping the dev server between runs.

## Notes for the next agent
- In this worktree, `node_modules` symlinks to `/Users/bulmanik/Documents/GitHub/Hireloop/node_modules` and `.git` points into the main repo's `.git/worktrees/`. Any command touching `node_modules` or `git` needs `BypassSandbox: true`. Never modify anything under `/Users/bulmanik/Documents/GitHub/Hireloop`.
- Two open PRs against `main` currently exist (`#8` `cerebral/20261215T040226`, `#7` `server-fixes`); at the finish step check `git rev-parse --abbrev-ref HEAD` / `gh pr list --state open --base main` to match the right PR branch before pushing.
- `app/globals.css` sets `body { background-color: #11111b; }`, while auth pages (`app/login`, `app/register`, `app/forgot-password`, `app/reset-password`) still hardcode `bg-[#0f0f1a]` and older pages (`components/nav.tsx`, etc.) still use `bg-ctp-base` — those will be updated as each page step is completed.

- Steps 6 to 8 changed nothing: the agy sandbox refused to run helper scripts saved outside this repo (`node ~/.gemini/.../scratch/check-nav.mjs` was denied three times). Save every helper script (Playwright screenshots, contrast checks) inside this repo under `.relay/scripts/` (git-ignored) and run it from there. The top menu restyle in `components/nav.tsx` is committed but its browser check never ran: run that check first (375, 768, 1024, 1280 px: no wrapping, no sideways scroll, menus open and close, Escape works), fix anything, then continue with the dashboard.

## Relay log
- 2026-12-15T05:28:35.086Z: agy -> claude (usage 97% reached the 95% threshold).
