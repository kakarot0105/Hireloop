#!/bin/bash
# Setup cron job on VPS to trigger scheduled searches every hour
# Run this on the VPS: bash scripts/setup-cron.sh

# Load .env from project root (two levels up from scripts/)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/../.env"
if [ -f "$ENV_FILE" ]; then
  set -o allexport
  source "$ENV_FILE"
  set +o allexport
fi

(crontab -l 2>/dev/null; echo "0 * * * * curl -s -H 'x-cron-secret: ${CRON_SECRET}' ${NEXT_PUBLIC_APP_URL}/api/schedule/run >> /var/log/hireloop-cron.log 2>&1") | crontab -
echo "Cron job installed. Current crontab:"
crontab -l
