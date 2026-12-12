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
RELOAD_TS=$(date '+%Y/%m/%d %H:%M:%S')
systemctl reload nginx
sleep 2
systemctl is-active nginx

fail=0
BODY="/tmp/rn-ipv4-probe-body.$$"

# One curl per probe, and the expected status is an assertion, not a reminder.
# A graceful reload leaves old workers draining, so a single failure proves
# nothing: retry before believing it. Retrying does not soften the check --
# five bounded attempts, then [FAIL] and a non-zero exit.
want() {
  local label=$1 want=$2 url=$3; shift 3
  local out got ctype try
  for try in 1 2 3 4 5; do
    out=$(curl -sS -m 20 -o "$BODY" -w '%{http_code} %{content_type}' "$@" "$url" 2>/dev/null)
    got=${out%% *}
    ctype=${out#* }
    if [[ "$got" == "$want" ]]; then
      printf '  [ok  ] %-23s %s %-26s %s (try %s)\n' "$label" "$got" "$ctype" "$url" "$try"
      return 0
    fi
    sleep 2
  done
  printf '  [FAIL] %-23s got %s, want %s (%s) %s\n' "$label" "$got" "$want" "$ctype" "$url"
  return 1
}

echo "==> verify: the config that is actually loaded (nginx -T, not the file)"
res_n=$(nginx -T 2>/dev/null | grep -c '^\s*resolver .*ipv6=off;' || true)
var_n=$(nginx -T 2>/dev/null | grep -c '^\s*proxy_pass \$rn_upstream;' || true)
lit_n=$(nginx -T 2>/dev/null | grep -cE '^\s*proxy_pass\s+https://'"$WORKER_HOST" || true)
echo "  resolver lines: $res_n (want 2)   variable proxy_pass: $var_n (want 10)   literal: $lit_n (want 0)"
[[ "$res_n" == "2" && "$var_n" == "10" && "$lit_n" == "0" ]] || { echo "  [FAIL] loaded config is not what this script writes"; fail=$((fail + 1)); }

echo "==> verify: the Worker is still reachable through both listeners"
want 'public 443 (CF path)' 200 'https://staging.restnest.ca/health' \
  && printf '    %s\n' "$(head -c 200 "$BODY")" || fail=$((fail + 1))
want 'origin 443 direct' 200 'https://staging.restnest.ca/health' --resolve staging.restnest.ca:443:127.0.0.1 -k \
  && printf '    %s\n' "$(head -c 200 "$BODY")" || fail=$((fail + 1))
want 'origin 80 direct' 200 'http://staging.restnest.ca/health' --resolve staging.restnest.ca:80:127.0.0.1 \
  && printf '    %s\n' "$(head -c 200 "$BODY")" || fail=$((fail + 1))
want 'spa shell /' 200 'https://staging.restnest.ca/' || fail=$((fail + 1))
want 'api query passthrough' 200 'https://staging.restnest.ca/api/properties?limit=1' || fail=$((fail + 1))
want 'admin auth gate' 401 'https://staging.restnest.ca/admin/rows/guests' || fail=$((fail + 1))
# /media/ on the admin origin answers the Worker's plain-text not_found; assert
# the status only, because the type is the Worker's choice, not this config's.
want 'media prefix routes' 404 'https://staging.restnest.ca/media/' || fail=$((fail + 1))
echo "  (/health 200 json on all three listeners; / and /api/properties 200;"
echo "   anonymous /admin/rows/guests 401; /media/ 404 from the Worker, not nginx)"

echo "==> verify: the query string really reaches the Worker"
one=$(curl -s -m 20 'https://staging.restnest.ca/api/properties?limit=1' | wc -c)
three=$(curl -s -m 20 'https://staging.restnest.ca/api/properties?limit=3' | wc -c)
echo "  limit=1 -> $one bytes, limit=3 -> $three bytes"
if (( three <= one )); then
  echo "  [FAIL] the response did not grow with the parameter: proxy_pass dropped the query"
  fail=$((fail + 1))
fi

echo "==> verify: every upstream this box connects to is now IPv4"
before=$(wc -l < /var/log/nginx/restnest-transport.log 2>/dev/null || echo 0)
for i in $(seq 1 25); do curl -s -m 10 -o /dev/null https://staging.restnest.ca/admin/counts; done
sleep 2
new=$(( $(wc -l < /var/log/nginx/restnest-transport.log) - before ))
tail -n +"$((before + 1))" /var/log/nginx/restnest-transport.log \
  | grep -o 'upstream=[^ ,]*' | sort | uniq -c | sed 's/^/    /'
v6=$(tail -n +"$((before + 1))" /var/log/nginx/restnest-transport.log \
  | grep -c 'upstream=\[' || true)
echo "  transport log grew by $new lines (25 probes)"
echo "  IPv6 upstream addresses in this window: $v6 (want 0)"
if (( new < 20 )); then
  echo "  [FAIL] fewer than 20 probes were logged: this window proves nothing"
  fail=$((fail + 1))
fi
(( v6 == 0 )) || { echo "  [FAIL] an IPv6 upstream is still being dialled"; fail=$((fail + 1)); }

echo "==> verify: no new upstream errors while the probes ran"
err_new=$(awk -v b="$RELOAD_TS" '($1 " " $2) >= b' \
  /var/log/nginx/error.log 2>/dev/null | grep -c 'upstream' || true)
echo "  error.log upstream lines since the reload: $err_new (want 0)"
(( err_new == 0 )) || { echo "  [FAIL] nginx logged upstream failures after the reload"; fail=$((fail + 1)); }

rm -f "$BODY"
echo
echo "rollback (live-fire: restores the pre-change files and reloads):"
echo "  cp -a $BACKUP_DIR/restnest $BACKUP_DIR/restnest-tls /etc/nginx/sites-available/ && nginx -t && systemctl reload nginx"
if (( fail > 0 )); then
  echo "FAILED: $fail check(s) did not pass. The new config IS loaded and was not reverted"
  echo "automatically -- use the rollback line above if you want the old behaviour back."
  exit 1
fi
echo "all checks passed: IPv4-only upstream, Worker answering on every listener."
echo "done"
