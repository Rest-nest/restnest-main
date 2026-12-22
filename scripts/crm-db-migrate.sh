#!/usr/bin/env bash
# Apply the Owner CRM schema (worker/migrations/0012_owner_crm.sql and
# 0013_owner_crm_photographers.sql) to the *staging* D1 database and read the
# schema back, so the Owner CRM module is
# known to have its tables before the Worker routes are deployed. Production is
# never a target: the database is hard-coded to restnest-staging and a name that
# looks like production is refused.
#
# Usage: bash scripts/crm-db-migrate.sh
#   The Cloudflare API token is prompted for, never read from a file, never echoed.
#   Verify an already-migrated database without applying:
#     SKIP_APPLY=1 bash scripts/crm-db-migrate.sh
#   SKIP_APPLY still needs the token and still touches the database twice: the
#   checks read the live schema, and the CHECK probe inserts a probe row and deletes
#   it again. No CRM or content row is left behind either way.
#
# Why not `wrangler d1 migrations apply`: restnest-staging was populated from a
# Supabase export and 0001-0007 were never recorded in wrangler's d1_migrations
# table, so `migrations apply` would replay 0001 and abort. This script runs the
# file by name; both files are idempotent (CREATE … IF NOT EXISTS) and safe to re-run.
# Same contract as scripts/content-db-migrate.sh.
set -euo pipefail

WORKER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../worker" && pwd)"
DATABASE="${STAGING_D1:-restnest-staging}"
MIGRATIONS=("$WORKER_DIR/migrations/0012_owner_crm.sql" "$WORKER_DIR/migrations/0013_owner_crm_photographers.sql")
TABLES=(crm_agents crm_agent_cities crm_clients crm_photographers)
FAILED=0

if [[ "${DATABASE,,}" == *prod* || "${DATABASE,,}" == *"restnest-ca"* ]]; then
  echo "refusing to migrate $DATABASE: this script is staging-only" >&2
  exit 1
fi
for migration in "${MIGRATIONS[@]}"; do
  [[ -f "$migration" ]] || { echo "migration not found: $migration" >&2; exit 1; }
done
# Every wrangler call runs inside worker/ so it reads the same wrangler.toml the
# deploy does — the D1 binding is resolved by name here.
cd "$WORKER_DIR"

if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  read -rsp 'Cloudflare API token (D1 execute on restnest-staging, input hidden): ' CLOUDFLARE_API_TOKEN
  echo
fi
export CLOUDFLARE_API_TOKEN

# One query, printed as "col|col" rows. A rejected command prints nothing, which
# the callers below turn into a FAIL rather than a false pass.
d1() { # <sql>
  npx wrangler d1 execute "$DATABASE" --remote --json --command "$1" 2>/dev/null \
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

check() { # <label> <expected> <actual>
  if [[ "$2" == "$3" ]]; then printf '  [ok  ] %-46s %s\n' "$1" "$3"
  else printf '  [FAIL] %-46s got %s want %s\n' "$1" "$3" "$2"; FAILED=$((FAILED + 1)); fi
}

echo "==> database $DATABASE, before"
BEFORE=$(d1 "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'crm_%' ORDER BY name" || true)
EXISTING=$(printf '%s\n' "$BEFORE" | grep -c '^crm_' || true)
printf '  %s crm_* table(s) present\n' "$([[ "$BEFORE" == "" ]] && echo 0 || echo "$EXISTING")"
if [[ "$EXISTING" == "${#TABLES[@]}" ]]; then
  echo "  the migration has already been applied; re-running it is a no-op"
fi

if [[ -z "${SKIP_APPLY:-}" ]]; then
  for migration in "${MIGRATIONS[@]}"; do
    echo "==> apply $(basename "$migration")"
    if ! npx wrangler d1 execute "$DATABASE" --remote --file="$migration"; then
      echo "  [FAIL] wrangler refused $migration" >&2
      exit 1
    fi
  done
else
  echo "==> SKIP_APPLY set: verifying only"
fi

echo "==> schema after"
AFTER=$(d1 "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'crm_%' ORDER BY name" || true)
for table in "${TABLES[@]}"; do
  if printf '%s\n' "$AFTER" | grep -qx "$table"; then
    printf '  [ok  ] %-46s present\n' "$table"
  else
    printf '  [FAIL] %-46s missing\n' "$table"; FAILED=$((FAILED + 1))
  fi
done

# Indexes are not decoration: lists filter through (status, stage, city, due)
# and the routing queue is claimed through the partial index.
INDEX_COUNT=$(d1 "SELECT count(*) AS n FROM sqlite_master WHERE type='index' AND name LIKE 'idx_crm_%'" | head -1)
check 'crm indexes exist' 1 "$([[ "${INDEX_COUNT:-0}" -ge 7 ]] && echo 1 || echo 0)"

# The partial unique index is what keeps "at most one first-call agent per city"
# true on the real database, not just in the migration text.
FIRST_CALL_SQL=$(d1 "SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_crm_agent_cities_first_call'" | tr '\n' ' ')
check 'first-call uniqueness is a partial index' 1 \
  "$(printf '%s' "$FIRST_CALL_SQL" | grep -q 'WHERE' && echo 1 || echo 0)"
printf '  index: %s\n' "${FIRST_CALL_SQL:0:150}"

# 0013 lands the photographer directory the Team view manages. Asserted by name
# rather than by raising the index count above, so a failure says which migration
# did not land instead of reporting a number nobody can read.
PHOTO_INDEX=$(d1 "SELECT count(*) AS n FROM sqlite_master WHERE type='index' AND name='idx_crm_photographers_active'" | head -1)
check '0013 photographer index exists' 1 "$([[ "${PHOTO_INDEX:-0}" -ge 1 ]] && echo 1 || echo 0)"

# ACR: the enum columns are constrained on the real database, not just in the
# migration text. The first version of this probe was an UPDATE of a nonexistent
# id, and SQLite does not evaluate CHECK constraints for a statement that writes
# no rows — it could never have tripped, so it printed FAIL against a correctly
# migrated database. Each probe below writes a real row and reads the table back,
# so the verdict comes from the data rather than from wrangler's exit code, and the
# valid write acts as the control that proves the read can see acceptance at all.
echo "==> CHECK constraints on the real database"
PROBE_IDS="'__crm_probe_valid__', '__crm_probe_status__', '__crm_probe_stage__'"
# Clear first: a probe row left by an interrupted run would make the next insert
# fail on the primary key, and the read would then report "0 rows landed" for the
# control — a false pass for the two bogus probes.
npx wrangler d1 execute "$DATABASE" --remote --command \
  "DELETE FROM crm_clients WHERE id IN ($PROBE_IDS)" >/dev/null 2>&1 || true
probe_write() { # <probe-id> <column> <value> -> prints rows that landed (0 or 1)
  npx wrangler d1 execute "$DATABASE" --remote --command \
    "INSERT INTO crm_clients (id, first_name, $2) VALUES ('$1', 'probe', '$3')" >/dev/null 2>&1 || true
  if [[ "$(d1 "SELECT count(*) AS n FROM crm_clients WHERE id = '$1'" | head -1)" == "1" ]]; then
    echo 1
  else
    echo 0
  fi
}
check 'a valid status write lands (probe control)' 1 \
  "$(probe_write '__crm_probe_valid__' status 'active')"
check 'status = bogus refused (0 rows land)' 0 \
  "$(probe_write '__crm_probe_status__' status 'bogus')"
check 'stage = bogus refused (0 rows land)' 0 \
  "$(probe_write '__crm_probe_stage__' stage 'bogus')"
npx wrangler d1 execute "$DATABASE" --remote --command \
  "DELETE FROM crm_clients WHERE id IN ($PROBE_IDS)" >/dev/null 2>&1 || true

echo "==> row counts (seeding is a separate, explicitly run step)"
for table in "${TABLES[@]}"; do
  printf '  %-32s %s row(s)\n' "$table" "$(d1 "SELECT count(*) AS n FROM $table" | head -1)"
done

echo
if [[ "$FAILED" == 0 ]]; then
  echo "Owner CRM tables are ready on $DATABASE"
  echo "next: bash scripts/deploy-worker.sh"
else
  echo "$FAILED check(s) failed — do not point the CRM routes at this database yet"
  exit 1
fi