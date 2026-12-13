#!/usr/bin/env bash
# Poll the public GitHub Actions API for the runs of one commit sha, from whatever box has
# quota. Written as a file because the same check keeps failing when it is smuggled through
# an ssh command line: the JSON field names need quotes inside a loop inside a remote shell,
# and each nesting level eats one.
#
# Usage: SHA=<40 chars> bash /root/scratch/ci-poll.sh
# Exit 0 once every run for the sha reports completed; 1 if the sample never appears.
set -uo pipefail
SHA="${SHA:?set SHA to the full 40-character commit sha}"
REPO="${REPO:-Rest-nest/restnest-main}"
for attempt in $(seq 1 "${ATTEMPTS:-30}"); do
  body="$(curl -s "https://api.github.com/repos/${REPO}/actions/runs?head_sha=${SHA}&per_page=20")"
  line="$(printf '%s' "$body" | python3 -c '
import json, sys
d = json.load(sys.stdin)
rs = d.get("workflow_runs") or []
print("%d | %s" % (len(rs), " ; ".join("%s %s/%s" % (r["id"], r["status"], r["conclusion"]) for r in rs)))
' 2>/dev/null)"
  printf 'try %s: %s\n' "$attempt" "${line:-unparsable (rate limit?)}"
  # A rate-limit body parses to "0 |" exactly like "there are no runs", so an empty sample
  # is retried rather than reported as absent.
  if [[ "${line:-0 |}" != "0 |" && "${line}" != *in_progress* && "${line}" != *queued* ]]; then
    echo "settled"
    exit 0
  fi
  sleep "${WAIT:-25}"
done
echo "not settled after ${ATTEMPTS:-30} attempts"
exit 1
