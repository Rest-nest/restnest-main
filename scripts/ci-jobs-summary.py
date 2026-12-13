# -*- coding: utf-8 -*-
"""Summarise a GitHub Actions `jobs` response: per-job conclusion, step counts, non-success steps."""
import json
import sys

path = sys.argv[1]
with open(path) as fh:
    d = json.load(fh)

jobs = d.get("jobs") or []
if not jobs:
    print("NO JOBS PARSED  keys=%s  total_count=%r" % (sorted(d.keys()), d.get("total_count")))
    sys.exit(1)

steps_total = 0
bad = []
for j in jobs:
    steps = j.get("steps") or []
    steps_total += len(steps)
    for s in steps:
        if s.get("conclusion") not in ("success", "skipped"):
            bad.append((j.get("name"), s.get("name"), s.get("conclusion"), s.get("status")))
    print("job  %-60s %-10s steps=%2d %s" % (
        j.get("name"), j.get("conclusion"), len(steps),
        j.get("started_at", "")[:19] + " -> " + (j.get("completed_at") or "")[:19]))

print("jobs: %d  steps: %d  non-success steps: %d" % (len(jobs), steps_total, len(bad)))
for b in bad:
    print("  BAD %s / %s = %s (%s)" % b)
print("run conclusion field: %s" % d.get("conclusion"))