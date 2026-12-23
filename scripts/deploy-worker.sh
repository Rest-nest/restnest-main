#!/usr/bin/env bash
# Deploy the staging Worker and prove the RN-S1/RN-S13 behaviour and the
# content-automation boundary on the live bundle. Run from anywhere; it needs
# only a Cloudflare API token with permission to publish restnest-staging-api
# (no production resource is touched).
#
# Usage: bash scripts/deploy-worker.sh
#   The token is prompted for, never read from a file and never echoed.
#   Apply the content tables first: bash scripts/content-db-migrate.sh
#
# Verification only (no deploy), e.g. against a local `wrangler dev --local`:
#   SKIP_DEPLOY=1 STAGING_BASE=http://127.0.0.1:8787 \
#   SAME_ORIGIN=https://staging.restnest.ca bash scripts/deploy-worker.sh
#
# Rehearsing the RN-S5 media probes off the live bucket, where the sim D1 has no
# published rows to discover keys from:
#   MEDIA_PROBE_PATHS="$(printf '/media/%s\n' key1 key2)" MEDIA_MIN_INLINE=1 …
#
# The cookieless-media-origin probes at the end read MEDIA_HOST from worker/wrangler.toml:
# they skip while it is empty (no domain bound yet) and gate the deploy once it is set.
set -euo pipefail

WORKER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../worker" && pwd)"
# MEDIA_HOSTNAME/MEDIA_BASE_URL for the media-origin gate below, read from
# worker/wrangler.toml rather than pinned here (scripts/media-config.sh).
. "$(dirname "${BASH_SOURCE[0]}")/media-config.sh"
BASE="${STAGING_BASE:-https://staging.restnest.ca}"
# Origin the deployed SPA actually sends, and which ALLOWED_ORIGINS lists
# (worker/wrangler.toml). Overridable so the same probes run against a local sim.
SAME_ORIGIN="${SAME_ORIGIN:-https://staging.restnest.ca}"
# Origin whose /health is the Worker's own JSON. It was $BASE's problem, not
# $BASE's address: nginx had no `location = /health`, so that path fell through to
# `location /` and answered the SPA's index.html with a 200 -- a "health 200" probe
# on $BASE proved the host was up and nothing about which bundle was deployed. On
# 2026-12-11 `scripts/add-health-location.sh` gave both staging blocks an exact
# `location = /health` proxying the Worker, so $BASE/health now answers the same
# JSON. This gate still probes WORKER_ORIGIN, deliberately: it is the origin that
# runs the bundle, so a broken nginx proxy cannot mask a Worker problem and a
# Worker problem cannot mask a broken proxy -- conflating the two would turn one
# signal into two that agree by construction. A local sim serves both, so it falls
# back to $BASE there.
if [[ -n "${WORKER_ORIGIN:-}" ]]; then
  :
elif [[ "$BASE" == "https://staging.restnest.ca" ]]; then
  WORKER_ORIGIN="https://restnest-staging-api.restnest.workers.dev"
else
  WORKER_ORIGIN="$BASE"
fi
FOREIGN_ORIGIN="https://attacker.example"   # never allowlisted; CSRF probe source
BOGUS_COOKIE="restnest_session=$(printf '0%.0s' {1..64})"
FAILED=0
# Where probe() puts a response body. A file rather than a variable because bash
# drops NUL bytes from command substitution and says so on stderr ("warning: command
# substitution: ignored null byte in input") -- which the RN-S5 media probe triggered on
# every JPEG, noise in a script whose whole job is a readable gate. mktemp so two runs on
# one box cannot read each other's leftovers, and the trap keeps /tmp clean on any exit.
PROBE_BODY="$(mktemp "${TMPDIR:-/tmp}/restnest-probe-body.XXXXXX")"
trap 'rm -f "$PROBE_BODY"' EXIT

if [[ -z "${SKIP_DEPLOY:-}" ]]; then
  if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
    read -rsp 'Cloudflare API token (wrangler publish scope, input hidden): ' CLOUDFLARE_API_TOKEN
    echo
  fi
  export CLOUDFLARE_API_TOKEN
  echo "==> deploy $WORKER_DIR"
  cd "$WORKER_DIR"
  npx wrangler deploy
else
  echo "==> SKIP_DEPLOY set: verifying only"
fi

# wrangler returns as soon as the upload is accepted; Cloudflare then activates
# the new version across its edges, so probes fired in the same second can still
# reach the previous bundle. Observed on 2026-12-04 right after a real deploy:
# the CSRF probes passed (new) while a cookie write with no Origin returned 401
# and POST /admin/content/jobs/claim returned 404 -- both are exactly the old
# bundle's behaviour, and both passed a minute later with no code change. Two
# probes failing like that is propagation, not a regression, so wait for a
# marker only the new bundle answers and retry a mismatch once before calling it.
#
# Treat this as a FLOOR, not as proof of activation. One marker request clearing
# means one edge flipped; `8480ac74` printed "new bundle answering after 0s" and a
# retired origin still echoed 60 seconds later. So every header section below
# (preflight_h here, media_head below) waits on its own discriminator rather than
# trusting this one.
wait_for_bundle() {
  local waited=0 code
  while :; do
    code=$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$BASE/admin/analytics/overview" 2>/dev/null || echo 000)
    [[ "$code" == "401" ]] && { printf '  new bundle answering after %ss\n' "$waited"; return; }
    if (( waited >= 120 )); then
      printf '  [warn] marker still %s after %ss, probing anyway\n' "$code" "$waited"
      return
    fi
    sleep 5; waited=$((waited + 5))
  done
}

probe() { # <label> <expected-code(s, |-separated)> <curl args...>
  local label="$1" expected="$2"; shift 2
  local attempt code body mark
  for attempt in 1 2; do
    # Body to $PROBE_BODY, status to stdout. The old form piped both through one
    # variable (`-w '\n%{http_code}'`, then split on the last newline), which made the
    # status depend on the body's own newlines and handed every binary response to bash's
    # NUL-stripping. curl prints 000 and exits non-zero on a connect failure, so the
    # fallback is only for the case where it prints nothing at all.
    code=$(curl -s -m 20 -o "$PROBE_BODY" -w '%{http_code}' "$@" 2>/dev/null) || code=000
    [[ "$code" =~ ^[0-9]{3}$ ]] || code=000
    # First 512 bytes kept as printable ASCII only: a preview of what the endpoint said,
    # not a dump of what it transferred. Dropping the other bytes rather than just the NULs
    # is what keeps the log plain text -- the RN-S5 probe fetches a JPEG, and its remaining
    # high bytes made every grep on the deploy output answer "binary file matches".
    body=$(head -c 512 "$PROBE_BODY" 2>/dev/null | LC_ALL=C tr -cd ' -~' || true)
    [[ "$code" =~ ^($expected)$ ]] && break
    # Only the retry is quiet; a second failure prints below as it always did.
    [[ "$attempt" == 1 ]] && { printf '  [....] %-40s %s, retrying\n' "$label" "$code"; sleep 15; }
  done
  mark="FAIL"
  [[ "$code" =~ ^($expected)$ ]] && mark="ok  "
  printf '  [%s] %-40s %s (want %s) %.80s\n' "$mark" "$label" "$code" "$expected" "$body"
  [[ "$mark" == "ok  " ]] || FAILED=$((FAILED + 1))
}

# Status codes alone are not proof of *which* program answered: an SPA index and a
# Worker JSON response are both 200. Anything that has to come from the Worker is
# asserted on its body, from an origin that cannot fall through to a static root.
probe_body() { # <label> <substring> <url>
  local label="$1" want="$2" url="$3" attempt body mark
  for attempt in 1 2; do
    body=$(curl -s -m 20 "$url" || true)
    [[ "$body" == *"$want"* ]] && break
    [[ "$attempt" == 1 ]] && { printf '  [....] %-40s no %s yet, retrying\n' "$label" "$want"; sleep 15; }
  done
  mark="FAIL"
  [[ "$body" == *"$want"* ]] && mark="ok  "
  printf '  [%s] %-40s body %s %.60s\n' "$mark" "$label" "contains '$want'" "${body//$'\n'/ }"
  [[ "$mark" == "ok  " ]] || FAILED=$((FAILED + 1))
}

# Reads one header out of a captured response-header block. Defined here rather than
# next to its first caller because both the RN-S6 preflight assertions and the RN-S5
# media assertions below use it.
# `|| true` is load-bearing, not decoration: this script runs under `set -euo
# pipefail`, and a pipeline whose downstream `head` exits early leaves the upstream
# writer with SIGPIPE — the first RN-S5 rehearsal on live staging died with rc=141 on
# exactly that, between the RN-S2 and RN-S5 sections.
header_of() { printf '%s' "$1" | tr -d '\r' | sed -n "s/^$2: *//Ip" | head -1 || true; }

[[ -z "${SKIP_DEPLOY:-}" ]] && { echo "==> wait for edge activation"; wait_for_bundle; }

echo "==> verify at $BASE"
# 200 on the SPA origin is nginx + the published bundle, nothing more; the Worker is
# asserted on its own origin below, and every admin route below has to answer as the
# Worker (401/403/503), which a static index cannot fake.
probe 'origin serves the SPA'           200 "$BASE/"
probe_body 'worker health names the service'  restnest-staging-api "$WORKER_ORIGIN/health"
probe_body 'worker health names staging'     '"environment":"staging"' "$WORKER_ORIGIN/health"
probe 'admin read without session'      401 "$BASE/admin/counts"
# 401 rather than 404 is the marker that the analytics roll-up shipped: the
# handler exists and the admin gate runs before any D1 query.
probe 'analytics overview without session' 401 "$BASE/admin/analytics/overview"
probe 'preflight returns 204'           204 \
  -X OPTIONS -H "Origin: $SAME_ORIGIN" -H 'Access-Control-Request-Method: POST' "$BASE/auth/login"

# RN-S1: the gate runs before routing and before the session lookup, so a
# foreign-origin write that carries a cookie is refused outright (403) instead
# of reaching the auth check.
probe 'cross-origin admin write'        403 \
  -X POST -H "Origin: $FOREIGN_ORIGIN" -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{}' "$BASE/admin/users"
probe 'cross-origin row write'          403 \
  -X POST -H "Origin: $FOREIGN_ORIGIN" -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{}' "$BASE/admin/rows/guests"
probe 'cookie write with no Origin'     403 \
  -X POST -H 'Sec-Fetch-Site: cross-site' -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{}' "$BASE/admin/rows/guests"

# Negative control that matters most: an allowlisted same-origin write must fall
# through the gate into the session check (401, not 403), or the admin panel can
# no longer save anything.
probe 'same-origin write reaches auth'  401 \
  -X POST -H "Origin: $SAME_ORIGIN" -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{}' "$BASE/admin/rows/guests"
# Cookie-less writes are not CSRF targets, so login must stay reachable (401 bad
# credentials or 429 throttled — never 403 from the gate).
probe 'login without cookie stays open' '401|429' \
  -X POST -H "Origin: $FOREIGN_ORIGIN" -H 'Content-Type: application/json' \
  -d '{"email":"nobody@example.invalid","password":"wrong"}' "$BASE/auth/login"

# RN-S13: a failed login must not mint a cookie, whatever scheme headers the
# caller forges.
echo "==> Set-Cookie on a failed login (expect none)"
if curl -s -m 20 -D - -o /dev/null -X POST -H "Origin: $SAME_ORIGIN" \
     -H 'X-Origin-Scheme: http' -H 'X-Forwarded-Proto: http' \
     -H 'Content-Type: application/json' \
     -d '{"email":"nobody@example.invalid","password":"wrong"}' \
     "$BASE/auth/login" | grep -qi '^set-cookie:'; then
  echo '  [FAIL] unexpected Set-Cookie on a failed login'; FAILED=$((FAILED + 1))
else
  echo '  [ok  ] no Set-Cookie'
fi

# --- origin allowlist (RN-S6) ------------------------------------------------
#
# Why the preflight is the probe and a POST is not: csrfViolation() returns null
# when the request carries no restnest_session cookie (worker/src/request-security.mjs
# :56), so a cookie-less POST answers 401 for every origin whatever the config — it
# cannot observe an origin being removed. An OPTIONS preflight is answered by
# corsHeaders() alone, so the ACAO echo is the cookie-free signal of exactly what
# ALLOWED_ORIGINS contains. The cookie-bearing write below is the other half: it
# proves the gate and the list agree on the deployed path through nginx.
#
# These headers are asserted on $WORKER_ORIGIN, not $BASE: nginx adds nothing to the
# CORS answer but it does sit in front, and a config assertion should read the
# Worker's own response. $BASE keeps the preflight status probe above, which is the
# browser's actual path.
echo "==> only the deployed origin is allowlisted (RN-S6)"
# Committed here until RN-S6, and the reason it is called out: `localhost` on a
# deployed Worker hands credentialed admin reads to any local process on the
# developer's machine, and the clubemkt host is a different client's site on shared
# infrastructure. Override to rehearse against a sim that never had them.
RETIRED_ORIGINS="${RETIRED_ORIGINS:-http://localhost:5173 http://localhost:4173 https://restnestnew.clubemkt.digital}"
STALE_ORIGIN="${RETIRED_ORIGINS%% *}"

preflight_h() { # <origin> <want: refuse|grant> -> OPTIONS headers, retried while a stale edge answers
  local o="$1" want="${2:-refuse}" h acao i
  for i in 1 2 3 4 5 6; do
    h=$(curl -s -m 20 -D - -o /dev/null -X OPTIONS -H "Origin: $o" \
      -H 'Access-Control-Request-Method: POST' \
      -H 'Access-Control-Request-Headers: content-type, x-csrf-token' \
      "$WORKER_ORIGIN/admin/rows/guests" 2>/dev/null || true)
    acao=$(header_of "$h" '[Aa]ccess-[Cc]ontrol-[Aa]llow-[Oo]rigin')
    # Every origin waits on its OWN answer, because that answer is the only thing
    # that distinguishes the two bundles for that origin. Waiting on one marker
    # request and fetching the rest directly was wrong, and it reported a false
    # config failure on the `8480ac74` publish: localhost:5173 had cleared, so the
    # loop returned on its first probe, while the clubemkt probe seconds later hit
    # an edge still on the pre-RN-S6 bundle and the section said ALLOWED_ORIGINS was
    # wide — 36 immediate re-probes minutes later refused all three retired origins.
    # One edge clearing is not activation. Same sixty-second bound as media_head().
    if [[ "$want" == grant ]]; then [[ -n "$acao" ]] && { printf '%s' "$h"; return; }
    else [[ -z "$acao" ]] && { printf '%s' "$h"; return; }; fi
    # Progress goes to stderr: the caller captures this function's stdout as headers.
    (( i < 6 )) || break
    printf '  [....] %s answered "%s", want %s; an edge is still on the old bundle (%ss)\n' \
      "$o" "${acao:-nothing}" "$want" "$((i * 10))" >&2
    sleep 10
  done
  printf '%s' "$h"
}

stale_h=$(preflight_h "$STALE_ORIGIN" refuse)
same_h=$(preflight_h "$SAME_ORIGIN" grant)
foreign_h=$(preflight_h "$FOREIGN_ORIGIN" refuse)

for o in $RETIRED_ORIGINS; do
  if [[ "$o" == "$STALE_ORIGIN" ]]; then
    h="$stale_h"
  else
    h=$(preflight_h "$o" refuse)
  fi
  got=$(header_of "$h" '[Aa]ccess-[Cc]ontrol-[Aa]llow-[Oo]rigin')
  if [[ -z "$got" ]]; then
    printf '  [ok  ] %s no longer gets a preflight grant\n' "$o"
  else
    printf '  [FAIL] %s is still allowlisted as "%s" — ALLOWED_ORIGINS is wider than the deployed host\n' "$o" "$got"
    FAILED=$((FAILED + 1))
  fi
done
if [[ "$(header_of "$same_h" '[Aa]ccess-[Cc]ontrol-[Aa]llow-[Oo]rigin')" == "$SAME_ORIGIN" ]]; then
  printf '  [ok  ] %s keeps its echo, so the admin SPA still works cross-origin\n' "$SAME_ORIGIN"
else
  printf '  [FAIL] %s lost its preflight echo — the allowlist was tightened past the host that deploys\n' "$SAME_ORIGIN"
  FAILED=$((FAILED + 1))
fi
if [[ "$(header_of "$same_h" '[Aa]ccess-[Cc]ontrol-[Aa]llow-[Cc]redentials')" == "true" ]]; then
  echo '  [ok  ] the listed origin still gets Allow-Credentials'
else
  echo '  [FAIL] the allowlisted origin preflight lost Access-Control-Allow-Credentials'
  FAILED=$((FAILED + 1))
fi
if [[ "$(header_of "$foreign_h" '[Aa]ccess-[Cc]ontrol-[Aa]llow-[Oo]rigin')" == "" ]]; then
  echo '  [ok  ] a foreign origin gets nothing'
else
  echo '  [FAIL] a foreign origin was granted'
  FAILED=$((FAILED + 1))
fi
if [[ "$(printf '%s%s%s' "$stale_h" "$same_h" "$foreign_h" | tr -d '\r' | { grep -ciE '^access-control-allow-origin:[[:space:]]*\*' || true; })" == 0 ]]; then
  echo '  [ok  ] no preflight grants every origin'
else
  echo '  [FAIL] a preflight answered Access-Control-Allow-Origin: *'
  FAILED=$((FAILED + 1))
fi
if [[ "$(header_of "$same_h" '[Vv]ary')" == *Origin* ]]; then
  echo '  [ok  ] the preflight varies on Origin'
else
  echo '  [FAIL] a per-origin CORS answer no longer sends Vary: Origin'
  FAILED=$((FAILED + 1))
fi
# The gate side, on the browser path through nginx: a retired origin that still
# reaches the session check means the old list is live in the deployed bundle.
probe 'retired dev origin write blocked' 403 \
  -X POST -H "Origin: $STALE_ORIGIN" -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{}' "$BASE/admin/rows/guests"

# The singular `ALLOWED_ORIGIN` alias is not probed here: a deployed Worker's vars
# are what this file ships, so the only way to give it an alias value is to deploy
# one. It is proved both ways on the simulation instead — the old bundle granted
# localhost from the alias alone, the new bundle does not — and closed by a control
# in worker/scripts/request-security.test.mjs that fails if the source reads it again.

# --- content automation (/admin/content/*) ----------------------------------
# A 401 is the marker that the route shipped and the admin gate runs before the
# first D1 query: with no tables and no session the caller must still see 401,
# and a missing migration cannot turn into an anonymous read. The signed-in
# end-to-end pass is scripts/qa-content-check.sh.
echo "==> content automation routes are gated"
probe 'content topics without session'   401 "$BASE/admin/content/topics"
probe 'content articles without session' 401 "$BASE/admin/content/articles"
probe 'content settings without session' 401 "$BASE/admin/content/settings"
probe 'article detail without session'   401 "$BASE/admin/content/articles/00000000-0000-0000-0000-000000000000"
probe 'settings write without session'   401 \
  -X PUT -H 'Content-Type: application/json' -d '{}' "$BASE/admin/content/settings"
probe 'generate without session'         401 \
  -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/admin/content/generate"
probe 'weekly generate without session'  401 \
  -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/admin/content/generate-weekly"
probe 'transition without session'       401 \
  -X POST -H 'Content-Type: application/json' -d '{"action":"approve"}' \
  "$BASE/admin/content/articles/00000000-0000-0000-0000-000000000000/transition"

# The runner endpoints authenticate with HUDS_RUNNER_TOKEN, not a cookie. Before
# the secret exists they answer 503 (closed, never open); once it exists they
# answer 401 to this anonymous bearer. A 200 here means a stranger can claim a
# generation job, and a 404 means the routes never deployed.
echo "==> runner endpoints refuse an anonymous caller"
probe 'job claim as an anonymous runner' '503|401' \
  -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/admin/content/jobs/claim"
probe 'job report as an anonymous runner' '503|401' \
  -X POST -H 'Content-Type: application/json' -d '{}' \
  "$BASE/admin/content/jobs/00000000-0000-0000-0000-000000000000/complete"

# RN-S1 extended to the new write surface: the gate only applies to cookie-
# bearing writes, and a browser is the only place a session cookie exists, so a
# forged page must not be able to approve an article or claim a job.
probe 'cross-origin job claim'        403 \
  -X POST -H "Origin: $FOREIGN_ORIGIN" -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{}' "$BASE/admin/content/jobs/claim"
probe 'cross-origin approve'          403 \
  -X POST -H "Origin: $FOREIGN_ORIGIN" -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{"action":"approve"}' \
  "$BASE/admin/content/articles/00000000-0000-0000-0000-000000000000/transition"
# Negative control: the same write from the allowlisted origin has to fall
# through the gate into the session check, or the panel cannot approve anything.
probe 'same-origin approve reaches auth' 401 \
  -X POST -H "Origin: $SAME_ORIGIN" -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{"action":"approve"}' \
  "$BASE/admin/content/articles/00000000-0000-0000-0000-000000000000/transition"

# Row counts for the body assertions below. Counting `"slug":` is not a row count:
# the first live run after the RN-S3 deploy printed "320 rows" for a list of 33,
# because every property carries an `image_category_config` array with one slug per
# photo category (287 of them). The column guards still held, so the probe never
# claimed safety it had not checked — but a printed count off by 10x is a bad way to
# notice a real shrink. Parse the rows when python3 exists and fall back to the key
# count when it does not. Both `|| count=''` and the `{ grep … || true; }` group are
# load-bearing: under `set -euo pipefail` a failed parse (an HTML error page is not
# JSON) or an empty payload would otherwise abort the suite between sections, which
# is the bug this script already hit once on 2026-12-05.
row_count() {
  local body="$1" count=""
  if command -v python3 >/dev/null 2>&1; then
    count=$(printf '%s' "$body" | { python3 -c 'import json,sys
try:
    print(len(json.load(sys.stdin)["rows"]))
except Exception:
    pass' || true; } 2>/dev/null)
    printf '%s' "${count:-0}"
  else
    printf '%s' "$body" | { grep -o '"slug":' || true; } | wc -l | tr -d ' '
  fi
}

# RN-S28: the public blog feed used to return every blog_posts row, including
# Draft. Generated articles are Draft rows, so this is the probe that says the
# automation cannot leak an unreviewed draft to readers.
echo "==> public blog feed carries no drafts (RN-S28)"
BLOG_FEED=$(curl -s -m 20 "$BASE/api/blog-posts?limit=100" || true)
# "no Draft rows" is also satisfied by an empty feed, a 404 page or a JSON error, so
# the row count is asserted before the status rule. Staging holds 37 published posts;
# anything under 10 is treated as the feed having stopped working, not as clean.
# The `{ grep … || true; }` group inside row_count is load-bearing: this script runs
# under `set -euo pipefail`, so a payload with no rows makes grep exit 1, pipefail
# promotes that to a failed command substitution, and `set -e` kills the suite
# between sections. Observed rehearsing against a sim whose blog_posts is empty.
FEED_ROWS=$(row_count "$BLOG_FEED")
if [[ "$FEED_ROWS" -lt 10 ]]; then
  echo "  [FAIL] the anonymous feed carried only $FEED_ROWS row(s) — nothing to assert about drafts"
  FAILED=$((FAILED + 1))
elif printf '%s' "$BLOG_FEED" | grep -q '"drafts_included":true'; then
  echo '  [FAIL] an anonymous request reports drafts_included:true'; FAILED=$((FAILED + 1))
elif printf '%s' "$BLOG_FEED" | grep -qiE '"status": ?"[Dd]raft"'; then
  echo '  [FAIL] a Draft-status post is visible anonymously'; FAILED=$((FAILED + 1))
else
  printf '  [ok  ] %s rows, no Draft status, drafts_included:false\n' "$FEED_ROWS"
fi

# RN-S2 / RN-S3: the two live API exposures this repo closed in code on
# 2026-12-05. Same reasoning as RN-S28 — these have to be asserted on the body,
# because a 200 with the old shape is exactly what a stale bundle returns.
echo "==> public property view is the restricted one (RN-S3)"
PROP_VIEW=$(curl -s -m 20 "$BASE/api/properties?limit=100" || true)
# Staging holds 42 properties, 33 of them publishable; under 10 means the route
# broke rather than tightened.
PROP_ROWS=$(row_count "$PROP_VIEW")
if [[ "$PROP_ROWS" -lt 10 ]]; then
  echo "  [FAIL] the anonymous list carried only $PROP_ROWS row(s) — nothing to assert about columns"
  FAILED=$((FAILED + 1))
elif printf '%s' "$PROP_VIEW" | grep -qE '"(owner_name|owner_email|owner_phone|owner_documents|street_address|postal_code|maps_link|pid)":'; then
  echo '  [FAIL] a staff-only property column is in the anonymous payload'; FAILED=$((FAILED + 1))
elif printf '%s' "$PROP_VIEW" | grep -qiE '"status": ?"[Dd]raft"'; then
  echo '  [FAIL] a Draft property is in the anonymous list'; FAILED=$((FAILED + 1))
else
  printf '  [ok  ] %s rows, no staff-only column, no Draft status\n' "$PROP_ROWS"
fi
probe 'admin property view without session' 401 "$BASE/admin/properties"
# The allowlist must not have eaten a column the public site reads.
probe_body 'public list keeps license_number' 'license_number' "$BASE/api/properties?limit=1"
probe_body 'public list keeps updated_at'     'updated_at'     "$BASE/api/properties?limit=1"

echo "==> table counts need a session (RN-S2)"
probe 'table counts without session'      401 "$BASE/api/tables"
# There is no credential in this script, so the count payload itself cannot be
# read here; what can be proved anonymously is that the 401 body carries no
# database internals and no counts.
TABLES_BODY=$(curl -s -m 20 "$BASE/api/tables" || true)
if printf '%s' "$TABLES_BODY" | grep -qiE 'no such|D1_ERROR|SQLITE|"count"|owners'; then
  echo '  [FAIL] the anonymous /api/tables body still carries data or internals'; FAILED=$((FAILED + 1))
else
  echo '  [ok  ] anonymous /api/tables says only that a session is required'
fi

# RN-S5: the Worker decides what kind of page an uploaded file is, not the uploader.
# The write half (415 on an html/svg upload, and stored metadata == served type) needs
# an admin session and so cannot be reached from here; it is proved by
# worker/scripts/media-type.test.mjs and by the two-phase sim probe
# scripts/rn-s5-media-check.sh. What this script holds the live bundle to is the read
# rule, and the discriminating marker is the sandbox CSP: the pre-fix handler set no
# Content-Security-Policy at all, so "every inline object carries it" fails on a stale
# bundle. Asserting only "no script-capable type appears" would be vacuous here — the
# 2026-12-06 census measured 1,649 live objects serving jpeg/webp/png only, so there is
# no naturally-unsafe object to catch. Header presence is the proof of *which* bundle is
# deployed; the type rule below is the invariant that must never break.
#
# Media is fetched from $WORKER_ORIGIN, not $BASE. Measured 2026-12-07 that was forced:
# staging.restnest.ca had no `location /media`, so nginx's SPA catch-all answered every
# media path with index.html — HTTP/2 200, content-type: text/html, cf-cache-status: HIT,
# x-robots-tag: noindex — while the same path on the Worker origin returned image/jpeg, and
# probing the browser origin would have asserted that a React bundle types R2 objects.
# On 2026-12-11 scripts/add-media-location.sh gave both staging blocks `location ^~ /media/`,
# so $BASE now returns the same bytes as $WORKER_ORIGIN: proved by md5 equality across the
# media host, the Worker origin and $BASE for two real keys, and again from the origin's own
# :80 and :443 listeners via --resolve, which the Cloudflare edge cannot exercise.
# The gate still probes $WORKER_ORIGIN, for the reason given at /health above: it is the
# origin that runs the bundle, so a broken nginx proxy cannot mask a Worker problem and a
# Worker problem cannot mask a broken proxy. What changed is that $BASE is no longer *wrong*
# here — but conflating the two would still turn one signal into two that agree by
# construction. Rows still store absolute media URLs, which is what makes the media host a
# var flip rather than a rebuild.
echo "==> media is typed by the Worker, not by the file (RN-S5) @ $WORKER_ORIGIN"
# The write half needs a session, so only its reachability is assertable from here: 401
# rather than 404 is the marker that POST /admin/media shipped and the gate runs before
# the bucket is touched (measured live 2026-12-07: 401 application/json, no Origin and no
# cookie). The 415 refusal itself is proved on the sim by scripts/rn-s5-media-check.sh.
probe 'media upload needs a session' 401 \
  -X POST -F 'file=@/dev/null;type=text/html;filename=evil.html' "$BASE/admin/media"
# MEDIA_PROBE_PATHS lets a rehearsal name the objects a bucket actually holds. It exists
# because the local sim D1 has no published property rows — API discovery returns nothing
# there — while scripts/rn-s5-media-check.sh leaves behind exactly the five objects that
# exercise every branch at once: two legacy uploads the pre-fix code served as text/html
# and image/svg+xml, one PDF (inline, deliberately without the sandbox), two jpegs.
MEDIA_PATHS="${MEDIA_PROBE_PATHS:-}"
if [[ -z "$MEDIA_PATHS" ]]; then
  MEDIA_PATHS=$(curl -s -m 20 "$BASE/api/properties?include=images&limit=100" \
    | { grep -oE '/media/[^"\\ )?]+' || true; } | sort -u | head -20 || true)
fi
MEDIA_MIN_INLINE="${MEDIA_MIN_INLINE:-3}"
MEDIA_BAD=0; MEDIA_INLINE=0; MEDIA_NO_CSP=0; MEDIA_NEUTRAL=0
MEDIA_FIRST=''; MEDIA_SAMPLED=0; MEDIA_SHOWN=0
show() { # one detail line per breach, three at most — 12 copies of the same fault is noise
  if [[ "$MEDIA_SHOWN" -lt 3 ]]; then printf '  [....] %s\n' "$1"; fi
  MEDIA_SHOWN=$((MEDIA_SHOWN + 1))
}
while IFS= read -r mpath; do
  [[ -n "$mpath" ]] || continue
  [[ "$MEDIA_SAMPLED" -ge 12 ]] && break
  mh=$(curl -s -m 20 -D - -o /dev/null "$WORKER_ORIGIN$mpath" 2>/dev/null || true)
  [[ "$(printf '%s' "$mh" | awk 'NR==1{print $2}')" == "200" ]] || continue
  MEDIA_SAMPLED=$((MEDIA_SAMPLED + 1))
  mtype=$(header_of "$mh" '[Cc]ontent-[Tt]ype'); mtype="${mtype%%;*}"; mtype="${mtype## }"
  mcsp=$(printf '%s' "$mh" | tr -d '\r' | { grep -ci '^content-security-policy:' || true; })
  mdisp=$(printf '%s' "$mh" | tr -d '\r' | { grep -ci '^content-disposition:[[:space:]]*attachment' || true; })
  case "$mtype" in
    text/html|application/xhtml+xml|image/svg+xml|text/javascript|application/javascript|\
application/x-javascript|application/ecmascript|text/ecmascript|application/x-shockwave-flash)
      show "$mpath is served as $mtype — a script-capable type"
      MEDIA_BAD=$((MEDIA_BAD + 1)); continue ;;
  esac
  case "$mtype" in
    application/pdf)
      # The sandbox CSP switches off the built-in viewer, so it must stay absent here.
      if [[ "$mcsp" != 0 ]]; then
        show "$mpath: a PDF carries the sandbox CSP, so it cannot be read inline"
        MEDIA_BAD=$((MEDIA_BAD + 1))
      fi ;;
    image/jpeg|image/png|image/gif|image/webp|image/avif|image/x-icon|video/mp4|video/webm)
      MEDIA_INLINE=$((MEDIA_INLINE + 1)); MEDIA_FIRST="${MEDIA_FIRST:-$mpath}"
      if [[ "$mcsp" == 0 ]]; then
        MEDIA_NO_CSP=$((MEDIA_NO_CSP + 1))
        show "$mpath renders inline with no sandbox CSP (pre-RN-S5 bundle)"
        MEDIA_BAD=$((MEDIA_BAD + 1))
      fi ;;
    application/octet-stream)
      if [[ "$mdisp" == 0 ]]; then
        show "$mpath: unknown type $mtype served without Content-Disposition: attachment"
        MEDIA_BAD=$((MEDIA_BAD + 1))
      else
        MEDIA_NEUTRAL=$((MEDIA_NEUTRAL + 1))
      fi ;;
    *)
      show "$mpath: $mtype is neither on the inline allowlist nor octet-stream"
      MEDIA_BAD=$((MEDIA_BAD + 1)) ;;
  esac
done <<< "$MEDIA_PATHS"
if [[ "$MEDIA_INLINE" -lt "$MEDIA_MIN_INLINE" ]]; then
  echo "  [FAIL] only $MEDIA_INLINE/$MEDIA_SAMPLED sampled object(s) is an inline image — the RN-S5 marker was not asserted"
  FAILED=$((FAILED + 1))
elif [[ "$MEDIA_BAD" == 0 ]]; then
  printf '  [ok  ] %s object(s): %s inline images all carry the sandbox CSP, %s neutralised to attachment, 0 script-capable types\n' \
    "$MEDIA_SAMPLED" "$MEDIA_INLINE" "$MEDIA_NEUTRAL"
else
  echo "  [FAIL] $MEDIA_BAD of $MEDIA_SAMPLED media responses break the RN-S5 read rule ($MEDIA_NO_CSP without the sandbox CSP)"
  FAILED=$((FAILED + 1))
fi
# The cross-origin half of RN-S5. `/media/*` used to answer every request with
# `Access-Control-Allow-Origin: *`, so any page on the internet could read any object
# whose key it held — into a blob, from JavaScript — including the PDFs the admin
# uploads under `uploads/accounting-invoices/`, which share this bucket and this
# handler with the gallery. The rule is now an allowlist echo, and the allowlist is
# the deployed ALLOWED_ORIGINS, so the SPA's own origin must still get its header:
# that echo is what keeps src/components/admin/accounting/InvoicesTab.tsx:177 (fetch an
# uploaded invoice, copy it into Google Drive) working. It is the only scriptable media
# read in the three deployed apps. Images, carousels and the PDF preview are
# subresources, which CORS does not gate, so they are not in this list and must not
# change behaviour at all — which is the point of the two echo probes below.
echo "==> /media cross-origin reads are allowlisted, not worldwide"
# Same edge-activation hazard as wait_for_bundle(), and caught in the act on
# 2026-12-07 right after the CORS publish: inside one run, the `Vary` and echo probes
# passed while a foreign-origin request in the same second still answered
# `Access-Control-Allow-Origin: *` — two requests, two bundles. `probe` above retries a
# status mismatch; these are header assertions, so they had nothing that waited. This
# does not weaken the check: after sixty seconds the loop gives up and the probes
# below fail exactly as they did, which is the point — a bundle that never activates is
# a regression, not propagation.
media_head() { # <origin> -> response headers for a GET on the sampled media object
  local o="$1" h i star
  for i in 1 2 3 4 5 6; do
    h=$(curl -s -m 20 -D - -o /dev/null -H "Origin: $o" "$WORKER_ORIGIN$MEDIA_FIRST" 2>/dev/null || true)
    star=$(printf '%s' "$h" | tr -d '\r' | { grep -ciE '^access-control-allow-origin:[[:space:]]*\*' || true; })
    [[ "$star" == 0 ]] && { printf '%s' "$h"; return; }
    # >&2, not printf alone: the caller captures this function's stdout as headers, so
    # a progress line written there disappears into the variable instead of the log.
    printf '  [....] /media still grants every origin; edge still on the old bundle (%ss)\n' "$((i * 10))" >&2
    sleep 10
  done
  printf '%s' "$h"
}
if [[ -n "$MEDIA_FIRST" ]]; then
  # Only the foreign probe waits. It is the one that catches the old bundle — a stale
  # edge answers `*` there and nothing else — and by the time it clears, activation has
  # happened, so making the same-origin fetch retry too would only double the worst case
  # to two minutes. A stale answer there still fails the echo assertion below, honestly.
  foreign_h=$(media_head "$FOREIGN_ORIGIN")
  same_h=$(curl -s -m 20 -D - -o /dev/null -H "Origin: $SAME_ORIGIN" "$WORKER_ORIGIN$MEDIA_FIRST" 2>/dev/null || true)
  if [[ "$(printf '%s' "$foreign_h$same_h" | tr -d '\r' | { grep -ciE '^access-control-allow-origin:[[:space:]]*\*' || true; })" == 0 ]]; then
    echo '  [ok  ] no media response grants every origin'
  else
    echo '  [FAIL] /media still sends Access-Control-Allow-Origin: * (pre-RN-S5 CORS bundle)'
    FAILED=$((FAILED + 1))
  fi
  if [[ -z "$(header_of "$foreign_h" '[Aa]ccess-[Cc]ontrol-[Aa]llow-[Oo]rigin')" ]]; then
    printf '  [ok  ] %s cannot read a media object from a script\n' "$FOREIGN_ORIGIN"
  else
    printf '  [FAIL] %s was granted Access-Control-Allow-Origin on media\n' "$FOREIGN_ORIGIN"
    FAILED=$((FAILED + 1))
  fi
  same_acao=$(header_of "$same_h" '[Aa]ccess-[Cc]ontrol-[Aa]llow-[Oo]rigin')
  if [[ "$same_acao" == "$SAME_ORIGIN" ]]; then
    printf '  [ok  ] %s is echoed, so invoice → Drive sync survives\n' "$SAME_ORIGIN"
  else
    printf '  [FAIL] %s got "%s" instead of an echo — ALLOWED_ORIGINS or the media CORS rule changed\n' \
      "$SAME_ORIGIN" "${same_acao:-nothing}"
    FAILED=$((FAILED + 1))
  fi
  if [[ "$(printf '%s' "$same_h$foreign_h" | tr -d '\r' | { grep -ci '^access-control-allow-credentials:' || true; })" == 0 ]]; then
    echo '  [ok  ] media sends no credentialed CORS'
  else
    echo '  [FAIL] /media sends Access-Control-Allow-Credentials; the media origin must not become an authed one'
    FAILED=$((FAILED + 1))
  fi
  if [[ "$(header_of "$same_h" '[Vv]ary')" == *Origin* ]]; then
    echo '  [ok  ] media varies on Origin'
  else
    echo '  [FAIL] a response whose CORS answer depends on Origin no longer sends Vary: Origin'
    FAILED=$((FAILED + 1))
  fi

  # No regression on the properties the SPA depends on.
  METCH=$(header_of "$(curl -s -m 20 -D - -o /dev/null "$WORKER_ORIGIN$MEDIA_FIRST" 2>/dev/null || true)" '[Ee][Tt]ag')
  cache=$(curl -s -m 20 -D - -o /dev/null "$WORKER_ORIGIN$MEDIA_FIRST" 2>/dev/null | tr -d '\r' | { grep -i '^cache-control:' || true; })
  if [[ "$cache" == *immutable* && "$cache" == *max-age=31536000* ]]; then
    printf '  [ok  ] image cache-control unchanged (%s)\n' "${cache#*: }"
  else
    printf '  [FAIL] image cache-control changed: %s\n' "${cache:-none}"
    FAILED=$((FAILED + 1))
  fi
  nosniff=$(curl -s -m 20 -D - -o /dev/null "$WORKER_ORIGIN$MEDIA_FIRST" 2>/dev/null | tr -d '\r' | { grep -ci '^x-content-type-options:[[:space:]]*nosniff' || true; })
  [[ "$nosniff" == 1 ]] || { echo '  [FAIL] /media/* lost X-Content-Type-Options: nosniff'; FAILED=$((FAILED + 1)); }
  if [[ -n "$METCH" ]]; then
    probe 'media conditional GET still 304s' 304 "$WORKER_ORIGIN$MEDIA_FIRST" -H "If-None-Match: $METCH"
  else
    echo '  [FAIL] no ETag on a media response — nothing to revalidate with'; FAILED=$((FAILED + 1))
  fi
else
  echo '  [FAIL] no media object to revalidate'; FAILED=$((FAILED + 1))
fi

# RN-S5, last half: the cookieless media origin. `MEDIA_HOST` names the hostname that
# must answer `GET|HEAD /media/*` and nothing else, so that a bug on the media path lands
# on an origin with no credentials to steal. It is empty in worker/wrangler.toml until
# plan step 8 binds the domain, and empty is the *correct* value today: probing a host
# that does not resolve would fail the deploy for a thing that has not been decided yet.
# Once it is set, the two probes below are the release gate, and they are the only
# probes in this script that can catch the failure mode of the flip — a MEDIA_HOST whose
# DNS binding is missing or points at a box that runs the old bundle.
# Deeper behaviour (every route refused, no Set-Cookie under a forged session, preflight
# shape) is scripts/media-host-gate-check.sh, which needs a place to seed an object.
#
# These are the only probes in this script whose expected answer depends on a var that was
# EMPTY in the previous bundle, so a stale edge and a broken flip are indistinguishable
# unless the probe waits for its own discriminator: on the old bundle
# `https://$MEDIA_HOSTNAME/health` is a 200 from the ordinary router, on the new one it is
# the gate's 404. `probe`'s two attempts are a 15-second floor, and activation outlasted
# that on `8480ac74`, where the script printed "new bundle answering after 0s" while a
# retired origin still echoed 60 seconds later. Same reasoning as `preflight_h` above and
# `media_head` before it — one marker per assertion, never one shared wait.
wait_media_gate() {
  local waited=0 code
  while :; do
    code=$(curl -s -m 20 -o /dev/null -w '%{http_code}' "https://$MEDIA_HOSTNAME/health" 2>/dev/null || echo 000)
    # 404 is the gate. 200 is the stale bundle and 000 is the record or route still
    # propagating; both keep waiting rather than being read as an answer.
    [[ "$code" == "404" ]] && { printf '  media origin gate answering after %ss (/health -> 404)\n' "$waited"; return; }
    if (( waited >= 90 )); then
      printf '  [warn] %s/health answered %s after %ss, not the 404 the gate gives; probing anyway\n' \
        "$MEDIA_HOSTNAME" "$code" "$waited"
      return
    fi
    sleep 10; waited=$((waited + 10))
  done
}

echo "==> the cookieless media origin, if one is configured"
if [[ -z "$MEDIA_HOSTNAME" ]]; then
  echo '  [skip] MEDIA_HOST is empty in worker/wrangler.toml: no media origin exists yet (plan step 8)'
elif [[ -z "$MEDIA_FIRST" ]]; then
  echo '  [FAIL] MEDIA_HOST is set but no media object was sampled — nothing to probe with'
  FAILED=$((FAILED + 1))
else
  wait_media_gate
  probe 'media origin serves the sampled object' 200 "https://$MEDIA_HOSTNAME$MEDIA_FIRST"
  probe 'media origin refuses /health'           404 "https://$MEDIA_HOSTNAME/health"
  probe 'media origin refuses a login POST'      404 \
    -X POST -H "Origin: $SAME_ORIGIN" -H 'Content-Type: application/json' \
    --data '{"email":"qa@example.invalid","password":"not-a-real-secret"}' \
    "https://$MEDIA_HOSTNAME/auth/login"
  mh=$(curl -s -m 20 -D - -o /dev/null "https://$MEDIA_HOSTNAME/health" 2>/dev/null || true)
  if [[ -z "$(header_of "$mh" '[Ss]et-[Cc]ookie')" ]]; then
    echo "  [ok  ] $MEDIA_HOSTNAME set no cookie on a refused route"
  else
    echo '  [FAIL] the media origin set a cookie — the gate is not holding on the deployed bundle'
    FAILED=$((FAILED + 1))
  fi
fi

echo
if [[ "$FAILED" == 0 ]]; then
  echo "all probes passed"
else
  echo "$FAILED probe(s) failed — behaviour is not as expected"
  exit 1
fi
