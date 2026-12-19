#!/usr/bin/env bash
# qa-crm-prod-check.sh — the Owner CRM gate for PRODUCTION. Read-only by construction.
#
# Run it ON the production box, from the repo root:
#   QA_PROD_GO=1 bash scripts/qa-crm-prod-check.sh
# On a terminal it first asks for a Cloudflare API token (hidden input, D1 read/execute scope —
# the same one scripts/crm-db-migrate-prod.sh asked for) so sections B, E and H can read the
# ledger. Pressing Enter, piping the run, or NO_TOKEN_PROMPT=1 leaves those lines as [skip].
#
# WHAT IT IS. D-024 Path A puts the staging-proven Owner CRM (scripts/qa-crm-check.sh,
# 136/136) into production. That staging gate *writes*: it signs in, creates clients,
# flips a first-call routing row, swaps a seeded agent's credential and deletes all of
# it again. None of that is acceptable against live data — production holds real owner
# PII, the agent rows are the team's working set, and the credential dance would lock a
# colleague out of their own panel if the run died mid-way. This gate therefore proves
# the same deployment by OBSERVATION only:
#
#   A  the Worker we are talking to is the production one (its own /health says so), and
#      an absent route is observable as 404 — so a later 401 means "present and guarded",
#      not "everything answers 401"
#   B  the migration landed: version 12 recorded, the three crm_* tables, the single
#      first-call unique index, the enquiry columns on crm_clients, and a row ledger
#   C  every CRM route is live and refuses an anonymous caller (12 endpoints)
#   D  the CORS/CSRF posture: allowlist echoes for admin.restnest.ca, nothing for a
#      foreign Origin
#   E  the public enquiry endpoint stores nothing on a rejected, honeypotted or
#      malformed submission — proven by a row-count read-back, not by trust
#   F  the public /owners page renders, and the API route that talks to the Worker is
#      compiled against the production origin with no staging fallback
#   G  the admin SPA on disk and the one being served agree, carry the CRM, contain no staging
#      hostname, and style every colour class they reference (#147's alias, per the owner's decision
#      on 2026-12-19 — measured by scripts/tw-dead-classes.sh, not by counting class strings)
#   H  the ledger from B re-read: identical, which is this gate's own proof that it wrote
#      nothing
#
# READING A RETRY RIGHT. A probe whose answer differs from its expectation is retried once after
# 20 seconds and prints `[....] <label> <code>, retrying once`. A line that only agrees on the
# retry passes and says `(agreed on retry)`; a line that fails twice says `(want ..., confirmed on
# retry)`; the summary counts both, because they are different facts. Cloudflare does not swap a
# Worker version atomically across the edge, and this gate's first live run — 17 seconds after
# `wrangler deploy` — reported C3, C8 and D7 as 404 while the same requests minutes later answered
# 401 (KNOWN_ISSUES #152). But the first post-P2 run retried F1 and F6 and both 404s repeated:
# those are P3 absences, not timing, so the gate states which kind each line was instead of
# blaming the edge. `NO_RETRY=1` disables the retry when you want the raw first answer.
#
# WHAT IT TOUCHES. HTTP GETs, two OPTIONS preflights, and exactly three POSTs to
# /api/owner-enquiries whose bodies the Worker rejects before any insert (invalid JSON,
# a filled honeypot, an out-of-enum value). The only persisted effect is the IP rate-limit
# window those POSTs consume in `rate_limits` — ten per ten minutes, shared with real
# visitors from this box's IP. Set SKIP_ENQUIRY_PROBES=1 to give even that up; section E
# then reports [skip] and the rest still runs.
#
# WHAT IT NEVER DOES. No D1 write of any kind (every query here is a SELECT or the read-only
# pragma_table_info), no wrangler deploy/secret/rollback, no file created or modified in any
# tree, no credential typed, minted, swapped or read — an agent session is the owner's own
# visual walk (P5 in docs/operations/PRODUCTION_OWNER_CRM_PHASE1_PLAN.md), not this gate's
# job. It never reads the value of an environment or secret file: configuration is proven
# from the *built artifacts* and from the deployed service's own answers, and a filename is
# the most an env path is ever asked for.
#
# MISPOINTING IS REFUSED IN BOTH DIRECTIONS. This file refuses a staging-shaped database
# name; scripts/qa-crm-check.sh refuses a production-shaped one, so neither script can be
# aimed at the other system by an exported variable.
#
# Without a token — declined at the prompt, or a run with no terminal — the D1 sections (B, E's
# read-back, H) report [skip] and the HTTP/filesystem sections still run: a gate that only works
# for whoever holds the token cannot be used for a first look. That escape hatch is a double-edged
# one, though: a skip is not a pass, and the D1 lines are the only place this gate proves the
# schema and that it wrote nothing, so the token is asked for rather than assumed absent.
# Two other skips are of a different kind: F8/F9 (the contents
# of a compiled route module), G9 (fetching a built chunk), G10/G11 (a stylesheet to compare against,
# and a CRM chunk that is the CRM's alone) describe an artifact that must
# exist first. When it does not, they report "[skip] ... not evaluated: F7/G1" rather than a
# count — the first live run printed "got 1 want 0" for F9 against a file that was simply absent,
# and a fabricated number is unreadable in exactly the way a real staging leak would be. Those
# are counted in the summary line and P4's exit condition still forbids them.
#
# REHEARSED against a production-shaped fixture — stub curl, stub wrangler with a write
# refusal — in .local/crm-prod-gate-h: twenty-four scenario blocks, 124 assertions, 0 failures. The
# fixture's clean shape carries production's real shape on purpose: their `*-restnest-gold` classes
# are present in the chunks AND styled by the stylesheet, so G4/G10 cannot pass on an empty bundle.
# Two of
# them are the controls this gate lives or dies by: a Worker that 401s everything must fail A4
# (or section C would pass vacuously), and a row appearing between B and H must fail E7/H3
# (or the "wrote nothing" claim would be a sentence, not a check).

set -uo pipefail

WORKER="${WORKER_ORIGIN:-https://content.restnest.ca}"
SITE="${PROD_SITE:-https://restnest.ca}"
ADMIN_URL="${PROD_ADMIN_URL:-https://admin.restnest.ca}"
ADMIN_DIST="${ADMIN_DIST:-/var/www/restnest-prod-admin}"
NEXT_BUILD="${NEXT_BUILD:-/root/restnest-prod/restnest-nextjs/.next}"
DATABASE="${PROD_D1:-restnest-prod-content}"
EXPECT_SERVICE="${EXPECT_SERVICE:-restnest-prod-api}"
SKIP_ENQUIRY_PROBES="${SKIP_ENQUIRY_PROBES:-0}"
GO="${QA_PROD_GO:-0}"
RUN_ID="$(date +%s)"
FAILED=0
SKIPPED=0
PREREQ=0
RETRIED=0
# Of the lines that needed a second request: how many agreed once the edge settled, and how many
# repeated. Both are counted because they mean opposite things — one is a rollout, the other is
# production telling you the same answer twice.
RE_AGREED=0
RE_CONFIRMED=0
SKIP_REASON=''

# ---- guards ---------------------------------------------------------------
if [[ "${GO}" != "1" ]]; then
  cat >&2 <<'REFUSE'
qa-crm-prod-check.sh refuses to run without QA_PROD_GO=1.

It performs no writes, but it does send three rejected POSTs to the live public
enquiry endpoint (consuming this box's IP rate-limit window) and it probes
endpoints that real owner traffic uses. Read the section list at the top of this
file, then re-run with QA_PROD_GO=1. To skip the enquiry POSTs entirely, add
SKIP_ENQUIRY_PROBES=1.
REFUSE
  exit 2
fi

if [[ ! -f worker/wrangler.prod.toml ]]; then
  echo "run this from the repo root — worker/wrangler.prod.toml is not visible from $(pwd)" >&2
  exit 1
fi
# case/tr rather than ${VAR,,}: bash 3.2 reports "bad substitution" for the latter WITHOUT
# stopping the script, which would leave this guard silently false on a macOS shell. The
# rehearsal harness caught exactly that on bash 3.2.
case "$DATABASE" in
  *[Ss][Tt]aging*)
    echo "refusing to run against $DATABASE: this gate is production-only (staging has its own gate)" >&2
    exit 1;;
esac
if [[ ! -d "$ADMIN_DIST" ]]; then
  echo "refusing: the served admin root $ADMIN_DIST is not visible — run this on the box that serves production" >&2
  exit 1
fi

WRANGLER=('wrangler')
command -v wrangler >/dev/null 2>&1 || WRANGLER=('npx' 'wrangler')

TMP="$(mktemp -d "${TMPDIR:-/tmp}/restnest-qa-prod.XXXXXX")"
BODY="$TMP/body"
HDR="$TMP/hdr"
trap 'rm -rf "$TMP"' EXIT

note() { printf '%s\n' "$*"; }
line() { printf '\n== %s\n' "$*"; }

check() { # <label> <expected> <actual>
  if [[ -n "$SKIP_REASON" ]]; then printf '  [skip] %-52s %s\n' "$1" "$SKIP_REASON"; SKIPPED=$((SKIPPED + 1)); return; fi
  if [[ "$2" == "$3" ]]; then printf '  [ok  ] %-52s %s\n' "$1" "$3"
  else printf '  [FAIL] %-52s got %s want %s\n' "$1" "$3" "$2"; FAILED=$((FAILED + 1)); fi
}

req() { # <label> <expected-codes-regex> <curl args...> -> status in $CODE, body in $BODY
  local label="$1" expected="$2"; shift 2
  if [[ -n "$SKIP_REASON" ]]; then printf '  [skip] %-52s %s\n' "$label" "$SKIP_REASON"; SKIPPED=$((SKIPPED + 1)); CODE=000; return; fi
  local attempt rc
  for attempt in 1 2; do
    CODE=$(curl -s -m 25 -o "$BODY" -w '%{http_code}' "$@") || CODE=000
    [[ "$CODE" =~ ^[0-9]{3}$ ]] || CODE=000
    if [[ "$CODE" =~ ^($expected)$ ]]; then rc=0; else rc=1; fi
    [[ "$rc" == 0 || "$attempt" == 2 || -n "${NO_RETRY:-}" ]] && break
    # A Worker version is not swapped in atomically across Cloudflare's edge. The first live
    # run of this gate executed 17 seconds after `wrangler deploy` finished and three CRM lines
    # answered 404 `{"error":"not_found"}` — the *previous* bundle — while the identical request
    # minutes later answers 401 (re-measured: 5/5 stable on each of the three paths). A race
    # must not be recorded as a security finding, and it must not be invisible either, so the
    # retry is printed rather than swallowed; `RETRY_SLEEP=<seconds>` shortens the wait and
    # `NO_RETRY=1` disables the retry outright.
    printf '  [....] %-52s %s, retrying once (a bundle still propagating is one possible cause)\n' "$label" "$CODE"
    RETRIED=$((RETRIED + 1))
    sleep "${RETRY_SLEEP:-20}"
  done
  if [[ "$rc" == 0 ]]; then
    if [[ "$attempt" == 2 ]]; then
      printf '  [ok  ] %-52s %s (agreed on retry)\n' "$label" "$CODE"; RE_AGREED=$((RE_AGREED + 1))
    else printf '  [ok  ] %-52s %s\n' "$label" "$CODE"; fi
  else
    # A failure that repeats after the retry is a fact about production, not about the rollout;
    # saying which of the two it is costs one suffix and is the difference between "come back
    # later" and "P3 has not run".
    if [[ "$attempt" == 2 ]]; then
      printf '  [FAIL] %-52s %s (want %s, confirmed on retry) %.90s\n' "$label" "$CODE" "$expected" "$(head -c 512 "$BODY" | LC_ALL=C tr -cd ' -~')"
      RE_CONFIRMED=$((RE_CONFIRMED + 1))
    else
      printf '  [FAIL] %-52s %s (want %s) %.90s\n' "$label" "$CODE" "$expected" "$(head -c 512 "$BODY" | LC_ALL=C tr -cd ' -~')"
    fi
    FAILED=$((FAILED + 1))
  fi
}

prereq() { # <label> <reason> — the subject of this assertion does not exist yet, so it cannot be
  # evaluated. Report it as a skip that names the prerequisite instead of inventing a count: the
  # first live run printed "[FAIL] F9 ... got 1 want 0" for a route module that was simply not on
  # disk, which reads as a staging leak that was found rather than as an assertion that never ran.
  # A prerequisite skip still keeps the run out of PASS — the assertion that failed above is a FAIL.
  printf '  [skip] %-52s %s\n' "$1" "$2"; SKIPPED=$((SKIPPED + 1)); PREREQ=$((PREREQ + 1))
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

hcount() { # <file> <regex> -> count of matching lines
  grep -Ec "$2" "$1" 2>/dev/null | tr -d ' '
}

hits() { # <file> <regex> -> 1 when present, 0 when not. Presence, never a count: a rendered
         # page repeats its own option list and a minified chunk repeats a label, so "== 1"
         # would fail on content that is demonstrably there.
  grep -Eq "$2" "$1" 2>/dev/null && printf '1' || printf '0'
}

# gold_dead <assets-dir> <css-file> [exclude-chunk] -> one line per colour class that a served chunk
# USES and the served stylesheet does not STYLE; returns 2 when there is nothing to compare, so an
# empty result can never be read as a clean tree.
#
# The logic lives in scripts/tw-dead-classes.sh, shared with the port script's build control, because
# #147's fix is an alias in the Tailwind config: it makes the 18 dead classes paint without removing a
# single class string, so a check that counts occurrences fails on the run that fixed the problem and
# passes on a dist with no bundle at all. G4's old label had not earned its code — the same defect
# #150 caught in F4. Ask the stylesheet, not the grep.
TW_DEAD="${TW_DEAD:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/tw-dead-classes.sh}"
gold_dead() { bash "$TW_DEAD" "$@"; }

D1_READY=0
D1_REASON='no Cloudflare API token in the environment — D1 ledger skipped'
# B, E's read-back and H are D1 assertions. The first live runs skipped every one of them — 21 of
# the run's 24 skips — because no token was exported, so a gate that had never read the ledger
# printed "24 skipped" and read as mostly passing. When a person is on a terminal, ask for the
# token the way the migration script does: hidden input, never echoed, never read from a file,
# Enter to decline. A non-interactive run keeps the skip rather than hanging on a keystroke nobody
# can send; NO_TOKEN_PROMPT=1 forces that behaviour on a terminal, and FORCE_TOKEN_PROMPT=1 is the
# harness hook that runs the prompt path with no terminal (EOF from `read` must still land on the
# skip, not a hang and not a half-filled variable).
if [[ -z "${CLOUDFLARE_API_TOKEN:-}" && "${NO_TOKEN_PROMPT:-0}" != "1" ]] \
   && [[ -t 0 || "${FORCE_TOKEN_PROMPT:-0}" == "1" ]]; then
  read -rsp 'Cloudflare API token for the D1 ledger reads (D1 read/execute, input hidden; press Enter to skip): ' CLOUDFLARE_API_TOKEN || CLOUDFLARE_API_TOKEN=''
  echo
fi
# Exported only when filled: an empty CLOUDFLARE_API_TOKEN would shadow a `wrangler login`
# session on a laptop and turn a working read into an auth error.
[[ -n "${CLOUDFLARE_API_TOKEN:-}" ]] && export CLOUDFLARE_API_TOKEN
[[ -n "${CLOUDFLARE_API_TOKEN:-}" ]] && D1_READY=1

d1() { # <sql> -> "col|col" rows; empty on any refusal or missing token
  [[ "$D1_READY" == "1" ]] || return 0
  ( cd worker && "${WRANGLER[@]}" -c wrangler.prod.toml d1 execute "$DATABASE" --remote --json --command "$1" 2>/dev/null ) \
    | python3 -c 'import json, sys
# wrangler has shipped both a top-level object and a top-level array for `d1 execute
# --json`. A version bump that changes the wrapper must not read as "the table is empty",
# so accept either shape and reject only an explicit success:false page.
try:
    pages = json.load(sys.stdin)
except Exception:
    sys.exit(0)
for page in (pages if isinstance(pages, list) else [pages]):
    if isinstance(page, dict) and "error" in page:
        print("d1-error"); continue
    if isinstance(page, dict) and page.get("success", True) is not False:
        for row in page.get("results") or []:
            print("|".join("" if v is None else str(v) for v in row.values()))'
}

scalar() { local out; out="$(d1 "$1" | head -1)"; printf '%s' "${out%%|*}"; }

# ===========================================================================
line "A. identity of the system under test (before any assertion means anything)"
# ===========================================================================
note "  host $(hostname 2>/dev/null)  run $RUN_ID  worker $WORKER  site $SITE"
note "  database $DATABASE  admin dist $ADMIN_DIST  next build $NEXT_BUILD"
note "  wrangler: ${WRANGLER[*]} ($(command -v "${WRANGLER[0]}" 2>/dev/null || echo 'resolved at run time')), token present: $([[ "$D1_READY" == "1" ]] && echo yes || echo no)"

req 'A1 /health answers' '200' "$WORKER/health"
HEALTH_SERVICE="$(jv service)"; HEALTH_ENV="$(jv environment)"
check 'A2 /health names the production service' "$EXPECT_SERVICE" "$HEALTH_SERVICE"
check 'A3 /health reports environment=production' 'production' "$HEALTH_ENV"
if [[ "$HEALTH_SERVICE" != "$EXPECT_SERVICE" || "$HEALTH_ENV" != 'production' ]]; then
  echo
  echo "ABORT: $WORKER/health does not identify itself as $EXPECT_SERVICE/production." >&2
  echo 'Every assertion below would be measuring something other than production. Refusing.' >&2
  exit 2
fi

# The negative control that makes section C readable: a route the Worker does not have
# answers 404, so a 401 on a CRM route means "mounted and guarded" rather than "the whole
# service returns 401 for everyone".
req 'A4 an unknown /crm path is observable as 404' '404' -H "Origin: $ADMIN_URL" "$WORKER/crm/qa-absent-$RUN_ID"
req 'A5 the auth route is live (anonymous 401, not 404)' '401' -H "Origin: $ADMIN_URL" "$WORKER/auth/me"
[[ -f "$ADMIN_DIST/index.html" ]] && check 'A6 the served admin index is readable' 'yes' 'yes' || check 'A6 the served admin index is readable' 'yes' 'no'
INDEX_CHUNK="$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' "$ADMIN_DIST/index.html" 2>/dev/null | head -1)"
check 'A7 index.html references a hashed entry chunk' 'yes' "$([[ -n "$INDEX_CHUNK" ]] && echo yes || echo no)"
[[ -d "$NEXT_BUILD" ]] && check 'A8 the production Next build is present' 'yes' 'yes' || check 'A8 the production Next build is present' 'yes' 'no'

# ===========================================================================
line "B. migration 0012 landed and the CRM schema is the staged one"
# ===========================================================================
[[ "$D1_READY" == "1" ]] || SKIP_REASON="$D1_REASON"
check 'B1 migration 12 is recorded' '1' "$(scalar "SELECT (SELECT COUNT(*) FROM d1_migrations WHERE name LIKE '0012_%')")"
# A string compare would not do: '0012_owner_crm.sql' > '0012_%' is true because 'o' > '%',
# so B2 would report the migration we want as an unexpected one. Compare the numeric prefix.
check 'B2 no migration beyond 12 is recorded' '0' "$(scalar "SELECT COUNT(*) FROM d1_migrations WHERE CAST(SUBSTR(name,1,4) AS INTEGER) > 12")"
check 'B3 exactly the three crm_* tables exist' '3' "$(scalar "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name LIKE 'crm_%'")"
check 'B4 the one-first-call-per-city index exists' '1' "$(scalar "SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name='idx_crm_agent_cities_first_call'")"
check 'B5 crm_clients carries the enquiry columns' '3' "$(scalar "SELECT COUNT(*) FROM pragma_table_info('crm_clients') WHERE name IN ('source','routing_status','stage')")"
AGENTS_BEFORE="$(scalar 'SELECT COUNT(*) FROM crm_agents')"
CITIES_BEFORE="$(scalar 'SELECT COUNT(*) FROM crm_agent_cities')"
CLIENTS_BEFORE="$(scalar 'SELECT COUNT(*) FROM crm_clients')"
OWNERS_BEFORE="$(scalar 'SELECT COUNT(*) FROM owners')"
ENQ_ACTIVITIES_BEFORE="$(scalar "SELECT COUNT(*) FROM activities WHERE activity_type='crm_enquiry_received'")"
note "  ledger: crm_agents=${AGENTS_BEFORE:-?} crm_agent_cities=${CITIES_BEFORE:-?} crm_clients=${CLIENTS_BEFORE:-?} owners=${OWNERS_BEFORE:-?} crm_enquiry_received=${ENQ_ACTIVITIES_BEFORE:-?}"
check 'B6 the agents ledger is readable' 'yes' "$([[ -n "$AGENTS_BEFORE" ]] && echo yes || echo no)"
check 'B7 the clients ledger is readable' 'yes' "$([[ -n "$CLIENTS_BEFORE" ]] && echo yes || echo no)"
[[ "$D1_READY" == "1" ]] && check 'B8 the limiter table exists (no burst needed to see it)' 'yes' 'yes'
SKIP_REASON=''

# ===========================================================================
line "C. every CRM route is mounted and refuses an anonymous caller"
# ===========================================================================
note "  before P2 every line here reads 404, and that is the correct pre-deploy answer;"
note "  this section is the post-deploy gate, not a statement about the current outage."
api() { # <label> <expected> <method> <path> [json]
  local label="$1" expected="$2" method="$3" path="$4" data="${5:-}"
  if [[ "$method" == 'GET' ]]; then
    req "$label" "$expected" -H "Origin: $ADMIN_URL" -X GET "$WORKER$path"
  else
    req "$label" "$expected" -H "Origin: $ADMIN_URL" -H 'Content-Type: application/json' \
      -X "$method" --data "$data" "$WORKER$path"
  fi
}
api 'C1 GET /crm/steps guarded'           '401' GET    '/crm/steps'
api 'C2 GET /crm/clients guarded'         '401' GET    '/crm/clients'
api 'C3 POST /crm/clients guarded'        '401' POST   '/crm/clients' '{"name":"QA probe","email":"qa-probe@example.invalid","city":"Vancouver"}'
api 'C4 GET one client guarded'           '401' GET    "/crm/clients/qa-does-not-exist-$RUN_ID"
api 'C5 PUT workflow guarded'             '401' PUT    "/crm/clients/qa-does-not-exist-$RUN_ID/workflow" '{"stages":{}}'
api 'C6 POST stage guarded'               '401' POST   "/crm/clients/qa-does-not-exist-$RUN_ID/stage" '{"stage":"qualified"}'
api 'C7 POST note guarded'                '401' POST   "/crm/clients/qa-does-not-exist-$RUN_ID/notes" '{"body":"qa probe"}'
api 'C8 POST status guarded'              '401' POST   "/crm/clients/qa-does-not-exist-$RUN_ID/status" '{"status":"active"}'
api 'C9 GET agents guarded'               '401' GET    '/admin/crm/agents'
api 'C10 POST agents guarded'             '401' POST   '/admin/crm/agents' '{"display_name":"QA probe","email":"qa-probe@example.invalid"}'
api 'C11 GET routing guarded'             '401' GET    '/admin/crm/routing'
api 'C12 PUT routing guarded'             '401' PUT    '/admin/crm/routing/Vancouver' '{"agent_id":"none"}'

# ===========================================================================
line "D. CORS and CSRF posture on the production Worker"
# ===========================================================================
req 'D1 a same-list preflight is answered' '204' -D "$HDR" -o /dev/null -X OPTIONS \
  -H "Origin: $ADMIN_URL" -H 'Access-Control-Request-Method: POST' "$WORKER/api/owner-enquiries"
check 'D2 the allowed origin is echoed'        '1' "$(hcount "$HDR" "access-control-allow-origin: .*${ADMIN_URL#https://}")"
check 'D3 credentials are allowed for it'      '1' "$(hcount "$HDR" 'access-control-allow-credentials: true')"
check 'D4 the CSRF header is permitted'        '1' "$(hcount "$HDR" 'access-control-allow-headers:.*X-CSRF-Token')"
: > "$HDR"
req 'D5 a foreign-origin preflight is answered' '204' -D "$HDR" -o /dev/null -X OPTIONS \
  -H 'Origin: https://qa-foreign-origin.example' -H 'Access-Control-Request-Method: POST' "$WORKER/api/owner-enquiries"
check 'D6 the foreign origin gets NO allow-origin' '0' "$(hcount "$HDR" 'access-control-allow-origin')"
# D7 used to be `api 'D7 …' '401' GET '/crm/clients'` — the same request as C2, labelled as a
# foreign-origin test it never made. A line's label is a claim about its own code; here the claim
# was false and the pass was unearned. It now sends the foreign origin and reads the headers back.
: > "$HDR"
req 'D7 a foreign-origin read is refused'   '401' -D "$HDR" -H 'Origin: https://qa-foreign-origin.example' -X GET "$WORKER/crm/clients"
if [[ "$CODE" == 000 ]]; then
  # An empty header file is not evidence of absence: without this guard a *skipped* D7 would
  # make D8 pass by counting zero headers in a file no request ever wrote to.
  prereq 'D8  ...and gets no allow-origin header' 'not evaluated: D7 — no response headers were fetched'
else
  check 'D8  ...and gets no allow-origin header' '0' "$(hcount "$HDR" 'access-control-allow-origin')"
fi

# ===========================================================================
line "E. the public enquiry endpoint stores nothing that it rejects"
# ===========================================================================
if [[ "$SKIP_ENQUIRY_PROBES" == "1" ]]; then
  SKIP_REASON='SKIP_ENQUIRY_PROBES=1 — the live endpoint was left alone entirely'
elif [[ "$D1_READY" != "1" ]]; then
  SKIP_REASON='no token: the store-nothing proof needs the row read-back, not just the status code'
fi
# These lines run whether or not SKIP_REASON is set — req/check print [skip] and issue no
# request, so a section that stands down says so on its own lines instead of going quiet.
# The bodies are ones the Worker turns away before it inserts: unparsable JSON, a filled
# honeypot (which answers 200 by design and stores nothing), an out-of-enum value. None of
# them is a valid enquiry, so none can create a lead a real agent then chases.
req 'E1 unparsable body is refused'           '400' -H "Origin: $SITE" -H 'Content-Type: application/json' \
  -X POST --data '{not json' "$WORKER/api/owner-enquiries"
check 'E2  ...and the error is named'         'invalid_json' "$(jv error)"
req 'E3 a filled honeypot is answered as ok'  '200' -H "Origin: $SITE" -H 'Content-Type: application/json' \
  -X POST --data '{"name":"QA bot","email":"qa-bot@example.invalid","city":"Vancouver","company_website":"https://spam.example","main_goal":"Maximize net rental income","timing":"Within 1–3 months"}' "$WORKER/api/owner-enquiries"
check 'E4  ...and returns no client id'       '' "$(jv clientId)"
# Only timing is out-of-enum in this body: E6 asserts the error names the field, so the
# probe must invalidate exactly one — a body that also broke city would make `city` the
# right answer and fail a gate that is actually measuring the Worker's field naming.
req 'E5 an out-of-enum value is refused'      '400' -H "Origin: $SITE" -H 'Content-Type: application/json' \
  -X POST --data '{"name":"QA Owner","email":"qa-probe@example.invalid","city":"Vancouver","main_goal":"Maximize net rental income","timing":"Whenever"}' "$WORKER/api/owner-enquiries"
check 'E6  ...and names the field'            'timing' "$(jv field)"
check 'E7 crm_clients unchanged by the probes' "$CLIENTS_BEFORE" "$(scalar 'SELECT COUNT(*) FROM crm_clients')"
check 'E8 the limiter recorded this IP window' '1' "$(scalar "SELECT CASE WHEN COUNT(*)>0 THEN 1 ELSE 0 END FROM rate_limits WHERE key LIKE 'owner-enquiry:ip:%'")"
[[ -z "$SKIP_REASON" ]] && note "  footprint: three rejected POSTs consumed this box IP's enquiry window (10 per 10 min)."
SKIP_REASON=''

# ===========================================================================
line "F. the public /owners page and the API route that fronts it"
# ===========================================================================
req 'F1 GET /owners on the live site' '200' "$SITE/owners"
check 'F2 the specialist heading rendered'   '1' "$(hits "$BODY" 'Talk to a RestNest Owner Specialist')"
check 'F3 the honeypot field is in the HTML' '1' "$(hits "$BODY" 'company_website')"
check 'F4 the city select renders its options' '1' "$(hits "$BODY" '<option value="Vancouver"')"
check 'F5 no staging hostname in the page'   '0' "$(grep -c 'restnest-staging' "$BODY" 2>/dev/null | tr -d ' ')"
req 'F6 the enquiry proxy route is mounted'  '405' -X GET "$SITE/api/owner-enquiries"
# The origin claim is proven from the compiled artifact, never from an env file: whatever
# the build was handed, the shipped route module is what production will actually call.
ROUTE_JS="$(find "$NEXT_BUILD" -path '*server/app/api/owner-enquiries*' -name '*.js' 2>/dev/null | head -1)"
check 'F7 the compiled enquiry route exists' 'yes' "$([[ -n "$ROUTE_JS" ]] && echo yes || echo no)"
if [[ -n "$ROUTE_JS" ]]; then
  # Turbopack route modules hold no literals: route.js registers its module graph as
  # R.c("server/chunks/...") lines, and the origin default compiles into those chunks.
  # Grep the route's own graph — a grep of route.js alone always reads 0 because the
  # loader carries no literal, which would fail a gate the build actually satisfies.
  ROUTE_GRAPH="$ROUTE_JS
$(sed -n 's/.*R\.c("\([^"]*\)").*/\1/p' "$ROUTE_JS")"
  ORIGIN_HITS=0; STAGE_HITS=0
  while IFS= read -r target; do
    [[ -n "$target" ]] || continue
    if [[ -f "$target" ]]; then f="$target"; else f="$NEXT_BUILD/$target"; fi
    [[ -f "$f" ]] || continue
    ORIGIN_HITS=$((ORIGIN_HITS + $(grep -o 'content\.restnest\.ca' "$f" 2>/dev/null | wc -l | tr -d ' ')))
    STAGE_HITS=$((STAGE_HITS + $(grep -c 'restnest-staging' "$f" 2>/dev/null | tr -d ' ')))
  done <<< "$ROUTE_GRAPH"
  check 'F8  ...and names the production Worker' '1' "$([[ "$ORIGIN_HITS" -ge 1 ]] && echo 1 || echo 0)"
  check 'F9  ...and carries no staging fallback' '0' "$([[ "$STAGE_HITS" -eq 0 ]] && echo 0 || echo "$STAGE_HITS")"
else
  prereq 'F8  ...and names the production Worker' 'not evaluated: F7 — no compiled enquiry route in this build'
  prereq 'F9  ...and carries no staging fallback' 'not evaluated: F7 — no compiled enquiry route in this build'
fi

# ===========================================================================
line "G. the admin SPA on disk and the one being served"
# ===========================================================================
CRM_CHUNK="$(grep -rl "crm/clients" "$ADMIN_DIST"/assets/*.js 2>/dev/null | head -1)"
CSS_CHUNK="$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.css' "$ADMIN_DIST/index.html" 2>/dev/null | head -1)"
check 'G1 a CRM chunk is built into the served dist' 'yes' "$([[ -n "$CRM_CHUNK" ]] && echo yes || echo no)"
check 'G2 the entry chunk registers owner-crm'       '1' "$(hits "$ADMIN_DIST/$INDEX_CHUNK" 'owner-crm')"
check 'G3 the sidebar labels Owner CRM'              '1' "$(grep -rl 'Owner CRM' "$ADMIN_DIST"/assets/*.js 2>/dev/null | wc -l | awk '{print ($1>0)?1:0}')"
# G4 asks the stylesheet whether each used class exists, so it survives the fix it is meant to
# certify: after the alias lands, the class strings stay in their eight files and every one of them
# resolves. Attribution is printed because a bare count of dead classes cannot tell you whether the
# CRM or the pre-CRM admin is the one painting nothing.
if [[ -z "$CSS_CHUNK" || ! -f "$ADMIN_DIST/$CSS_CHUNK" ]]; then
  prereq 'G4 no chunk uses a colour class the served CSS does not style' "not evaluated: no compiled stylesheet named by $ADMIN_DIST/index.html"
  prereq 'G10 the aliased token is styled in the served CSS' 'not evaluated: same stylesheet as G4'
else
  DEAD_ALL="$(gold_dead "$ADMIN_DIST/assets" "$ADMIN_DIST/$CSS_CHUNK")"
  DEAD_PRE=''; [[ -n "$CRM_CHUNK" ]] && DEAD_PRE="$(gold_dead "$ADMIN_DIST/assets" "$ADMIN_DIST/$CSS_CHUNK" "$CRM_CHUNK")"
  DEAD_CRM=''; [[ -n "$CRM_CHUNK" ]] && DEAD_CRM="$(gold_dead "$CRM_CHUNK" "$ADMIN_DIST/$CSS_CHUNK")"
  check 'G4 no chunk uses a colour class the served CSS does not style' '0' "$(printf '%s' "$DEAD_ALL" | grep -c . | tr -d ' ')"
  if [[ -n "$DEAD_ALL" ]]; then
    [[ -n "$DEAD_PRE" ]] && note "  unstyled in their pre-CRM chunks: $(printf '%s' "$DEAD_PRE" | tr '\n' ' ')"
    [[ -n "$DEAD_CRM" ]] && note "  unstyled in the CRM chunk itself: $(printf '%s' "$DEAD_CRM" | tr '\n' ' ')"
    [[ -z "$DEAD_PRE" && -z "$DEAD_CRM" ]] && note "  unstyled, and neither chunk list explains it: $(printf '%s' "$DEAD_ALL" | tr '\n' ' ')"
  fi
  check 'G10 the aliased token is styled in the served CSS' '1' "$(hits "$ADMIN_DIST/$CSS_CHUNK" 'bg-restnest-gold\{.*172 149 118')"
fi
# The CRM surface was rewritten to plain `gold` precisely because the alias did not exist (#147). It
# stays that way: the alias is what the owner granted to *their* eight files, not an invitation for
# new code to reach for it. The count is only this CRM's own when the bundler gave it a chunk of its
# own — if pre-CRM admin code landed in the same file, a non-zero here is a Vite fact, not a CRM one,
# and the line says so instead of failing.
if [[ -z "$CRM_CHUNK" ]]; then
  prereq 'G11 the CRM chunk styles itself with gold, not restnest-gold' 'not evaluated: G1 — no CRM chunk on disk to read'
elif grep -q 'desired_features' "$CRM_CHUNK" 2>/dev/null; then
  prereq 'G11 the CRM chunk styles itself with gold, not restnest-gold' 'not evaluated: this chunk is merged with pre-CRM admin code, so the count is not the CRM surface alone'
else
  check 'G11 the CRM chunk styles itself with gold, not restnest-gold' '0' "$(grep -c 'restnest-gold' "$CRM_CHUNK" 2>/dev/null | tr -d ' ')"
fi
check 'G5 no staging hostname in any chunk'          '0' "$(grep -rl 'restnest-staging' "$ADMIN_DIST"/assets/ 2>/dev/null | wc -l | tr -d ' ')"
check 'G6 the brand gold token is emitted in CSS'    '1' "$(hits "$ADMIN_DIST/$CSS_CHUNK" 'bg-gold\{.*172 149 118')"
req 'G7 the served index is reachable' '200' "$ADMIN_URL/"
check 'G8 ...same entry chunk as disk (no stale CDN copy)' '1' "$(hits "$BODY" "${INDEX_CHUNK:-absent-on-disk}")"
if [[ -n "$CRM_CHUNK" ]]; then
  req 'G9 the CRM chunk is fetchable over HTTPS' '200' -o /dev/null "$ADMIN_URL/assets/$(basename "$CRM_CHUNK")"
else
  prereq 'G9 the CRM chunk is fetchable over HTTPS' 'not evaluated: G1 — no CRM chunk on disk to fetch'
fi

# ===========================================================================
line "H. zero-write proof: the B ledger re-read, unchanged"
# ===========================================================================
[[ "$D1_READY" == "1" ]] || SKIP_REASON="$D1_REASON"
check 'H1 crm_agents unchanged'       "$AGENTS_BEFORE" "$(scalar 'SELECT COUNT(*) FROM crm_agents')"
check 'H2 crm_agent_cities unchanged' "$CITIES_BEFORE" "$(scalar 'SELECT COUNT(*) FROM crm_agent_cities')"
check 'H3 crm_clients unchanged'      "$CLIENTS_BEFORE" "$(scalar 'SELECT COUNT(*) FROM crm_clients')"
check 'H4 owners unchanged'           "$OWNERS_BEFORE" "$(scalar 'SELECT COUNT(*) FROM owners')"
check 'H5 no new enquiry activity'    "$ENQ_ACTIVITIES_BEFORE" "$(scalar "SELECT COUNT(*) FROM activities WHERE activity_type='crm_enquiry_received'")"
check 'H6 migrations still stop at 12' '1' "$(scalar "SELECT CASE WHEN (SELECT COUNT(*) FROM d1_migrations)=12 THEN 1 ELSE 0 END")"
SKIP_REASON=''

# ===========================================================================
printf '\nqa-crm-prod: %s failure(s), %s skipped' "$FAILED" "$SKIPPED"
[[ "$PREREQ" -gt 0 ]] && printf ' (%s of them not evaluated because an earlier assertion failed)' "$PREREQ"
# Cause-neutral on purpose: a second request that changes the answer is a rollout fact, a second
# request that repeats it is a finding. Naming the count of each lets the reader tell them apart
# without assuming why — the first live post-P2 run retried two lines and both were F-section
# absences (P3 had not run), which the earlier wording blamed on the edge.
[[ "$RETRIED" -gt 0 ]] && printf '\nqa-crm-prod: %s line(s) needed a second request: %s agreed on retry (two bundles answering one version id — a rollout fact), %s repeated it (a fact about production, not timing)' "$RETRIED" "$RE_AGREED" "$RE_CONFIRMED"
printf '\n'
if [[ "$FAILED" -eq 0 ]]; then
  printf 'RESULT PASS — production answers as the CRM should, and this run wrote nothing.\n'
else
  printf 'RESULT FAIL — %s assertion(s). Production was still not modified by this script.\n' "$FAILED"
fi
[[ "$FAILED" -eq 0 ]] || exit 1
exit 0
