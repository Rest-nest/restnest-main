#!/usr/bin/env bash
# Rank the staging error surface into third-party noise and defects worth fixing.
#
# Why this exists: "there are lots of errors in staging" is true and misleading at the
# same time. Most of what the logs show is background radiation from scanners that reach
# the origin through Cloudflare — /boaform/admin/formLogin floods alone accounted for
# 3,011 of 3,083 405s — and a report that leads with those buries the handful of lines
# that are this project's own faults. The script separates them by construction: a
# request is noise when its *path shape* matches a known scanner probe or its status is
# a malformed-request 400 from a client that never speaks the app's protocol, and it is
# a candidate otherwise.
#
# Four sources, in the order the report prints them:
#   1. /var/log/nginx/access.log        — status x path shape, split noise/candidate
#   2. /var/log/nginx/restnest-transport.log — upstream connect failures by address family
#   3. /var/log/nginx/error.log         — nginx's own complaints, grouped
#   4. journalctl for the two services  — Next preview + content runner, grouped
# then a short live probe of the asset paths that a log line cannot prove (icons, og:image).
#
# Read-only. Nothing here writes to nginx, D1, or any service.
#
# Usage: bash scripts/staging-error-inventory.sh            # today's access.log
#        DAYS=3 bash scripts/staging-error-inventory.sh     # include rotated logs
set -uo pipefail

BASE="${BASE:-https://staging.restnest.ca}"
DAYS="${DAYS:-1}"
ACCESS=/var/log/nginx/access.log
TRANSPORT=/var/log/nginx/restnest-transport.log
ERRLOG=/var/log/nginx/error.log

# Path shapes that are not this application. Matched as a prefix against the normalised
# path, because the floods arrive glued together (`/boaform/adminformLogout//boaform/
# admin/formSysCmd` is one request target) and an anchored match would call them ours.
NOISE_RE='^/(boaform|login\.html|cgi-bin|manager/html|phpmyadmin|pma|vendor/|wp-|xmlrpc\.php|HNAP1|GponForm|shell|etc/passwd|\.env|\.git|_ignition|telescope|debug|geoip|api/v1|api/v2|api/config|admin/v2|dashboard/|vpn/|userportal/|web-console/|mifs/|mics/|dana-na/|sslvpn_logon|public/login|por/login|logon/LogonPoint|extender\.html|index\.plx|com/|fog/|Install/|cs/Satellite|cdn-cgi/|mcp|remote/login)'

export RN_RE="$NOISE_RE"

rule() { printf '%s\n' '----------------------------------------------------------------------'; }
hdr() { rule; echo "## $*"; rule; }

echo "staging error inventory — $(date -u +%Y-%m-%dT%H:%M:%SZ) — base $BASE, days=$DAYS"
echo "access log: $ACCESS ($(wc -l < "$ACCESS" 2>/dev/null || echo 0) lines)"

# Rotated logs are gzip after the first; zcat handles both.
if [[ "$DAYS" != "1" ]]; then
  ACCESS_SRC="/tmp/rni-access.$$"
  { cat "$ACCESS"; zcat -f $(ls "$ACCESS".[0-9]* 2>/dev/null | head -n "$((DAYS - 1))"); } > "$ACCESS_SRC" 2>/dev/null
  echo "including $((DAYS - 1)) rotated file(s): $ACCESS_SRC ($(wc -l < "$ACCESS_SRC") lines)"
else
  ACCESS_SRC="$ACCESS"
fi

hdr "1. HTTP statuses on the edge (access.log)"
awk '{ print $9 }' "$ACCESS_SRC" | sort | uniq -c | sort -rn | head -20 | sed 's/^/  /'

hdr "2. 4xx/5xx by path shape — NOISE (known scanner probes)"
awk '$9 ~ /^[45]/ { print $9, $7 }' "$ACCESS_SRC" \
  | sed -E 's#/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}#/:id#g; s#/[0-9]+#/:n#g' \
  | awk '{ p=$2; sub(/\?.*$/, "", p);
      if (p ~ ENVIRON["RN_RE"] || p ~ /[.](php|asp|aspx|jsp|env|git|sql|bak|old|conf|yml|yaml|tar\.gz|zip|7z)$/ || p ~ /:\/\// || p ~ /^[a-zA-Z0-9._-]+:[0-9]+$/ || p !~ /^\//) print $1, p }' \
  | sort | uniq -c | sort -rn | head -25 | sed 's/^/  /'
noise=$(awk '$9 ~ /^[45]/ { print $9, $7 }' "$ACCESS_SRC" \
  | sed -E 's#/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}#/:id#g; s#/[0-9]+#/:n#g' \
  | awk '{ p=$2; sub(/\?.*$/, "", p);
      if (p ~ ENVIRON["RN_RE"] || p ~ /[.](php|asp|aspx|jsp|env|git|sql|bak|old|conf|yml|yaml|tar\.gz|zip|7z)$/ || p ~ /:\/\// || p ~ /^[a-zA-Z0-9._-]+:[0-9]+$/ || p !~ /^\//) c++ } END { print c+0 }')
total45=$(awk '$9 ~ /^[45]/' "$ACCESS_SRC" | wc -l)
echo "  noise rows: $noise of $total45 4xx/5xx lines"

hdr "3. 4xx/5xx by path shape — CANDIDATES (paths this app actually serves)"
awk '$9 ~ /^[45]/ { print $9, $7 }' "$ACCESS_SRC" \
  | sed -E 's#/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}#/:id#g; s#/[0-9]+#/:n#g' \
  | awk '{ p=$2; sub(/\?.*$/, "", p);
      if (!(p ~ ENVIRON["RN_RE"]) && p !~ /[.](php|asp|aspx|jsp|env|git|sql|bak|old|conf|yml|yaml|tar\.gz|zip|7z)$/ && p !~ /:\/\// && p !~ /^[a-zA-Z0-9._-]+:[0-9]+$/ && p ~ /^\//) print $1, p }' \
  | sort | uniq -c | sort -rn | head -30 | sed 's/^/  /'

hdr "4. Upstream connect failures by address family (transport log)"
if [[ -r "$TRANSPORT" ]]; then
  python3 - "$TRANSPORT" <<'PY'
import re, sys, collections
fam = collections.Counter()
paths = collections.Counter()
bad = 0
for line in open(sys.argv[1], errors='replace'):
    m = re.search(r'upstream=(\S+)', line)
    if not m:
        continue
    c = re.search(r'connect_time=(\S+)', line)
    st = re.search(r'status=(\d+)', line)
    us = re.search(r'upstream_status=(\S+)', line)
    addr = m.group(1)
    # A stalled connect logs connect_time=- ; a 499/502 with an empty upstream never
    # connected at all. Either way the family is the point of this table.
    stalled = (c and c.group(1) == '-') or (st and st.group(1) in ('499', '502', '504'))
    if not stalled:
        continue
    bad += 1
    for a in addr.split(','):
        a = a.strip()
        if not a or a == '-':
            continue
        fam['IPv6' if a.startswith('[') or a.count(':') > 1 else 'IPv4'] += 1
    p = re.search(r'"(GET|POST|PUT|PATCH|DELETE) (\S+)', line)
    if p:
        paths[re.sub(r'/[0-9a-f-]{36}', '/:id', p.group(2))] += 1
print('  stalled/failed lines: %d' % bad)
for k, v in fam.most_common():
    print('  %-6s upstream addresses: %d' % (k, v))
print('  top affected paths:')
for k, v in paths.most_common(8):
    print('    %5d  %s' % (v, k))
PY
else
  echo "  (unreadable: $TRANSPORT)"
fi

hdr "5. nginx error.log grouped"
if [[ -r "$ERRLOG" ]]; then
  grep -oE '\[error\].*' "$ERRLOG" \
    | sed -E 's|\[error\] [0-9]+#[0-9]+: \*[0-9]+|[error]|; s#, client:.*##; s#https?://[^ ]*#URL#g; s#"[^"]*"#"REQ"#g' \
    | sort | uniq -c | sort -rn | head -15 | sed 's/^/  /'
else
  echo "  (unreadable: $ERRLOG)"
fi

hdr "6. Service logs (journalctl, since today)"
for unit in restnest-preview restnest-content-runner; do
  echo "  --- $unit"
  journalctl -u "$unit" --since today --no-pager -q 2>/dev/null \
    | grep -aiE 'error|warn|fail|exception|unhandled|ECONN|ETIMEDOUT' \
    | sed -E 's/^[A-Za-z0-9: .-]+//; s#[0-9a-f]{8}-[0-9a-f-]{27}#:id#g; s#https?://[^ "]+#URL#g; s/[0-9]+/N/g' \
    | sort | uniq -c | sort -rn | head -10 | sed 's/^/    /'
  echo "    (lines matching error/warn/fail: $(journalctl -u "$unit" --since today --no-pager -q 2>/dev/null | grep -aicE 'error|warn|fail|exception|unhandled|ECONN|ETIMEDOUT'))"
done

hdr "7. Live asset probes a log line cannot prove"
# Two hosts, because staging serves two applications from one name: :443 is the Vite
# admin SPA (whose `location / { try_files ... /index.html; }` answers an asset request
# with the shell at 200 text/html — a 200 that is not the asset), and :8443 is the Next
# preview, which is where the site's own icons live.
PREVIEW="${PREVIEW:-https://staging.restnest.ca:8443}"
probe() {
  printf '  %-24s %-22s %s\n' "$2" "$1" \
    "$(curl -s -o /dev/null -m 25 -w 'http=%{http_code} type=%{content_type} bytes=%{size_download}' "$1$2")"
}
for p in /favicon.ico /favicon.svg /apple-touch-icon.png /logo.svg /health; do probe "$BASE" "$p"; done
echo
for p in /favicon.ico /favicon.svg /apple-touch-icon.png /health; do probe "$PREVIEW" "$p"; done
echo
echo "  (want image/* on every asset row; text/html on an asset path is the SPA fallback)"
OG="$(curl -s -m 25 "$PREVIEW/management" | grep -oE 'property="og:image" content="[^"]+"' | head -1 | sed 's/.*content="//; s/"$//')"
echo "  og:image on $PREVIEW/management: ${OG:-none}"
if [[ -n "$OG" ]]; then
  printf '  %-28s %s\n' "${OG##*/}" \
    "$(curl -s -o /dev/null -m 25 -w 'http=%{http_code} type=%{content_type} bytes=%{size_download}' "$OG")"
fi

rule
echo "reading the report: section 2 is other people's traffic, section 3 is ours."
echo "Section 4 is the one family-level defect this box has: an IPv6 upstream that"
echo "stalls. scripts/force-ipv4-worker-upstream.sh rehearses the fix."
[[ -n "${ACCESS_SRC:-}" && "$ACCESS_SRC" != "$ACCESS" ]] && rm -f "$ACCESS_SRC"
echo "done"
