#!/usr/bin/env bash
# Make the staging nginx reach the Worker over IPv4 only.
#
# Why: the five Worker locations in /etc/nginx/sites-available/restnest (:80) and
# restnest-tls (:443) each carry a literal `proxy_pass
# https://restnest-staging-api.restnest.workers.dev;`. A literal name in proxy_pass is
# resolved once, at config load, and every address it returns is put into the implicit
# upstream that nginx then round-robins. That name has two A records (104.21.81.117,
# 172.67.159.208) and two AAAA records, so half the requests this box makes to its own
# Worker are sent over IPv6 — and the IPv6 path from this VPS to Cloudflare stalls
# intermittently. /var/log/nginx/restnest-transport.log measured 118 upstream connect
# failures on IPv6 addresses against 22 on IPv4 during the inventory pass, 131 of the
# 140 affected requests being POST /admin/content/jobs/claim from the content runner.
# The stall is not permanent: five `curl -4` and five `curl -6` probes to /health taken
# minutes later both succeeded, v6 faster. That is what makes it a config problem
# rather than an outage — the family that works has to be the only one offered.
#
# The fix is the pair nginx provides for exactly this: a `resolver` with `ipv6=off`
# (so AAAA is never even asked for) plus the upstream name held in a variable, because
# `proxy_pass` with a variable is the only form that consults `resolver` per request.
# `valid=30s` keeps the answer fresh and cheap (systemd-resolved's local stub answers
# it), and `resolver_timeout 3s` bounds a lookup so a DNS stall cannot become a new
# failure mode. Nothing about the URI changes: today's proxy_pass carries no URI part,
# and a variable proxy_pass with no URI part passes the original request URI through,
# which is the same thing.
#
# The :8443 preview block is untouched — it proxies to Next.js on 127.0.0.1:3001 and
# never resolves the Worker name.
#
# DRY RUN BY DEFAULT. With APPLY unset the script edits the two files, runs `nginx -t`
# against them, and then restores the backups without reloading, so the running config
# is never the candidate. Run it that way first; the reload is the operator's call.
#
# Usage:
#   bash scripts/force-ipv4-worker-upstream.sh              # rehearse, no reload
#   APPLY=1 bash scripts/force-ipv4-worker-upstream.sh      # apply and reload
set -euo pipefail

APPLY="${APPLY:-0}"
WORKER_HOST="${WORKER_HOST:-restnest-staging-api.restnest.workers.dev}"
RESOLVER="${RESOLVER:-127.0.0.53}"
SITES=(/etc/nginx/sites-available/restnest /etc/nginx/sites-available/restnest-tls)
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="/root/backups/ipv4-upstream-$STAMP"

echo "mode: $([[ "$APPLY" == "1" ]] && echo 'APPLY (reload + verify)' || echo 'DRY RUN (nginx -t, then restore)')"
echo "worker host: $WORKER_HOST   resolver: $RESOLVER ipv6=off valid=30s"

for f in "${SITES[@]}"; do
  [[ -f "$f" ]] || { echo "REFUSED: $f does not exist" >&2; exit 1; }
  [[ "$(grep -c "^    server_name " "$f")" == "1" ]] || {
    echo "REFUSED: expected exactly one indented server_name line in $f" >&2; exit 1; }
  if grep -q "proxy_pass https://$WORKER_HOST;" "$f"; then :; else
    echo "REFUSED: $f has no literal proxy_pass for $WORKER_HOST" >&2; exit 1
  fi
done

mkdir -p "$BACKUP_DIR"
for f in "${SITES[@]}"; do cp -a "$f" "$BACKUP_DIR/"; done
echo "backup: $BACKUP_DIR"

restore() {
  for f in "${SITES[@]}"; do cp -a "$BACKUP_DIR/$(basename "$f")" "$f"; done
  echo "restored the backups; the running config was never reloaded"
}

for f in "${SITES[@]}"; do
  echo "==> $f"
  if grep -q "resolver $RESOLVER" "$f"; then
    echo "  skip (already has the resolver)"
    continue
  fi
  want=$(grep -c "proxy_pass https://$WORKER_HOST;" "$f")
  echo "  rewriting $want literal proxy_pass line(s)"

  awk -v host="$WORKER_HOST" -v res="$RESOLVER" '
    !resolver_done && /^    server_name / {
      print
      print ""
      print "    # Resolve the Worker name per request and never ask for AAAA. A literal"
      print "    # name in proxy_pass is frozen at config load, and the frozen answer here"
      print "    # carries two IPv6 addresses that intermittently black-hole from this box"
      print "    # (see scripts/force-ipv4-worker-upstream.sh). The stub resolver is local,"
      print "    # so valid=30s costs nothing and resolver_timeout bounds the lookup."
      print "    resolver " res " valid=30s ipv6=off;"
      print "    resolver_timeout 3s;"
      resolver_done = 1
      next
    }
    index($0, "proxy_pass https://" host ";") {
      match($0, /^ */); indent = substr($0, 1, RLENGTH)
      print indent "# In a variable, so the resolver above is consulted per request. No URI"
      print indent "# part, which is what the literal form it replaces had too: the original"
      print indent "# request URI is passed through unchanged."
      print indent "set $rn_upstream \"https://" host "\";"
      print indent "proxy_pass $rn_upstream;"
      rewritten++
      next
    }
    { print }
    END { if (!resolver_done || rewritten != 0 + wantn) exit 1 }
  ' wantn="$want" "$f" > "$f.new" || {
    echo "REFUSED: the rewrite did not complete in $f (resolver not placed, or count mismatch)" >&2
    rm -f "$f.new"; restore; exit 1
  }

  got=$(grep -c 'proxy_pass \$rn_upstream;' "$f.new" || true)
  left=$(grep -c "proxy_pass https://$WORKER_HOST;" "$f.new" || true)
  res_n=$(grep -c "resolver $RESOLVER" "$f.new" || true)
  if [[ "$got" != "$want" || "$left" != "0" || "$res_n" != "1" ]]; then
    echo "REFUSED: expected $want rewritten + 0 literal + 1 resolver, got $got + $left + $res_n" >&2
    rm -f "$f.new"; restore; exit 1
  fi
  mv "$f.new" "$f"
  echo "  ok: $got rewritten, $left literal left, $res_n resolver"
done

echo "==> nginx -t"
if ! nginx -t; then
  echo "REFUSED: the candidate config does not validate; restoring" >&2
  restore
  exit 1
fi
echo "  [ok  ] the candidate config validates"

if [[ "$APPLY" != "1" ]]; then
  restore
  echo
  echo "rehearsal only — nothing reloaded. to apply:"
  echo "  APPLY=1 bash scripts/force-ipv4-worker-upstream.sh"
  echo "rollback (live-fire: restores the pre-change files and reloads):"
  echo "  cp -a $BACKUP_DIR/restnest $BACKUP_DIR/restnest-tls /etc/nginx/sites-available/ && nginx -t && systemctl reload nginx"
  exit 0
fi

echo "==> reload"
systemctl reload nginx
sleep 2
systemctl is-active nginx

echo "==> verify: the Worker is still reachable through both listeners"
probe() {
  local label=$1 url=$2; shift 2
  local code ctype body
  body=$(curl -s -m 20 "$@" "$url")
  code=$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$@" "$url")
  ctype=$(curl -s -m 20 -o /dev/null -w '%{content_type}' "$@" "$url")
  printf '  %-22s %s %-12s %s\n' "$label" "$code" "$ctype" "$url"
  printf '    %s\n' "$body"
}
probe 'public 443 (CF path)' 'https://staging.restnest.ca/health'
probe 'origin 443 direct'    'https://staging.restnest.ca/health' --resolve staging.restnest.ca:443:127.0.0.1 -k
probe 'origin 80 direct'     'http://staging.restnest.ca/health'  --resolve staging.restnest.ca:80:127.0.0.1
for path in / /api/properties?limit=1 /admin/rows/guests /media/; do
  printf '  %-22s %s %s\n' "$path" \
    "$(curl -s -m 20 -o /dev/null -w '%{http_code}' "https://staging.restnest.ca$path")" \
    "$(curl -s -m 20 -o /dev/null -w '%{content_type}' "https://staging.restnest.ca$path")"
done
echo "  (expect /health 200 application/json on all three; / 200 text/html,"
echo "   /api/properties 200 json, /admin/rows/guests 401, /media/ 404 JSON)"

echo "==> verify: every upstream this box connects to is now IPv4"
before=$(wc -l < /var/log/nginx/restnest-transport.log 2>/dev/null || echo 0)
for i in $(seq 1 25); do curl -s -m 10 -o /dev/null https://staging.restnest.ca/admin/counts; done
sleep 2
new=$(( $(wc -l < /var/log/nginx/restnest-transport.log) - before ))
echo "  transport log grew by $new lines (25 probes)"
tail -n +"$((before + 1))" /var/log/nginx/restnest-transport.log \
  | grep -o 'upstream=[^ ]*' | sort | uniq -c | sed 's/^/    /'
v6=$(tail -n +"$((before + 1))" /var/log/nginx/restnest-transport.log \
  | grep -o 'upstream=[^ ]*' | grep -c '\[' || true)
echo "  IPv6 upstream addresses in this window: $v6 (want 0)"

echo
echo "rollback (live-fire: restores the pre-change files and reloads):"
echo "  cp -a $BACKUP_DIR/restnest $BACKUP_DIR/restnest-tls /etc/nginx/sites-available/ && nginx -t && systemctl reload nginx"
echo "done"
