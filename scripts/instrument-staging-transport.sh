#!/usr/bin/env bash
# Put per-phase timings on the staging proxy path, and bound the connect that has no clock.
#
# Why this exists. The runner has 250 `tick_failed` lines since 2026-12-04 and 79 of the
# claim polls in the staging access log for 2026-12-05..12-10 ended `499` with 0 bytes
# written -- a 30-second wait that the log cannot attribute to a hop. `combined` carries no
# timing variables, and this box defines no `log_format` at all (`grep -rn log_format
# /etc/nginx` is empty), so the request was already invisible before it reached nginx.
#
# What it adds, and what it deliberately does not:
#   * A named `log_format` in a new conf.d file, and one extra `access_log` line inside
#     `location /admin/` of the TLS site. The http-level `access_log` in nginx.conf keeps
#     writing `combined`, so every measurement already taken from access.log stays valid and
#     greppable; the timings land in a second file beside it.
#   * `proxy_connect_timeout 5s`. It was unset, so the 60s default applied -- longer than the
#     runner's own ceiling, which is why a stalled poll shows up as the client hanging up
#     (`499`) rather than as anything nginx names. Measured on this box before the change:
#     a fresh HTTPS connection to staging.restnest.ca costs 6-23ms of TCP and 27-53ms of
#     TLS across 15 samples, so 5s is two orders of magnitude of headroom on the connect and
#     still fails in a third of the runner's old ceiling.
#   * NOT a `resolver` + variable `proxy_pass`. That pair is the usual answer to "nginx pinned
#     a Cloudflare IP", and it was tested here and rejected: `ss -tnp` during live polls shows
#     nginx's upstream peers are 104.21.81.117 and 172.67.159.208, which is exactly what
#     `getent ahostsv4 restnest-staging-api.restnest.workers.dev` returns today, so there is
#     nothing stale to re-resolve. A literal `proxy_pass` ignores `resolver` anyway, so adding
#     it now would have been decoration.
#
# Usage (root on the staging box):  bash scripts/instrument-staging-transport.sh
# Reversible: the script prints the backup path and the exact rollback at the end.
set -euo pipefail

TLS_SITE=/etc/nginx/sites-available/restnest-tls
FORMAT_FILE=/etc/nginx/conf.d/restnest-transport-log.conf
TIMING_LOG=/var/log/nginx/restnest-transport.log

BACKUP_DIR="/root/nginx-backup-$(date +%Y%m%d%H%M%S)"
mkdir -p "$BACKUP_DIR"
cp -a "$TLS_SITE" "$BACKUP_DIR/"
[[ -f $FORMAT_FILE ]] && cp -a "$FORMAT_FILE" "$BACKUP_DIR/" || true
echo "backup: $BACKUP_DIR"

echo "==> $FORMAT_FILE"
cat > "$FORMAT_FILE" <<'CONF'
# Per-phase timings for the proxied staging API path. Written by
# scripts/instrument-staging-transport.sh; the http-level `combined` access_log is
# untouched, so this file only ever adds a second record of a request.
#
# Reading one line: connect_time is nginx -> Cloudflare (TCP + TLS, bounded by
# proxy_connect_timeout), header_time is the wait for the Worker's first byte, and
# request_time - response_time is what the client side of the hop took. upstream_status
# with more than one value means nginx retried a second address, which is how a single dead
# edge IP shows up in the data.
log_format rn_transport '$time_iso8601 host=$host "$request" status=$status sent=$body_bytes_sent'
                        ' request_time=$request_time connect_time=$upstream_connect_time'
                        ' header_time=$upstream_header_time response_time=$upstream_response_time'
                        ' upstream=$upstream_addr upstream_status=$upstream_status'
                        ' conn=$connection conn_requests=$connection_requests'
                        ' tls=$ssl_protocol h2=$http2 request_id=$request_id';
CONF
nginx -t -q && echo "  log_format accepted"

echo "==> $TLS_SITE"
if grep -q 'restnest-transport.log' "$TLS_SITE"; then
  echo "  skip (already instrumented): $TLS_SITE"
else
  awk -v timing_log="$TIMING_LOG" '
    /^    location \/admin\/ \{/ { in_admin = 1 }
    { print }
    in_admin && /^ *proxy_ssl_server_name on;/ {
      match($0, /^ */)
      ind = substr($0, 1, RLENGTH)
      print ind "# instrument-staging-transport.sh: see scripts/instrument-staging-transport.sh for why"
      print ind "proxy_connect_timeout 5s;"
      print ind "access_log " timing_log " rn_transport;"
      in_admin = 0
    }
    in_admin && /^ *\}/ { in_admin = 0 }
  ' "$TLS_SITE" > "$TLS_SITE.new"
  if [[ $(grep -c 'proxy_connect_timeout 5s' "$TLS_SITE.new") != 1 ]]; then
    echo "REFUSED: expected exactly one insertion, got $(grep -c 'proxy_connect_timeout 5s' "$TLS_SITE.new")" >&2
    rm -f "$TLS_SITE.new"
    exit 1
  fi
  mv "$TLS_SITE.new" "$TLS_SITE"
  echo "  inserted one block into location /admin/"
fi

echo "==> nginx -t"
nginx -t

echo "==> reload"
systemctl reload nginx

echo "==> verify: one unauthenticated claim round trip (401, no D1 write, no attempt cost)"
curl -s -o /dev/null -w '  curl says %{http_code} in %{time_total}s\n' \
  -X POST -H 'Content-Type: application/json' -d '{}' https://staging.restnest.ca/admin/content/jobs/claim
sleep 6

echo "==> the same round trip as nginx recorded it"
tail -n 3 "$TIMING_LOG" 2>&1 | sed 's/^/  /' || true
echo "  lines: $(wc -l < "$TIMING_LOG" 2>/dev/null || echo 0)"

echo "==> still on combined, unchanged"
grep -c 'access_log /var/log/nginx/access.log' /etc/nginx/nginx.conf
tail -n 1 /var/log/nginx/access.log | cut -c1-110

echo
echo "rollback (needs a reload):"
echo "  cp -a $BACKUP_DIR/restnest-tls $TLS_SITE; rm -f $FORMAT_FILE; systemctl reload nginx"
echo "done"
