#!/usr/bin/env bash
# Removes leftover disposable QA identities (qa-*@restnest.local) from D1 staging.
# Safe to run repeatedly; exits 0 and self-removes its cron entry once nothing remains.
set -uo pipefail
cd /root/restnest-main || exit 1
LOG=/var/log/restnest-purge-qa.log
LIST=$(wrangler d1 execute restnest-staging --remote --json --command \
  "SELECT id FROM users WHERE email LIKE 'qa-%@restnest.local' AND email <> 'qa-admin@restnest.local'" 2>/dev/null \
  | python3 -c "import sys,json;print(' '.join(r['id'] for r in json.load(sys.stdin)[0]['results']))" 2>/dev/null || true)
if [ -z "$LIST" ]; then
  echo "$(date -u +%FT%TZ) purge-qa: nothing to remove" >> "$LOG"
  crontab -l 2>/dev/null | grep -v 'purge-qa-identities.sh' | crontab -
  exit 0
fi
for id in $LIST; do
  wrangler d1 execute restnest-staging --remote --command \
    "DELETE FROM user_credentials WHERE user_id='$id'; DELETE FROM auth_sessions WHERE user_id='$id'; DELETE FROM users WHERE id='$id'" >/dev/null 2>&1 \
    && echo "$(date -u +%FT%TZ) purge-qa: removed $id" >> "$LOG" \
    || echo "$(date -u +%FT%TZ) purge-qa: still blocked (D1 write quota), will retry $id" >> "$LOG"
done
