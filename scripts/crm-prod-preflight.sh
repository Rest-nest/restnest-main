#!/usr/bin/env bash
# READ-ONLY production preflight for Owner CRM Phase 1 (D-024, Path A: the CRM
# runs on the production Worker + the production D1). It inventories what is
# already true on production so the porting work is built on measured state
# instead of assumption.
#
# Usage: bash scripts/crm-prod-preflight.sh
#   The Cloudflare API token is prompted for, never read from a file, never
#   echoed, and used only for SELECT statements.
#
# What this script will NOT do: it writes no row, applies no migration, deploys
# no Worker, touches no env file, enables no vhost, restarts no service. Every
# database statement is a SELECT. The only HTTP calls it makes are GETs and one
# POST to /api/owner-enquiries with an empty body, which the endpoint refuses
# before it parses anything, so it stores nothing.
#
# Side effect worth knowing: that one refused POST still opens an
# owner-enquiry limiter window for this box's IP for 10 minutes. If you run the
# CRM gate afterwards, its preflight will tell you to wait — that is this
# script's footprint, not a fault.
#
# Secrets: no value from any env file is printed. Env files are inspected by
# key NAME only. The single exception is RESTNEST_API_ORIGIN, whose value is a
# public Worker hostname and is the whole point of that check — a production
# site pointing at the staging Worker would send real enquiries to staging.
# Nothing that looks like a key, token or password is read or echoed.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKER_DIR="$REPO_ROOT/worker"
PROD_TOML="$WORKER_DIR/wrangler.prod.toml"
PROD_TREE="${PROD_TREE:-/root/restnest-prod}"
NEXT_ENV="$PROD_TREE/restnest-nextjs/.env.production"
ADMIN_ASSETS="${ADMIN_ASSETS:-/var/www/restnest-prod-admin/assets}"
NEXT_ORIGIN="${NEXT_ORIGIN:-https://restnest.ca}"
ADMIN_ORIGIN="${ADMIN_ORIGIN:-https://admin.restnest.ca}"
WORKER_BASE="${WORKER_BASE:-https://content.restnest.ca}"
PROD_D1="${PROD_D1:-restnest-prod-content}"
NOTES=0

echo "READ-ONLY preflight for Owner CRM on production — $WORKER_BASE / $PROD_D1, run on $(hostname)"
echo "  started $(date -u +%FT%TZ) — no write, no migration, no deploy, no service action"
echo

[[ -d "$WORKER_DIR" ]] || { echo "worker directory missing: $WORKER_DIR — run this from the /root/restnest-main clone" >&2; exit 2; }
[[ -f "$PROD_TOML" ]] || { echo "prod worker config missing: $PROD_TOML" >&2; exit 2; }
command -v npx >/dev/null || { echo "npx not on PATH" >&2; exit 2; }

if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  read -rsp "Cloudflare API token (SELECT-only reads on $PROD_D1, input hidden): " CLOUDFLARE_API_TOKEN
  echo
fi
export CLOUDFLARE_API_TOKEN

# One query, printed as "col|col" rows. A rejected command prints nothing, and
# the callers below report [unreadable] rather than calling silence "empty".
d1() { # <sql>
  (cd "$WORKER_DIR" && npx wrangler d1 execute "$PROD_D1" --remote -c wrangler.prod.toml --json \
    --command "$1" 2>/dev/null) \
    | python3 -c 'import json,sys
try:
    pages=json.load(sys.stdin)
except Exception:
    print("__unreadable__"); raise SystemExit
rows=[]
for page in pages if isinstance(pages,list) else [pages]:
    if isinstance(page,dict): rows += page.get("results") or []
if not rows: print("")
for r in rows:
    print("|".join("" if v is None else str(v) for v in r.values()))'
}

note() { printf '  [note] %-46s %s\n' "$1" "$2"; NOTES=$((NOTES + 1)); }
say()  { printf '  %-52s %s\n' "$1" "$2"; }
head_line() { printf '%s\n' "$1"; }

code_of() { # <method> <url> [curl args...]
  local method="$1" url="$2"; shift 2
  curl -s -o /dev/null -w '%{http_code}' -X "$method" --connect-timeout 8 "$@" "$url" 2>/dev/null
}

# ---- 1. the production tree, and what is missing from it ---------------------
head_line '==> 1. the production tree'
if [[ -d "$PROD_TREE/.git" ]]; then
  say 'git tip' "$(git -C "$PROD_TREE" log --oneline -1 2>/dev/null | head -1)"
  say 'uncommitted paths' "$(git -C "$PROD_TREE" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
else
  note 'the production tree' "not a git checkout at $PROD_TREE"
fi
for probe in worker src/lib/crm src/components/crm src/hooks/useCrmClients.ts \
             restnest-nextjs/src/app/owners restnest-nextjs/src/app/api/owner-enquiries \
             supabase/migrations; do
  if [[ -e "$PROD_TREE/$probe" ]]; then say "$probe" present; else note "$probe" absent; fi
done

# ---- 2. the production D1: what the CRM would land on ------------------------
head_line '==> 2. the production D1 (SELECT only)'
TABLES="$(d1 "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")"
if [[ "$TABLES" == "__unreadable__" ]]; then
  note 'table inventory' "unreadable — token scope or database name"
else
  TABLE_COUNT="$(printf '%s\n' "$TABLES" | sed '/^$/d' | wc -l | tr -d ' ')"
  say 'table count' "$TABLE_COUNT"
  echo "  tables: $(printf '%s\n' "$TABLES" | sed '/^$/d' | tr '\n' ' ')"
  for t in crm_clients crm_agents crm_agent_cities activities owners rate_limits users admin_user_roles d1_migrations; do
    if printf '%s\n' "$TABLES" | grep -qx "$t"; then say "$t" present; else note "$t" absent; fi
  done
fi

# ---- 3. the live Worker bundle: are the CRM routes already there? ------------
head_line '==> 3. the live production Worker'
say 'health' "$(code_of GET "$WORKER_BASE/health")"
for route in /crm/steps /crm/clients /admin/crm/agents /admin/crm/routing; do
  code="$(code_of GET "$WORKER_BASE$route")"
  case "$code" in
    401|403) say "GET $route" "$code — the route exists and the session gate holds" ;;
    404)     note "GET $route" "404 — the deployed bundle predates Owner CRM" ;;
    *)       note "GET $route" "$code — unexpected for an anonymous caller" ;;
  esac
done
enq="$(code_of POST "$WORKER_BASE/api/owner-enquiries" -H 'Content-Type: application/json' --data '{}')"
case "$enq" in
  400) say 'POST /api/owner-enquiries empty body' "400 — the enquiry route is live and refused before storing" ;;
  404) note 'POST /api/owner-enquiries empty body' "404 — the enquiry route is not deployed" ;;
  *)   note 'POST /api/owner-enquiries empty body' "$enq" ;;
esac

# ---- 4. origin policy, measured from the two public origins -----------------
head_line '==> 4. origin and CORS behaviour'
for origin in "$ADMIN_ORIGIN" "$NEXT_ORIGIN"; do
  allow="$(curl -s -D - -o /dev/null --connect-timeout 8 -X OPTIONS \
    -H "Origin: $origin" -H 'Access-Control-Request-Method: POST' \
    "$WORKER_BASE/crm/clients" 2>/dev/null \
    | awk 'tolower($1)=="access-control-allow-origin:"{print $2}' | tr -d '\r')"
  if [[ -n "$allow" ]]; then say "preflight from $origin" "allow-origin $allow"; else note "preflight from $origin" "no allow-origin — the origin is not on the list"; fi
done
say 'csrf gate on a cookie write from the site origin' \
  "$(code_of POST "$WORKER_BASE/crm/clients" -H "Origin: $NEXT_ORIGIN" -H 'Content-Type: application/json' -b 'restnest_session=0000000000000000000000000000000000000000000000000000000000000000' --data '{}')"

# ---- 5. what production actually serves -------------------------------------
head_line '==> 5. the live surfaces'
for url in "$NEXT_ORIGIN/" "$NEXT_ORIGIN/owners" "$ADMIN_ORIGIN/"; do
  say "GET $url" "$(code_of GET "$url")"
done
if [[ -d "$ADMIN_ASSETS" ]]; then
  say 'admin assets newest' "$(ls -t "$ADMIN_ASSETS" 2>/dev/null | head -1)"
  hits="$(grep -l 'crm/clients' "$ADMIN_ASSETS"/*.js 2>/dev/null | wc -l | tr -d ' ')"
  if [[ "$hits" == "0" ]]; then note 'CRM in the served admin bundle' 'absent — no chunk references crm/clients'; else say 'CRM in the served admin bundle' "present in $hits chunk(s)"; fi
else
  note 'admin asset directory' "not found at $ADMIN_ASSETS"
fi
say 'prod site unit listening on 3002' \
  "$(curl -s -o /dev/null -w '%{http_code}' --connect-timeout 5 http://127.0.0.1:3002/ 2>/dev/null)"
say 'systemd unit state' "$(systemctl is-active restnest-prod.service 2>/dev/null)"

# ---- 6. env files by key name only -----------------------------------------
head_line '==> 6. production env, key names only (no values are read or printed)'
if [[ -f "$NEXT_ENV" ]]; then
  filled="$(grep -c '^[A-Z_][A-Z_0-9]*=..*' "$NEXT_ENV" 2>/dev/null)"; filled="${filled:-0}"
  empty="$(grep -c '^[A-Z_][A-Z_0-9]*=$' "$NEXT_ENV" 2>/dev/null)"; empty="${empty:-0}"
  say "$NEXT_ENV" "$filled filled / $empty empty"
  for key in RESTNEST_API_ORIGIN NEXT_PUBLIC_SITE_URL SUPABASE_URL; do
    if grep -q "^${key}=" "$NEXT_ENV" 2>/dev/null; then say "key present: $key" yes; else note "key present: $key" no; fi
  done
  origin_value="$(python3 -c 'import sys
seen=""
for line in open(sys.argv[1],encoding="utf-8",errors="replace"):
    line=line.strip()
    if line.startswith("RESTNEST_API_ORIGIN="):
        seen=line.split("=",1)[1].strip().strip(chr(34)).strip(chr(39))
print(seen or "empty")' "$NEXT_ENV" 2>/dev/null)"
  case "$origin_value" in
    *staging*) note 'RESTNEST_API_ORIGIN' "$origin_value — POINTS AT STAGING: real enquiries would land in the staging database" ;;
    '')        note 'RESTNEST_API_ORIGIN' 'empty — the Next route falls back to the staging Worker host baked into the source' ;;
    *)         say 'RESTNEST_API_ORIGIN' "$origin_value" ;;
  esac
else
  note 'production Next env' "not found at $NEXT_ENV"
fi

echo
echo "Preflight complete. $NOTES note(s) above are what Owner CRM still needs before it can run on production."
echo 'Nothing was written. Rerun any time; the only residue is one enquiry limiter window on this IP.'
exit 0
