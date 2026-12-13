#!/usr/bin/env bash
# Classify every /admin/ transport line at or after a given local-time boundary.
# Line-anchored (sed range), never a string comparison on a timestamp field.
# Usage: FROM=2026-12-13T06:37 bash /root/scratch/rn-window.sh
set -uo pipefail
FROM="${FROM:?set FROM to an ISO local prefix such as 2026-12-13T06:37}"
LOG="${LOG:-/var/log/nginx/restnest-transport.log}"
OUT="${OUT:-/root/scratch/rn-window.log}"

# line number of the first line whose prefix sorts at/after FROM, by grepping the
# exact prefix family rather than comparing fields
first=$(grep -n -m1 "^${FROM}" "$LOG" | cut -d: -f1 || true)
if [ -z "$first" ]; then
  # no line starts with that exact prefix; awk index()==1 is the same anchored test
  # without requiring the prefix to appear literally at a line start in grep's BRE
  echo "[warn] no line matched ^${FROM} with grep -n; using awk index()==1"
  first=$(awk -v f="$FROM" 'index($0, f) == 1 { print NR; exit }' "$LOG")
fi
[ -n "$first" ] || { echo "[FAIL] could not locate a boundary line"; exit 1; }

sed -n "${first},\$p" "$LOG" > "$OUT"
n=$(wc -l < "$OUT")
echo "window: $first..$(wc -l < "$LOG")  lines=$n"
echo "first line: $(head -1 "$OUT" | cut -c1-25)"
echo "last  line: $(tail -1 "$OUT" | cut -c1-25)"
echo "file mtime: $(stat -c %y "$LOG")"
echo "distinct paths: $(grep -o '"[A-Z]* [^ ]*' "$OUT" | sort -u | tr '\n' '|')"
echo

# every numeric field is read positionally by name from the key=value pairs
python3 - "$OUT" <<'PY'
# -*- coding: utf-8 -*-
import re
import sys
from collections import Counter

path = sys.argv[1]


def num(text, default=None):
    """Parse a float, or return default. connect_time can be '-', '-', or a comma
    list of attempts ('-, 0.012'); converting it straight to float is how this
    script first died. Keep the raw string and parse only the part you mean."""
    if text is None:
        return default
    try:
        return float(text)
    except ValueError:
        return default


rows = []
with open(path) as fh:
    for line in fh:
        kv = dict(re.findall(r'(\w+)=([^\s]+)', line))
        m = re.match(r'(\S+)\s+\S+\s+"(\S+) (\S+)', line)
        ct = kv.get("connect_time", "-")
        attempts = [a.strip() for a in ct.split(",")] if ct else []
        rows.append({
            "ts": line[:19],
            "method": m.group(2) if m else "?",
            "path": m.group(3) if m else "?",
            "status": kv.get("status", "?"),
            "rt": num(kv.get("request_time"), 0.0),
            "ct_raw": ct,
            "ct_attempts": attempts,
            # first attempt's connect time, if it was ever recorded
            "ct_first": num(attempts[0]) if attempts else None,
            "ht": num(kv.get("header_time"), 0.0),
            "up": kv.get("upstream", "?"),
            "line": line.rstrip("\n"),
        })

n = len(rows)
ge1 = [r for r in rows if r["rt"] >= 1.0]
ge2 = [r for r in rows if r["rt"] >= 2.0]
retried = [r for r in rows if len(r["ct_attempts"]) > 1]
slow_connect = [r for r in rows if r["ct_first"] is not None and r["ct_first"] >= 0.5]
v6 = [r for r in rows if r["up"].startswith("[")]
s5 = [r for r in rows if r["status"].isdigit() and int(r["status"]) >= 500]

print("n=%d  >=1s=%d  >=2s=%d  retried=%d  slow-connect=%d  ipv6=%d  5xx=%d"
      % (n, len(ge1), len(ge2), len(retried), len(slow_connect), len(v6), len(s5)))
print()
print("--- every line with request_time >= 1.0 s, classified by shape ---")
for r in ge1:
    if len(r["ct_attempts"]) > 1:
        shape = "RETRY (an earlier connect timed out, nginx tried the next A record)"
    elif r["ct_first"] is not None and r["ct_first"] >= 0.5:
        shape = "SLOW-CONNECT (the handshake ate the budget)"
    elif abs(r["ht"] - r["rt"]) < 0.05:
        shape = "SLOW-UPSTREAM (connect fast, headers late: worker or network wait)"
    else:
        shape = "MIXED"
    print("%s status=%-3s rt=%.3f ct=%-12s ht=%.3f up=%-22s %s %s"
          % (r["ts"], r["status"], r["rt"], r["ct_raw"], r["ht"], r["up"], r["method"], shape))
print()
print("--- >=1s by hour ---")
c = Counter(r["ts"][:13] for r in ge1)
for k in sorted(c):
    print("  %s  %d" % (k, c[k]))
print()
print("--- upstream distribution across the whole window ---")
for u, k in Counter(r["up"] for r in rows).most_common():
    print("  %-24s %d" % (u, k))
PY
echo "sample rc=$?"