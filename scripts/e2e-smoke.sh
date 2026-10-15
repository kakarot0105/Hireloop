#!/usr/bin/env bash
# Local smoke test against a running Hireloop (npm run dev).
set -euo pipefail
BASE="${1:-http://localhost:3000}"
JAR="$(mktemp)"
EMAIL="smoke-$(date +%s)@hireloop.test"
PASS="TestPassword123!"

cleanup() { rm -f "$JAR"; }
trap cleanup EXIT

echo "== health =="
curl -sf "$BASE/api/health" | head -c 200; echo

echo "== register $EMAIL =="
curl -sf -c "$JAR" -b "$JAR" -X POST "$BASE/api/auth/sign-up/email" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke User\"}" >/dev/null

echo "== settings =="
curl -sf -c "$JAR" -b "$JAR" -X POST "$BASE/api/settings" \
  -H 'Content-Type: application/json' \
  -d '{"aiProvider":"groq","aiApiKey":"gsk_smoke_test_key","emailNotifications":true}' >/dev/null
HAS=$(curl -sf -c "$JAR" -b "$JAR" "$BASE/api/settings" | python3 -c 'import sys,json; print(str(json.load(sys.stdin)["settings"]["has_ai_key"]).lower())')
test "$HAS" = "true"

echo "== profile =="
curl -sf -c "$JAR" -b "$JAR" -X POST "$BASE/api/profile" \
  -H 'Content-Type: application/json' \
  -d '{"resumeText":"Smoke Tester\nEngineer\nSkills: TS","targetRole":"Engineer"}' >/dev/null

echo "== search =="
JOBS=$(curl -sf -c "$JAR" -b "$JAR" -X POST "$BASE/api/search" \
  -H 'Content-Type: application/json' \
  -d '{"role":"Software Engineer","location":"Remote"}' \
  | python3 -c 'import sys,json; print(len(json.load(sys.stdin).get("jobs") or []))')
test "$JOBS" -gt 0

echo "== pdf =="
curl -sf -c "$JAR" -b "$JAR" -X POST "$BASE/api/career-ops/generate-pdf" \
  -H 'Content-Type: application/json' \
  -d '{"resumeText":"# Smoke\n\n## Experience\n- Test","company":"Acme","role":"Eng"}' \
  -o /tmp/hireloop-smoke.pdf
file /tmp/hireloop-smoke.pdf | grep -qi PDF

echo "== stream auth =="
CODE=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/career-ops/stream")
test "$CODE" = "401"

echo "OK — smoke passed ($JOBS jobs)"
