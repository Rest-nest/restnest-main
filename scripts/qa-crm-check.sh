#!/usr/bin/env bash
# Owner CRM Phase 1 — the staging end-to-end gate.
#
# Run it ON the staging VPS, from the repo root:
#   bash scripts/qa-crm-check.sh
#
# It prompts, with hidden input that is never echoed and never leaves the box, for one
# thing only: the Cloudflare API token (D1 read/write on restnest-staging only).
# Both identities it signs in with are minted here and never typed: the admin is
# created with a random password it does not print, and the seeded agent's stored
# credential is snapshotted, replaced with a generated one, and restored on exit.
# Production is not addressed by any line in this file.
#
# What it proves, in order:
#   A  every /crm and /admin/crm route refuses an anonymous caller, and a session
#      write from a foreign Origin is blocked
#   A2 the same anonymous surface through $SITE — the origin the admin SPA actually runs
#      on — asserting the content type as well as the status. A 200 from nginx serving
#      index.html is indistinguishable from a Worker answer by status alone, and that is
#      exactly how the admin stayed broken under a green gate (#170, #171)
#   B  the public enquiry endpoint: routing to the city's first-call agent, UTM
#      persistence, the crm_enquiry_received activity, enum rejection, the
#      honeypot answering 200 with no row, the Next.js proxy on :8443, and the
#      10-per-10-minutes IP limit
#   C  an agent session sees only its own cities; an admin sees everything and
#      owns the routing queue
#   D  the checklist gate: an incomplete stage refuses the move and names the
#      missing items, an answer confirmed without a value does not count, and
#      completing the stage lets the move through
#   E  revision concurrency (409), notes and the activity trail, and the status
#      moves including closed-reason enforcement
#   F  a 'won' client creates exactly one owners row, links it, and stays
#      idempotent when won twice
#   G  the surfaces the four CRM views read: the Sales overview payload (and its
#      city/limit parameters), the photographer directory including its CRUD, and
#      the Team view's agent editor — create, city edit, first-call collision,
#      deactivate, delete
#
# Section B is first on purpose: the rate limiter counts every POST before it
# parses the body, so the burst that proves the limit burns this IP's window for
# ten minutes. Nothing after B touches that endpoint.
#
# The seeded identities this gate depends on are the ones worker/scripts/seed-crm-
# staging.mjs writes: agents seed-agent-alex (Vancouver + Sunshine Coast, first call in
# both), seed-agent-taylor (Whistler) and seed-agent-jordan (Kelowna), with "Other"
# deliberately unowned. They are named once, in SEED_* below; if the seed renames them
# again, fix that block and the probes follow.
#
# Everything it writes is deleted on exit, including after a crash (step H):
# the qa-crm-*@restnest.local identities and their sessions, the clients,
# photographers and CRM agents it created, and the one owners row it linked. The
# seeded agent's credential hash is restored and read back before the temp directory
# goes away. The seeded agents and their 30 clients otherwise stay — the seed owns
# those, and scripts/purge-qa-identities.sh sweeps leftover qa-* identities on a cron.
set -uo pipefail

WORKER="${WORKER_ORIGIN:-https://restnest-staging-api.restnest.workers.dev}"
SITE="${STAGING_BASE:-https://staging.restnest.ca}"
PREVIEW="${PREVIEW_BASE:-https://staging.restnest.ca:8443}"
# The Origin ALLOWED_ORIGINS lists. A session write without it is a CSRF probe
# rather than a test, so every authenticated call below carries it.
SAME_ORIGIN="https://staging.restnest.ca"
DATABASE="${STAGING_D1:-restnest-staging}"
RUN_ID="$(date +%s)"
FAILED=0
# ---- the seeded identities, named once ---------------------------------------
# worker/scripts/seed-crm-staging.mjs writes three demo-named agents over four of the
# five cities. Alex is the one this gate signs in as, because covering two cities (and
# holding first call in both) exercises the city editor the single-city agents cannot.
# Jordan is the "does not cover Vancouver" foil for the routing probes; "Other" has no
# agent on purpose, so the routing queue always has a row.
SEED_VAN_AGENT='seed-agent-alex'
SEED_VAN_USER='seed-user-alex'
SEED_VAN_EMAIL='alex.morgan@restnest-seed.local'
SEED_WHS_AGENT='seed-agent-taylor'
SEED_KEW_AGENT='seed-agent-jordan'
SEED_AGENT_COUNT=3
SEED_CITY_COUNT=2   # Vancouver + Sunshine Coast
# A prerequisite that cannot be met makes every probe after it meaningless, not
# wrong: with SKIP_REASON set, req/api/check print [skip] instead of [FAIL], so one
# broken login reads as one cause rather than sixty symptoms. Cleared again where a
# later section stands on its own.
SKIPPED=0
SKIP_REASON=''
SKIP_WAS=''

if [[ ! -d worker || ! -f worker/wrangler.toml ]]; then
  echo "run this from the repo root — worker/wrangler.toml is not visible from $(pwd)" >&2
  exit 1
fi
if [[ "${DATABASE,,}" == *prod* || "${DATABASE,,}" == *"restnest-ca"* ]]; then
  echo "refusing to run against $DATABASE: this gate is staging-only" >&2
  exit 1
fi
if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  read -rsp 'Cloudflare API token (D1 read/write on restnest-staging, input hidden): ' CLOUDFLARE_API_TOKEN
  echo
fi
# No seed password is asked for. Section C takes the seeded agent's credential in
# hand directly — snapshot the stored PBKDF2 hash, write a throwaway one generated on
# this box, restore the snapshot on exit. The first live run of this gate failed 60
# probes because one remembered password was one character off; a gate whose whole
# second half depends on a secret nobody can read back is not a gate.
export CLOUDFLARE_API_TOKEN

TMP="$(mktemp -d "${TMPDIR:-/tmp}/restnest-qa-crm.XXXXXX")"
ADMIN_JAR="$TMP/admin.cookie"
AGENT_JAR="$TMP/agent.cookie"
BODY="$TMP/body"
DELETE_SQL="$TMP/delete.sql"
DONE_SQL="$TMP/done.sql"
: > "$DELETE_SQL"
: > "$DONE_SQL"
CLEANED=0

# Each group is applied the moment it is complete, rather than once at the end: a
# run that dies in section D still leaves the earlier rows behind if the deletes
# only live in an EXIT trap.
apply_deletes() {
  local script
  [[ -s "$DELETE_SQL" ]] || return 0
  script="$(tr '\n' ' ' < "$DELETE_SQL")"
  [[ -n "${script// /}" ]] || return 0
  if ( cd worker && npx wrangler d1 execute "$DATABASE" --remote --command "$script" ) >/dev/null 2>&1; then
    printf '%s\n' "$script" >> "$DONE_SQL"
    : > "$DELETE_SQL"
    return 0
  fi
  return 1
}

cleanup() {
  local rc=$?
  [[ "$CLEANED" == 1 ]] && return
  CLEANED=1
  echo "==> H. cleanup"
  apply_deletes || echo '  [warn] the cleanup batch was refused — re-run: bash scripts/purge-qa-identities.sh'
  # Whistler's first-call row is flipped and restored in section C. If the run died
  # in between, put it back: crm_agent_cities has exactly one row per seeded city,
  # so re-marking it cannot collide with the partial unique index.
  ( cd worker && npx wrangler d1 execute "$DATABASE" --remote --command \
    "UPDATE crm_agent_cities SET is_first_call = 1 WHERE agent_id = '$SEED_WHS_AGENT' AND city = 'Whistler'" ) \
    >/dev/null 2>&1 || echo '  [warn] could not restore the Whistler first-call row'
  # The seeded agent's own credential goes back before $TMP does, and the restore is
  # read back rather than trusted: a silent failure here would leave the seed login
  # dead with a green run above it.
  if [[ -s "$TMP/agent-hash.bak" ]]; then
    AGENT_BACKUP="$(cat "$TMP/agent-hash.bak")"
    ( cd worker && npx wrangler d1 execute "$DATABASE" --remote --command \
      "UPDATE user_credentials SET password_hash='$AGENT_BACKUP', failed_attempts=0, locked_until=NULL, updated_at='${NOW_ISO:-$(date -u +%FT%T).000Z}' WHERE user_id='${AGENT_USER_ID:-$SEED_VAN_USER}'" ) \
      >/dev/null 2>&1
    if [[ "$(scalar "SELECT password_hash FROM user_credentials WHERE user_id='${AGENT_USER_ID:-$SEED_VAN_USER}'")" == "$AGENT_BACKUP" ]]; then
      echo '  the seeded agent credential is back exactly as the seed wrote it'
    else
      echo '  [warn] the seeded agent credential was NOT restored — reset it: bash scripts/set-user-password.sh'
    fi
    unset AGENT_BACKUP
    rm -f "$TMP/agent-hash.bak"
  fi
  # Crash-safe teardown for what section G creates. The queued deletes normally handle
  # it, but a run killed between a POST and its forget line would otherwise leave a QA
  # agent holding city rows — and a first-call city changes which agent gets the next
  # live enquiry. Matched on the qa-crm-* naming only, so a seed row can never match.
  ( cd worker && npx wrangler d1 execute "$DATABASE" --remote --command \
    "DELETE FROM auth_sessions WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'qa-crm-%'); DELETE FROM crm_agent_cities WHERE agent_id IN (SELECT id FROM crm_agents WHERE email LIKE 'qa-crm-%'); DELETE FROM crm_agents WHERE email LIKE 'qa-crm-%'; DELETE FROM user_credentials WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'qa-crm-%'); DELETE FROM users WHERE email LIKE 'qa-crm-%'; DELETE FROM crm_photographers WHERE name LIKE 'QA Studio %'" ) \
      >/dev/null 2>&1 \
    && echo '  section G identities and directory rows swept' \
    || echo '  [warn] the section G sweep was refused — check for a leftover QA Studio row'
  rm -f "$TMP"/*.json
  rm -rf "$TMP"
  return $rc
}
trap cleanup EXIT

# ---- helpers -----------------------------------------------------------------
d1() { # <sql> -> "col|col" rows; prints nothing when wrangler refuses the query
  ( cd worker && npx wrangler d1 execute "$DATABASE" --remote --json --command "$1" 2>/dev/null ) \
    | python3 -c 'import json, sys
s = sys.stdin.read()
try:
    payload = json.loads(s[s.find("["):])
except Exception:
    sys.exit(0)
if not payload or not payload[0].get("success", True):
    sys.exit(0)
for row in payload[0].get("results", []) or []:
    print("|".join("" if v is None else str(v) for v in row.values()))'
}

scalar() { # <sql> -> the first column of the first row, or empty
  local out
  out="$(d1 "$1" | head -1)"
  printf '%s' "${out%%|*}"
}

JV_PROG='
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    print("")
    raise SystemExit
for k in sys.argv[1].split("."):
    if isinstance(d, list):
        try:
            d = d[int(k)]
        except Exception:
            print("")
            raise SystemExit
        continue
    if not isinstance(d, dict) or k not in d:
        print("")
        raise SystemExit
    d = d[k]
print("" if d is None else (json.dumps(d, separators=(",", ":")) if isinstance(d, (dict, list)) else d))
'
jv() { python3 -c "$JV_PROG" "$1" < "$BODY" 2>/dev/null; }
jlen() { python3 -c "$JV_PROG" "$1" < "$BODY" 2>/dev/null | python3 -c 'import json,sys
try:
    print(len(json.load(sys.stdin)))
except Exception:
    print("unreadable")' 2>/dev/null; }

check() { # <label> <expected> <actual>
  if [[ -n "$SKIP_REASON" ]]; then printf '  [skip] %-44s %s\n' "$1" "$SKIP_REASON"; SKIPPED=$((SKIPPED + 1)); return; fi
  if [[ "$2" == "$3" ]]; then printf '  [ok  ] %-44s %s\n' "$1" "$3"
  else printf '  [FAIL] %-44s got %s want %s\n' "$1" "$3" "$2"; FAILED=$((FAILED + 1)); fi
}

req() { # <label> <expected-codes-regex> <curl args...> -> status in $CODE, body in $BODY
  local label="$1" expected="$2"; shift 2
  if [[ -n "$SKIP_REASON" ]]; then printf '  [skip] %-44s %s\n' "$label" "$SKIP_REASON"; SKIPPED=$((SKIPPED + 1)); CODE=000; return; fi
  # Empty the body file before the call. `curl -o` only overwrites it when a response
  # arrives, so when a request never gets one the file still holds the PREVIOUS probe's
  # JSON and the FAIL line below prints it as though it were this request's answer. On
  # 2026-12-22 one transport failure on POST /crm/clients/:id/status produced two [FAIL]
  # lines reading {"error":"closed_reason_required"} — the body of the 422 probe directly
  # before it — and the second reported "got closed_reason_required want unknown_status",
  # which reads as a Worker that refuses to validate its status enum and is not one. The
  # guard is crm.mjs planStatusChange, and crm.test.mjs asserts 'archived' against it.
  : > "$BODY"
  CODE=$(curl -s -m 25 -o "$BODY" -w '%{http_code}' "$@") || CODE=000
  [[ "$CODE" =~ ^[0-9]{3}$ ]] || CODE=000
  if [[ "$CODE" =~ ^($expected)$ ]]; then
    printf '  [ok  ] %-44s %s\n' "$label" "$CODE"
  else
    # 000 is curl receiving nothing, not a status the Worker chose. Say so on the line
    # instead of letting an empty or stale body stand in for an answer.
    if [[ "$CODE" == 000 ]]; then
      printf '  [FAIL] %-44s %s (want %s) no HTTP response, curl received nothing\n' "$label" "$CODE" "$expected"
    else
      printf '  [FAIL] %-44s %s (want %s) %.90s\n' "$label" "$CODE" "$expected" "$(head -c 512 "$BODY" | LC_ALL=C tr -cd ' -~')"
    fi
    FAILED=$((FAILED + 1))
  fi
}

# Same contract as req(), plus the response content type. A status code alone cannot
# tell a Worker answer from a served file: on 2026-12-22 every /crm/* call came back
# **200** — from nginx, serving the SPA's index.html — and a gate that only read the
# status called that a pass while the admin was broken (#170, #171). $BODY is emptied
# before the call for exactly the reason req() does it (#167).
reqct() { # <label> <expected-codes-regex> <expected-content-type-regex> <curl args...>
  local label="$1" expected="$2" ctype_want="$3" out
  shift 3
  if [[ -n "$SKIP_REASON" ]]; then printf '  [skip] %-44s %s\n' "$label" "$SKIP_REASON"; SKIPPED=$((SKIPPED + 1)); CODE=000; CTYPE=''; return; fi
  : > "$BODY"
  out="$(curl -s -m 25 -o "$BODY" -w '%{http_code}|%{content_type}' "$@")" || out='000|'
  CODE="${out%%|*}"
  CTYPE="${out#*|}"
  [[ "$CODE" =~ ^[0-9]{3}$ ]] || CODE=000
  if [[ "$CODE" =~ ^($expected)$ ]] && [[ "$CTYPE" =~ $ctype_want ]]; then
    printf '  [ok  ] %-44s %s %s\n' "$label" "$CODE" "$CTYPE"
  else
    if [[ "$CODE" == 000 ]]; then
      printf '  [FAIL] %-44s %s (want %s, %s) no HTTP response, curl received nothing\n' "$label" "$CODE" "$expected" "$ctype_want"
    else
      printf '  [FAIL] %-44s got %s %s want %s, %s %.90s\n' "$label" "$CODE" "$CTYPE" "$expected" "$ctype_want" "$(head -c 512 "$BODY" | LC_ALL=C tr -cd ' -~')"
    fi
    FAILED=$((FAILED + 1))
  fi
}

api() { # <label> <expected> <method> <path> [json] — one $JAR per identity, set by the caller
  local label="$1" expected="$2" method="$3" path="$4" data="${5:-}"
  if [[ "$method" == 'GET' ]]; then
    req "$label" "$expected" -b "$JAR" -H "Origin: $SAME_ORIGIN" -X GET "$WORKER$path"
  else
    req "$label" "$expected" -b "$JAR" -H "Origin: $SAME_ORIGIN" -H 'Content-Type: application/json' \
      -X "$method" --data "$data" "$WORKER$path"
  fi
}

# A public enquiry body. $1 = city, $2 = email, $3 = extra json (may be empty).
enquiry_json() {
  printf '{"name":"QA Owner","email":"%s","city":"%s","main_goal":"Maximize net rental income","timing":"Within 1–3 months","property_type":"Detached home / estate","bedrooms":4,"bathrooms":3.5,"current_situation":"Personal use / not currently rented","comments":"QA probe — safe to delete"%s}' "$2" "$1" "${3:-}"
}

# Complete the required items of one stage, from the pipeline the deployed Worker
# itself serves at /crm/steps — the same canonical file the panel renders, not a
# copy written into this script. Reads $BODY from the preceding GET.
WF_PROG='
import json, sys
stage_id = sys.argv[1]
pipeline = json.load(sys.stdin)["pipeline"]
stage = [s for s in pipeline["stages"] if s["id"] == stage_id][0]
wf = {"stages": {stage_id: {"answers": {}, "tasks": {}}}}
for t in stage["tasks"]:
    if t.get("required"):
        wf["stages"][stage_id]["tasks"][t["id"]] = {"done": True}
for a in stage["answers"]:
    if a.get("required"):
        wf["stages"][stage_id]["answers"][a["id"]] = {"value": "qa answer", "confirmed": True}
print(json.dumps(wf, ensure_ascii=False))
'
build_wf() { python3 -c "$WF_PROG" "$1" < "$BODY" 2>/dev/null; }

forget_client() { # <client-id> — queue its rows for deletion
  printf "DELETE FROM activities WHERE entity_type='crm_client' AND entity_id='%s'; DELETE FROM crm_clients WHERE id='%s'; " "$1" "$1" >> "$DELETE_SQL"
}

echo "Owner CRM staging gate — origin $SITE, worker $WORKER, preview $PREVIEW, run $RUN_ID"

# ---- preflight: section B needs headroom in the enquiry limiter's window ---------
# B proves the 10-per-10-minutes limit is gradual, which only means anything when the
# window is not already closed. Re-running the gate inside ten minutes of the last run
# used to turn every B probe red for a reason that had nothing to do with the code.
# Read the limiter table instead of firing a probe: no write, and it names the wait.
GATE_NOW="$(date -u +%FT%T).000Z"
WINDOW_ROW="$(d1 "SELECT count(*) AS n FROM rate_limits WHERE key LIKE 'owner-enquiry:ip:%' AND expires_at > '$GATE_NOW'" | head -1)"
WINDOW_N="${WINDOW_ROW%%|*}"
if [[ "$WINDOW_N" =~ ^[0-9]+$ ]] && [[ "$WINDOW_N" != "0" ]]; then
  CLOSES_AT="$(d1 "SELECT max(expires_at) AS t FROM rate_limits WHERE key LIKE 'owner-enquiry:ip:%' AND expires_at > '$GATE_NOW'" | head -1)"
  # python3 rather than `date -d`: the expiry is an ISO-8601 string with milliseconds,
  # and GNU date is the only reason that parse works at all. python3 is already a
  # dependency of this script and parses it the same on any host.
  LEFT="$(printf '%s' "$CLOSES_AT" | python3 -c 'import sys, datetime
raw = sys.stdin.read().strip()
try:
    exp = datetime.datetime.fromisoformat(raw.replace("Z", "+00:00")).timestamp()
except Exception:
    exp = 0
print(int(exp - datetime.datetime.now(datetime.timezone.utc).timestamp()))' 2>/dev/null)"
  [[ "$LEFT" =~ ^-?[0-9]+$ ]] || LEFT=0
  echo "==> preflight: $WINDOW_N owner-enquiry limiter window(s) still open on this IP, closing $CLOSES_AT"
  echo "    re-run in about $(( LEFT > 0 ? LEFT + 5 : 60 ))s — B cannot prove a gradual limit against a closed window"
  exit 1
fi
echo "  preflight: the enquiry limiter window is cold"

# ---- A: the routes are closed before anything else ----------------------------
echo "==> A. anonymous callers"
for path in /crm/steps /crm/clients /crm/clients/seed-client-001 /crm/clients/seed-client-001/activities /admin/crm/agents /admin/crm/routing /crm/overview '/crm/photographers?city=Vancouver' /admin/crm/photographers; do
  req "GET $path" 401 -H "Origin: $SAME_ORIGIN" -X GET "$WORKER$path"
done
req 'POST /crm/clients' 401 -H 'Content-Type: application/json' -H "Origin: $SAME_ORIGIN" \
  -X POST --data '{"first_name":"QA","city":"Vancouver"}' "$WORKER/crm/clients"
req 'POST /crm/clients/:id/stage' 401 -H 'Content-Type: application/json' -H "Origin: $SAME_ORIGIN" \
  -X POST --data '{"stage":"contact"}' "$WORKER/crm/clients/seed-client-001/stage"
req 'a session write from a foreign Origin is blocked' 403 \
  -H "Origin: https://attacker.example" -H 'Content-Type: application/json' \
  -b 'restnest_session=0000000000000000000000000000000000000000000000000000000000000000' \
  -X POST --data '{"stage":"contact"}' "$WORKER/crm/clients/seed-client-001/stage"

# ---- A2: the origin a browser actually uses ------------------------------------
# Everything above addresses $WORKER directly. That proves the Worker; it never proves
# the vhost in front of it. On 2026-12-22 the admin SPA at $SITE threw
# "Unexpected token '<'" because this nginx had no location for /crm/, so every CRM call
# fell through to the SPA fallback and answered index.html at 200 text/html — and this
# gate was 243/243 green while the admin was broken (#170, #171).
#
# So these probes address $SITE and assert the content type as well as the status. A
# status code cannot separate a Worker answer from a served file: both are 200, and the
# Worker's own refusal is a 401 that a fallback would never produce.
#
# Read-only throughout — no enquiry POST, so section B's limiter window is untouched.
# The negative controls are what keep it honest: /crmfoo and /nope-not-crm must still
# fall through to the shell, or "every /crm path is JSON" would pass without proving
# that the prefix is matched rather than everything being JSON.
echo "==> A2. the real origin — what a browser hits, not just the Worker"
for path in /crm/steps /crm/clients /crm/clients/seed-client-001 /crm/clients/seed-client-001/activities /admin/crm/agents /admin/crm/routing /crm/overview '/crm/photographers?city=Vancouver' /admin/crm/photographers; do
  reqct "origin GET $path" 401 'application/json' -H "Origin: $SAME_ORIGIN" -X GET "$SITE$path"
done
reqct 'origin POST /crm/clients' 401 'application/json' -H 'Content-Type: application/json' -H "Origin: $SAME_ORIGIN" \
  -X POST --data '{"first_name":"QA","city":"Vancouver"}' "$SITE/crm/clients"
reqct 'origin POST /crm/clients/:id/stage' 401 'application/json' -H 'Content-Type: application/json' -H "Origin: $SAME_ORIGIN" \
  -X POST --data '{"stage":"contact"}' "$SITE/crm/clients/seed-client-001/stage"
reqct 'a foreign Origin is blocked at the origin too' 403 'application/json' \
  -H "Origin: https://attacker.example" -H 'Content-Type: application/json' \
  -b 'restnest_session=0000000000000000000000000000000000000000000000000000000000000000' \
  -X POST --data '{"stage":"contact"}' "$SITE/crm/clients/seed-client-001/stage"

echo "==> A2. the controls that localize a failure"
# When an origin probe is red, this pair says whether the Worker or the vhost is at
# fault. An unknown /crm path has to come back as the Worker's own 404 in JSON: a 404
# that is a served page would mean the prefix matched something that is not the Worker.
reqct 'the Worker still answers the same path directly' 401 'application/json' \
  -H "Origin: $SAME_ORIGIN" -X GET "$WORKER/crm/clients"
reqct 'an unknown /crm path is the Worker 404, not a shell' 404 'application/json' \
  -X GET "$SITE/crm/definitely-not-a-route"
reqct 'bare /crm is nginx own 301, as it is for /media /admin /api /auth' 301 'text/html' \
  -X GET "$SITE/crm"

echo "==> A2. the shapes that must not have changed"
# Measured at the origin before these lines were written, not assumed: /health is 200
# JSON and /admin/counts is **401** JSON anonymously, so asserting 200 there would have
# been a fail written into the gate.
reqct 'the SPA shell still answers 200 html' 200 'text/html' -X GET "$SITE/"
reqct 'a /crm-prefixed word still falls through to the shell' 200 'text/html' -X GET "$SITE/crmfoo"
reqct 'an unrelated unknown path still falls through' 200 'text/html' -X GET "$SITE/nope-not-crm"
reqct '/health still reaches the Worker' 200 'application/json' -X GET "$SITE/health"
reqct '/admin/counts still reaches the Worker' 401 'application/json' -X GET "$SITE/admin/counts"

# ---- B: the public enquiry endpoint -------------------------------------------
echo "==> B. the public enquiry"
QA_EMAIL="qa-crm-$RUN_ID@restnest.local"
req 'a valid enquiry with UTM is accepted' 200 -H 'Content-Type: application/json' -X POST \
  --data "$(enquiry_json Whistler "$QA_EMAIL" ',"utm_source":"google","utm_medium":"cpc","utm_campaign":"owners-whistler"')" \
  "$WORKER/api/owner-enquiries"
QA_CLIENT_ID="$(jv clientId)"
check 'it returned a client id' 1 "$([[ -n "$QA_CLIENT_ID" ]] && echo 1 || echo 0)"
check 'the response leaks no agent identity' 0 "$(grep -ci 'agent' "$BODY" || true)"
forget_client "$QA_CLIENT_ID"

echo "==> B. what that enquiry wrote"
check 'routing_status is city_assigned' city_assigned \
  "$(scalar "SELECT routing_status FROM crm_clients WHERE id='$QA_CLIENT_ID'")"
check 'it claimed Whistler first-call agent' "$SEED_WHS_AGENT" \
  "$(scalar "SELECT agent_id FROM crm_clients WHERE id='$QA_CLIENT_ID'")"
check 'source is website' website "$(scalar "SELECT source FROM crm_clients WHERE id='$QA_CLIENT_ID'")"
check 'stage opens at new' new "$(scalar "SELECT stage FROM crm_clients WHERE id='$QA_CLIENT_ID'")"
check 'status opens active' active "$(scalar "SELECT status FROM crm_clients WHERE id='$QA_CLIENT_ID'")"
check 'first_name came from the split name' QA "$(scalar "SELECT first_name FROM crm_clients WHERE id='$QA_CLIENT_ID'")"
check 'last_name came from the split name' Owner "$(scalar "SELECT last_name FROM crm_clients WHERE id='$QA_CLIENT_ID'")"
check 'utm_source persisted' google "$(scalar "SELECT utm_source FROM crm_clients WHERE id='$QA_CLIENT_ID'")"
check 'utm_campaign persisted' owners-whistler "$(scalar "SELECT utm_campaign FROM crm_clients WHERE id='$QA_CLIENT_ID'")"
check 'the enquiry logged an activity' 1 \
  "$(scalar "SELECT count(*) FROM activities WHERE entity_type='crm_client' AND entity_id='$QA_CLIENT_ID' AND activity_type='crm_enquiry_received'")"

req 'an unknown city is refused' 400 -H 'Content-Type: application/json' -X POST \
  --data "$(enquiry_json 'Victoria' "qa-crm-$RUN_ID-bad@restnest.local")" "$WORKER/api/owner-enquiries"
check 'and names the field' city "$(jv field)"
check 'it stored nothing' 0 \
  "$(scalar "SELECT count(*) FROM crm_clients WHERE email='qa-crm-$RUN_ID-bad@restnest.local'")"
req 'a missing name is refused' 400 -H 'Content-Type: application/json' -X POST \
  --data "{\"email\":\"qa-crm-$RUN_ID-noname@restnest.local\",\"city\":\"Vancouver\",\"main_goal\":\"Explore the potential\",\"timing\":\"Exploring / not sure\"}" \
  "$WORKER/api/owner-enquiries"
check 'and names that field too' name "$(jv field)"

req 'the honeypot answers success' 200 -H 'Content-Type: application/json' -X POST \
  --data "$(enquiry_json Vancouver "qa-crm-$RUN_ID-bot@restnest.local" ',"company_website":"http://spam.example"')" \
  "$WORKER/api/owner-enquiries"
check 'with no client id' '' "$(jv clientId)"
check 'and stores no row' 0 \
  "$(scalar "SELECT count(*) FROM crm_clients WHERE email='qa-crm-$RUN_ID-bot@restnest.local'")"

req 'the Next.js proxy on the preview origin' 200 -H 'Content-Type: application/json' -X POST \
  --data "$(enquiry_json Kelowna "qa-crm-$RUN_ID-proxy@restnest.local")" "$PREVIEW/api/owner-enquiries"
PROXY_ID="$(jv clientId)"
check 'the proxy returned a client id' 1 "$([[ -n "$PROXY_ID" ]] && echo 1 || echo 0)"
forget_client "$PROXY_ID"

echo "==> B. the rate limiter (this burns the IP window for 10 minutes)"
BURST_FILE="$TMP/burst.txt"
: > "$BURST_FILE"
for i in $(seq 1 8); do
  code=$(curl -s -m 25 -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -X POST \
    --data "$(enquiry_json Other "qa-crm-$RUN_ID-burst$i@restnest.local")" "$WORKER/api/owner-enquiries")
  printf '%s\n' "$code" >> "$BURST_FILE"
done
printf '  burst codes: %s\n' "$(tr '\n' ' ' < "$BURST_FILE")"
check 'the burst was cut off with 429' 1 "$([[ "$(grep -c '^429$' "$BURST_FILE")" -ge 1 ]] && echo 1 || echo 0)"
check 'and the limit is gradual, not immediate' 1 "$([[ "$(grep -c '^200$' "$BURST_FILE")" -ge 1 ]] && echo 1 || echo 0)"
req 'the 429 body says rate_limited' 429 -H 'Content-Type: application/json' -X POST \
  --data "$(enquiry_json Other "qa-crm-$RUN_ID-late@restnest.local")" "$WORKER/api/owner-enquiries"
check 'and the error is named' rate_limited "$(jv error)"
for cid in $(d1 "SELECT id FROM crm_clients WHERE email LIKE 'qa-crm-$RUN_ID-burst%'"); do
  forget_client "$cid"
done
check 'no rate-limited enquiry was stored' 0 \
  "$(scalar "SELECT count(*) FROM crm_clients WHERE email='qa-crm-$RUN_ID-late@restnest.local'")"

# ---- C: identities, and what each one can see ---------------------------------
echo "==> C. the admin identity"
QA_ADMIN_ID="qa-crm-admin-$RUN_ID"
QA_ADMIN_EMAIL="qa-crm-admin-$RUN_ID@restnest.local"
QA_ADMIN_PASS="$(head -c 18 /dev/urandom | base64 | tr -d '/+=')"
NOW_ISO="$(date -u +%FT%T).000Z"
ADMIN_HASH="$(QA_ADMIN_PASS="$QA_ADMIN_PASS" node -e 'const{pbkdf2Sync,randomBytes}=require("crypto");const s=randomBytes(16);process.stdout.write("pbkdf2-sha256$100000$"+s.toString("base64")+"$"+pbkdf2Sync(process.env.QA_ADMIN_PASS,s,100000,32,"sha256").toString("base64"))')"
# Queued at the very end of the file, not here: section E flushes its own delete
# batch mid-run, and an identity teardown sitting in that queue signs the admin out
# before F runs — which is how the first live run lost section F to a 401.
if ( cd worker && npx wrangler d1 execute "$DATABASE" --remote --command \
  "INSERT INTO users (id, aud, role, email, email_confirmed_at, is_super_admin, is_sso_user, is_anonymous, created_at, updated_at) VALUES ('$QA_ADMIN_ID','authenticated','authenticated','$QA_ADMIN_EMAIL','$NOW_ISO',0,0,0,'$NOW_ISO','$NOW_ISO'); INSERT INTO user_credentials (user_id, password_hash, password_updated_at) VALUES ('$QA_ADMIN_ID','$ADMIN_HASH','$NOW_ISO'); INSERT INTO admin_user_roles (user_id, email, role, updated_at) VALUES ('$QA_ADMIN_ID','$QA_ADMIN_EMAIL','super_admin','$NOW_ISO');" ) >/dev/null 2>&1; then
  echo '  qa admin identity created (random password, never printed)'
else
  echo '  [FAIL] the qa admin identity could not be created — the signed-in checks below cannot run'
  FAILED=$((FAILED + 1))
fi
printf '{"email":"%s","password":"%s"}' "$QA_ADMIN_EMAIL" "$QA_ADMIN_PASS" > "$TMP/login-admin.json"
req 'admin login' 200 -c "$ADMIN_JAR" -H 'Content-Type: application/json' -H "Origin: $SAME_ORIGIN" \
  -X POST --data "@$TMP/login-admin.json" "$WORKER/auth/login"
rm -f "$TMP/login-admin.json"
# QA_ADMIN_PASS and ADMIN_HASH stay in scope until the origin login in the next block:
# a browser's first call is the login itself, and it has to be made through $SITE to
# produce a cookie that belongs to $SITE. Both are random/derived values that are never
# printed, so holding them a few dozen lines longer costs nothing.

JAR="$ADMIN_JAR"
api 'GET /auth/me as the admin' 200 GET /auth/me
check 'the session is an admin' True "$(jv user.is_admin)"
check 'and holds no agent identity' '' "$(jv crm.agentId)"
api 'GET /crm/steps as the admin' 200 GET /crm/steps
check 'the canonical pipeline carries 10 stages' 10 "$(jlen pipeline.stages)"
# The four post-signing stages used to ship with no tasks at all, which made the detail
# view render an empty checklist under a "complete the steps" heading. The deployed
# pipeline is the only place worth reading that from.
LAUNCH_TASKS="$(python3 -c 'import json,sys
try:
    stages = json.load(sys.stdin)["pipeline"]["stages"]
except Exception:
    print("unreadable"); raise SystemExit
print(sum(1 for s in stages
          if s["id"] in {"photography", "website", "hostaway", "live"}
          and any(t.get("required") for t in s.get("tasks", []))))' < "$BODY" 2>/dev/null)"
check 'all four launch stages carry required tasks' 4 "${LAUNCH_TASKS:-unreadable}"
api 'GET /crm/clients as the admin' 200 GET '/crm/clients?limit=200'
ADMIN_TOTAL="$(jv total)"
printf '  the admin sees %s client(s)\n' "${ADMIN_TOTAL:-?}"
check 'the 30 seeded clients are visible' 1 "$([[ "${ADMIN_TOTAL:-0}" -ge 30 ]] && echo 1 || echo 0)"
api 'GET /admin/crm/agents as the admin' 200 GET /admin/crm/agents
check 'the seeded agents all list' "$SEED_AGENT_COUNT" "$(jlen agents)"
check 'and the multi-city agent reports both cities' "$SEED_CITY_COUNT" \
  "$(python3 -c 'import json,sys
try:
    agents = json.load(sys.stdin)["agents"]
except Exception:
    print("unreadable"); raise SystemExit
match = [a for a in agents if a.get("id") == sys.argv[1]]
print(len(match[0].get("cities", [])) if match else "no agent row")' "$SEED_VAN_AGENT" < "$BODY" 2>/dev/null)"
api 'GET /admin/crm/routing as the admin' 200 GET /admin/crm/routing
check 'every city has a routing entry' 5 "$(jlen cities)"
printf '  the routing queue holds %s client(s) needing an owner\n' "$(jlen needs_assignment)"

echo "==> C. the call a browser makes, through the real origin"
# A browser's first call is the login, and it goes to the origin, not to the Worker: the
# admin SPA at https://staging.restnest.ca posts /auth/login to its own host and nginx
# proxies it. The session cookie the Worker sets carries **no Domain attribute**
# (worker/src/auth-utils.mjs:84-96), so it is host-only and a browser files it under
# staging.restnest.ca — which is why the SPA works through this proxy at all.
#
# curl's jar is strict in exactly the same way in the other direction, and that is what
# broke the first run of this block (#172). $ADMIN_JAR above was filled by a login at
# $WORKER, so its cookie is scoped to restnest-staging-api.restnest.workers.dev and curl
# refuses to send it to staging.restnest.ca. Measured on the box with two hand-made jars
# holding the same fake token: the workers.dev jar produced **no Cookie header at all**
# and a 401, the staging jar produced "> Cookie: restnest_session=..." and reached the
# handler. The product was never at fault; the probe was carrying a cookie to a host it
# does not belong to, and the Worker's 401 was the correct answer to a request with no
# credentials. So this block logs in through $SITE with its own jar, and prints both
# jars' scopes rather than leaving the mechanism to be inferred from a status code.
ORIGIN_ADMIN_JAR="$TMP/origin-admin.cookie"
printf '{"email":"%s","password":"%s"}' "$QA_ADMIN_EMAIL" "$QA_ADMIN_PASS" > "$TMP/login-admin-origin.json"
reqct 'origin POST /auth/login as the admin' 200 'application/json' \
  -c "$ORIGIN_ADMIN_JAR" -H 'Content-Type: application/json' -H "Origin: $SAME_ORIGIN" \
  -X POST --data "@$TMP/login-admin-origin.json" "$SITE/auth/login"
rm -f "$TMP/login-admin-origin.json"
unset QA_ADMIN_PASS ADMIN_HASH
# The predicate lives in a function so the rehearsal harness can extract and run *these*
# bytes rather than a copy of them: a rehearsal that re-types the assertion it is meant to
# falsify proves nothing about the script that runs. It needs the prefix-stripping because
# a curl cookie jar is the Netscape format — domain, flag, path, secure, expiry, name, value,
# tab separated — and for an HttpOnly cookie curl writes the domain field as
# `#HttpOnly_<host>`. The Worker's sessionCookie is HttpOnly (worker/src/auth-utils.mjs:84-99),
# so every real restnest_session row carries that prefix. The first version matched the bare
# hostname with /(^|\.)host\.$/, passed every synthetic jar in the rehearsal — none of which
# had the prefix — and failed against the real one (#173).
cookie_scoped_to() {
  # cookie_scoped_to <jar> <host> -> 1 when the jar holds a restnest_session cookie whose
  # domain is exactly <host> or .<host>, 0 for anything else, including a missing jar.
  local jar="$1" host="$2" hit=''
  [[ -f "$jar" ]] || { echo 0; return; }
  hit="$(awk -F'\t' -v want="$host" '
    { d = $1; sub(/^#HttpOnly_/, "", d) }
    NF >= 6 && $6 == "restnest_session" && (d == want || d == "." want) { print 1; exit }
  ' "$jar" 2>/dev/null)"
  [[ "$hit" == "1" ]] && echo 1 || echo 0
}
# A cookie domain never carries a port, so one is stripped here; without this, running the
# gate against a base with :8443 would read as a scope failure rather than as itself.
SITE_HOST="${SITE#*://}"; SITE_HOST="${SITE_HOST%%/*}"; SITE_HOST="${SITE_HOST%%:*}"
WORKER_HOST="${WORKER#*://}"; WORKER_HOST="${WORKER_HOST%%/*}"; WORKER_HOST="${WORKER_HOST%%:*}"
# Printed, not asserted, so every run shows the jar shape the predicate is reading. #173 was
# a pattern written against a description of a curl jar rather than one; this line is what
# makes the difference visible in the log instead of only in a rehearsal nobody re-runs.
printf '  curl writes field 1 as: [%s]\n' "$(awk -F'\t' 'NF >= 6 { print $1; exit }' "$ORIGIN_ADMIN_JAR" 2>/dev/null)"
check 'the origin jar holds the session for the origin host' 1 \
  "$(cookie_scoped_to "$ORIGIN_ADMIN_JAR" "$SITE_HOST")"
check 'the Worker jar holds the session for the Worker host' 1 \
  "$(cookie_scoped_to "$ADMIN_JAR" "$WORKER_HOST")"
# #172 stated as an assertion instead of a comment: the jar that failed at the origin had
# never held a cookie the origin would send, so that 401 was a request with no credentials,
# not a broken route. The two presence lines above are this line's control — if the predicate
# were broken it would print 0 for all three, and the presence lines would go red.
if [[ "$SITE_HOST" == "$WORKER_HOST" ]]; then
  printf '  [skip] origin and Worker are one host here, so the scope split is untestable\n'
else
  check 'and the Worker jar holds nothing the origin would send' 0 \
    "$(cookie_scoped_to "$ADMIN_JAR" "$SITE_HOST")"
fi
# The control that separates the two ways this block can go red. If /auth/me answers 200
# through the origin, the cookie travelled and everything below it is about /crm/*; if
# /auth/me is 401, the session never made the trip and the line after it proves nothing
# about the CRM route. Without it, a 401 here is ambiguous between the vhost and the jar.
reqct 'origin GET /auth/me with that session' 200 'application/json' \
  -b "$ORIGIN_ADMIN_JAR" -H "Origin: $SAME_ORIGIN" -X GET "$SITE/auth/me"
# The exact URL the Today and Sales overview views fetch. This is the request that came
# back as index.html at 200 text/html while every Worker-origin probe was green (#170).
reqct 'origin GET /crm/clients as the admin' 200 'application/json' \
  -b "$ORIGIN_ADMIN_JAR" -H "Origin: $SAME_ORIGIN" -X GET "$SITE/crm/clients?status=active&order=due&limit=100"
ORIGIN_TOTAL="$(jv total)"
check 'and it returns client rows, not a shell' 1 \
  "$([[ -n "$ORIGIN_TOTAL" && "$ORIGIN_TOTAL" =~ ^[0-9]+$ && "$ORIGIN_TOTAL" -gt 0 ]] && echo 1 || echo 0)"

echo "==> C. routing is writable only by an admin, and only to a covering agent"
api 'an unknown city is refused' 400 PUT /admin/crm/routing/Revelstoke "{\"agent_id\":\"$SEED_VAN_AGENT\"}"
check 'error is invalid_city' invalid_city "$(jv error)"
api 'an agent that does not cover the city is refused' 400 PUT /admin/crm/routing/Vancouver "{\"agent_id\":\"$SEED_KEW_AGENT\"}"
check 'error is agent_city_mismatch' agent_city_mismatch "$(jv error)"
api 'an unknown agent is refused' 404 PUT /admin/crm/routing/Vancouver '{"agent_id":"no-such-agent"}'
check 'error is agent_not_found' agent_not_found "$(jv error)"
api 'the first-call row can be cleared' 200 PUT /admin/crm/routing/Whistler '{}'
api 'and set back to the seeded agent' 200 PUT /admin/crm/routing/Whistler "{\"agent_id\":\"$SEED_WHS_AGENT\"}"
check 'Whistler has exactly one first-call agent again' 1 \
  "$(scalar "SELECT count(*) FROM crm_agent_cities WHERE city='Whistler' AND is_first_call=1")"

echo "==> C. the seeded agent (two cities, first call in both)"
# The credential is taken in hand rather than remembered: the stored hash is
# snapshotted to a 0600 file inside $TMP (a hash, never a plaintext, and it never
# leaves this box), replaced with one this run generated, and put back by cleanup.
AGENT_USER_ID="$SEED_VAN_USER"
AGENT_EMAIL="$SEED_VAN_EMAIL"
AGENT_HASH="$(scalar "SELECT password_hash FROM user_credentials WHERE user_id='$AGENT_USER_ID'")"
if [[ -z "$AGENT_HASH" ]]; then
  echo "  [FAIL] $AGENT_USER_ID has no readable credential row — the seed did not run, or D1 refused the read"
  FAILED=$((FAILED + 1))
  SKIP_REASON='no agent credential'
  SKIP_WAS='no agent credential'
else
  printf '%s' "$AGENT_HASH" > "$TMP/agent-hash.bak"
  chmod 600 "$TMP/agent-hash.bak"
  AGENT_PASS="$(head -c 18 /dev/urandom | base64 | tr -d '/+=')"
  AGENT_MINT="$(QA_AGENT_PASS="$AGENT_PASS" node -e 'const{pbkdf2Sync,randomBytes}=require("crypto");const s=randomBytes(16);process.stdout.write("pbkdf2-sha256$100000$"+s.toString("base64")+"$"+pbkdf2Sync(process.env.QA_AGENT_PASS,s,100000,32,"sha256").toString("base64"))')"
  ( cd worker && npx wrangler d1 execute "$DATABASE" --remote --command \
    "UPDATE user_credentials SET password_hash='$AGENT_MINT', failed_attempts=0, locked_until=NULL, updated_at='$NOW_ISO' WHERE user_id='$AGENT_USER_ID'" ) >/dev/null 2>&1
  if [[ "$(scalar "SELECT password_hash FROM user_credentials WHERE user_id='$AGENT_USER_ID'")" == "$AGENT_MINT" ]]; then
    echo '  agent credential replaced for this run (random, never printed, restored on exit)'
  else
    echo '  [FAIL] the agent credential could not be written — the signed-in agent checks cannot run'
    FAILED=$((FAILED + 1))
    SKIP_REASON='no agent session'
    SKIP_WAS='no agent session'
  fi
  unset AGENT_MINT
  if [[ -z "$SKIP_REASON" ]]; then
    printf '{"email":"%s","password":"%s"}' "$AGENT_EMAIL" "$AGENT_PASS" > "$TMP/login-agent.json"
    req 'agent login' 200 -c "$AGENT_JAR" -H 'Content-Type: application/json' -H "Origin: $SAME_ORIGIN" \
      -X POST --data "@$TMP/login-agent.json" "$WORKER/auth/login"
    rm -f "$TMP/login-agent.json"
    if [[ "$CODE" != 200 ]]; then
      SKIP_REASON='no agent session'
      SKIP_WAS='no agent session'
    fi
  fi
  unset AGENT_PASS
fi
JAR="$AGENT_JAR"
api 'GET /auth/me as the agent' 200 GET /auth/me
check 'the agent is not an admin' False "$(jv user.is_admin)"
check 'the agent has its crm identity' "$SEED_VAN_AGENT" "$(jv crm.agentId)"
# Two cities, not one: a single-city agent cannot prove that the scope clause unions
# them, and the seed deliberately gives Alex both Vancouver and Sunshine Coast.
check 'and covers both seeded cities' "$SEED_CITY_COUNT" \
  "$(python3 -c 'import json,sys
try:
    print(len(json.load(sys.stdin)["crm"]["cities"]))
except Exception:
    print("unreadable")' < "$BODY" 2>/dev/null)"
api 'GET /crm/clients as the agent' 200 GET '/crm/clients?limit=200'
SCOPE_COUNTS="$(python3 -c 'import json,sys
rows = json.load(sys.stdin)["rows"]
own, allowed = sys.argv[1], {"Vancouver", "Sunshine Coast"}
print(
    sum(1 for r in rows if r.get("city") == "Vancouver"),
    sum(1 for r in rows if r.get("city") == "Sunshine Coast"),
    len([r for r in rows if r.get("city") not in allowed and r.get("agent_id") != own]),
)' "$SEED_VAN_AGENT" < "$BODY" 2>/dev/null)"
read -r SEEN_VAN SEEN_SC LEAKY <<< "$SCOPE_COUNTS"
printf '  by city: Vancouver=%s Sunshine Coast=%s foreign=%s\n' "${SEEN_VAN:-?}" "${SEEN_SC:-?}" "${LEAKY:-?}"
check 'no other city leaked into the list' 0 "${LEAKY:-unreadable}"
# A scope that unions two cities must actually return rows from the second one: with the
# old single-city seed this probe would have passed on Vancouver alone.
check 'and the agent sees its second city too' 1 \
  "$([[ "$SEEN_SC" =~ ^[0-9]+$ ]] && (( SEEN_SC > 0 )) && echo 1 || echo 0)"
printf "  the agent sees %s of the admin's %s\n" "$(python3 -c 'import json,sys; print(len(json.load(sys.stdin)["rows"]))' < "$BODY" 2>/dev/null)" "${ADMIN_TOTAL:-?}"
KELOWNA_ID="$(scalar "SELECT id FROM crm_clients WHERE city='Kelowna' AND (agent_id IS NULL OR agent_id<>'$SEED_VAN_AGENT') LIMIT 1")"
req 'a Kelowna client is refused to the agent' 403 -b "$AGENT_JAR" -H "Origin: $SAME_ORIGIN" -X GET "$WORKER/crm/clients/$KELOWNA_ID"
check 'and says forbidden' forbidden "$(jv error)"
# Switch the jar for the admin read and switch it back: JAR holds the agent's cookie
# here, so the first live run scored this probe 403 — the server was right, the gate
# was asking as the wrong identity while labelling the probe "the admin".
JAR="$ADMIN_JAR"
api 'the same client is readable by the admin' 200 GET "/crm/clients/$KELOWNA_ID"
JAR="$AGENT_JAR"
api 'the admin agent list is closed to the agent' 403 GET /admin/crm/agents
api 'the admin routing queue is closed to the agent' 403 GET /admin/crm/routing

# ---- D: the checklist gate ----------------------------------------------------
echo "==> D. the checklist gate"
JAR="$AGENT_JAR"
GATE_EMAIL="qa-crm-gate-$RUN_ID@restnest.local"
api 'the agent creates a client' 201 POST /crm/clients \
  "{\"first_name\":\"Gate\",\"last_name\":\"Probe\",\"city\":\"Vancouver\",\"email\":\"$GATE_EMAIL\",\"main_goal\":\"Explore the potential\"}"
GATE_ID="$(jv client.id)"
GATE_REVISION="$(jv client.revision)"
forget_client "$GATE_ID"
printf '  client %s at stage %s revision %s\n' "$GATE_ID" "$(jv client.stage)" "$GATE_REVISION"
check 'a new client opens at stage new' new "$(jv client.stage)"
check 'and self-assigns to its creator' "$SEED_VAN_AGENT" "$(jv client.agent_id)"
check 'routing says it is assigned' city_assigned "$(jv client.routing_status)"
api 'an incomplete stage refuses the move' 422 POST "/crm/clients/$GATE_ID/stage" '{"stage":"contact"}'
check 'naming the task that is missing' review_inquiry "$(jv missing.tasks.0)"
api 'a move to an unknown stage is refused' 400 POST "/crm/clients/$GATE_ID/stage" '{"stage":"not_a_stage"}'
check 'error is unknown_stage' unknown_stage "$(jv error)"
api 'a workflow write needs a revision' 400 PUT "/crm/clients/$GATE_ID/workflow" '{"stages":{}}'
check 'error is revision_required' revision_required "$(jv error)"
api 'no stage was written by the refused calls' 200 GET "/crm/clients/$GATE_ID"
check 'still at new' new "$(jv client.stage)"
check 'revision untouched' "$GATE_REVISION" "$(jv client.revision)"

api 'fetch the deployed pipeline for the payload' 200 GET /crm/steps
NEW_WF="$(build_wf new)"
CONTACT_WF="$(build_wf contact)"
if [[ -z "$NEW_WF" || -z "$CONTACT_WF" ]]; then
  echo '  [FAIL] the stage payloads could not be built from /crm/steps — the rest of D cannot run'
  FAILED=$((FAILED + 1))
else
  printf '  new requires: %s\n' "$(printf '%s' "$NEW_WF" | head -c 160)"
  api 'completing the new checklist lands' 200 PUT "/crm/clients/$GATE_ID/workflow" "{\"workflow\":$NEW_WF,\"revision\":$GATE_REVISION}"
  GATE_REVISION="$(jv client.revision)"
  check 'and bumps the revision' 2 "$GATE_REVISION"
  check 'a workflow write does not move the stage itself' new "$(jv client.stage)"
  api 'so the move to contact is allowed' 200 POST "/crm/clients/$GATE_ID/stage" '{"stage":"contact"}'
  check 'the client is now in contact' contact "$(jv client.stage)"
  api 're-read the client for its current revision' 200 GET "/crm/clients/$GATE_ID"
  GATE_REVISION="$(jv client.revision)"
  check 'the passed stage carries a completion stamp' 1 \
    "$([[ -n "$(jv client.workflow.stages.new.completed_at)" ]] && echo 1 || echo 0)"
  api 'a confirmed answer with no value does not count' 200 PUT "/crm/clients/$GATE_ID/workflow" \
    "{\"workflow\":{\"stages\":{\"contact\":{\"tasks\":{},\"answers\":{\"goal\":{\"confirmed\":true}}}}},\"revision\":$GATE_REVISION}"
  GATE_REVISION="$(jv client.revision)"
  api 'so the move to review is still refused' 422 POST "/crm/clients/$GATE_ID/stage" '{"stage":"review"}'
  printf '  refused with: %.200s\n' "$(jv missing | LC_ALL=C tr -cd ' -~')"
  check 'all five required contact answers are missing' 5 "$(jlen missing.answers)"
  check 'all three required contact tasks are missing' 3 "$(jlen missing.tasks)"
  api 'the full contact checklist lands' 200 PUT "/crm/clients/$GATE_ID/workflow" "{\"workflow\":$CONTACT_WF,\"revision\":$GATE_REVISION}"
  GATE_REVISION="$(jv client.revision)"
  api 'and the move to review goes through' 200 POST "/crm/clients/$GATE_ID/stage" '{"stage":"review"}'
  check 'the client reached review' review "$(jv client.stage)"
fi

# ---- E: concurrency, notes, statuses ------------------------------------------
echo "==> E. concurrency, notes and statuses"
JAR="$ADMIN_JAR"
api 'a stale revision is refused' 409 PATCH "/crm/clients/$GATE_ID" '{"comments":"written by the second writer","revision":1}'
check 'error is revision_conflict' revision_conflict "$(jv error)"
api 'and the row was not touched by it' 200 GET "/crm/clients/$GATE_ID"
check 'comments are still empty' '' "$(jv client.comments)"
api 'the current revision writes' 200 PATCH "/crm/clients/$GATE_ID" "{\"comments\":\"written by the first writer\",\"revision\":$GATE_REVISION}"
GATE_REVISION="$(jv client.revision)"
check 'and the value lands' 'written by the first writer' "$(jv client.comments)"
api 'a note with no content is refused' 400 POST "/crm/clients/$GATE_ID/notes" '{"type":"call"}'
check 'error is missing_content' missing_content "$(jv error)"
api 'an unknown note type is refused' 400 POST "/crm/clients/$GATE_ID/notes" '{"type":"sms","subject":"QA"}'
check 'error is invalid_type' invalid_type "$(jv error)"
DUE="$(date -u -d '+3 days' +%F 2>/dev/null || date -u -v+3d +%F)"
api 'a call note with a follow-up is accepted' 201 POST "/crm/clients/$GATE_ID/notes" \
  "{\"type\":\"call\",\"subject\":\"QA follow-up call\",\"notes\":\"typed by the gate\",\"follow_up_required\":true,\"follow_up_date\":\"$DUE\",\"direction\":\"outbound\",\"duration_minutes\":12}"
api 'the activity trail is readable' 200 GET "/crm/clients/$GATE_ID/activities"
printf '  logged types: %s\n' "$(jv activities | python3 -c 'import json,sys
try:
    print(",".join(sorted({r["activity_type"] for r in json.load(sys.stdin)})))
except Exception:
    print("")' 2>/dev/null)"
check 'create, stage moves and the note are all logged' 1 "$(jv activities | python3 -c 'import json,sys
try:
    types = {r["activity_type"] for r in json.load(sys.stdin)}
    print(1 if {"crm_client_created", "crm_stage_changed", "call"} <= types else 0)
except Exception:
    print(0)' 2>/dev/null)"
check 'the note dated the client next action' "$DUE" \
  "$(scalar "SELECT next_action_due FROM crm_clients WHERE id='$GATE_ID'")"
api 'closing without a reason is refused' 422 POST "/crm/clients/$GATE_ID/status" '{"status":"closed"}'
check 'error is closed_reason_required' closed_reason_required "$(jv error)"
api 'an unknown status is refused' 400 POST "/crm/clients/$GATE_ID/status" '{"status":"archived"}'
check 'error is unknown_status' unknown_status "$(jv error)"
api 'later is allowed' 200 POST "/crm/clients/$GATE_ID/status" '{"status":"later"}'
check 'status is later' later "$(jv client.status)"
check 'and no reason was stored' '' "$(jv client.closed_reason)"
api 'an inactive client comes back to active' 200 POST "/crm/clients/$GATE_ID/status" '{"status":"active"}'
api 'closing with a reason works' 200 POST "/crm/clients/$GATE_ID/status" '{"status":"closed","closed_reason":"QA gate"}'
check 'status is closed' closed "$(jv client.status)"
check 'the reason persisted' 'QA gate' "$(jv client.closed_reason)"
api 'a closed client cannot move stage' 422 POST "/crm/clients/$GATE_ID/stage" '{"stage":"proposal"}'
check 'error is client_closed' client_closed "$(jv error)"
apply_deletes || echo '  [warn] an early cleanup batch was refused; retrying on exit'

# ---- F: signing creates exactly one owners row --------------------------------
# F runs on the admin session against a client it creates itself, so a missing agent
# login does not invalidate it: the skip ends here.
SKIP_REASON=''
echo "==> F. won -> owners"
WON_EMAIL="qa-crm-won-$RUN_ID@restnest.local"
api 'an admin creates a client with an email' 201 POST /crm/clients \
  "{\"first_name\":\"Signed\",\"last_name\":\"Probe\",\"city\":\"Whistler\",\"email\":\"$WON_EMAIL\",\"phone\":\"+16045550100\"}"
WON_ID="$(jv client.id)"
forget_client "$WON_ID"
printf "DELETE FROM owners WHERE email='%s'; " "$WON_EMAIL" >> "$DELETE_SQL"
check 'no owners row exists for that email yet' 0 \
  "$(scalar "SELECT count(*) FROM owners WHERE lower(email)='$WON_EMAIL'")"
api 'status won links an owner' 200 POST "/crm/clients/$WON_ID/status" '{"status":"won"}'
OWNER_ID="$(jv client.owner_id)"
printf '  linked owner_id %s\n' "$OWNER_ID"
check 'the client carries an owner_id' 1 "$([[ -n "$OWNER_ID" ]] && echo 1 || echo 0)"
check 'exactly one owners row was created' 1 \
  "$(scalar "SELECT count(*) FROM owners WHERE lower(email)='$WON_EMAIL'")"
check 'signed_at was stamped' 1 "$([[ -n "$(jv client.signed_at)" ]] && echo 1 || echo 0)"
check 'the crm_signed activity exists' 1 \
  "$(scalar "SELECT count(*) FROM activities WHERE entity_type='crm_client' AND entity_id='$WON_ID' AND activity_type='crm_signed'")"
api 'won a second time is idempotent' 200 POST "/crm/clients/$WON_ID/status" '{"status":"won"}'
check 'returning the same owner_id' "$OWNER_ID" "$(jv client.owner_id)"
check 'still exactly one owners row' 1 \
  "$(scalar "SELECT count(*) FROM owners WHERE lower(email)='$WON_EMAIL'")"
check 'the owners row carries the client email' "$WON_EMAIL" \
  "$(scalar "SELECT lower(email) FROM owners WHERE id='$OWNER_ID'")"

# ---- G: the surfaces the Sales overview and Team views read ---------------------
# These probes exist because those views are new, and a 200 with an empty payload is
# exactly what a blank page looks like from the outside. Every number the overview prints
# is therefore compared against the rows it claims to count, and every directory row is
# checked present after a write and absent after the change that should hide it.
echo "==> G. the Sales overview"
JAR="$ADMIN_JAR"
api 'GET /crm/overview as the admin' 200 GET /crm/overview
printf '  overview totals: %s client(s), %s signed, %s overdue\n' "$(jv total_clients)" "$(jv metrics.signed_clients)" "$(jv metrics.overdue_follow_ups)"
check 'it counts the seeded clients' 1 "$([[ "$(jv total_clients)" =~ ^[0-9]+$ ]] && (( $(jv total_clients) >= 30 )) && echo 1 || echo 0)"
check 'and does not claim to be capped' False "$(jv capped)"
check 'five sales stages in the pipeline row' 5 "$(jlen pipeline.stages)"
check 'four launch stages in the launch row' 4 "$(jlen launch)"
check 'one rollup per seeded agent' "$SEED_AGENT_COUNT" "$(jlen agents)"
check 'needs_attention is populated' 1 "$([[ "$(jlen needs_attention)" =~ ^[0-9]+$ ]] && (( $(jlen needs_attention) > 0 )) && echo 1 || echo 0)"
check 'the activity feed is populated' 1 "$([[ "$(jlen activity)" =~ ^[0-9]+$ ]] && (( $(jlen activity) > 0 )) && echo 1 || echo 0)"
check 'sources are broken out' 1 "$([[ "$(jlen sources)" =~ ^[0-9]+$ ]] && (( $(jlen sources) > 1 )) && echo 1 || echo 0)"
SIGNED_SQL="$(scalar "SELECT count(*) FROM crm_clients WHERE status='won' OR stage IN ('signed','photography','website','hostaway','live')")"
check 'signed_clients equals the rows that are signed' "${SIGNED_SQL:-unreadable}" "$(jv metrics.signed_clients)"
OVERDUE_SQL="$(scalar "SELECT count(*) FROM crm_clients WHERE status='active' AND next_action_due IS NOT NULL AND next_action_due < date('now')")"
check 'overdue_follow_ups equals the overdue rows' "${OVERDUE_SQL:-unreadable}" "$(jv metrics.overdue_follow_ups)"
ATTENTION_SQL="$(scalar "SELECT count(*) FROM crm_clients WHERE status='active' AND next_action_due IS NOT NULL AND next_action_due <= date('now')")"
check 'attention_total counts overdue plus today' "$ATTENTION_SQL" "$(jv attention_total)"

api 'a city filter narrows the whole payload' 200 GET '/crm/overview?city=Whistler'
WHISTLER_SQL="$(scalar "SELECT count(*) FROM crm_clients WHERE city='Whistler'")"
check 'it reports the city it was asked for' Whistler "$(jv city)"
check 'and counts exactly its rows' "${WHISTLER_SQL:-unreadable}" "$(jv total_clients)"
check 'so another city reports zero' 0 "$(jv by_city.Vancouver.total)"
api 'an unknown overview city is refused' 400 GET '/crm/overview?city=Revelstoke'
check 'error is invalid_city' invalid_city "$(jv error)"
api 'limit bounds the read' 200 GET '/crm/overview?limit=1'
check 'one client is counted' 1 "$(jv total_clients)"
if [[ -s "$AGENT_JAR" ]]; then
  # Admin-only by design: the per-agent cards name the whole team, so an agent gets 403
  # rather than a quietly narrowed dataset the SPA never asked for.
  JAR="$AGENT_JAR"
  api 'the overview is closed to an agent' 403 GET /crm/overview
  JAR="$ADMIN_JAR"
else
  echo '  [skip] the overview is closed to an agent — this run has no agent session'
  SKIPPED=$((SKIPPED + 1))
fi

echo "==> G. the photographer directory"
RETIRED_NAME="$(scalar 'SELECT name FROM crm_photographers WHERE is_active=0 ORDER BY name LIMIT 1')"
RETIRED_N="$(scalar 'SELECT count(*) FROM crm_photographers WHERE is_active=0')"
[[ "$RETIRED_N" =~ ^[0-9]+$ ]] || RETIRED_N=0
BASE_PHOTOS='?'
JAR="$ADMIN_JAR"
api 'GET /admin/crm/photographers as the admin' 200 GET /admin/crm/photographers
BASE_PHOTOS="$(jlen photographers)"
cp "$BODY" "$TMP/photos-admin.json"
printf '  the directory holds %s row(s), %s retired (%s)\n' "$BASE_PHOTOS" "$RETIRED_N" "${RETIRED_NAME:-unnamed}"
api 'active_only drops the retired rows' 200 GET '/admin/crm/photographers?active_only=1'
check 'by exactly the retired count' "$(( ${BASE_PHOTOS:-0} - RETIRED_N ))" "$(jlen photographers)"
if [[ -n "$RETIRED_NAME" ]]; then
  # The pair that makes the filter above meaningful: the admin list names the retired
  # studio, the agent-facing read must not.
  check 'the admin list still shows a retired row' 1 "$(grep -cF "$RETIRED_NAME" "$TMP/photos-admin.json" || true)"
else
  echo '  [skip] no retired photographer row to compare — seed one to prove the filter'
  SKIPPED=$((SKIPPED + 1))
fi
api 'a nameless photographer is refused' 400 POST /admin/crm/photographers '{"cities":["Vancouver"]}'
check 'error is missing_name' missing_name "$(jv error)"
api 'an unknown photographer city is refused' 400 POST /admin/crm/photographers '{"name":"QA Studio nope","cities":["Victoria"]}'
check 'error is invalid_city' invalid_city "$(jv error)"
check 'and neither refused call stored a row' 0 \
  "$(scalar "SELECT count(*) FROM crm_photographers WHERE name LIKE 'QA Studio nope%'")"
api 'an admin registers a photographer' 201 POST /admin/crm/photographers \
  "{\"name\":\"QA Studio $RUN_ID\",\"cities\":[\"Vancouver\"],\"notes\":\"created by the staging gate\"}"
QA_PHOTO_ID="$(jv photographer.id)"
printf '  qa photographer %s\n' "$QA_PHOTO_ID"
check 'active on creation' True "$(jv photographer.is_active)"
check 'cities arrive as a list' '["Vancouver"]' "$(jv photographer.cities)"
if [[ -s "$AGENT_JAR" ]]; then
  JAR="$AGENT_JAR"
  api 'an agent reads the directory' 200 GET '/crm/photographers?city=Vancouver'
  check 'it is offered for the city it covers' 1 "$(grep -cF "QA Studio $RUN_ID" "$BODY" || true)"
  api 'and not for a city it does not' 200 GET '/crm/photographers?city=Kelowna'
  check 'absent from Kelowna' 0 "$(grep -cF "QA Studio $RUN_ID" "$BODY" || true)"
  if [[ -n "$RETIRED_NAME" ]]; then
    check 'the retired row is not offered to agents' 0 "$(grep -cF "$RETIRED_NAME" "$BODY" || true)"
  fi
  api 'a bad directory city is refused' 400 GET '/crm/photographers?city=Revelstoke'
  check 'error is invalid_city' invalid_city "$(jv error)"
  JAR="$ADMIN_JAR"
fi
api 'the admin retires it' 200 PATCH "/admin/crm/photographers/$QA_PHOTO_ID" '{"is_active":false}'
check 'is_active came back false' False "$(jv photographer.is_active)"
if [[ -s "$AGENT_JAR" ]]; then
  JAR="$AGENT_JAR"
  api 'so the agent no longer sees it' 200 GET '/crm/photographers?city=Vancouver'
  check 'the row left the agent list' 0 "$(grep -cF "QA Studio $RUN_ID" "$BODY" || true)"
  JAR="$ADMIN_JAR"
fi
api 'an unknown city is refused on the patch too' 400 PATCH "/admin/crm/photographers/$QA_PHOTO_ID" '{"cities":["Victoria"]}'
api 'an unknown photographer is not silently created' 404 PATCH /admin/crm/photographers/qa-no-such-row '{"name":"QA Ghost"}'
check 'error is not_found' not_found "$(jv error)"
api 'an admin deletes it' 200 DELETE "/admin/crm/photographers/$QA_PHOTO_ID"
api 'the directory reads back' 200 GET /admin/crm/photographers
check 'the count is back to its baseline' "$BASE_PHOTOS" "$(jlen photographers)"
api 'deleting twice says not_found' 404 DELETE "/admin/crm/photographers/$QA_PHOTO_ID"

echo "==> G. the Team view's agent editor"
api 'read the agent list for a baseline' 200 GET /admin/crm/agents
AGENTS_BASE="$(jlen agents)"
api 'a second first-call agent for one city is refused' 409 POST /admin/crm/agents \
  "{\"display_name\":\"QA Clash $RUN_ID\",\"email\":\"qa-crm-clash-$RUN_ID@restnest.local\",\"cities\":[{\"city\":\"Whistler\",\"is_first_call\":true}]}"
check 'error is first_call_taken' first_call_taken "$(jv error)"
api 'a city outside the CRM is refused' 400 POST /admin/crm/agents \
  "{\"display_name\":\"QA Bad $RUN_ID\",\"email\":\"qa-crm-bad-$RUN_ID@restnest.local\",\"cities\":[\"Victoria\"]}"
check 'error is invalid_city' invalid_city "$(jv error)"
api 'no cities at all is refused' 400 POST /admin/crm/agents \
  "{\"display_name\":\"QA Empty $RUN_ID\",\"email\":\"qa-crm-empty-$RUN_ID@restnest.local\",\"cities\":[]}"
check 'error is cities_required' cities_required "$(jv error)"
# The pattern this used to run was LIKE 'qa-crm-%-$RUN_ID@restnest.local', and the qa
# admin minted in section C is qa-crm-admin-$RUN_ID@restnest.local — it matches, so the
# count came back 1 on a run where the Worker created nothing at all and the gate read
# that as an orphan user row. handleAdminCreateCrmAgent cannot produce one: it returns
# 400 from validateAgentBody and 409 from the first-call clash check ahead of the
# INSERT INTO users, so all three refusals above exit before any write. Name the three
# addresses those calls actually used, and keep a control that proves the diagnosis
# instead of asserting it in a comment — the admin row must still be findable, so a 0
# there means the run lost its admin rather than the Worker being clean.
check 'and no user was created by the refused calls' 0 \
  "$(scalar "SELECT count(*) FROM users WHERE email IN ('qa-crm-clash-$RUN_ID@restnest.local','qa-crm-bad-$RUN_ID@restnest.local','qa-crm-empty-$RUN_ID@restnest.local')")"
check 'the qa admin row exists, which is what the old LIKE was counting' 1 \
  "$(scalar "SELECT count(*) FROM users WHERE email = 'qa-crm-admin-$RUN_ID@restnest.local'")"
api 'an admin registers an agent' 201 POST /admin/crm/agents \
  "{\"display_name\":\"QA Agent $RUN_ID\",\"email\":\"qa-crm-agent-$RUN_ID@restnest.local\",\"cities\":[{\"city\":\"Vancouver\"}]}"
QA_AGENT_ID="$(jv agent.id)"
QA_AGENT_USER="$(jv agent.user_id)"
printf '  qa agent %s / user %s\n' "$QA_AGENT_ID" "$QA_AGENT_USER"
api 'the agent list grew by one' 200 GET /admin/crm/agents
check 'one more row than the baseline' "$(( ${AGENTS_BASE:-0} + 1 ))" "$(jlen agents)"
api 'granting a contested first call is refused' 409 PATCH "/admin/crm/agents/$QA_AGENT_ID" \
  '{"cities":[{"city":"Vancouver"},{"city":"Kelowna","is_first_call":true}]}'
check 'error is first_call_taken' first_call_taken "$(jv error)"
COUNT_CITY='import json,sys
try:
    agents = json.load(sys.stdin)["agents"]
except Exception:
    print("unreadable"); raise SystemExit
row = [a for a in agents if a.get("id") == sys.argv[1]]
print(len(row[0].get("cities", [])) if row else "no agent row")'
api 'and the refused patch changed nothing' 200 GET /admin/crm/agents
check 'the qa agent still covers one city' 1 \
  "$(python3 -c "$COUNT_CITY" "$QA_AGENT_ID" < "$BODY" 2>/dev/null)"
api 'an uncontested second city lands' 200 PATCH "/admin/crm/agents/$QA_AGENT_ID" \
  '{"cities":[{"city":"Vancouver"},{"city":"Other"}]}'
api 'read the agent list back' 200 GET /admin/crm/agents
check 'both cities are stored' 2 "$(python3 -c "$COUNT_CITY" "$QA_AGENT_ID" < "$BODY" 2>/dev/null)"
check 'Other gained coverage but no first call' 0 \
  "$(scalar "SELECT count(*) FROM crm_agent_cities WHERE city='Other' AND is_first_call=1")"
check 'Vancouver kept its seeded first call' "$SEED_VAN_AGENT" \
  "$(scalar "SELECT agent_id FROM crm_agent_cities WHERE city='Vancouver' AND is_first_call=1")"
api 'deactivating the agent' 200 PATCH "/admin/crm/agents/$QA_AGENT_ID" '{"is_active":false}'
api 'so routing refuses to hand it a city' 404 PUT /admin/crm/routing/Vancouver "{\"agent_id\":\"$QA_AGENT_ID\"}"
check 'error is agent_not_found' agent_not_found "$(jv error)"
api 'deleting it clears the cities with it' 200 DELETE "/admin/crm/agents/$QA_AGENT_ID"
check 'the agent row is gone' 0 "$(scalar "SELECT count(*) FROM crm_agents WHERE id='$QA_AGENT_ID'")"
check 'its user went with it' 0 "$(scalar "SELECT count(*) FROM users WHERE id='$QA_AGENT_USER'")"
check 'no orphan city rows remain' 0 "$(scalar "SELECT count(*) FROM crm_agent_cities WHERE agent_id='$QA_AGENT_ID'")"
api 'the agent list is back to its baseline' 200 GET /admin/crm/agents
check 'count restored' "$AGENTS_BASE" "$(jlen agents)"
api 'deleting twice says not_found' 404 DELETE "/admin/crm/agents/$QA_AGENT_ID"
# The card's "Send sign-in link" posts to /admin/users/:id/reset-password, whose success
# body carries a live token — so this gate never asks for one. The unknown-user path is
# safe (it 404s before issueResetToken runs) and still proves the admin gate and the
# user lookup both fire.
api 'a sign-in link for an unknown user is refused' 404 POST /admin/users/qa-no-such-user/reset-password '{}'
check 'error is not_found' not_found "$(jv error)"

echo "==> G. the filters the four views share"
TODAY="$(date -u +%F)"
api 'due=overdue answers with rows' 200 GET '/crm/clients?due=overdue&limit=200'
BAD_OVERDUE="$(python3 -c 'import json,sys
try:
    rows = json.load(sys.stdin)["rows"]
except Exception:
    print("unreadable"); raise SystemExit
print(len([r for r in rows if not r.get("next_action_due") or str(r["next_action_due"])[:10] >= sys.argv[1]]))' "$TODAY" < "$BODY" 2>/dev/null)"
check 'nothing in it is due today or later' 0 "${BAD_OVERDUE:-unreadable}"
check 'and the bucket is not empty' 1 "$([[ "$(jlen rows)" =~ ^[0-9]+$ ]] && (( $(jlen rows) > 0 )) && echo 1 || echo 0)"
api 'due=none answers with undated rows' 200 GET '/crm/clients?due=none&limit=200'
BAD_NONE="$(python3 -c 'import json,sys
try:
    rows = json.load(sys.stdin)["rows"]
except Exception:
    print("unreadable"); raise SystemExit
print(len([r for r in rows if r.get("next_action_due")]))' < "$BODY" 2>/dev/null)"
check 'none of them carries a date' 0 "${BAD_NONE:-unreadable}"
api 'agent_id= narrows to one agent' 200 GET "/crm/clients?agent_id=$SEED_VAN_AGENT&limit=200"
BAD_AGENT="$(python3 -c 'import json,sys
try:
    rows = json.load(sys.stdin)["rows"]
except Exception:
    print("unreadable"); raise SystemExit
print(len([r for r in rows if r.get("agent_id") != sys.argv[1]]))' "$SEED_VAN_AGENT" < "$BODY" 2>/dev/null)"
check 'every row belongs to that agent' 0 "${BAD_AGENT:-unreadable}"
check 'and the seeded agent owns clients' 1 "$([[ "$(jlen rows)" =~ ^[0-9]+$ ]] && (( $(jlen rows) > 0 )) && echo 1 || echo 0)"
api 'stage= reaches the launch stages' 200 GET '/crm/clients?stage=photography&limit=200'
BAD_STAGE="$(python3 -c 'import json,sys
try:
    rows = json.load(sys.stdin)["rows"]
except Exception:
    print("unreadable"); raise SystemExit
print(len([r for r in rows if r.get("stage") != "photography"]))' < "$BODY" 2>/dev/null)"
check 'only photography clients come back' 0 "${BAD_STAGE:-unreadable}"
check 'and the seed populated that stage' 1 "$([[ "$(jlen rows)" =~ ^[0-9]+$ ]] && (( $(jlen rows) > 0 )) && echo 1 || echo 0)"
api 'status=won filters the signed list' 200 GET '/crm/clients?status=won&limit=200'
BAD_STATUS="$(python3 -c 'import json,sys
try:
    rows = json.load(sys.stdin)["rows"]
except Exception:
    print("unreadable"); raise SystemExit
print(len([r for r in rows if r.get("status") != "won"]))' < "$BODY" 2>/dev/null)"
check 'only won clients come back' 0 "${BAD_STATUS:-unreadable}"
# Searched for the client section F created, not a seeded name: the q= probe then needs
# nothing but a green run above it, and the seed's copy can change without the gate lying.
api 'q= finds a client by name' 200 GET '/crm/clients?q=Signed&limit=50'
check 'the term matches the row this run wrote' 1 "$([[ "$(jlen rows)" =~ ^[0-9]+$ ]] && (( $(jlen rows) > 0 )) && echo 1 || echo 0)"
api 'a nonsense search returns nothing' 200 GET '/crm/clients?q=zz-no-such-owner&limit=20'
check 'and an absent term scores zero rows' 0 "$(jlen rows)"

# Last, so no mid-run flush can sign the admin out before the sections that need it.
printf 'DELETE FROM auth_sessions WHERE user_id=%s; DELETE FROM admin_user_roles WHERE user_id=%s; DELETE FROM user_credentials WHERE user_id=%s; DELETE FROM users WHERE id=%s; ' "'$QA_ADMIN_ID'" "'$QA_ADMIN_ID'" "'$QA_ADMIN_ID'" "'$QA_ADMIN_ID'" >> "$DELETE_SQL"

# ---- summary ------------------------------------------------------------------
echo
if [[ "$FAILED" == 0 && "$SKIPPED" == 0 ]]; then
  echo "Owner CRM Phase 1 passed every staging probe."
  echo "UI walk next: $SITE (admin SPA, signed in as an owner admin or a seeded agent)"
  exit 0
fi
[[ "$FAILED" == 0 ]] || echo "$FAILED staging probe(s) failed."
if [[ "$SKIPPED" != 0 ]]; then
  # Skips are never a pass. A run that could not establish a session proved less than
  # it looks like, and the exit code has to say so.
  echo "$SKIPPED staging probe(s) skipped ($SKIP_WAS) — the run is incomplete, not green."
  [[ "$FAILED" == 0 ]] && exit 1
fi
exit "$FAILED"
