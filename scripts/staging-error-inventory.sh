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
# then a short live probe of the asset paths that a log line cannot prove (icons, og:image)
# and 7b, which asks the Worker's public D1 reads on both the box and the origin so a
# query_failed cannot be mistaken for the transport fault that section 4 measures.
# Section 4 also reports the shape that a status count cannot see: a request whose
# connect_time carries a comma made two upstream attempts, so the first address failed to
# connect and nginx recovered on the second — 200 at the client, 2.4 s of wall clock.
# Section 5b counts the opposite direction, where nginx never got an address at all and
# the request died as a 502 on a DNS lookup.
#
# Read-only. Nothing here writes to nginx, D1, or any service.
#
# Usage: bash scripts/staging-error-inventory.sh            # today's access.log
#        DAYS=3 bash scripts/staging-error-inventory.sh     # include rotated logs
set -uo pipefail

BASE="${BASE:-https://staging.restnest.ca}"
DAYS="${DAYS:-1}"
# All three log paths are overridable so this script can be rehearsed against fixtures
# instead of only against the live box. That is not cosmetic: section 5's first version had
# its input hardcoded, and the filter defect below went unnoticed for a day partly because
# there was no way to feed it a file with a [crit] line in it.
ACCESS="${ACCESS:-/var/log/nginx/access.log}"
TRANSPORT="${TRANSPORT:-/var/log/nginx/restnest-transport.log}"
ERRLOG="${ERRLOG:-/var/log/nginx/error.log}"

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
  # The ranked list above cannot say who sent a row. The combined format records no real
  # client IP (every address is a Cloudflare edge), so the user agent is the only client
  # signal left — and the 2026-12-13 /admin/counts 401s turned out to be this box's own
  # curl probes, which a UA split would have said on the page. The top candidate gets a
  # status x user-agent split, UA truncated to 48 chars.
  python3 - "$ACCESS_SRC" <<'PY'
import re, sys, collections
noise = re.compile(r"^(/(boaform|login\.html|cgi-bin|manager/html|phpmyadmin|pma|vendor/|wp-|xmlrpc\.php|HNAP1|GponForm|shell|etc/passwd|\.env|\.git|_ignition|telescope|debug|geoip|api/v1|api/v2|api/config|admin/v2|dashboard/|vpn/|userportal/|web-console/|mifs/|mics/|dana-na/|sslvpn_logon|public/login|por/login|logon/LogonPoint|extender\.html|index\.plx|com/|fog/|Install/|cs/Satellite|cdn-cgi/|mcp|remote/login))")
def norm(p):
    p = re.sub(r"/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", "/:id", p)
    p = re.sub(r"/[0-9]+", "/:n", p)
    return p.split("?")[0]
def bad(p):
    return (noise.match(p) or re.search(r"\.(php|asp|aspx|jsp|env|git|sql|bak|old|conf|yml|yaml|tar\.gz|zip|7z)$", p)
            or "://" in p or re.match(r"^[A-Za-z0-9._-]+:[0-9]+$", p) or not p.startswith("/"))
per_path = collections.Counter()
detail = collections.defaultdict(collections.Counter)
for line in open(sys.argv[1], errors="replace"):
    f = line.split()
    if len(f) < 9 or not re.match(r"^[45]", f[8]):
        continue
    p = norm(f[6])
    if bad(p):
        continue
    per_path[p] += 1
    m = re.findall(r'"([^"]*)"', line)
    ua = m[-1][:48] if m else "(none)"
    detail[p][(f[8], ua)] += 1
top = per_path.most_common(1)
if not top:
    print("  (no candidate rows)")
else:
    p, n = top[0]
    print("  top candidate %s (%d rows) — status x user agent:" % (p, n))
    for (st, ua), c in detail[p].most_common(6):
        print("    %5d  %s  %s" % (c, st, ua))
PY

hdr "4. Upstream connect failures by address family (transport log)"
if [[ -r "$TRANSPORT" ]]; then
  python3 - "$TRANSPORT" <<'PY'
import re, sys, collections
fam = collections.Counter()
paths = collections.Counter()
bad = 0
slow = 0
retried = 0
lines = 0
buckets = collections.Counter()
for line in open(sys.argv[1], errors='replace'):
    m = re.search(r'upstream=(\S+)', line)
    if not m:
        continue
    lines += 1
    rt = re.search(r'request_time=([\d.]+)', line)
    ct = re.search(r'connect_time=(\S+)', line)
    if rt and float(rt.group(1)) >= 2.0:
        slow += 1
        buckets[line[:13]] += 1
    # A comma in connect_time means nginx made more than one attempt, and a '-' as the
    # first entry means the first address never completed a connect at all. nginx then
    # retried the next one and the request succeeded, so the stall is real but invisible
    # to a status count: it shows up as 200 after 2.4 s.
    if ct and ',' in ct.group(1):
        retried += 1
    c = re.search(r'connect_time=(\S+)', line)
    st = re.search(r'status=(\d+)', line)
    us = re.search(r'upstream_status=(\S+)', line)
    addr = m.group(1)
    # A stalled connect logs connect_time=- , or "-," when nginx gave up on the first
    # address and tried a second one; a 499/502 with an empty upstream never connected at
    # all. Either way the family is the point of this table, so a leading dash counts even
    # when the line recovered — that dash is where the two seconds went.
    stalled = (c and c.group(1).startswith('-')) or (st and st.group(1) in ('499', '502', '504'))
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
print('  lines logged: %d   request_time >= 2 s: %d   of which nginx retried an address: %d'
      % (lines, slow, retried))
if buckets:
    span = len(buckets)
    print('  stalled-window hours: %d -> %.2f per hour over the hours that saw one'
          % (span, slow / float(span)))
    for k in sorted(buckets):
        print('    %s  %d' % (k, buckets[k]))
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
  # Every level nginx logs, not just [error]. The first version of this section grepped
  # '\[error\].*' and dropped the rest without saying so, which on 2026-12-13 hid four
  # [crit] SSL_do_handshake() failures -- the most severe level in the file, four attempts
  # in 1.5 s from one client IP against both the :443 and :8443 listeners. A report whose
  # job is to rank the error surface cannot carry a filter that removes a class silently.
  # So the census prints the file's line count and its per-level counts first: if a level is
  # absent from the grouped list below, the census proves whether it was never there or was
  # dropped, and "grouped lines" is read against "lines in" for the same reason.
  # Redaction boundary, stated because the rehearsal proves it rather than assumes it: the
  # pipeline strips everything from ", client:" to end of line, rewrites any https?:// URL to
  # URL, and rewrites any quoted string to "REQ". That covers the shapes nginx really logs --
  # the request line is quoted and sits after ", client:", and an upstream address is a URL.
  # It does NOT scrub a bare token in the middle of an unquoted message, and there is no
  # portable way to add that in sed (the case-insensitive substitution flag is GNU-only, so it
  # would fail open on a Mac). Nothing in nginx's own error text carries a credential, so this
  # section is grouped output and not a sanitised one.
  # No \S anywhere below: BSD sed and BSD grep do not support it, and this file is rehearsed
  # on a Mac before it reaches the box.
  # `grep -c ''` and not `wc -l` on purpose: wc counts newlines, so a file whose last line
  # has no trailing newline reads one line short -- and then "lines in" and "grouped lines"
  # agree by coincidence while a line really was dropped, which is the exact failure this
  # census exists to make visible. The rehearsal hit that: 14 content lines, wc said 13.
  total=$(grep -c '' "$ERRLOG" || true)
  echo "  lines in $ERRLOG: ${total:-0}"
  printf '  by level: '
  grep -oE '^[^ ]+ [^ ]+ \[[a-z]+\]' "$ERRLOG" | grep -oE '\[[a-z]+\]$' | sort | uniq -c \
    | awk '{ printf "%s=%d ", $2, $1 }'
  echo
  grouped=$(grep -E '^[^ ]+ [^ ]+ \[[a-z]+\]' "$ERRLOG" \
    | sed -E 's|^[0-9]{4}/[0-9]{2}/[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2} ||; s|^\[([a-z]+)\] ([0-9]+#[0-9]+: )?(\*[0-9]+ )?|[\1] |; s#, client:.*##; s#https?://[^ ]*#URL#g; s#"[^"]*"#"REQ"#g' \
    | sort | uniq -c | sort -rn)
  echo "  grouped lines: $(printf '%s\n' "$grouped" | awk '{ s += $1 } END { print s + 0 }')"
  if [[ "$total" != "$(printf '%s\n' "$grouped" | awk '{ s += $1 } END { print s + 0 }')" ]]; then
    echo "  NOTE: a line was not grouped -- it has no 'YYYY/MM/DD HH:MM:SS [level]' prefix"
    echo "        (a continuation, or a shape this census does not know). Read it raw:"
    echo "        grep -vnE '^[^ ]+ [^ ]+ \[[a-z]+\]' $ERRLOG"
  fi
  printf '%s\n' "$grouped" | head -15 | sed 's/^/  /'
  distinct=$(printf '%s\n' "$grouped" | grep -c . || true)
  if [[ "$distinct" -gt 15 ]]; then
    echo "  ($distinct distinct groups, showing the 15 largest)"
  fi
else
  echo "  (unreadable: $ERRLOG)"
fi

hdr "5b. Resolution failures on the variable-upstream routes (the cost of the IPv4 pin)"
# proxy_pass held in a variable is what makes resolver ipv6=off take effect, and it also
# makes nginx resolve in band: the first request after the cache entry expires waits for
# the lookup. When that lookup dies the request dies with it -- "could not be resolved
# (110: Operation timed out)" then a 502 -- and the reply that eventually turns up is
# logged as "wrong ident" against a transaction id nginx no longer has. Zero of either
# line exists in any pre-pin error log, so this is the pin's cost and it is countable.
for f in "$ERRLOG" /var/log/nginx/error.log.1 /var/log/nginx/error.log.*.gz; do
  [[ -r "$f" ]] || continue
  if [[ "$f" == *.gz ]]; then
    n=$(zcat "$f" 2>/dev/null | grep -cE 'could not be resolved|wrong ident' || true)
  else
    n=$(grep -cE 'could not be resolved|wrong ident' "$f" || true)
  fi
  printf '  %-38s %s\n' "$(basename "$f")" "$n"
done
echo "  the failing requests, and what the client got for them:"
grep -hE 'could not be resolved' "$ERRLOG" 2>/dev/null \
  | sed -E 's#^([0-9/: -]+)\S* .*request: "([^"]+)".*#\1  \2#' | sed 's/^/    /'
grep -hE 'could not be resolved' "$ERRLOG" 2>/dev/null \
  | sed -E 's#^([0-9]{4})/([0-9]{2})/([0-9]{2}) ([0-9]{2}):([0-9]{2}):([0-9]{2}).*request: "[A-Z]+ ([^ ]+).*#\3/\2/\1:\4:\5:\6 \7#' \
  | while read -r ts path; do
      line=$(grep -F "[$ts" "$ACCESS" 2>/dev/null | grep -F " $path " | head -1)
      [[ -n "$line" ]] && printf '    access: status %s  %s\n' "$(awk '{print $9}' <<< "$line")" "$path"
    done
echo "  502s on the claim route today: $(grep -F '"POST /admin/content/jobs/claim' "$ACCESS" 2>/dev/null | awk '$9==502' | wc -l)"
echo "  (fix is in scripts/harden-worker-resolver.sh: a second nameserver to fail over to,"
echo "   and a longer valid= so the in-band lookup is rare rather than every 30 s)"

hdr "6. Service logs (journalctl, since today)"
# The error/warn filter is deliberate, but it used to hide the line that explains a
# restart: `Main process exited, code=exited, status=143/n/a` carries neither error, warn
# nor fail, so the paired `Failed with result 'exit-code'` line showed a failure with no
# cause. Lifecycle lines are therefore their own stream, printed with the status= number
# intact — the number is the cause (143=SIGTERM, 137=SIGKILL, 11=SIGSEGV), so this stream
# must NOT pass through the N-digit mask. It carries no secrets: systemd's own start/stop
# messages and the unit's lifecycle lines only. The PID bracket is masked with [N], which
# leaves every other digit (the status= payload) alone.
for unit in restnest-preview restnest-content-runner; do
  echo "  --- $unit"
  journalctl -u "$unit" --since today --no-pager -q 2>/dev/null \
    | grep -aiE 'error|warn|fail|exception|unhandled|ECONN|ETIMEDOUT' \
    | sed -E 's/^[A-Za-z0-9: .-]+//; s#[0-9a-f]{8}-[0-9a-f-]{27}#:id#g; s#https?://[^ "]+#URL#g; s/[0-9]+/N/g' \
    | sort | uniq -c | sort -rn | head -10 | sed 's/^/    /'
  echo "    (lines matching error/warn/fail: $(journalctl -u "$unit" --since today --no-pager -q 2>/dev/null | grep -aicE 'error|warn|fail|exception|unhandled|ECONN|ETIMEDOUT'))"
  echo "    lifecycle — start/stop/exit lines, status= unmasked:"
  journalctl -u "$unit" --since today --no-pager -q 2>/dev/null \
    | grep -aE 'Main process exited|Deactivated successfully|Failed with result|Started |Stopped ' \
    | sed -E 's/^[A-Za-z0-9: .-]+//; s/\[[0-9]+\]/[N]/g' \
    | sort | uniq -c | sort -rn | sed 's/^/    /'
done

hdr "6b. Where a runner abort actually spends its 10 s (A/B/C, joined to the transport log)"
# Section 4 counts stalls by family; this counts them by LEG. A slow claim can be
# nginx waiting on the Worker (class A, the hop the resolver fix governs), nginx
# answering fast while the runner still waited (class B), or a request that never
# reached this box at all (class C). B and C are in front of nginx, so no nginx
# directive can fix them. Joining on the second is safe only against the claim
# path: an unanchored join also matches a monitor's 401 GET /admin/counts and reads
# a 0.07 s request as the runner's own.
if [[ -f "$TRANSPORT" ]]; then
  python3 - "$TRANSPORT" <<'PY'
import re, subprocess, sys, bisect
from datetime import datetime

def T(s):
    return datetime.strptime(s[:19], "%Y-%m-%dT%H:%M:%S")

claims = []
for line in open(sys.argv[1], errors="replace"):
    if "/admin/content/jobs/claim" not in line:
        continue
    rt = re.search(r"request_time=([0-9.]+)", line)
    st = re.search(r" status=([0-9]+)", line)
    up = re.search(r"upstream=([^ ]+)", line)
    claims.append((T(line.split()[0]), float(rt.group(1)) if rt else -1,
                   st.group(1) if st else "-", "[" in (up.group(1) if up else "")))
claims.sort()
times = [c[0] for c in claims]

out = subprocess.run(["journalctl", "-u", "restnest-content-runner", "--since", "today",
                      "--no-pager", "-o", "short-iso"],
                     capture_output=True, text=True).stdout
events = []
for line in out.splitlines():
    kind = "tick_failed" if "tick_failed" in line else ("claim_slow" if "claim_slow" in line else None)
    if not kind:
        continue
    ms = re.findall(r"\bms=(\d+)", line)
    if ms:
        events.append((kind, T(line.split()[0]), int(ms[-1])))

def near(t):
    i = bisect.bisect_left(times, t)
    best = None
    for c in claims[max(0, i - 6):i + 6]:
        d = (c[0] - t).total_seconds()
        if -2 <= d <= 2 and (best is None or abs(d) < abs((best[0] - t).total_seconds())):
            best = c
    return best

a = b = c = v6 = n499 = 0
for _kind, t, ms in events:
    hit = near(t)
    if hit is None:
        c += 1
        continue
    if hit[1] >= 2.0:
        a += 1
    else:
        b += 1
    if hit[3]:
        v6 += 1
    if hit[2] == "499":
        n499 += 1
print("  runner slow/abort events today: %d   claim lines in the transport log: %d" % (len(events), len(claims)))
print("  (events are --since today, claims are whatever the transport log still holds --")
print("   logrotate splits the two at midnight, so a run just after 00:00 sees events=0 and a")
print("   short claim window; that is an empty sample, not a clean bill of health)")
print("  A) nginx itself took >=2s (the box->Worker hop): %d  [IPv6 named: %d, nginx 499: %d]" % (a, v6, n499))
print("  B) nginx answered fast, the runner still waited (in front of nginx): %d" % b)
print("  C) no claim line within +/-2s: the request never landed here: %d" % c)
if a + b + c < len(events):
    print("  (unaccounted: %d)" % (len(events) - a - b - c))

# The pooled-socket test: on an abort the runner probes the same URL with a brand-new
# connection. If that probe is fast, the path is up and the dead thing is the socket the
# request was already using.
probe = []
for line in subprocess.run(["journalctl", "-u", "restnest-content-runner", "--since", "today",
                            "--no-pager", "-o", "cat"],
                           capture_output=True, text=True).stdout.splitlines():
    if "tick_failed" not in line:
        continue
    tot = re.findall(r"total=(\d+)ms", line)
    if tot:
        probe.append(int(tot[-1]))
probe.sort()
if probe:
    print("  aborts carrying a fresh-connection probe: %d, of which the probe was <1500ms: %d"
          % (len(probe), sum(1 for p in probe if p < 1500)))
    print("  probe total p50=%dms p90=%dms max=%dms  (a fast probe under a dead request points"
          " at the pooled socket, not the path)" % (probe[len(probe) // 2],
                                                    probe[int(len(probe) * .9)], probe[-1]))
else:
    print("  no abort carried a transport probe today, so the pooled-socket test is inconclusive")
PY
else
  echo "  (no transport log at $TRANSPORT)"
fi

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

hdr "7b. Public D1 reads, on both paths (a 500 here is invisible to every log above)"
# The access log cannot distinguish a D1 statement failing from a slow upstream: both
# arrive as a status. This section asks the same six questions of two hosts, so the split
# is on the page — box (nginx, the family path) versus the Worker origin (no nginx at all).
# tenant-content is the control: getTenantContent has no try of its own, so a 200 there
# means env.DB is bound and answering, and a 500 with everything else green is the binding.
WORKER_ORIGIN="${WORKER_ORIGIN:-https://restnest-staging-api.restnest.workers.dev}"
APIBODY="/tmp/rn-api-body.$$"
api() {
  printf '  %-46s %-58s %s\n' "$2" \
    "$(curl -s -o "$APIBODY" -m 25 -w 'http=%{http_code} ms=%{time_total} bytes=%{size_download}' "$1$2")" \
    "$(head -c 48 "$APIBODY" | tr -d '\n')"
}
for p in '/api/properties?limit=1' '/api/properties?limit=1&include=none' \
         '/api/locations' '/api/amenities' '/api/seo-settings?path=/' \
         '/api/properties/no-such-slug-zz' '/api/tenant-content/home'; do
  api "$BASE" "$p"
done
echo "  -- same paths, direct to the Worker origin (no nginx in the way) --"
for p in '/api/properties?limit=1' '/api/tenant-content/home'; do api "$WORKER_ORIGIN" "$p"; done
echo "  (want 200 with a rows array; {\"error\":\"query_failed\"} is a D1 statement failing"
echo "   inside the Worker, not a transport fault — check the origin rows before blaming nginx)"

rule
echo "reading the report: section 2 is other people's traffic, section 3 is ours."
echo "Section 4 is the family-level defect this box had: an IPv6 upstream that stalled."
echo "scripts/force-ipv4-worker-upstream.sh fixed it, applied 2026-12-12 23:43:55 +01:00,"
echo "so its counts should now read 0 IPv6. Section 6b is what the fix cannot reach: B and"
echo "C are time spent in front of nginx, and a fast fresh probe under a dead request"
echo "points at the runner's pooled socket rather than the path."
echo "Section 7b is a different fault class entirely: a query_failed on both hosts with a"
echo "green tenant-content control is D1-side, and no nginx directive reaches it."
[[ -n "${ACCESS_SRC:-}" && "$ACCESS_SRC" != "$ACCESS" ]] && rm -f "$ACCESS_SRC"
echo "done"
