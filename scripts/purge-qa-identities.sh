#!/usr/bin/env bash
# Removes leftover disposable QA identities (qa-*@restnest.local) from D1 staging,
# plus the Owner CRM rows scripts/qa-crm-check.sh writes through the public endpoints.
# Safe to run repeatedly; exits 0 and self-removes its cron entry only once a
# re-read proves nothing is left.
set -uo pipefail
cd /root/restnest-main || exit 1
LOG=/var/log/restnest-purge-qa.log
STAMP() { date -u +%FT%TZ; }

count() { # <sql> -> first column of first row, empty when wrangler refuses
  wrangler d1 execute restnest-staging --remote --json --command "$1" 2>/dev/null \
    | python3 -c "import sys,json
s=sys.stdin.read()
try: print(list(json.loads(s[s.find('['):])[0]['results'][0].values())[0])
except Exception: pass"
}

LIST=$(wrangler d1 execute restnest-staging --remote --json --command \
  "SELECT id FROM users WHERE email LIKE 'qa-%@restnest.local' AND email <> 'qa-admin@restnest.local'" 2>/dev/null \
  | python3 -c "import sys,json;print(' '.join(r['id'] for r in json.load(sys.stdin)[0]['results']))" 2>/dev/null || true)

for id in $LIST; do
  wrangler d1 execute restnest-staging --remote --command \
    "DELETE FROM auth_sessions WHERE user_id='$id'; DELETE FROM admin_user_roles WHERE user_id='$id'; DELETE FROM user_credentials WHERE user_id='$id'; DELETE FROM users WHERE id='$id'" >/dev/null 2>&1 \
    && echo "$(STAMP) purge-qa: removed $id" >> "$LOG" \
    || echo "$(STAMP) purge-qa: still blocked (D1 write quota), will retry $id" >> "$LOG"
done

# The gate's rows are keyed by email, not by a users.id, so the loop above can miss
# them: a run that died before minting its admin identity, or whose cleanup batch was
# refused, leaves enquiry clients behind. Matched narrowly on 'qa-crm-' so the seeded
# demo data (source='seed') and any hand-made staging client are never touched.
CRM_LIVE=$(count "SELECT count(*) AS n FROM crm_clients WHERE email LIKE 'qa-crm-%@restnest.local'")
case "$CRM_LIVE" in
  ''|*[!0-9]*)
    echo "$(STAMP) purge-qa: could not read the crm_clients count, leaving the sweep for the next run" >> "$LOG"
    CRM_LIVE=0 ;;
esac
if [ "$CRM_LIVE" != "0" ]; then
  echo "$(STAMP) purge-qa: $CRM_LIVE qa-crm client row(s) present, sweeping" >> "$LOG"
  wrangler d1 execute restnest-staging --remote --command \
    "DELETE FROM activities WHERE entity_type='crm_client' AND entity_id IN (SELECT id FROM crm_clients WHERE email LIKE 'qa-crm-%@restnest.local'); DELETE FROM crm_clients WHERE email LIKE 'qa-crm-%@restnest.local'; DELETE FROM owners WHERE email LIKE 'qa-crm-%@restnest.local';" >/dev/null 2>&1 \
    && echo "$(STAMP) purge-qa: swept qa-crm enquiry rows" >> "$LOG" \
    || echo "$(STAMP) purge-qa: CRM sweep refused, will retry" >> "$LOG"
fi

REMAINING=$(count "SELECT count(*) AS n FROM crm_clients WHERE email LIKE 'qa-crm-%@restnest.local'")
case "$REMAINING" in
  ''|*[!0-9]*)
    # Unproven, not zero: keep the cron entry so the next run gets another look.
    echo "$(STAMP) purge-qa: crm_clients unreadable, keeping the schedule" >> "$LOG"
    exit 0 ;;
esac
if [ -z "$LIST" ] && [ "$REMAINING" = "0" ]; then
  echo "$(STAMP) purge-qa: nothing to remove" >> "$LOG"
  crontab -l 2>/dev/null | grep -v 'purge-qa-identities.sh' | crontab -
  exit 0
fi
