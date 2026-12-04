#!/usr/bin/env bash
# Deploy the staging Worker and prove the RN-S1/RN-S13 behaviour on the live
# bundle. Run from anywhere; it needs only a Cloudflare API token with
# permission to publish restnest-staging-api (no production resource is touched).
#
# Usage: bash scripts/deploy-worker.sh
#   The token is prompted for, never read from a file and never echoed.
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

probe() { # <label> <expected-code(s, |-separated)> <curl args...>
  local label="$1" expected="$2"; shift 2
  local out code body mark
  out=$(curl -s -m 20 -w '\n%{http_code}' "$@") || out=$'\n000'
  code="${out##*$'\n'}"
  body="${out%$'\n'*}"
  mark="FAIL"
  [[ "$code" =~ ^($expected)$ ]] && mark="ok  "
  printf '  [%s] %-40s %s (want %s) %.80s\n' "$mark" "$label" "$code" "$expected" "$body"
  [[ "$mark" == "ok  " ]] || FAILED=$((FAILED + 1))
}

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

echo
if [[ "$FAILED" == 0 ]]; then
  echo "all probes passed"
else
  echo "$FAILED probe(s) failed — behaviour is not as expected"
  exit 1
fi
