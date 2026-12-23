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
  # Two fields, count then statuses, and the count is compared as a number. An earlier version
  # of this file printed "%d | %s" and tested the whole string against "0 |", which never
  # matched: an empty sample renders as "0 | " with a trailing space, so the poller reported
  # "settled" on try 1 of a run that had not appeared yet. The trap this script exists to
  # avoid was the one it had.
  out="$(printf '%s' "$body" | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    print("0 NOBODY (rate limit or non-json)")
    sys.exit(0)
rs = d.get("workflow_runs")
if not rs:
    print("0 NONE (no runs yet, or a body that carries none)")
    sys.exit(0)
print("%d %s" % (len(rs), " ".join("%s:%s/%s" % (r["id"], r["status"], r["conclusion"]) for r in rs)))
' 2>/dev/null)"
  n="${out%% *}"; st="${out#* }"
  printf 'try %s: runs=%s  %s\n' "$attempt" "${n:-?}" "${st:-unparsable}"
  if [[ "$n" =~ ^[0-9]+$ ]] && (( n >= 1 )) && [[ "$st" != *in_progress* && "$st" != *queued* ]]; then
    # Every run must read /success. A conclusion that is neither in flight nor success
    # (failure, cancelled, timed_out, action_required, skipped) is a red settle, because a
    # run that never started looks exactly like a run that finished to a count-only check.
    bad=''
    for tok in $st; do
      case "$tok" in
        */success) ;;
        *) bad="$bad $tok" ;;
      esac
    done
    if [[ -z "$bad" ]]; then
      echo "settled green: $st"
      exit 0
    fi
    echo "settled NON-GREEN:$bad (all: $st)"
    exit 1
  fi
  sleep "${WAIT:-25}"
done
echo "not settled after ${ATTEMPTS:-30} attempts (last sample: ${n:-?} runs, $st)"
exit 1
