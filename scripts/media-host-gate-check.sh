#!/usr/bin/env bash
# RN-S5, last half — the cookieless media origin gate (plan §6).
#
# What this proves is one sentence: on the media hostname this Worker answers `GET|HEAD
# /media/<key>` and nothing else, so no response from that host can carry a `Set-Cookie`,
# whatever the router grows later. `worker/scripts/media-host.test.mjs` proves the
# decision function and walks every registered route in the source; this script proves
# the wiring, against a running Worker, with a real R2 object and a real cookie jar.
#
# sim (default) — no DNS needed. `wrangler dev` answers on one port under two hostnames,
#   so `MEDIA_HOST=127.0.0.1` makes 127.0.0.1 the media origin and localhost the API
#   origin. Both are the same Worker build, which is exactly the property under test: the
#   difference between them is the hostname and nothing else.
#
#   bash scripts/media-host-gate-check.sh
#
# live — run it once step 8 has bound the domain (the gate is already in the deployed
#   bundle, so this proves the binding and the gate agree), and again after step 9 flips
#   the base URL. The API side is probed on the origin the catalog names today, because the
#   transition window has to keep serving media there.
#
#   bash scripts/media-host-gate-check.sh live          # uses MEDIA_HOST from worker/wrangler.toml
#   MEDIA_BASE=https://media-staging.restnest.ca bash scripts/media-host-gate-check.sh live
#
# Exit code is the number of failed checks, capped at 1. Nothing is written outside
# $WORK, and the sim state is a copy — the developer's own worker/.wrangler/state is only
# read. No credentials leave this box: the only cookie used is one this script never
# needs, because the whole point is that the media host ignores sessions.
set -uo pipefail
SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPTS_DIR/../worker" || exit 1
# MEDIA_HOSTNAME / MEDIA_ORIGIN, read from worker/wrangler.toml rather than written down
# here — see scripts/media-config.sh. This script is the one place those two names have to
# mean different things at once, so it does not re-export them as its own variables.
. "$SCRIPTS_DIR/media-config.sh"

MODE="${1:-sim}"
PORT="${QA_PORT:-8797}"
WORK="${GATE_WORK:-/tmp/rn-s5-media-host-$(date +%s)}"
STATE_DIR="$WORK/state"
FILES="$WORK/files"
LOG="$WORK/sim.log"
KEY='gate-check/gate-hero.jpg'
ADMIN_ORIGIN="${ADMIN_ORIGIN:-https://staging.restnest.ca}"
FOREIGN_ORIGIN="${FOREIGN_ORIGIN:-https://attacker.example}"
SIM_PID=''
FAILED=0
CODE='' HEADERS='' WANT=''

# `MEDIA_BASE` is the media *origin* under test; `API_ORIGIN` is the origin that still
# carries everything else. In sim they are one port and two hostnames. In live mode the
# API side is the origin the deployed catalog names today, because the transition window
# has to keep serving media *and* auth there while the new hostname answers /media/* only
# — and the media side is whatever wrangler.toml now calls MEDIA_HOST, so once step 8
# binds the domain this script needs no arguments at all.
if [[ "$MODE" == "sim" ]]; then
  MEDIA_BASE="${MEDIA_BASE:-http://127.0.0.1:$PORT}"
  API_ORIGIN="${API_ORIGIN:-http://localhost:$PORT}"
else
  MEDIA_BASE="${MEDIA_BASE:-${MEDIA_HOSTNAME:+https://$MEDIA_HOSTNAME}}"
  API_ORIGIN="${API_ORIGIN:-$MEDIA_ORIGIN}"
fi
[[ -n "$MEDIA_BASE" ]] || { echo '  [FAIL] live mode needs MEDIA_BASE=<https://media-host>, or MEDIA_HOST set in worker/wrangler.toml'; exit 1; }

cleanup() {
  if [[ -n "$SIM_PID" ]]; then
    kill -TERM -- "-$SIM_PID" >/dev/null 2>&1 || kill -TERM "$SIM_PID" >/dev/null 2>&1
    for _ in 1 2 3 4 5; do kill -0 "$SIM_PID" >/dev/null 2>&1 || break; sleep 1; done
    kill -KILL -- "-$SIM_PID" >/dev/null 2>&1
  fi
  # `setsid npx wrangler dev` leaves workerd behind when the wrapper dies mid-run, and an
  # orphan holding this port makes the *next* run read a stale bundle. Matched on the
  # state directory, which only this run's processes carry.
  pkill -KILL -f "persist-to $STATE_DIR" >/dev/null 2>&1
  echo "==> work kept for inspection: $WORK"
}
trap cleanup EXIT INT TERM

ok()   { printf '  [ok  ] %-58s %s\n' "$1" "${3:0:44}"; }
bad()  { printf '  [FAIL] %-58s got %s want %s\n' "$1" "${3:0:44}" "$2"; FAILED=$((FAILED + 1)); }
equal(){ [[ "$2" == "$3" ]] && ok "$1" "" "$3" || bad "$1" "$2" "$3"; }
# For the controls whose *identity* matters rather than their code: reaching the auth
# handler is the point, and whether it then says 401 or 429 depends on counters the
# copied sim state already carries.
reached(){ case " $3 " in *" $2 "*) ok "$1" "" "$2";; *) bad "$1" "$2" "$3";; esac; }

# status/code of a request, headers captured separately so the Set-Cookie rule is a
# positive assertion rather than an absence the reader has to trust.
req() { # <method> <url> [extra curl args...] -> "code\n<header dump>"
  local method="$1" url="$2"; shift 2
  local out
  out=$(curl -s -m 25 -o "$FILES/body.out" -D "$FILES/head.out" -X "$method" -w '%{http_code}' "$@" "$url" 2>/dev/null)
  printf '%s\n%s' "$out" "$(tr -d '\r' < "$FILES/head.out")"
}
# curl -X HEAD makes curl wait for a body that a HEAD response has no business
# sending; --head is the flag that actually means it.
req_head() { # <url> [extra curl args...] -> "code\n<header dump>"
  local url="$1"; shift
  local out
  out=$(curl -sI -m 25 -o /dev/null -D "$FILES/head.out" -w '%{http_code}' "$@" "$url" 2>/dev/null)
  printf '%s\n%s' "$out" "$(tr -d '\r' < "$FILES/head.out")"
}
code_of() { printf '%s' "$1" | head -1; }
head_of() { printf '%s' "$1" | tail -n +2; }
has() { # <headers> <name> -> value ('' when absent)
  printf '%s' "$1" | awk -v h="$(printf '%s' "$2" | tr 'A-Z' 'a-z')" 'tolower($1) ~ "^" h ":" {sub(/^[^:]*:[ \t]*/,""); print; exit}'
}

echo "==> media-origin gate, mode=$MODE"
echo "    media host $MEDIA_BASE   api host $API_ORIGIN   (work: $WORK)"
mkdir -p "$FILES"

if [[ "$MODE" == "sim" ]]; then
  [[ -d "$STATE_DIR" ]] && { echo '  [FAIL] that state directory already holds a run; pick a fresh GATE_WORK'; exit 1; }
  [[ -d .wrangler/state ]] || { echo '  [FAIL] no worker/.wrangler/state to copy — run scripts/rn-s5-media-check.sh first'; exit 1; }
  cp -a .wrangler/state "$STATE_DIR" || exit 1
  # 1x1 JPEG, so the read path gets a real image/jpeg rather than text pretending to be one.
  base64 -d > "$FILES/gate-hero.jpg" <<'B64'
/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a
HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAA
AAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AfwD/2Q==
B64
  npx wrangler r2 object put "restnest-staging-media/$KEY" --file "$FILES/gate-hero.jpg" \
    --content-type image/jpeg --local --persist-to "$STATE_DIR" >"$WORK/r2-put.log" 2>&1 \
    || { echo '  [FAIL] could not seed the sim bucket (see '"$WORK"'/r2-put.log)'; exit 1; }
  echo "  seeded $KEY"

  if [[ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/health")" == 2* ]]; then
    echo "  [FAIL] a Worker is already answering on :$PORT; free the port or set QA_PORT"; exit 1
  fi
  # The one var this gate needs, injected rather than committed: 127.0.0.1 is the media
  # hostname for this run. Everything else comes from wrangler.toml's [vars].
  setsid npx wrangler dev --local --ip 127.0.0.1 --port "$PORT" \
    --persist-to "$STATE_DIR" --var "MEDIA_HOST:127.0.0.1" >"$LOG" 2>&1 &
  SIM_PID=$!
  for _ in $(seq 1 40); do
    [[ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' "http://localhost:$PORT/health")" == 200 ]] && break
    sleep 2
  done
  if [[ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' "http://localhost:$PORT/health")" != 200 ]]; then
    echo "  [FAIL] sim did not come up; last lines of $LOG:"; tail -8 "$LOG"; exit 1
  fi
  echo '  sim is up'

  # The whole sim rests on one assumption, so it is checked before anything is asserted:
  # workerd builds request.url from the Host header, so the same port under two names is
  # the same Worker with two origins. If it normalizes to the bind address instead, both
  # names look like the media host, and every refusal below would "fail" for a reason
  # that has nothing to do with the code.
  local_health=$(curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/health")
  if [[ "$local_health" != 404 ]]; then
    echo "  [FAIL] the media hostname answered /health with $local_health, not 404."
    echo '         MEDIA_HOST did not take effect on this connection — either wrangler dev'
    echo '         rewrote the host to its bind address, or --var lost to wrangler.toml.'
    echo "         Check the tail of $LOG, or run live mode against a real origin."
    exit 1
  fi
  echo '  the two hostnames do look like two origins to workerd'
else
  [[ "$MEDIA_BASE" != "http://127.0.0.1:$PORT" ]] || { echo '  [FAIL] live mode is aimed at the sim port; run sim mode instead'; exit 1; }
  # Live mode reads a key the deployed catalog already serves instead of writing one: the
  # claim under test is about *routes*, so any real object proves it, and no upload token
  # is needed. Override with GATE_KEY=<key> to probe a specific object.
  if [[ -z "${GATE_KEY:-}" ]]; then
    GATE_KEY=$(curl -s -m 30 "$API_ORIGIN/api/properties?include=images&limit=50" \
      | grep -oE '/media/[^"\\ ?]+\.(jpg|jpeg|png|webp|pdf)' | head -1)
    GATE_KEY="${GATE_KEY#/media/}"
  fi
  [[ -n "$GATE_KEY" ]] || { echo '  [FAIL] live mode needs GATE_KEY=<key>; none was found on the api host'; exit 1; }
  KEY="$GATE_KEY"
  echo "  probing live key $KEY"
fi

echo "==> the media host serves the byte, typed by the Worker"
out=$(req GET "$MEDIA_BASE/media/$KEY")
CODE=$(code_of "$out"); HEADERS=$(head_of "$out")
equal 'GET /media/<key> answers' 200 "$CODE"
# In sim the seeded object is a jpeg; in live mode the key came from the catalog, so
# accept the types the read path serves inline rather than one filename.
CT=$(has "$HEADERS" content-type)
case "$CT" in
  image/*|application/pdf) ok 'content-type stays a renderable type' '' "$CT" ;;
  *) bad 'content-type stays a renderable type' 'image/* or application/pdf' "$CT" ;;
esac
equal 'nosniff is present' 'nosniff' "$(has "$HEADERS" x-content-type-options)"
# PDF is the documented exception: `sandbox` disables the built-in viewer, so the read
# path sends no CSP header for owner documents on purpose (mediaResponseMeta).
if [[ "$CT" == application/pdf ]]; then
  equal 'the pdf viewer keeps its sandbox-free answer' '' "$(has "$HEADERS" content-security-policy)"
else
  [[ "$(has "$HEADERS" content-security-policy)" == *sandbox* ]] \
    && ok 'sandbox CSP is present' '' 'sandbox' || bad 'sandbox CSP is present' 'sandbox' "$(has "$HEADERS" content-security-policy)"
fi
[[ "$(has "$HEADERS" cache-control)" == *immutable* ]] \
  && ok 'cache is immutable' '' "$(has "$HEADERS" cache-control)" || bad 'cache is immutable' 'immutable' "$(has "$HEADERS" cache-control)"
ETAG=$(has "$HEADERS" etag)
[[ -n "$ETAG" ]] && ok 'etag is present' '' "$ETAG" || bad 'etag is present' 'non-empty' "$ETAG"
equal 'no Set-Cookie on a media read' '' "$(has "$HEADERS" set-cookie)"

out=$(req_head "$MEDIA_BASE/media/$KEY"); equal 'HEAD answers 200' 200 "$(code_of "$out")"
out=$(req GET "$MEDIA_BASE/media/$KEY" -H "If-None-Match: ${ETAG//\"/}"); equal 'conditional GET is 304' 304 "$(code_of "$out")"

echo "==> the media host has no routes, so it has no credentials"
for path in /health /api/properties /admin/rows/guests /admin/media /auth/me /guest/verify /; do
  out=$(req GET "$MEDIA_BASE$path")
  CODE=$(code_of "$out"); HEADERS=$(head_of "$out")
  equal "GET $path is 404" 404 "$CODE"
  equal "  no Set-Cookie on $path" '' "$(has "$HEADERS" set-cookie)"
done
for method in POST PUT PATCH DELETE; do
  out=$(req "$method" "$MEDIA_BASE/media/$KEY")
  equal "$method /media/<key> is refused" 404 "$(code_of "$out")"
done

# Presenting a session is not the same as holding one. On `*.restnest.ca` a `.restnest.ca`
# cookie rides to the media host automatically, so the refusal has to hold with the cookie
# in the request — that is the case the plan says this origin must not be able to serve.
for path in /admin/rows/guests /auth/me /admin/media; do
  out=$(req GET "$MEDIA_BASE$path" -H 'Cookie: restnest_session=forged-not-a-real-session')
  CODE=$(code_of "$out"); HEADERS=$(head_of "$out")
  equal "GET $path with a session cookie is still 404" 404 "$CODE"
  equal "  and still sets no cookie" '' "$(has "$HEADERS" set-cookie)"
done

# The invariant, stated as the plan states it: the login POST is what a stolen cookie
# would ride, and on this host it never reaches an auth handler.
out=$(req POST "$MEDIA_BASE/auth/login" -H "Origin: $ADMIN_ORIGIN" -H 'Content-Type: application/json' \
  --data '{"email":"qa@example.invalid","password":"not-a-real-secret"}')
CODE=$(code_of "$out"); HEADERS=$(head_of "$out")
equal 'POST /auth/login is 404, not a login form' 404 "$CODE"
equal 'the login 404 sets no cookie' '' "$(has "$HEADERS" set-cookie)"
equal 'and it is a plain not_found' 'not_found' "$(python3 -c 'import json,sys
try: print(json.load(open(sys.argv[1])).get("error",""))
except Exception: print("")' "$FILES/body.out")"

echo "==> the bare media route is not an object"
for path in /media /media/; do
  equal "GET $path is 404" 404 "$(code_of "$(req GET "$MEDIA_BASE$path")")"
done

echo "==> CORS on the media host is the media answer, not the API one"
out=$(req GET "$MEDIA_BASE/media/$KEY" -H "Origin: $ADMIN_ORIGIN")
equal 'the admin origin is echoed (invoice → Drive keeps working)' "$ADMIN_ORIGIN" "$(has "$(head_of "$out")" access-control-allow-origin)"
out=$(req GET "$MEDIA_BASE/media/$KEY" -H "Origin: $FOREIGN_ORIGIN")
equal 'a foreign origin is not' '' "$(has "$(head_of "$out")" access-control-allow-origin)"
out=$(req OPTIONS "$MEDIA_BASE/media/$KEY" -H "Origin: $ADMIN_ORIGIN" -H 'Access-Control-Request-Method: GET')
CODE=$(code_of "$out"); HEADERS=$(head_of "$out")
equal 'preflight on /media succeeds' 204 "$CODE"
equal '  echoing the admin origin' "$ADMIN_ORIGIN" "$(has "$HEADERS" access-control-allow-origin)"
equal '  and never asks for credentials' '' "$(has "$HEADERS" access-control-allow-credentials)"
out=$(req OPTIONS "$MEDIA_BASE/health" -H "Origin: $ADMIN_ORIGIN" -H 'Access-Control-Request-Method: GET')
equal 'preflight on a non-media path is still refused' 404 "$(code_of "$out")"

echo "==> the API host is untouched by any of this (the transition window stays open)"
equal 'GET /health on the api host' 200 "$(code_of "$(req GET "$API_ORIGIN/health")")"
equal 'GET /media/<key> on the api host' 200 "$(code_of "$(req GET "$API_ORIGIN/media/$KEY")")"
equal 'GET /api/properties on the api host' 200 "$(code_of "$(req GET "$API_ORIGIN/api/properties?limit=1")")"
# 401 is the wanted answer; 429/400 also prove the request reached the auth handler,
# which is the only thing this control is about. A 404 here would mean the gate leaked
# onto the API host.
login_api=$(code_of "$(req POST "$API_ORIGIN/auth/login" -H "Origin: $ADMIN_ORIGIN" -H 'Content-Type: application/json' --data '{"email":"qa@example.invalid","password":"not-a-real-secret"}')")
reached 'POST /auth/login is still an auth endpoint' "$login_api" '401 429 400'

echo "==> with MEDIA_HOST unset the same build answers everywhere (control)"
if [[ "$MODE" == "sim" ]]; then
  kill -TERM -- "-$SIM_PID" >/dev/null 2>&1
  for _ in 1 2 3 4 5; do kill -0 "$SIM_PID" >/dev/null 2>&1 || break; sleep 1; done
  SIM_PID=''
  pkill -KILL -f "persist-to $STATE_DIR" >/dev/null 2>&1
  setsid npx wrangler dev --local --ip 127.0.0.1 --port "$PORT" --persist-to "$STATE_DIR" >"$WORK/sim-unset.log" 2>&1 &
  SIM_PID=$!
  for _ in $(seq 1 40); do
    [[ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' "http://localhost:$PORT/health")" == 200 ]] && break
    sleep 2
  done
  equal '127.0.0.1/health is served again' 200 "$(code_of "$(req GET "http://127.0.0.1:$PORT/health")")"
  equal '127.0.0.1/media/<key> is served again' 200 "$(code_of "$(req GET "http://127.0.0.1:$PORT/media/$KEY")")"
  equal '127.0.0.1/api/properties is served again' 200 "$(code_of "$(req GET "http://127.0.0.1:$PORT/api/properties?limit=1")")"
fi

echo
if (( FAILED == 0 )); then
  echo "==> PASS — every media-origin check held on $MEDIA_BASE"
  exit 0
fi
echo "==> FAIL — $FAILED media-origin check(s) did not hold"
exit 1
