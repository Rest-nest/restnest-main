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
set -euo pipefail

WORKER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../worker" && pwd)"
BASE="${STAGING_BASE:-https://staging.restnest.ca}"
# Origin the deployed SPA actually sends, and which ALLOWED_ORIGINS lists
# (worker/wrangler.toml). Overridable so the same probes run against a local sim.
SAME_ORIGIN="${SAME_ORIGIN:-https://staging.restnest.ca}"
FOREIGN_ORIGIN="https://attacker.example"   # never allowlisted; CSRF probe source
BOGUS_COOKIE="restnest_session=$(printf '0%.0s' {1..64})"
FAILED=0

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
  local attempt out code body mark
  for attempt in 1 2; do
    out=$(curl -s -m 20 -w '\n%{http_code}' "$@") || out=$'\n000'
    code="${out##*$'\n'}"
    body="${out%$'\n'*}"
    [[ "$code" =~ ^($expected)$ ]] && break
    # Only the retry is quiet; a second failure prints below as it always did.
    [[ "$attempt" == 1 ]] && { printf '  [....] %-40s %s, retrying\n' "$label" "$code"; sleep 15; }
  done
  mark="FAIL"
  [[ "$code" =~ ^($expected)$ ]] && mark="ok  "
  printf '  [%s] %-40s %s (want %s) %.80s\n' "$mark" "$label" "$code" "$expected" "$body"
  [[ "$mark" == "ok  " ]] || FAILED=$((FAILED + 1))
}

[[ -z "${SKIP_DEPLOY:-}" ]] && { echo "==> wait for edge activation"; wait_for_bundle; }

echo "==> verify at $BASE"
probe 'health'                          200 "$BASE/health"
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

# RN-S28: the public blog feed used to return every blog_posts row, including
# Draft. Generated articles are Draft rows, so this is the probe that says the
# automation cannot leak an unreviewed draft to readers.
echo "==> public blog feed carries no drafts (RN-S28)"
BLOG_FEED=$(curl -s -m 20 "$BASE/api/blog-posts?limit=100" || true)
if printf '%s' "$BLOG_FEED" | grep -q '"drafts_included":true'; then
  echo '  [FAIL] an anonymous request reports drafts_included:true'; FAILED=$((FAILED + 1))
elif printf '%s' "$BLOG_FEED" | grep -qiE '"status": ?"[Dd]raft"'; then
  echo '  [FAIL] a Draft-status post is visible anonymously'; FAILED=$((FAILED + 1))
else
  echo '  [ok  ] drafts_included:false and no Draft rows'
fi

echo
if [[ "$FAILED" == 0 ]]; then
  echo "all probes passed"
else
  echo "$FAILED probe(s) failed — behaviour is not as expected"
  exit 1
fi
