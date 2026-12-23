#!/usr/bin/env bash
# Deploy the PRODUCTION content Worker (restnest-prod-api) and prove the
# security gates on the live bundle. Run from anywhere inside the repo.
#
# Usage: bash scripts/deploy-worker-prod.sh
#   The Cloudflare API token is prompted for, never read from a file, never
#   echoed. It needs Workers + D1 + R2 scopes (the extended phase-6 token).
#   Owner CRM P2:  CRM_ONLY=1 bash scripts/deploy-worker-prod.sh
#   Verification only (no deploy): SKIP_DEPLOY=1 bash scripts/deploy-worker-prod.sh
#
# Blast-radius flags (added 2026-12-19, because the CRM deploy is not the cutover):
#   CRM_ONLY=1        sets the three below and says so. This is what P2 in
#                     docs/operations/PRODUCTION_OWNER_CRM_PHASE1_PLAN.md runs: ship code, probe.
#   SKIP_RESOURCES=1  no D1/R2 create-if-missing calls
#   SKIP_MIGRATIONS=1 do not touch the schema from here (the CRM migration has its own
#                     dump-first script: scripts/crm-db-migrate-prod.sh)
#   SKIP_SECRETS=1    no secret list/put at all, neither the runner token nor the bridge key
#   APPLY_MIGRATIONS=1  the only way step 2 will apply anything on its own initiative
#
# Without APPLY_MIGRATIONS, step 2 lists what is pending and **stops** rather than
# applying it: `wrangler d1 migrations apply` takes every pending file, and on 2026-12-19
# production had 0012 pending — so the plain deploy command would have created the CRM's
# three PII tables with no dump taken first, which is the one thing the migration script
# exists to prevent.
#
# What it does, in order:
#   1. create-if-missing: D1 restnest-prod-content and R2 restnest-prod-media
#      (the D1 id is written into worker/wrangler.prod.toml by the script)
#   2. apply worker/migrations 0001-0010 to the prod D1 (fresh database) — with no
#      APPLY_MIGRATIONS this step only *lists* pending files and stops
#   3. push HUDS_RUNNER_TOKEN as a Worker secret, sourced from the prod runner
#      env file when it exists (the runner installer generates it there; the
#      value never passes through this script's output)
#   4. wrangler deploy with worker/wrangler.prod.toml, recording the run to a 0600
#      log and printing `wrangler rollback <version id>` for the id it deployed
#   5. probes against the workers.dev origin **and** content.restnest.ca
#      (DNS_READY defaults to 1; DNS_READY=0 skips the browser-facing origin)
#
# The public-site probes from deploy-worker.sh (blog feed, properties) are
# deliberately absent: production reads those tables from Supabase, and the
# prod D1 is content-automation-only by design (D-020).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKER_DIR="$REPO_ROOT/worker"
PROD_TOML="$WORKER_DIR/wrangler.prod.toml"
. "$(dirname "${BASH_SOURCE[0]}")/media-config-prod.sh"

WORKER_ORIGIN="$MEDIA_ORIGIN"
BASE="https://content.restnest.ca"
SAME_ORIGIN="https://admin.restnest.ca"
FOREIGN_ORIGIN="https://attacker.example"
BOGUS_COOKIE="restnest_session=$(printf '0%.0s' {1..64})"
RUNNER_ENV="/etc/restnest/content-runner-prod.env"
# Supabase session bridge: the host the Worker verifies SPA sessions against,
# and the public admin bundle whose embedded anon JWT seeds the Worker secret.
SUPABASE_HOST="supabase.restnest.ca"
ADMIN_BUNDLE_DIR="/var/www/restnest-prod-admin/assets"
FAILED=0
SKIP_RESOURCES="${SKIP_RESOURCES:-0}"
SKIP_MIGRATIONS="${SKIP_MIGRATIONS:-0}"
SKIP_SECRETS="${SKIP_SECRETS:-0}"
APPLY_MIGRATIONS="${APPLY_MIGRATIONS:-0}"
if [[ "${CRM_ONLY:-0}" == "1" && -z "${SKIP_DEPLOY:-}" ]]; then
  SKIP_RESOURCES=1; SKIP_MIGRATIONS=1; SKIP_SECRETS=1
  echo '==> CRM_ONLY=1: code + probes only. No resource creation, no migration apply'
  echo '    (schema: bash scripts/crm-db-migrate-prod.sh — it dumps before it writes),'
  echo '    no secret put/swap. The deploy output is recorded for the rollback id.'
fi
# A durable record of what the deploy reported: the version id is the rollback, and
# an ssh session that closes should not be able to lose it.
SCRATCH_DIR="${SCRATCH_DIR:-$([[ -d /root/scratch ]] && echo /root/scratch || echo "${TMPDIR:-/tmp}")}"
RUN_LOG="${RUN_LOG:-$SCRATCH_DIR/deploy-worker-prod-$(date -u +%Y%m%dT%H%M%SZ).log}"

probe_body="$(mktemp "${TMPDIR:-/tmp}/restnest-prod-probe-body.XXXXXX")"
trap 'rm -f "$probe_body"' EXIT

if [[ -z "${SKIP_DEPLOY:-}" ]]; then
  if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
    read -rsp 'Cloudflare API token (Workers + D1 + R2 scope, input hidden): ' CLOUDFLARE_API_TOKEN
    echo
  fi
  export CLOUDFLARE_API_TOKEN
fi

toml_var() { # <name> -> value from the prod toml
  awk -v k="$1" '
    $0 ~ "^[[:space:]]*" k "[[:space:]]*=" {
      sub(/^[^=]*=[[:space:]]*"?/, "")
      sub(/"?[[:space:]]*$/, "")
      print
      exit
    }' "$PROD_TOML"
}

# --- 1. create-if-missing ---------------------------------------------------
echo "==> resources"
if [[ -n "${SKIP_DEPLOY:-}" ]]; then
  echo '  SKIP_DEPLOY set: resource creation skipped'
elif [[ "$SKIP_RESOURCES" == "1" ]]; then
  echo "  SKIP_RESOURCES: no d1 create, no r2 bucket create (existing: $(toml_var database_name) / $(toml_var database_id))"
else
  cd "$WORKER_DIR"
  DB_ID="$(toml_var database_id)"
  if [[ -n "$DB_ID" ]]; then
    echo "  D1 restnest-prod-content already configured ($DB_ID)"
  else
    CREATE_OUT="$(npx wrangler d1 create restnest-prod-content 2>&1 || true)"
    NEW_ID="$(printf '%s' "$CREATE_OUT" | grep -oE '[0-9a-fA-F-]{36}' | head -1 || true)"
    if [[ -z "$NEW_ID" ]]; then
      printf '  [FAIL] could not create the D1, wrangler said:\n%s\n' "$CREATE_OUT" >&2
      exit 1
    fi
    python3 - "$PROD_TOML" "$NEW_ID" <<'PYEOF'
import sys
path, new_id = sys.argv[1], sys.argv[2]
with open(path, encoding="utf-8") as f:
    text = f.read()
old = 'database_id = ""'
if text.count(old) != 1:
    sys.exit("database_id anchor not unique")
with open(path, "w", encoding="utf-8") as f:
    f.write(text.replace(old, 'database_id = "%s"' % new_id, 1))
print("  D1 restnest-prod-content created and recorded:", new_id)
PYEOF
  fi
  BUCKET_OUT="$(npx wrangler r2 bucket create restnest-prod-media 2>&1 || true)"
  if printf '%s' "$BUCKET_OUT" | grep -qi 'already exists'; then
    echo '  R2 restnest-prod-media already exists'
  else
    printf '  R2 restnest-prod-media: %s\n' "$(printf '%s' "$BUCKET_OUT" | tail -1)"
  fi
fi

# --- 2. migrations ----------------------------------------------------------
# `d1 migrations apply` takes EVERY pending file, so running it here on 2026-12-19 would
# have created crm_agents/crm_agent_cities/crm_clients before any dump existed. The schema
# is not this script's job unless it is told, in as many words, that it is.
echo '==> migrations'
if [[ -n "${SKIP_DEPLOY:-}" ]]; then
  echo '  SKIP_DEPLOY set: not inspected'
elif [[ "$SKIP_MIGRATIONS" == "1" ]]; then
  echo '  SKIP_MIGRATIONS=1: the schema is untouched by this run'
else
  PENDING="$( (cd "$WORKER_DIR" && npx wrangler d1 migrations list "$(toml_var database_name)" --remote -c wrangler.prod.toml 2>&1) || true)"
  PENDING_NAMES="$(printf '%s' "$PENDING" | grep -oE '^[0-9]{4}_[A-Za-z0-9_]+\.sql' | sort -u || true)"
  if [[ -z "$PENDING_NAMES" ]]; then
    echo '  nothing pending according to wrangler'
  elif [[ "$APPLY_MIGRATIONS" == "1" ]]; then
    echo "  APPLY_MIGRATIONS=1, pending:"
    printf '%s\n' "$PENDING_NAMES" | sed 's/^/    /'
    (cd "$WORKER_DIR" && npx wrangler d1 migrations apply "$(toml_var database_name)" --remote -c wrangler.prod.toml)
  else
    echo '  [STOP] migrations are pending and this script does not apply them implicitly:'
    printf '%s\n' "$PENDING_NAMES" | sed 's/^/    pending  /'
    echo '    the CRM one has its own guarded path — it exports the database first and refuses'
    echo '    to write if that dump is missing, empty, unreadable or not mode 0600:'
    echo '      PROD_CRM_GO=1 bash scripts/crm-db-migrate-prod.sh'
    echo '    a deliberate apply of everything pending: APPLY_MIGRATIONS=1 (re-run)'
    exit 1
  fi
fi

# --- 3. runner secret -------------------------------------------------------
if [[ -z "${SKIP_DEPLOY:-}" && "$SKIP_SECRETS" != "1" ]]; then
  echo '==> runner secret'
  cd "$WORKER_DIR"
  if [[ -f "$RUNNER_ENV" && "$(stat -c '%a' "$RUNNER_ENV")" == "600" ]]; then
    if npx wrangler secret list -c wrangler.prod.toml 2>/dev/null | grep -q '^HUDS_RUNNER_TOKEN'; then
      echo '  HUDS_RUNNER_TOKEN is already set on the Worker'
    else
      TOKEN="$(sed -n 's/^RUNNER_TOKEN=//p' "$RUNNER_ENV" | head -1)"
      if [[ -n "$TOKEN" ]]; then
        printf '%s' "$TOKEN" | npx wrangler secret put HUDS_RUNNER_TOKEN -c wrangler.prod.toml >/dev/null
        echo "  pushed HUDS_RUNNER_TOKEN from $RUNNER_ENV (${#TOKEN} characters)"
      else
        echo '  [warn] no RUNNER_TOKEN in the runner env file; the runner endpoints stay closed (503)'
      fi
    fi
  else
    echo "  [warn] $RUNNER_ENV missing or not 600 -- install the prod runner first, then re-run to push its token"
  fi
else
  echo '==> secret step skipped (SKIP_DEPLOY or SKIP_SECRETS)'
fi

# --- 3b. bridge secret (Supabase anon key) ----------------------------------
# The anon key is public (it ships in the SPA bundle served to every browser),
# but it is a JWT-shaped string, so it lives as a Worker secret instead of a
# git-tracked toml var. It is extracted from the public bundle - no env file is
# ever read - and only accepted when it decodes to an anon role whose iss is the
# self-hosted default `supabase` or carries the configured host. A missing or ambiguous bundle leaves the bridge answering 503.
if [[ -z "${SKIP_DEPLOY:-}" && "$SKIP_SECRETS" != "1" ]]; then
  echo '==> bridge secret'
  cd "$WORKER_DIR"
  if npx wrangler secret list -c wrangler.prod.toml 2>/dev/null | grep -q '^SUPABASE_ANON_KEY'; then
    echo '  SUPABASE_ANON_KEY is already set on the Worker'
  else
    ANON_KEY="$(python3 - "$ADMIN_BUNDLE_DIR" "$SUPABASE_HOST" <<'PYEOF'
import base64, glob, json, os, re, sys
asset_dir, expected_host = sys.argv[1], sys.argv[2]
candidates = []
for path in glob.glob(os.path.join(asset_dir, "*.js")):
    with open(path, encoding="utf-8", errors="ignore") as f:
        blob = f.read()
    for match in re.finditer(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}", blob):
        token = match.group(0)
        try:
            payload = token.split(".")[1]
            payload += "=" * (-len(payload) % 4)
            data = json.loads(base64.urlsafe_b64decode(payload))
        except Exception:
            continue
        if data.get("role") == "anon" and str(data.get("iss", "")) in ("supabase", expected_host):
            candidates.append(token)
seen = sorted(set(candidates))
if len(seen) != 1:
    sys.exit("expected exactly one anon JWT in the bundle, found %d" % len(seen))
print(seen[0])
PYEOF
)"
    if [[ -n "$ANON_KEY" ]]; then
      printf '%s' "$ANON_KEY" | npx wrangler secret put SUPABASE_ANON_KEY -c wrangler.prod.toml >/dev/null
      echo "  pushed SUPABASE_ANON_KEY from the public admin bundle (${#ANON_KEY} characters)"
    else
      echo '  [warn] no Supabase anon key in the admin bundle; /auth/bridge stays closed (503)'
    fi
  fi
else
  echo '==> bridge secret step skipped (SKIP_DEPLOY or SKIP_SECRETS)'
fi

# --- 4. deploy --------------------------------------------------------------
if [[ -z "${SKIP_DEPLOY:-}" ]]; then
  echo "==> deploy (output recorded to $RUN_LOG)"
  : > "$RUN_LOG" 2>/dev/null || { SCRATCH_DIR="${TMPDIR:-/tmp}"; RUN_LOG="$SCRATCH_DIR/deploy-worker-prod-$(date -u +%Y%m%dT%H%M%SZ).log"; : > "$RUN_LOG"; }
  chmod 600 "$RUN_LOG" 2>/dev/null || true
  { echo "# deploy-worker-prod.sh $(date -u +%FT%TZ) host=$(hostname) user=$(id -un)"
    echo "# flags: SKIP_DEPLOY=${SKIP_DEPLOY:-0} SKIP_RESOURCES=$SKIP_RESOURCES SKIP_MIGRATIONS=$SKIP_MIGRATIONS SKIP_SECRETS=$SKIP_SECRETS APPLY_MIGRATIONS=$APPLY_MIGRATIONS CRM_ONLY=${CRM_ONLY:-0}"
    (cd "$WORKER_DIR" && npx wrangler deployments list -c wrangler.prod.toml 2>&1 | head -40) | sed 's/^/# pre-deploy deployments: /'; } >> "$RUN_LOG"
  (cd "$WORKER_DIR" && npx wrangler deploy -c wrangler.prod.toml 2>&1) | tee -a "$RUN_LOG"
  NEW_VERSION="$(grep -oiE 'Version[ -]?ID:? ?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "$RUN_LOG" | tail -1 | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | tail -1 || true)"
  if [[ -n "$NEW_VERSION" ]]; then
    printf '  deployed version id: %s\n' "$NEW_VERSION"
    printf '  rollback — restores the previous bundle, the schema is not touched:\n'
    printf '    (cd %s && npx wrangler rollback %s -c wrangler.prod.toml)\n' "$WORKER_DIR" "$NEW_VERSION"
    printf '  recorded in %s\n' "$RUN_LOG"
  else
    printf '  [warn] no version id parsed from %s — list them before rolling back:\n' "$RUN_LOG"
    printf '    (cd %s && npx wrangler deployments list -c wrangler.prod.toml)\n' "$WORKER_DIR"
  fi
else
  echo '==> SKIP_DEPLOY set: verifying only'
fi

# --- 5. probes --------------------------------------------------------------
probe() { # <label> <expected-code(s)> <curl args...>
  local label="$1" expected="$2"; shift 2
  local attempt code body mark
  for attempt in 1 2; do
    code=$(curl -s -m 20 -o "$probe_body" -w '%{http_code}' "$@" 2>/dev/null) || code=000
    [[ "$code" =~ ^[0-9]{3}$ ]] || code=000
    body=$(head -c 512 "$probe_body" 2>/dev/null | LC_ALL=C tr -cd ' -~' || true)
    [[ "$code" =~ ^($expected)$ ]] && break
    [[ "$attempt" == 1 ]] && { printf '  [....] %-40s %s, retrying\n' "$label" "$code"; sleep 15; }
  done
  mark="FAIL"
  [[ "$code" =~ ^($expected)$ ]] && mark="ok  "
  printf '  [%s] %-40s %s (want %s) %.80s\n' "$mark" "$label" "$code" "$expected" "$body"
  [[ "$mark" == "ok  " ]] || FAILED=$((FAILED + 1))
}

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

header_of() { printf '%s' "$1" | tr -d '\r' | sed -n "s/^$2: *//Ip" | head -1 || true; }

echo "==> verify at $WORKER_ORIGIN"
probe_body 'worker health names the service' restnest-prod-api "$WORKER_ORIGIN/health"
probe_body 'worker health names production' '"environment":"production"' "$WORKER_ORIGIN/health"
probe 'admin read without session'      401 "$WORKER_ORIGIN/admin/counts"
probe 'content topics without session'  401 "$WORKER_ORIGIN/admin/content/topics"
probe 'generate without session'        401 -X POST -H 'Content-Type: application/json' -d '{}' "$WORKER_ORIGIN/admin/content/generate"
probe 'transition without session'      401 -X POST -H 'Content-Type: application/json' -d '{"action":"approve"}' \
  "$WORKER_ORIGIN/admin/content/articles/00000000-0000-0000-0000-000000000000/transition"
probe 'bridge without token'           400 -X POST -H 'Content-Type: application/json' -d '{}' "$WORKER_ORIGIN/auth/bridge"
probe 'bridge with a garbage token'    403 -X POST -H 'Content-Type: application/json' -d '{"supabaseToken":"garbage"}' "$WORKER_ORIGIN/auth/bridge"
probe 'job claim as an anonymous runner' '503|401' -X POST -H 'Content-Type: application/json' -d '{}' \
  "$WORKER_ORIGIN/admin/content/jobs/claim"
probe 'publication claim as an anonymous runner' '503|401' -X POST -H 'Content-Type: application/json' -d '{}' \
  "$WORKER_ORIGIN/admin/content/publications/claim"
probe 'publication retry without session' 401 -X POST -H 'Content-Type: application/json' -d '{}' \
  "$WORKER_ORIGIN/admin/content/publications/00000000-0000-0000-0000-000000000000/retry"
probe 'cross-origin admin write'        403 -X POST -H "Origin: $FOREIGN_ORIGIN" -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{}' "$WORKER_ORIGIN/admin/users"
probe 'cross-origin approve'            403 -X POST -H "Origin: $FOREIGN_ORIGIN" -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{"action":"approve"}' \
  "$WORKER_ORIGIN/admin/content/articles/00000000-0000-0000-0000-000000000000/transition"
probe 'same-origin write reaches auth'  401 -X POST -H "Origin: $SAME_ORIGIN" -H "Cookie: $BOGUS_COOKIE" \
  -H 'Content-Type: application/json' -d '{}' "$WORKER_ORIGIN/admin/users"
probe 'login without cookie stays open' '401|429' -X POST -H "Origin: $FOREIGN_ORIGIN" -H 'Content-Type: application/json' \
  -d '{"email":"nobody@example.invalid","password":"wrong"}' "$WORKER_ORIGIN/auth/login"

echo '==> origin allowlist (the prod SPA only)'
preflight_h() { # <origin> <want: refuse|grant>
  local o="$1" want="${2:-refuse}" h acao
  h=$(curl -s -m 20 -D - -o /dev/null -X OPTIONS -H "Origin: $o" \
    -H 'Access-Control-Request-Method: POST' \
    -H 'Access-Control-Request-Headers: content-type, x-csrf-token' \
    "$WORKER_ORIGIN/admin/rows/guests" 2>/dev/null || true)
  acao=$(header_of "$h" '[Aa]ccess-[Cc]ontrol-[Aa]llow-[Oo]rigin')
  if [[ "$want" == grant ]]; then
    if [[ -n "$acao" ]]; then printf '  [ok  ] %s is allowlisted\n' "$o"; else printf '  [FAIL] %s lost its preflight grant\n' "$o"; FAILED=$((FAILED + 1)); fi
  else
    if [[ -z "$acao" ]]; then printf '  [ok  ] %s gets no grant\n' "$o"; else printf '  [FAIL] %s is allowlisted as "%s"\n' "$o" "$acao"; FAILED=$((FAILED + 1)); fi
  fi
}
preflight_h "$SAME_ORIGIN" grant
preflight_h "http://localhost:5173" refuse
preflight_h "$FOREIGN_ORIGIN" refuse

# The browser path. The content.restnest.ca record exists and is how the admin SPA reaches this
# Worker, so these probes are ON by default — a deploy that verified only the workers.dev origin
# would miss the origin that carries the session cookie. DNS_READY=0 opts out.
echo '==> content.restnest.ca path'
if [[ "${DNS_READY:-1}" != "1" ]]; then
  echo '  [skip] DNS_READY=0: the content-host probes are the ones a browser actually hits'
else
  probe 'content host serves worker health' 200 "$BASE/health"
  probe 'content host admin read needs session' 401 "$BASE/admin/counts"
  probe 'content host login open' '401|429' -X POST -H "Origin: $SAME_ORIGIN" -H 'Content-Type: application/json' \
    -d '{"email":"nobody@example.invalid","password":"wrong"}' "$BASE/auth/login"
fi

# The cookieless media origin, only once MEDIA_HOST is set (post-G6b flip deploy).
echo '==> the cookieless media origin, if configured'
if [[ -z "$MEDIA_HOSTNAME" ]]; then
  echo '  [skip] MEDIA_HOST is empty in worker/wrangler.prod.toml (record bound after G6b)'
else
  probe 'media origin refuses /health' 404 "https://$MEDIA_HOSTNAME/health"
  probe 'media origin refuses a login POST' 404 -X POST -H "Origin: $SAME_ORIGIN" -H 'Content-Type: application/json' \
    --data '{"email":"qa@example.invalid","password":"not-a-real-secret"}' "https://$MEDIA_HOSTNAME/auth/login"
  mh=$(curl -s -m 20 -D - -o /dev/null "https://$MEDIA_HOSTNAME/health" 2>/dev/null || true)
  if [[ -z "$(header_of "$mh" '[Ss]et-[Cc]ookie')" ]]; then
    echo "  [ok  ] $MEDIA_HOSTNAME set no cookie on a refused route"
  else
    echo '  [FAIL] the media origin set a cookie -- the gate is not holding'
    FAILED=$((FAILED + 1))
  fi
fi

echo
if [[ "$FAILED" == 0 ]]; then
  echo 'all probes passed'
  echo 'next: bash scripts/seed-prod-admin.sh (creates the panel login)'
else
  echo "$FAILED probe(s) failed -- behaviour is not as expected"
  exit 1
fi
