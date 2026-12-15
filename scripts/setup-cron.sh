#!/bin/bash
# Install the Hireloop cron jobs on the VPS:
#   - scheduled searches, every hour
#   - Autopilot tick, every 15 minutes
# Run this on the VPS: bash scripts/setup-cron.sh
# Safe to run again: existing Hireloop lines are replaced, never duplicated.

# Load .env from project root (two levels up from scripts/)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/../.env"
if [ -f "$ENV_FILE" ]; then
  set -o allexport
  source "$ENV_FILE"
  set +o allexport
fi

if [ -z "${CRON_SECRET}" ] || [ -z "${NEXT_PUBLIC_APP_URL}" ]; then
  echo "CRON_SECRET and NEXT_PUBLIC_APP_URL must be set (in .env or the environment)." >&2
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
