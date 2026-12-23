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
# It is read from the four Next env files, from the unit's inline Environment=
# line, and from any file named by EnvironmentFile=, because those two outvote
# every Next file at runtime.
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
# Absence of a CRM path says nothing about the directory it would land in. If a
# source root is missing from the production tree entirely, the port creates it
# rather than merging into someone's edited copy — a different patch and a
# different rollback. Sizes, never filenames.
for root in src src/lib src/components src/hooks src/App.tsx restnest-nextjs/src/app; do
  if [[ -d "$PROD_TREE/$root" ]]; then
    say "port destination $root" "$(find "$PROD_TREE/$root" -type f 2>/dev/null | wc -l | tr -d ' ') file(s)"
  elif [[ -f "$PROD_TREE/$root" ]]; then
    say "port destination $root" 'a file'
  else
    note "port destination $root" 'absent — the port would create it, not merge into it'
  fi
done
# The production tree is patched in place, so it carries uncommitted work. The CRM
# port has to know whether any path it wants to create is already someone else's
# edit — the count alone proved too little (46 uncommitted paths measured
# 2026-12-18), so the paths that collide with a CRM destination are named.
if [[ -d "$PROD_TREE/.git" ]]; then
  DIRTY="$(git -C "$PROD_TREE" status --porcelain 2>/dev/null)"
  for target in src/lib src/components src/hooks src/App.tsx restnest-nextjs/src; do
    clash="$(printf '%s\n' "$DIRTY" | awk '{print $2}' | grep -c "^$target/" || true)"
    say "uncommitted paths under $target" "${clash:-0}"
  done
fi
# The Next API client is the file that decides where an enquiry is sent, and their
# copy predates this module: a baked staging default there is what sends real
# owner enquiries to the staging database. Count only, never the line.
for src in restnest-nextjs/src/lib/restnest-api.ts restnest-nextjs/src/lib/supabase.js \
           restnest-nextjs/src/lib/supabase.ts; do
  if [[ -f "$PROD_TREE/$src" ]]; then
    hits="$(grep -c 'restnest-staging' "$PROD_TREE/$src" 2>/dev/null)"; hits="${hits:-0}"
    if [[ "$hits" == "0" ]]; then say "$src" "present, no staging host inside it"; else note "$src" "present and references a staging host $hits time(s)"; fi
  fi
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
  # Migration 0001 creates the whole schema in every D1 it builds, so "present"
  # says nothing about whether production actually uses these tables. Row counts
  # do. Owner CRM writes users, activities and — on a win — owners, so this is the
  # read that shows whether those writes collide with live content (#142).
  echo '  rows in the tables Owner CRM writes to:'
  for t in owners activities users admin_user_roles inquiries bookings properties; do
    printf '%s\n' "$TABLES" | grep -qx "$t" || continue
    n="$(d1 "SELECT count(*) AS n FROM $t" | head -1)"
    if [[ -z "$n" || "$n" == "__unreadable__" ]]; then
      printf '    %-24s %s\n' "$t" 'count unreadable — not the same as zero'
    else
      printf '    %-24s %s row(s)\n' "$t" "$n"
    fi
  done
  # P1 refuses to apply 0012 twice, and that refusal is only as good as this read.
fi
# Read on its own line because it is a separate query: if the inventory read fails,
# this one may still answer, and the silence of one read must not be reported as the
# silence of both.
MIGRATIONS="$(d1 "SELECT id, name FROM d1_migrations ORDER BY id")"
if [[ -z "$MIGRATIONS" || "$MIGRATIONS" == "__unreadable__" ]]; then
  note 'd1_migrations readout' 'no rows returned — the migration base is unverified'
else
  echo "  applied d1_migrations: $(printf '%s\n' "$MIGRATIONS" | sed '/^$/d' | tr '\n' ' ')"
  if printf '%s\n' "$MIGRATIONS" | grep -q '0012'; then
    note 'migration 0012' 'already recorded in production — P1 must not reapply it blind'
  fi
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
head_line '==> 6. production env: key names, plus the one value this gate exists to read'
# Next loads four env files and the higher-priority ones win. The first version of
# this section probed three key names copied out of the staging scripts and reported
# all three missing against a file holding 38 filled keys — the names were simply
# wrong, which is a worse failure than an alarm. So every key NAME is listed, and the
# one value read is RESTNEST_API_ORIGIN, because a staging-pointed setting there is
# the hazard this whole section exists to catch.
for candidate in .env .env.local .env.production .env.production.local; do
  f="$PROD_TREE/restnest-nextjs/$candidate"
  if [[ -f "$f" ]]; then
    say "$candidate" "$(grep -c '^[A-Za-z_][A-Za-z0-9_]*=' "$f" 2>/dev/null) key(s)"
  else
    say "$candidate" absent
  fi
done
KEYS="$(cat "$PROD_TREE"/restnest-nextjs/.env "$PROD_TREE"/restnest-nextjs/.env.local \
  "$PROD_TREE"/restnest-nextjs/.env.production "$PROD_TREE"/restnest-nextjs/.env.production.local \
  2>/dev/null | grep -o '^[A-Za-z_][A-Za-z0-9_]*=' | tr -d '=' | sort -u | tr '\n' ' ')"
printf '  key names across those files: %s\n' "$KEYS"
# No heredoc here on purpose: a quoted heredoc inside $( ) trips bash 3.2's quote
# parser, which is the shell a rehearsal runs under on macOS.
#
# The order below is Next's own. @next/env builds the list
# ['.env.production.local', '.env.local', '.env.production', '.env'] for a
# production build and assigns a key only while it is still undefined, so the
# FIRST file wins. The loop runs that list backwards, lowest priority first, and
# keeps overwriting so the last assignment it makes is the winning file. Breaking
# on the first match would hand the decision to .env — the rehearsal caught it.
# The first version also ordered .env.production lowest, which would have reported
# a staging host in .env.local as overridden by a prod host in .env.production: the
# opposite of the truth. An empty definition counts as a definition: dotenv yields
# "" and "" is not undefined, so it shadows the files below it, not the reverse.
origin_source=none
origin_value=''
for candidate in .env .env.production .env.local .env.production.local; do
  f="$PROD_TREE/restnest-nextjs/$candidate"
  [[ -f "$f" ]] || continue
  line="$(grep -m1 '^RESTNEST_API_ORIGIN=' "$f" 2>/dev/null)"
  [[ -n "$line" ]] || continue
  origin_source="$candidate"
  origin_value="$(printf '%s' "${line#*=}" | tr -d "\"'")"
done
say 'RESTNEST_API_ORIGIN defined in' "$origin_source"
if [[ -z "$origin_value" ]]; then
  note 'RESTNEST_API_ORIGIN in the Next files' 'unset or empty — the site falls back to the staging Worker host baked into restnest-nextjs/src/lib/restnest-api.ts, so a real enquiry is written to the STAGING database'
elif printf '%s' "$origin_value" | grep -q staging; then
  note 'RESTNEST_API_ORIGIN' "$origin_value — POINTS AT STAGING: real enquiries would land in the staging database"
else
  say 'RESTNEST_API_ORIGIN' "$origin_value"
fi

# The file walk above is only the build-time answer. A real process environment
# variable beats every file — @next/env assigns a key only while it is still
# undefined, and the standalone server inherits whatever systemd handed it.
# restnest-prod.service carries EnvironmentFile=/root/restnest-prod/.env.production,
# a DIFFERENT file from the Next app's own .env.production, so the winning runtime
# definition may live outside the directory just walked. Unit lines are scanned for the
# key NAME; only the RESTNEST_API_ORIGIN value is printed, and only when it is plainly a
# URL, because that hostname is the hazard and everything else stays unread.
origin_process=''
origin_process_source=''
origin_process_value=''
for unit in ${PROD_UNITS:-/etc/systemd/system/restnest-prod.service /lib/systemd/system/restnest-prod.service}; do
  [[ -f "$unit" ]] || continue
  direct="$(grep -m1 'Environment=.*RESTNEST_API_ORIGIN=' "$unit" 2>/dev/null)"
  if [[ -n "$direct" ]]; then
    origin_process="yes"
    origin_process_source="$unit Environment="
    origin_process_value="$(printf '%s' "$direct" | sed -n 's/.*RESTNEST_API_ORIGIN=\([^ "]*\).*/\1/p' | tr -d "\"'")"
    say 'unit sets the key inline' "$unit — this outvotes every Next env file"
    if printf '%s' "$origin_process_value" | grep -qE '^https?://[A-Za-z0-9.:/_-]+$'; then
      say 'unit value' "$origin_process_value"
    else
      say 'unit value' 'not a URL-shaped string — not printed'
    fi
  fi
  ef_lines="$(sed -n 's/^EnvironmentFile=//p' "$unit" 2>/dev/null)"
  if [[ -z "$ef_lines" ]]; then
    say 'unit EnvironmentFile' "$unit declares none — the process environment comes from inline Environment= lines only"
  fi
  for ef in $ef_lines; do
    # systemd's optional-prefix syntax is EnvironmentFile=-/path: the dash means
    # "ignore if missing", not part of the filename. Stripping it here is what made
    # the rehearsal's fixture (a dashless EnvironmentFile=) invisible to the first
    # version of this block, which matched '-|/path' and printed nothing at all.
    ef="${ef#-}"
    if [[ ! -f "$ef" ]]; then say "EnvironmentFile $ef" 'absent'; continue; fi
    ecount="$(grep -c '^[A-Za-z_][A-Za-z0-9_]*=' "$ef" 2>/dev/null)"; ecount="${ecount:-0}"
    has="$(grep -c '^RESTNEST_API_ORIGIN=' "$ef" 2>/dev/null)"; has="${has:-0}"
    if [[ "$has" == "0" ]]; then
      say "EnvironmentFile $ef" "$ecount key(s), RESTNEST_API_ORIGIN not defined there"
      continue
    fi
    origin_process="yes"
    origin_process_source="$ef (unit EnvironmentFile)"
    evalue="$(grep -m1 '^RESTNEST_API_ORIGIN=' "$ef" 2>/dev/null)"
    origin_process_value="$(printf '%s' "${evalue#*=}" | tr -d "\"'")"
    if [[ -z "$origin_process_value" ]]; then
      say "EnvironmentFile $ef" "defines RESTNEST_API_ORIGIN as empty — a process variable set to empty still shadows the Next files"
    elif printf '%s' "$origin_process_value" | grep -qE '^https?://[A-Za-z0-9.:/_-]+$'; then
      say "EnvironmentFile $ef" "RESTNEST_API_ORIGIN=$origin_process_value, $ecount key(s) total"
    else
      say "EnvironmentFile $ef" "defines the key with a value that is not URL-shaped — not printed, $ecount key(s) total"
    fi
  done
done
if [[ -n "$origin_process" ]]; then
  note 'RESTNEST_API_ORIGIN process environment' "defined by $origin_process_source — it wins over every Next env file, so the file answer above is not the runtime answer"
  if printf '%s' "$origin_process_value" | grep -q staging; then
    note 'runtime RESTNEST_API_ORIGIN' "$origin_process_value — POINTS AT STAGING: the unit outvotes the Next files, so real enquiries land in the staging database even with a correct .env.production"
  fi
fi

echo
echo "Preflight complete. $NOTES note(s) above are what Owner CRM still needs before it can run on production."
echo 'Nothing was written. Rerun any time; the only residue is one enquiry limiter window on this IP.'
exit 0
