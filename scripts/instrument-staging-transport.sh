#!/usr/bin/env bash
# Put per-phase timings on the staging proxy path, and bound the connect that has no clock.
#
# Why this exists. The runner has 250 `tick_failed` lines since 2026-12-04 and 79 of the
# claim polls in the staging access log for 2026-12-05..12-10 ended `499` with 0 bytes
# written -- a 30-second wait that the log cannot attribute to a hop. `combined` carries no
# timing variables, and this box defined no `log_format` at all (`grep -rn log_format
# /etc/nginx` was empty), so the request was already invisible before it reached nginx.
#
# This script converges the `location /admin/` of the TLS site to one canonical shape and is
# safe to re-run: it inserts what is missing, rewrites a value that drifted, and refuses
# unless the resulting block holds exactly one of each directive. Re-run it after a rollback
# or after an edit by hand and the box returns to this description.
#
# What it adds, and one thing an earlier version of this comment got wrong:
#   * A named `log_format` in a new conf.d file, and two `access_log` lines inside
#     `location /admin/` of the TLS site. The first version of this file claimed the
#     http-level `combined` log "keeps writing", so access.log measurements stayed valid.
#     That is FALSE: a location-level `access_log` REPLACES the ones it inherits rather than
#     adding to them. Measured on 2026-12-12 against `/var/log/nginx/access.log.1`, anchored
#     to the request path (`"(GET|POST|HEAD) /admin/`): 2,395 requests before the 13:34:56
#     reload on 2026-12-11 and **0 after it**. Every poll count since has had to come from
#     the transport log. The fix is the second line below, which restates the http-level
#     target inside the location, so a request is written to both files and access.log
#     stays comparable with the history before the instrumentation.
#   * `proxy_connect_timeout`, canonical value 2s. History of this number: it was unset, so
#     the 60s default applied -- longer than the runner's own ceiling, which is why a stalled
#     poll shows up as the client hanging up (`499`) rather than as anything nginx names.
#     It was set to 5s on 2026-12-11, which stopped the unbounded wait but did not stop the
#     abort: a transport line read `status=499 request_time=9.931 response_time=5.002, 4.92`,
#     i.e. two consecutive failed connects consumed the whole 10s budget before the runner
#     gave up. 2s is chosen from the observed distribution, not picked: over 4,413 recorded
#     connects p50 is 0.016s, p90 0.061, p99 1.545, p999 3.321, max 4.686, and **39 samples
#     (0.884%) exceed 2.000s** -- those become a retry on another edge instead of a success.
#     The bound that matters is the arithmetic: nginx retried up to 3 addresses here, and
#     4 attempts x 2s + a healthy request at p50 0.437s stays inside the runner's 10s ceiling,
#     where 4 x 5s cannot. Do not raise it above 2s for that reason alone.
#   * NOT a `resolver` + variable `proxy_pass`. That pair is the usual answer to "nginx pinned
#     a Cloudflare IP", and it was tested here and rejected: `ss -tnp` during live polls shows
#     nginx's upstream peers are 104.21.81.117 and 172.67.159.208, which is exactly what
#     `getent ahostsv4 restnest-staging-api.restnest.workers.dev` returns today, so there is
#     nothing stale to re-resolve. A literal `proxy_pass` ignores `resolver` anyway, so adding
#     it now would have been decoration. Forcing IPv4 for this upstream is a separate, still
#     open change (the stalls are all IPv6) and it needs its own rehearsal, because a variable
#     `proxy_pass` changes URI handling and `proxy_ssl_name` has to be checked with it.
#
# Usage (root on the staging box):
#   bash scripts/instrument-staging-transport.sh              # converge, reload, verify
#   REHEARSAL=1 bash scripts/instrument-staging-transport.sh   # print the diff, change nothing
#   RN_PROXY_CONNECT_TIMEOUT=3s bash scripts/instrument-staging-transport.sh
# Reversible: the script prints the backup path and the exact rollback at the end.
set -euo pipefail

TLS_SITE=/etc/nginx/sites-available/restnest-tls
FORMAT_FILE=/etc/nginx/conf.d/restnest-transport-log.conf
TIMING_LOG=/var/log/nginx/restnest-transport.log
MAIN_LOG=/var/log/nginx/access.log
CONNECT_TIMEOUT="${RN_PROXY_CONNECT_TIMEOUT:-2s}"
REHEARSAL="${REHEARSAL:-0}"

case "$CONNECT_TIMEOUT" in
  *[!0-9ms]*) echo "REFUSED: RN_PROXY_CONNECT_TIMEOUT must be digits plus s or ms, got: $CONNECT_TIMEOUT" >&2; exit 1 ;;
esac

TMP_DIR=$(mktemp -d /tmp/rn-transport-converge.XXXXXX)
trap 'rm -rf "$TMP_DIR"' EXIT
NEW_SITE="$TMP_DIR/restnest-tls"
NEW_FORMAT="$TMP_DIR/restnest-transport-log.conf"

echo "==> candidate $FORMAT_FILE"
cat > "$NEW_FORMAT" <<'CONF'
# Per-phase timings for the proxied staging API path. Written by
# scripts/instrument-staging-transport.sh.
#
# A location-level access_log REPLACES the access_log it would inherit, which is why
# the /admin/ location carries two access_log lines: this timed one, and a restatement
# of the http-level combined target so access.log keeps its history. Do not delete the
# second one on the theory that the http-level directive already covers it -- it does not.
#
# Reading one line: connect_time is nginx -> Cloudflare (TCP + TLS) for the attempts that
# completed a handshake. A connect that TIMED OUT is logged as a dash here, and its elapsed
# time appears in response_time instead, so a stalled pair reads
# `connect_time=-, - response_time=5.002, 4.92` -- the missing numbers are the signal, not a
# gap in the format. upstream_status with more than one value means nginx retried a second
# address, which is how one dead edge IP shows up in the data.
log_format rn_transport '$time_iso8601 host=$host "$request" status=$status sent=$body_bytes_sent'
                        ' request_time=$request_time connect_time=$upstream_connect_time'
                        ' header_time=$upstream_header_time response_time=$upstream_response_time'
                        ' upstream=$upstream_addr upstream_status=$upstream_status'
                        ' conn=$connection conn_requests=$connection_requests'
                        ' tls=$ssl_protocol h2=$http2 request_id=$request_id';

# The site file is written by the same script; see its header for the whole rationale.
CONF

echo "==> candidate $TLS_SITE"
if [[ ! -f $TLS_SITE ]]; then
  echo "REFUSED: $TLS_SITE not found" >&2
  exit 1
fi
# The program is passed in single quotes, so it contains no apostrophes and no backticks --
# including in the comment line it prints into the config.
awk -v ct="$CONNECT_TIMEOUT" -v timing_log="$TIMING_LOG" -v main_log="$MAIN_LOG" '
  /^    location \/admin\/ \{/ { in_admin = 1 }
  !in_admin { print; next }
  /^ *# instrument-staging-transport/ { have_comment = 1; print; next }
  /^ *proxy_connect_timeout / {
    sub(/proxy_connect_timeout [^;]*;/, "proxy_connect_timeout " ct ";")
    have_ct = 1; print; next
  }
  /^ *access_log / {
    if (index($0, timing_log) > 0) have_timing = 1
    else if (index($0, main_log) > 0) have_main = 1
    print; next
  }
  /^ *proxy_ssl_server_name on;/ {
    match($0, /^ */); ind = substr($0, 1, RLENGTH); print; next
  }
  /^ *\}/ {
    if (ind == "") { print; in_admin = 0; next }
    if (!have_ct || !have_timing || !have_main) {
      if (!have_comment) print ind "# instrument-staging-transport.sh: see the script header for why this block is instrumented"
      if (!have_ct) print ind "proxy_connect_timeout " ct ";"
      if (!have_timing) print ind "access_log " timing_log " rn_transport;"
      if (!have_main) print ind "access_log " main_log " combined;"
    }
    print
    in_admin = 0
    next
  }
  { print }
' "$TLS_SITE" > "$NEW_SITE"

# Assert the *result*, not the edit: exactly one of each directive, and no second
# proxy_connect_timeout that nginx would reject as a duplicate.
block=$(awk '/^    location \/admin\/ \{/,/^ *\}/' "$NEW_SITE")
if [[ -z "$block" ]]; then
  echo "REFUSED: no location /admin/ block found in $TLS_SITE" >&2
  exit 1
fi
if [[ $(printf '%s\n' "$block" | grep -c 'proxy_connect_timeout') != 1 ]]; then
  echo "REFUSED: the /admin/ block does not hold exactly one proxy_connect_timeout" >&2
  exit 1
fi
for pat in "proxy_connect_timeout $CONNECT_TIMEOUT;" \
           "access_log $TIMING_LOG rn_transport;" \
           "access_log $MAIN_LOG combined;"; do
  n=$(printf '%s\n' "$block" | grep -Fc "$pat" || true)
  if [[ "$n" != 1 ]]; then
    echo "REFUSED: expected exactly one [$pat] in the /admin/ block, got $n" >&2
    exit 1
  fi
done
echo "  assertions: one of each directive in the /admin/ block, timeout=$CONNECT_TIMEOUT"

if [[ "$REHEARSAL" == "1" ]]; then
  echo
  echo "==> REHEARSAL: nothing on the box was touched. Diff of $TLS_SITE:"
  diff -u "$TLS_SITE" "$NEW_SITE" || true
  echo "==> Diff of $FORMAT_FILE:"
  if [[ -f $FORMAT_FILE ]]; then diff -u "$FORMAT_FILE" "$NEW_FORMAT" || true; else echo "  (new file)"; fi
  echo "==> resulting /admin/ block:"
  printf '%s\n' "$block" | sed 's/^/  /'
  echo
  echo "rehearsal only; rerun without REHEARSAL=1 to apply."
  exit 0
fi

BACKUP_DIR="/root/nginx-backup-$(date +%Y%m%d%H%M%S)"
mkdir -p "$BACKUP_DIR"
cp -a "$TLS_SITE" "$BACKUP_DIR/"
[[ -f $FORMAT_FILE ]] && cp -a "$FORMAT_FILE" "$BACKUP_DIR/" || true
echo "backup: $BACKUP_DIR"

BEFORE_ACCESS=$(grep -cE '"(GET|POST|HEAD) /admin/' "$MAIN_LOG" || true)
BEFORE_TIMING=$(wc -l < "$TIMING_LOG" 2>/dev/null || echo 0)

cp -a "$NEW_FORMAT" "$FORMAT_FILE"
cp -a "$NEW_SITE" "$TLS_SITE"

echo "==> nginx -t"
if ! nginx -t; then
  echo "nginx rejected the new config; restoring from $BACKUP_DIR" >&2
  cp -a "$BACKUP_DIR/restnest-tls" "$TLS_SITE"
  [[ -f "$BACKUP_DIR/restnest-transport-log.conf" ]] && cp -a "$BACKUP_DIR/restnest-transport-log.conf" "$FORMAT_FILE" || rm -f "$FORMAT_FILE"
  echo "restored. nginx was never reloaded, so the running config is unchanged." >&2
  exit 1
fi

echo "==> reload"
systemctl reload nginx

echo "==> the running config carries the new value (nginx -T reads what is loaded, not the file)"
nginx -T 2>/dev/null | grep -c "proxy_connect_timeout $CONNECT_TIMEOUT;"

echo "==> one claim round trip (401, no D1 write, no attempt cost), tagged so both logs can be matched"
echo "    Retried on purpose: a graceful reload leaves the old workers draining, and a request an"
echo "    old worker serves still uses the previous config. Measured on 2026-12-12: the first probe"
echo "    after the reload reached restnest-transport.log but never reached access.log (it is absent"
echo "    from access.log to this day), while a probe issued after the drain is in both."
PROBE_ID=""
PROBE_FOUND=0
for attempt in 1 2 3 4 5 6; do
  PROBE_ID="rn-admin-log-probe-$(date +%s)-$attempt"
  code=$(curl -s -o /dev/null -w '%{http_code}' \
    -X POST -H 'Content-Type: application/json' -H "User-Agent: $PROBE_ID" \
    -d '{}' https://staging.restnest.ca/admin/content/jobs/claim || echo 000)
  sleep 3
  if [[ "$(grep -c "$PROBE_ID" "$MAIN_LOG" 2>/dev/null || true)" == 1 ]]; then
    echo "  attempt $attempt: HTTP $code, and it is in $(basename "$MAIN_LOG") -- $PROBE_ID"
    PROBE_FOUND=1
    break
  fi
  echo "  attempt $attempt: HTTP $code, not in $(basename "$MAIN_LOG") yet (a pre-reload worker is still draining)"
done

AFTER_ACCESS=$(grep -cE '"(GET|POST|HEAD) /admin/' "$MAIN_LOG" || true)
AFTER_TIMING=$(wc -l < "$TIMING_LOG")
echo "==> access.log gained the /admin/ request again"
echo "  anchored /admin/ lines: $BEFORE_ACCESS -> $AFTER_ACCESS (delta $((AFTER_ACCESS - BEFORE_ACCESS)); want >=1 -- the runner polls /admin/content/jobs/claim every ~20s, so its own traffic lands in this window too and an exact +1 would false-fail)"
echo "  probe found in access.log by its own User-Agent: $(grep -c "$PROBE_ID" "$MAIN_LOG" || true) (want exactly 1 -- this is the assertion that proves it, because no other request carries that tag)"
echo "==> transport timings still recorded"
echo "  transport lines: $BEFORE_TIMING -> $AFTER_TIMING (want growth; the runner polls every ~20s)"
echo "  note: rn_transport logs no User-Agent, so the tag can only prove membership of"
echo "  $(basename "$MAIN_LOG"). The two files are matched by second + path + status instead."
tail -n 1 "$TIMING_LOG" | cut -c1-150 | sed 's/^/  /'

FAILED=0
[[ "$AFTER_ACCESS" -gt "$BEFORE_ACCESS" ]] || { echo "[FAIL] access.log gained no /admin/ line at all -- the restated access_log is not taking effect"; FAILED=1; }
[[ "$PROBE_FOUND" == 1 ]] || { echo "[FAIL] no probe reached access.log in 6 attempts -- the reload never took effect for new workers"; FAILED=1; }
[[ "$AFTER_TIMING" -gt "$BEFORE_TIMING" ]] || { echo "[FAIL] the transport log stopped growing"; FAILED=1; }

echo
if [[ "$FAILED" == 0 ]]; then
  echo "RESULT: converged, reloaded, a tagged request is present in $(basename "$MAIN_LOG") again, and the timed log still grows"
else
  echo "RESULT: FAILED -- check the two counts above before trusting this measurement window"
fi
echo
echo "rollback (needs a reload):"
echo "  cp -a $BACKUP_DIR/restnest-tls $TLS_SITE; cp -a $BACKUP_DIR/restnest-transport-log.conf $FORMAT_FILE; systemctl reload nginx"
exit $FAILED
