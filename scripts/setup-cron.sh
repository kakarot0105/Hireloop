#!/bin/bash
# Install the Hireloop cron jobs on the VPS:
#   - scheduled searches, every hour
#   - Autopilot tick, every 15 minutes
# The deploy runs this after every release; it can also be run by hand on the
# VPS: bash scripts/setup-cron.sh
# Safe to run again: existing Hireloop lines are replaced, never duplicated.
#
# CRON_SECRET and NEXT_PUBLIC_APP_URL come from the environment, or else from
# the app's env files: .env.production.local (the one the deploy writes), then
# .env. Only those two keys are read; the files are not run as shell code.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$SCRIPT_DIR/.."

# The value of the last "KEY=value" line in a file, without surrounding quotes.
env_value() {
  [ -f "$2" ] || return 0
  grep -E "^$1=" "$2" | tail -1 | cut -d= -f2- | sed -E "s/^\"(.*)\"$/\\1/; s/^'(.*)'$/\\1/"
}

for key in CRON_SECRET NEXT_PUBLIC_APP_URL; do
  [ -n "${!key}" ] && continue
  for f in "$APP_DIR/.env.production.local" "$APP_DIR/.env"; do
    v="$(env_value "$key" "$f")"
    if [ -n "$v" ]; then
      printf -v "$key" '%s' "$v"
      break
    fi
  done
done

if [ -z "${CRON_SECRET}" ] || [ -z "${NEXT_PUBLIC_APP_URL}" ]; then
  echo "CRON_SECRET and NEXT_PUBLIC_APP_URL must be set (in the environment, .env.production.local or .env)." >&2
  exit 1
fi

LOG=/var/log/hireloop-cron.log
SCHEDULE_LINE="0 * * * * curl -s -H 'x-cron-secret: ${CRON_SECRET}' ${NEXT_PUBLIC_APP_URL}/api/schedule/run >> ${LOG} 2>&1"
# --max-time 840 (14 minutes) stays below the 15-minute interval.
AUTOPILOT_LINE="*/15 * * * * curl -s --max-time 840 -H 'x-cron-secret: ${CRON_SECRET}' ${NEXT_PUBLIC_APP_URL}/api/autopilot/run >> ${LOG} 2>&1"

(
  crontab -l 2>/dev/null | grep -v -F '/api/schedule/run' | grep -v -F '/api/autopilot/run'
  echo "$SCHEDULE_LINE"
  echo "$AUTOPILOT_LINE"
) | crontab -
echo "Cron jobs installed. Current crontab:"
crontab -l
