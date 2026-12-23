#!/usr/bin/env bash
# Give `staging.restnest.ca/health` the Worker's own health endpoint.
#
# Why: the staging nginx blocks proxy /auth/, /admin/ and /api/ only, so /health
# fell through to `location / { try_files $uri $uri/ /index.html; }` and answered
# the admin SPA's shell with a 200 and content-type text/html. An origin-level
# health probe therefore could not distinguish "Worker down" from "nginx serving
# files" — it returned 200 in both cases. This is the bullet recorded in
# KNOWN_ISSUES.md as "`staging.restnest.ca/health` is not the Worker's health
# endpoint", and the reason scripts/deploy-worker.sh probes WORKER_ORIGIN instead
# of $BASE (its header comment at lines 31-33 says so).
#
# Both blocks that serve the host get it: `restnest` on :80 (the default_server,
# and the one cert issuance relies on) and `restnest-tls` on :443 (Origin CA, the
# path a browser and the Cloudflare edge actually take). `location = /health` is
# an exact match, so it wins over the prefix locations and the SPA fallback
# regardless of where it sits in the file.
#
# The :8443 preview block is deliberately untouched: it proxies everything to the
# Next.js app on 127.0.0.1:3001 and is not the admin/Worker host.
#
# Idempotent (skips a file that already has the location), anchored (one
# insertion per file or it refuses), backed up, and it prints its own rollback.
# Usage: bash scripts/add-health-location.sh
set -euo pipefail

SITES=(/etc/nginx/sites-available/restnest /etc/nginx/sites-available/restnest-tls)
MARKER='location = /health'
# Insert before whichever comes first: the :80 block labels its fallback with a
# comment directly above `location / {`, and anchoring on the location alone would
# leave that comment describing the health block instead. The :443 block has no
# such comment, so the same rule picks `location / {` there.
ANCHOR='    location / {'
SPA_COMMENT='    # SPA history fallback.'
UPSTREAM='https://restnest-staging-api.restnest.workers.dev'

BACKUP_DIR="/root/nginx-backup-$(date +%Y%m%d%H%M%S)"
mkdir -p "$BACKUP_DIR"
for f in "${SITES[@]}"; do
  [[ -f "$f" ]] || { echo "REFUSED: $f does not exist" >&2; exit 1; }
  cp -a "$f" "$BACKUP_DIR/"
done
echo "backup: $BACKUP_DIR"

for f in "${SITES[@]}"; do
  echo "==> $f"
  if grep -q "$MARKER" "$f"; then
    echo "  skip (already has $MARKER)"
    continue
  fi

  # Match each file's own convention for the scheme header: the :80 block uses
  # $scheme (which is "http" there), the :443 block hard-codes https. $scheme on
  # an ssl listener is also "https", so either would be correct; consistency with
  # the neighbouring /api/ block is the reason to differ.
  case "$f" in
    *restnest-tls) scheme='https' ;;
    *)             scheme='$scheme' ;;
  esac

  awk -v anchor="$ANCHOR" -v spa="$SPA_COMMENT" -v scheme="$scheme" -v upstream="$UPSTREAM" '
    !done && (index($0, anchor) == 1 || index($0, spa) == 1) {
      done = 1
      print "    # The health endpoint the Worker itself answers. Without an exact-match"
      print "    # location this path fell through to the SPA fallback below and answered"
      print "    # index.html at 200 text/html, so a probe could not tell a Worker outage"
      print "    # from nginx serving files. Same upstream and headers as the /api/ block."
      print "    # Added by scripts/add-health-location.sh."
      print "    location = /health {"
      print "        proxy_pass " upstream ";"
      print "        proxy_http_version 1.1;"
      print "        proxy_set_header Host restnest-staging-api.restnest.workers.dev;"
      print "        proxy_set_header X-Forwarded-Host $host;"
      print "        proxy_set_header X-Forwarded-Proto " scheme ";"
      print "        proxy_set_header X-Origin-Scheme " scheme ";"
      print "        proxy_set_header X-Real-IP $remote_addr;"
      print "        proxy_ssl_server_name on;"
      print "    }"
      print ""
    }
    { print }
    END { if (!done) exit 1 }
  ' "$f" > "$f.new" || {
    echo "REFUSED: neither \"$ANCHOR\" nor \"$SPA_COMMENT\" found in $f; not touching it" >&2
    rm -f "$f.new"
    exit 1
  }

  # Same guard shape as scripts/instrument-staging-transport.sh: exactly one
  # insertion, or the file is discarded and nothing is reloaded.
  n=$(grep -c "$MARKER" "$f.new")
  if [[ "$n" != "1" ]]; then
    echo "REFUSED: expected exactly one insertion, got $n" >&2
    rm -f "$f.new"
    exit 1
  fi
  mv "$f.new" "$f"
  echo "  inserted one $MARKER block (X-Forwarded-Proto $scheme)"
done

echo "==> nginx -t"
nginx -t

echo "==> reload"
systemctl reload nginx
sleep 2

echo "==> verify: /health is the Worker's JSON on every listener that serves the host"
# staging.restnest.ca resolves to Cloudflare edge IPs and the zone 301s plain HTTP
# to HTTPS, so a public http:// probe never reaches the origin's :80 block. Each
# listener is therefore probed on its own terms: the public https URL is the path a
# browser takes (CF edge -> origin :443), and --resolve pins the two origin probes
# to 127.0.0.1 so they bypass CF entirely. The origin :443 probe needs -k because
# the Origin CA certificate is not in curl's trust store; that is a property of the
# probe, not of the change.
probe() {
  local label=$1 url=$2; shift 2
  local code ctype body
  body=$(curl -s -m 20 "$@" "$url")
  code=$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$@" "$url")
  ctype=$(curl -s -m 20 -o /dev/null -w '%{content_type}' "$@" "$url")
  printf '  %-22s %s %-9s %s\n' "$label" "$code" "$ctype" "$url"
  printf '    %s\n' "$body"
  case "$body" in
    *'"ok":true'*'"service":"restnest-staging-api"'*) echo "    [ok] Worker health" ;;
    *) echo "    [FAIL] not the Worker's health payload"; exit 1 ;;
  esac
}
probe 'public 443 (CF path)' 'https://staging.restnest.ca/health'
probe 'origin 443 direct'    'https://staging.restnest.ca/health' --resolve staging.restnest.ca:443:127.0.0.1 -k
probe 'origin 80 direct'     'http://staging.restnest.ca/health'  --resolve staging.restnest.ca:80:127.0.0.1

echo "==> verify: nothing else moved"
for path in / /api/properties?limit=1 /admin/rows/guests; do
  printf '  %-30s %s %s\n' "$path" \
    "$(curl -s -m 20 -o /dev/null -w '%{http_code}' "https://staging.restnest.ca$path")" \
    "$(curl -s -m 20 -o /dev/null -w '%{content_type}' "https://staging.restnest.ca$path")"
done
echo "  (expect / 200 text/html — the exact match must not swallow the SPA —"
echo "   /api/properties 200 json, /admin/rows/guests 401)"

echo "==> verify: the transport log still takes /admin/ traffic"
before=$(wc -l < /var/log/nginx/restnest-transport.log 2>/dev/null || echo 0)
curl -s -m 20 -o /dev/null https://staging.restnest.ca/admin/rows/guests
sleep 2
after=$(wc -l < /var/log/nginx/restnest-transport.log 2>/dev/null || echo 0)
echo "  lines $before -> $after"

echo
echo "rollback (needs a reload):"
echo "  cp -a $BACKUP_DIR/restnest $BACKUP_DIR/restnest-tls /etc/nginx/sites-available/ && nginx -t && systemctl reload nginx"
echo "done"