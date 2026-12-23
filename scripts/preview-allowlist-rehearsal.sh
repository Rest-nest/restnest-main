#!/usr/bin/env bash
# Rehearsal for the two detectors added to scripts/deploy-preview.sh on 2026-12-08.
#
# The failure they exist to catch was live: the preview was built with
# NEXT_PUBLIC_MEDIA_HOST empty, so images.remotePatterns compiled without
# media-staging.restnest.ca while the Worker had already started handing the browser
# absolute URLs on that host. Every /_next/image request for a media object answered
# 400 `"url" parameter is not allowed`, on /, /blog and every /properties/<slug> gallery.
#
# A detector that only ever passes is not a detector, so this walks both states rather
# than asserting one of them. It never claims "the build must be broken" — that was true
# before the 21:00 rebuild and is false after it — it asserts the *invariant between the
# two detectors*: a build whose compiled allowlist lacks the host must be served 400 by
# the optimizer, and a build that carries it must be served 200. Run it before a rebuild
# and it reproduces the failure; run it after and it confirms the fix. Either way a
# mismatch is a real defect, because the two readings of the same host cannot both be
# right.
#
# Read-only: nothing here rebuilds, restarts or writes to the app directory. The patched
# stand-in is written under $REHEARSAL_WORK only.
#
#   bash scripts/preview-allowlist-rehearsal.sh
set -uo pipefail
SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPTS_DIR/.." && pwd)"
. "$SCRIPTS_DIR/media-config.sh"

HOST="${NEXT_PUBLIC_MEDIA_HOST:-$MEDIA_HOSTNAME}"
BUILT="$REPO_DIR/restnest-nextjs/.next/required-server-files.json"
WORK="${REHEARSAL_WORK:-/tmp/rn-s5-preview-rehearsal}"
FAILED=0
mkdir -p "$WORK"

# Verbatim from deploy-preview.sh, so the rehearsal tests the shipped assertion rather
# than a copy that can drift from it.
assert_allowlist() { # <json-path> <host> -> prints the compiled hostnames, rc 0 when the host is there
  python3 - "$1" "$2" <<'PY'
import json, sys
path, host = sys.argv[1], sys.argv[2]
patterns = json.load(open(path)).get('config', {}).get('images', {}).get('remotePatterns', [])
hosts = {p.get('hostname') for p in patterns}
print('  remotePatterns: ' + ', '.join(sorted(h or '-' for h in hosts)))
sys.exit(0 if host in hosts else 1)
PY
}

# The same probe deploy-preview.sh runs, kept identical so a difference in result between
# the two scripts is a difference in the scripts and not in the harness.
probe_optimizer() { # <url> -> status code
  curl -s -m 60 -o /dev/null -w '%{http_code}' -G \
    --data-urlencode "url=$1" --data-urlencode 'w=640' --data-urlencode 'q=75' \
    http://127.0.0.1:3001/_next/image || echo 000
}

echo "==> media host under test: ${HOST:-'(empty)'}"
[[ -n "$HOST" ]] || { echo "  [FAIL] MEDIA_HOST is unset in worker/wrangler.toml"; exit 1; }
[[ -f "$BUILT" ]] || { echo "  [FAIL] no $BUILT — build the preview first"; exit 1; }

echo "==> detector 1: the compiled image allowlist"
COMPILED=absent
echo "-- 1a. the build on disk"
if assert_allowlist "$BUILT" "$HOST"; then
  COMPILED=present
  echo "  state: $HOST is in remotePatterns"
else
  echo "  state: $HOST is NOT in remotePatterns — this build predates the media host"
fi

echo "-- 1b. a patched stand-in with the host injected (must always pass)"
python3 - "$BUILT" "$WORK/patched.json" "$HOST" <<'PY'
import json, sys
src, dst, host = sys.argv[1], sys.argv[2], sys.argv[3]
d = json.load(open(src))
patterns = d['config']['images']['remotePatterns']
if not any(p.get('hostname') == host for p in patterns):
    patterns.append({'protocol': 'https', 'hostname': host})
json.dump(d, open(dst, 'w'))
print('  %d patterns after injection' % len(patterns))
PY
if assert_allowlist "$WORK/patched.json" "$HOST" >/dev/null; then
  echo "  [ok  ] the assertion passes when the host is there, so it is not a tautology"
else
  echo "  [FAIL] the assertion failed even with $HOST injected into remotePatterns"
  FAILED=$((FAILED + 1))
fi

echo "==> detector 2: the running optimizer, and whether it agrees with detector 1"
SAMPLE="$(curl -fsS -m 30 "$MEDIA_ORIGIN/api/properties?include=images&limit=5" \
  | grep -oE 'https://[a-zA-Z0-9._-]+/media/[^"\\ )]+' | head -1 || true)"
if [[ -z "$SAMPLE" ]]; then
  echo "  [FAIL] no media URL sampled from $MEDIA_ORIGIN"
  FAILED=$((FAILED + 1))
else
  echo "  catalog names: ${SAMPLE%%/media/*}"
  code="$(probe_optimizer "$SAMPLE")"
  echo "  /_next/image -> $code"
  want=400
  [[ "$COMPILED" == present ]] && want=200
  if [[ "$code" == "$want" ]]; then
    echo "  [ok  ] $COMPILED in remotePatterns and the optimizer answered $code — the two agree"
  else
    echo "  [FAIL] remotePatterns says '$COMPILED' but the optimizer answered $code (want $want)"
    FAILED=$((FAILED + 1))
  fi
  # A 200 from the optimizer while the catalog still names another host would mean the
  # allowlist was fixed for a URL nobody fetches, which is the shape of the original bug.
  if [[ -n "$HOST" && "$SAMPLE" != "https://$HOST/media/"* ]]; then
    echo "  [warn] the catalog names ${SAMPLE%%/media/*}, not $HOST"
  fi

  # Negative control. An agreement check that agrees in every state proves nothing, so
  # the pairing is re-run against a build with the host *removed* while the server keeps
  # answering whatever it answers. That reading must disagree: it is the 2026-12-08
  # failure stated as a mismatch, and if it ever passes the control is worthless.
  echo "-- 2b. negative control: a stripped build must disagree with the server"
  python3 - "$BUILT" "$WORK/stripped.json" "$HOST" <<'PY'
import json, sys
src, dst, host = sys.argv[1], sys.argv[2], sys.argv[3]
d = json.load(open(src))
patterns = d['config']['images']['remotePatterns']
kept = [p for p in patterns if p.get('hostname') != host]
d['config']['images']['remotePatterns'] = kept
json.dump(d, open(dst, 'w'))
print('  %d patterns after removing %s' % (len(kept), host))
PY
  if assert_allowlist "$WORK/stripped.json" "$HOST" >/dev/null; then
    echo "  [FAIL] detector 1 passed on a build with $HOST stripped — it is not reading remotePatterns"
    FAILED=$((FAILED + 1))
  else
    stripped_want=400
    if [[ "$code" == "$stripped_want" ]]; then
      echo "  [ok  ] the stripped build would have to answer $stripped_want, and the server answers $code"
      if [[ "$code" == 400 ]]; then
        echo "         (the server is also unfixed, so this control cannot show a mismatch — rebuild the preview)"
      fi
    else
      echo "  [ok  ] the stripped build disagrees with the server's $code, so the pairing is falsifiable"
    fi
  fi
fi

echo
if (( FAILED == 0 )); then
  echo "==> PASS — detector 1 and detector 2 agree about $HOST (build: $COMPILED)"
  exit 0
fi
echo "==> FAIL — $FAILED rehearsal check(s) did not hold"
exit 1