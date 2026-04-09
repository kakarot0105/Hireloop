#!/bin/bash
# Setup cron job on VPS to trigger scheduled searches every hour
# Run this on the VPS: bash scripts/setup-cron.sh

(crontab -l 2>/dev/null; echo "0 * * * * curl -s -H 'x-cron-secret: hireloop_cron_2024' http://216.250.127.240/api/schedule/run >> /var/log/hireloop-cron.log 2>&1") | crontab -
echo "Cron job installed. Current crontab:"
crontab -l
