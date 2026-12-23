#!/usr/bin/env bash
# Take the DNS lookup out of the request path that the IPv4 pin put there.
#
# Why: scripts/force-ipv4-worker-upstream.sh moved the Worker name into
# `set $rn_upstream` so that `resolver ... ipv6=off` is consulted at all (a literal
# proxy_pass freezes its answer at config load, and that frozen answer had two AAAA
# records pointing at a path that intermittently black-holes from this box). It worked:
# every upstream in the transport log since the reload is IPv4, and the five
# "upstream timed out while connecting" events after it are all to 104.21.81.117 or
# 172.67.159.208. The cost was not written down, and it turned up at 02:33:20:
#
#   2026/12/13 02:33:20 [error] restnest-staging-api.restnest.workers.dev could not be
#     resolved (110: Operation timed out), client: 172.70.248.145, server:
#     staging.restnest.ca, request: "POST /admin/content/jobs/claim HTTP/2.0"
#   2026/12/13 02:33:22 [error] wrong ident 25148 in DNS response for
#     restnest-staging-api.restnest.workers.dev, expect 17958
#   access.log: 172.70.248.145 ... "POST /admin/content/jobs/claim HTTP/2.0" 502 166
#
# With a variable upstream, the first request after `valid=` expires triggers the lookup
# and waits for it. valid=30s means that is roughly every 30 s per worker process, so
# every resolution is a request-level risk; a UDP reply lost in flight is a 3 s wait and
# then a 502, and the reply that arrives afterwards is logged as a wrong ident because
# nginx has already given up on that transaction id. Counting the two classes across the
# rotated logs: 0 in every pre-pin file (182 historical lines) and 1+1 in the 2.9 h since.
# The lookup itself is not slow — dig through the stub and through both of
# systemd-resolved's upstreams answers in 0-14 ms — so this is packet loss on a path that
# the previous config never used in band. Fixing the failure mode is therefore: somewhere
# else to send the query, and far fewer queries.
#
# What this script changes, in the two staging site files:
#   resolver 127.0.0.53 valid=30s ipv6=off;      -> resolver 127.0.0.53 <fallback> valid=300s ipv6=off;
#   resolver_timeout 3s;                        -> resolver_timeout 1s;
# The 3 s bound is not theoretical. The transport-log line for that same 502 reads
#   request_time=3.003 connect_time=- header_time=- upstream=- conn_requests=1
# which is nginx giving up on the lookup at exactly resolver_timeout without ever opening a
# socket. The runner logged 8119 ms for the identical poll, so ~5.1 s of it went before
# nginx recorded the request at all — that part is the client leg of the runner's own fetch
# (scripts/content-runner/) and belongs to task #107, not here.
#
# nginx's resolver_timeout is per nameserver attempt, so two servers at 1 s bound a lookup
# at about 2 s: below the window that trips a stall in the transport log, and short enough
# that the runner's 10 s ceiling is never spent on a DNS reply. valid=300s cuts the number
# of in-band lookups tenfold. The record's own TTL is ~150 s, so nginx may now hold an
# address for roughly twice that; for a Cloudflare anycast hostname the practical effect
# of staleness is a few minutes of dialling a POP that has since moved, which the connect
# timeout already handles. That is the trade being made, deliberately, against 502s.
#
# What it does NOT claim to fix: nginx logs a lookup that failed, not one that succeeded
# slowly, so a stalled-but-successful resolution is invisible here and in error.log. Two of
# the three post-reload claim_slow events that were large enough to name are already
# accounted for elsewhere — 01:45:47 has connect_time=0.017 with header_time=6.643 (the
# Worker took 6.6 s to answer on a socket that connected in 17 ms) and 01:20:30 has
# request_time=0.418 against a runner figure of 5480 ms (client leg). Lowering the lookup
# rate cannot touch either of those; it only removes the class that ends in a 502.
#
# The fallback nameserver is the provider's own resolver (systemd-resolved's upstream,
# read from resolvectl at measurement time) rather than a third-party one, so the change
# adds no new external dependency; it is probed for reachability below before it is ever
# written into a config that gets loaded.
#
# The :8443 preview block is untouched — it proxies to Next.js on 127.0.0.1:3001.
#
# DRY RUN BY DEFAULT. With APPLY unset the script edits the two files, runs `nginx -t`
# against them, restores the backups and never reloads. The reload is the operator's call.
#
# Status: APPLIED on staging 2026-12-13 06:36:54 CET by the operator (backup
# /root/backups/worker-resolver-20261213T053654Z). Re-running it against the applied config
# is refused by the guards below, which is the intended behaviour, not a bug.
#
# Two things the first apply run taught, both now fixed in this file:
#   - a pipeline whose only failure mode is finding nothing (a healthy runner) aborted the
#     script under `set -euo pipefail`, so the footer and the rollback line never printed;
#   - `cmd 2>&1 | tee log; echo rc=$?` reports tee's status, never the script's. To read
#     the script's own status, use `set -o pipefail` in the calling shell or redirect to a
#     file and check separately.
#
# Usage:
#   bash scripts/harden-worker-resolver.sh                    # rehearse, no reload
#   APPLY=1 bash scripts/harden-worker-resolver.sh            # apply and reload
#   FALLBACK_DNS=1.1.1.1 bash scripts/harden-worker-resolver.sh   # rehearse with another fallback
set -euo pipefail

APPLY="${APPLY:-0}"
WORKER_HOST="${WORKER_HOST:-restnest-staging-api.restnest.workers.dev}"
PRIMARY_DNS="${PRIMARY_DNS:-127.0.0.53}"
FALLBACK_DNS="${FALLBACK_DNS:-195.179.224.53}"
RESOLVERS="$PRIMARY_DNS $FALLBACK_DNS"
VALID="${VALID:-300}"
TIMEOUT="${TIMEOUT:-1}"
SITES=(/etc/nginx/sites-available/restnest /etc/nginx/sites-available/restnest-tls)
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="/root/backups/worker-resolver-$STAMP"
TRANSPORT=/var/log/nginx/restnest-transport.log
ACCESS=/var/log/nginx/access.log
ERRLOG=/var/log/nginx/error.log

echo "mode: $([[ "$APPLY" == "1" ]] && echo 'APPLY (reload + verify)' || echo 'DRY RUN (nginx -t, then restore)')"
echo "host: $WORKER_HOST   resolver: $RESOLVERS valid=${VALID}s ipv6=off   timeout: ${TIMEOUT}s"

for f in "${SITES[@]}"; do
  [[ -f "$f" ]] || { echo "REFUSED: $f does not exist" >&2; exit 1; }
  [[ "$(grep -c "^    resolver $PRIMARY_DNS valid=30s ipv6=off;$" "$f" || true)" == "1" ]] || {
    echo "REFUSED: $f does not hold exactly one 'resolver $PRIMARY_DNS valid=30s ipv6=off;' line" >&2
    exit 1
  }
  [[ "$(grep -c "^    resolver_timeout 3s;$" "$f" || true)" == "1" ]] || {
    echo "REFUSED: $f does not hold exactly one 'resolver_timeout 3s;' line" >&2; exit 1
  }
done

echo "==> the fallback nameserver has to answer before it becomes load-bearing"
fb_ok=0
for i in 1 2 3; do
  qt=$(dig +tries=1 +time=3 +noall +stats "@$FALLBACK_DNS" "$WORKER_HOST" A 2>/dev/null \
    | awk '/Query time:/ {print $4}')
  ans=$(dig +tries=1 +time=3 +short "@$FALLBACK_DNS" "$WORKER_HOST" A 2>/dev/null | tr '\n' ' ')
  if [[ -n "${qt:-}" && "$qt" -le 1000 && -n "$ans" ]]; then
    echo "  [ok  ] @$FALLBACK_DNS -> $ans ($qt ms, try $i)"
    fb_ok=$((fb_ok + 1))
  else
    echo "  [FAIL] @$FALLBACK_DNS gave '${ans:-nothing}' in '${qt:-no} ms'"
  fi
done
(( fb_ok >= 2 )) || { echo "REFUSED: the fallback nameserver is not dependable; nothing changed" >&2; exit 1; }

mkdir -p "$BACKUP_DIR"
for f in "${SITES[@]}"; do cp -a "$f" "$BACKUP_DIR/"; done
echo "backup: $BACKUP_DIR"

restore() {
  for f in "${SITES[@]}"; do cp -a "$BACKUP_DIR/$(basename "$f")" "$f"; done
  echo "restored the backups; the running config was never reloaded"
}

for f in "${SITES[@]}"; do
  echo "==> $f"
  awk -v res="$RESOLVERS" -v valid="$VALID" -v tmo="$TIMEOUT" '
    /^    resolver 127\.0\.0\.53 valid=30s ipv6=off;$/ {
      print "    resolver " res " valid=" valid "s ipv6=off;"; nres++; next
    }
    /^    resolver_timeout 3s;$/ { print "    resolver_timeout " tmo "s;"; ntm++; next }
    /^    # so valid=30s costs nothing and resolver_timeout bounds the lookup\.$/ {
      print "    # so a reply lost in flight costs the request that triggered the lookup."
      print "    # A second nameserver gives that query somewhere else to go, and a longer"
      print "    # valid= makes the in-band lookup rare instead of every 30 s per worker."
      ncm++; next
    }
    { print }
    END { if (nres != 1 || ntm != 1 || ncm != 1) exit 1 }
  ' "$f" > "$f.new" || {
    echo "REFUSED: the rewrite did not complete in $f (expected 1 resolver + 1 timeout + 1 comment)" >&2
    rm -f "$f.new"; restore; exit 1
  }
  old_res=$(grep -c "resolver $PRIMARY_DNS valid=30s" "$f.new" || true)
  new_res=$(grep -c "resolver $RESOLVERS valid=${VALID}s ipv6=off;" "$f.new" || true)
  new_tmo=$(grep -c "resolver_timeout ${TIMEOUT}s;" "$f.new" || true)
  if [[ "$old_res" != "0" || "$new_res" != "1" || "$new_tmo" != "1" ]]; then
    echo "REFUSED: wanted 0 old + 1 new + 1 timeout, got $old_res + $new_res + $new_tmo" >&2
    rm -f "$f.new"; restore; exit 1
  fi
  mv "$f.new" "$f"
  echo "  ok: resolver now '$RESOLVERS valid=${VALID}s', timeout ${TIMEOUT}s, stale form $old_res"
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
  echo "  APPLY=1 bash scripts/harden-worker-resolver.sh"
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
BODY="/tmp/rn-res-probe-body.$$"

# Bounded retry, because a graceful reload leaves the old workers draining and they serve
# some of the first requests. That is a caveat on the harness, not a pass: a check that
# only goes green on try 4 proves the route works, not that it is stall-free.
want() {
  local label=$1 want=$2 url=$3; shift 3
  local out got ctype try
  for try in 1 2 3 4 5; do
    out=$(curl -sS -m 20 -o "$BODY" -w '%{http_code} %{content_type} %{time_total}' "$@" "$url" 2>/dev/null)
    got=${out%% *}
    rest=${out#* }
    ctype=${rest%% *}
    tt=${rest##* }
    if [[ "$got" == "$want" ]]; then
      printf '  [ok  ] %-22s %s %-24s %ss %-40s (try %s)\n' "$label" "$got" "$ctype" "$tt" "$url" "$try"
      return 0
    fi
    sleep 2
  done
  printf '  [FAIL] %-22s got %s, want %s (%s) %s\n' "$label" "$got" "$want" "$ctype" "$url"
  return 1
}

echo "==> verify: the config that is actually loaded (nginx -T, not the file)"
n_new=$(nginx -T 2>/dev/null | grep -cE "^    resolver $PRIMARY_DNS $FALLBACK_DNS valid=${VALID}s ipv6=off;" || true)
n_tmo=$(nginx -T 2>/dev/null | grep -c "^    resolver_timeout ${TIMEOUT}s;" || true)
n_old=$(nginx -T 2>/dev/null | grep -cE "^    resolver .*valid=30s ipv6=off;" || true)
n_var=$(nginx -T 2>/dev/null | grep -c '^\s*proxy_pass \$rn_upstream;' || true)
n_lit=$(nginx -T 2>/dev/null | grep -cE "^\s*proxy_pass\s+https://$WORKER_HOST" || true)
echo "  resolver(new)=$n_new want 2   resolver_timeout=$n_tmo want 2   30s-form left=$n_old want 0"
echo "  variable proxy_pass=$n_var want 10   literal proxy_pass=$n_lit want 0"
[[ "$n_new" == "2" && "$n_tmo" == "2" && "$n_old" == "0" && "$n_var" == "10" && "$n_lit" == "0" ]] \
  || { echo "  [FAIL] the loaded config is not what this script writes"; fail=$((fail + 1)); }

echo "==> verify: the first request after the reload pays the cold lookup, and pays it in ms"
curl -s -m 20 -o /dev/null -w '    cold  %{http_code} %{time_total}s\n' https://staging.restnest.ca/health
for i in 1 2 3; do
  curl -s -m 20 -o /dev/null -w '    warm  %{http_code} %{time_total}s\n' https://staging.restnest.ca/health
done
echo "  (the cold figure is the in-band lookup; a stalled one would have been 1s x nameservers)"

echo "==> verify: the routes still behave on every listener"
want 'public 443 (CF path)' 200 'https://staging.restnest.ca/health' || fail=$((fail + 1))
want 'origin 443 direct' 200 'https://staging.restnest.ca/health' --resolve staging.restnest.ca:443:127.0.0.1 -k || fail=$((fail + 1))
want 'origin 80 direct' 200 'http://staging.restnest.ca/health' --resolve staging.restnest.ca:80:127.0.0.1 || fail=$((fail + 1))
want 'spa shell /' 200 'https://staging.restnest.ca/' || fail=$((fail + 1))
want 'api query passthrough' 200 'https://staging.restnest.ca/api/properties?limit=1' || fail=$((fail + 1))
want 'admin auth gate' 401 'https://staging.restnest.ca/admin/rows/guests' || fail=$((fail + 1))
want 'media prefix routes' 404 'https://staging.restnest.ca/media/' || fail=$((fail + 1))

echo "==> verify: the upstreams are still IPv4 only (the pin must not have regressed)"
before=$(wc -l < "$TRANSPORT" 2>/dev/null || echo 0)
# `|| true` on every probe: a transient transport failure makes curl exit non-zero, and
# under `set -e` that would abort the script mid-verification with the new config loaded.
for i in $(seq 1 25); do curl -s -m 10 -o /dev/null https://staging.restnest.ca/admin/counts || true; done
sleep 2
new=$(( $(wc -l < "$TRANSPORT") - before ))
tail -n +"$((before + 1))" "$TRANSPORT" | grep -o 'upstream=[^ ,]*' | sort | uniq -c | sed 's/^/    /' || true
v6=$(tail -n +"$((before + 1))" "$TRANSPORT" | grep -c 'upstream=\[' || true)
echo "  transport log grew by $new lines (25 probes); IPv6 upstreams: $v6 (want 0)"
(( new >= 20 )) || { echo "  [FAIL] fewer than 20 probes logged: this window proves nothing"; fail=$((fail + 1)); }
(( v6 == 0 )) || { echo "  [FAIL] an IPv6 upstream is being dialled again"; fail=$((fail + 1)); }

echo "==> verify: the claim route answers (the 502 above was one poll, not a queue wedge)"
# `|| true` is load-bearing here, and its absence is why the 2026-12-13 apply run stopped
# one line short of its own footer. `grep` exits 1 when it matches nothing, and a healthy
# runner matches nothing -- so under `set -euo pipefail` the *success* case aborted the
# script before the two counts below and the rollback line ever printed. The log for that
# run is 39 lines and ends at this header. A check that can only fail by succeeding must
# be guarded; see KNOWN_ISSUES.md.
journalctl -u restnest-content-runner --since "$RELOAD_TS" --no-pager -q 2>/dev/null \
  | grep -aiE 'tick_failed|fetch failed|timeout' | tail -3 | cut -c1-140 | sed 's/^/    /' || true
echo "  runner failures since the reload: $(journalctl -u restnest-content-runner --since "$RELOAD_TS" --no-pager -q 2>/dev/null | grep -aicE 'tick_failed|fetch failed' || true)"
echo "  5xx on the claim route in today's access.log (all of it is post-reload): $({ grep -F '"POST /admin/content/jobs/claim' "$ACCESS" 2>/dev/null || true; } | awk '$9>=500' | wc -l)"

rm -f "$BODY"
echo
echo "what this cannot prove in one run: the failover itself only shows up when a reply is"
echo "actually lost, which happened once in 2.9 h before this change. The observational check"
echo "is the resolution-error count, which scripts/staging-error-inventory.sh now prints:"
echo "  grep -cE 'could not be resolved|wrong ident' /var/log/nginx/error.log"
echo "against the pre-change baseline of 1 per 3 h at valid=30s; at valid=300s the exposure is"
echo "1/10th the lookups, and each lost reply should now be answered by the fallback at ~1 s"
echo "instead of ending in a 502 at 3 s."
echo
echo "rollback (live-fire: restores the pre-change files and reloads):"
echo "  cp -a $BACKUP_DIR/restnest $BACKUP_DIR/restnest-tls /etc/nginx/sites-available/ && nginx -t && systemctl reload nginx"
if (( fail > 0 )); then
  echo "FAILED: $fail check(s) did not pass. The new config IS loaded and was not reverted"
  echo "automatically -- use the rollback line above if you want the old behaviour back."
  exit 1
fi
echo "all checks passed: failover resolver, in-band lookup every ${VALID}s instead of 30s,"
echo "IPv4-only upstreams intact."
echo "done"
