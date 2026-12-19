#!/usr/bin/env bash
# Apply the Owner CRM schema (worker/migrations/0012_owner_crm.sql) to the
# PRODUCTION D1 (restnest-prod-content) and read it back — the D-024 path, where
# the CRM runs on the production Worker exactly as it does on staging.
#
# This is the first production write in the Owner CRM program, so it is gated:
#   PROD_CRM_GO=1 bash scripts/crm-db-migrate-prod.sh
# Without PROD_CRM_GO the script prints what it would do and exits 1 without
# touching anything. Staging is never a target: a database name that reads like
# staging is refused, the same way scripts/crm-db-migrate.sh refuses prod names.
#
# Usage:
#   PROD_CRM_GO=1 bash scripts/crm-db-migrate-prod.sh     # dump, apply, verify
#   SKIP_APPLY=1 PROD_CRM_GO=1 bash scripts/crm-db-migrate-prod.sh   # verify only
#   DUMP_ONLY=1 bash scripts/crm-db-migrate-prod.sh        # take the rollback dump and stop
#
# Before it writes a single row it exports the whole production database to a
# timestamped .sql file under /root/scratch (wrangler's export is SQL text no
# matter what extension the path carries), locks it to 0600, and prints the
# command that restores it. That dump is the rollback for this step: the three CRM
# tables are new, so dropping them returns production to exactly what it was.
#
# The dump holds production rows, so it is handled as a secret: mode 0600, and this
# script never prints its contents. Deleting it later is a step of the phase.
#
# The Cloudflare API token is prompted for, never read from a file, never echoed.
# It needs D1 read + execute on restnest-prod-content (the extended phase-6 token).
#
# What lands: crm_agents, crm_agent_cities, crm_clients, their indexes, and the
# CHECK constraints that the verification below proves on the live database
# rather than in the migration text. What does NOT land: any Supabase row, any
# content-automation row, and any change to the tables the live site reads.
set -uo pipefail
# Files this script creates hold production rows; create them private from the first
# byte instead of opening them world-readable and chmod-ing afterwards.
umask 077

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKER_DIR="$REPO_ROOT/worker"
PROD_TOML="$WORKER_DIR/wrangler.prod.toml"
DATABASE="${PROD_D1:-restnest-prod-content}"
MIGRATIONS=("$WORKER_DIR/migrations/0012_owner_crm.sql")
TABLES=(crm_agents crm_agent_cities crm_clients)
DUMP_DIR="${DUMP_DIR:-/root/scratch}"
FAILED=0
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_FILE="$DUMP_DIR/restnest-prod-content-before-crm-$STAMP.sql"
DUMP_LOG="$DUMP_FILE.export.log"

# macOS ships shasum, Debian ships sha256sum; the dump sha is evidence, so it has to
# work on whichever machine the run happens on.
sha_of() { # <file>
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# The permission string, without ls's trailing "@" (macOS xattr) or "+" (ACL) — those
# mark metadata, not mode bits, and comparing them to "-rw-------" would fail a
# correctly locked file. GNU stat is tried first because macOS stat -f means
# something else entirely.
mode_of() { # <file>
  stat -c '%A' "$1" 2>/dev/null || stat -f '%Sp' "$1" 2>/dev/null \
    || ls -l "$1" | awk '{print $1}' | sed 's/[@+]$//'
}

echo "PRODUCTION Owner CRM schema migration — database $DATABASE, started $(date -u +%FT%TZ)"
echo "  this writes to production. D-024 gate: PROD_CRM_GO must be 1."
echo

lower_db="$(printf '%s' "$DATABASE" | tr '[:upper:]' '[:lower:]')"
if [[ "$lower_db" == *"staging"* || "$lower_db" == "restnest-staging" ]]; then
  echo "refusing to migrate $DATABASE: this script is production-only — use scripts/crm-db-migrate.sh" >&2
  exit 1
fi
if [[ "$lower_db" != *prod* ]]; then
  echo "refusing to migrate $DATABASE: the name does not read like a production database" >&2
  exit 1
fi
for migration in "${MIGRATIONS[@]}"; do
  [[ -f "$migration" ]] || { echo "migration not found: $migration" >&2; exit 1; }
done
[[ -f "$PROD_TOML" ]] || { echo "prod worker config missing: $PROD_TOML" >&2; exit 1; }
command -v npx >/dev/null || { echo "npx not on PATH" >&2; exit 1; }

if [[ -z "${PROD_CRM_GO:-}" && -z "${DUMP_ONLY:-}" ]]; then
  echo "NO-GO: set PROD_CRM_GO=1 to run this against production."
  echo "  planned writes: $DATABASE <- $(basename "${MIGRATIONS[0]}") (CREATE ... IF NOT EXISTS)"
  echo "  planned reads:  sqlite_master, row counts, three probe inserts that are deleted again"
  echo "  rollback:       the dump this script takes before it applies"
  exit 1
fi

cd "$WORKER_DIR"
if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  read -rsp "Cloudflare API token (D1 read/execute on $DATABASE, input hidden): " CLOUDFLARE_API_TOKEN
  echo
fi
export CLOUDFLARE_API_TOKEN

# One query, printed as "col|col" rows. A rejected command prints nothing, which
# the callers below turn into a FAIL rather than a false pass.
d1() { # <sql>
  npx wrangler d1 execute "$DATABASE" --remote -c wrangler.prod.toml --json --command "$1" 2>/dev/null \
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

# ---- 1. the rollback dump, before anything is written -----------------------
echo "==> 1. dump $DATABASE to $DUMP_FILE"
mkdir -p "$DUMP_DIR" 2>/dev/null || true
if ! npx wrangler d1 export "$DATABASE" --remote -y -c wrangler.prod.toml --output="$DUMP_FILE" >"$DUMP_LOG" 2>&1; then
  echo "  [FAIL] wrangler refused the export — nothing was written, see $DUMP_LOG" >&2
  tail -3 "$DUMP_LOG" >&2
  exit 1
fi
if [[ ! -s "$DUMP_FILE" ]]; then
  echo "  [FAIL] the export produced an empty file — refusing to migrate without a rollback" >&2
  exit 1
fi
# The dump is production data: make it readable only by this user, then prove it
# rather than trusting the chmod. A rollback file the whole box can read is the
# exposure KNOWN_ISSUES #143 is about, so a failure here stops the run before the
# first write instead of scoring a check.
chmod 600 "$DUMP_FILE" "$DUMP_LOG" 2>/dev/null || true
DUMP_MODE="$(mode_of "$DUMP_FILE")"
if [[ "$DUMP_MODE" != "-rw-------" ]]; then
  echo "  [FAIL] the dump is mode $DUMP_MODE, not 0600 — refusing to write to production until it is private" >&2
  echo "         fix: chmod 600 $DUMP_FILE $DUMP_LOG" >&2
  exit 1
fi
DUMP_SCHEMA="$(grep -c 'CREATE TABLE' "$DUMP_FILE" 2>/dev/null || true)"
if [[ -z "$DUMP_SCHEMA" || "$DUMP_SCHEMA" == "0" ]]; then
  echo "  [FAIL] the dump carries no CREATE TABLE lines — it is contents, not a rollback" >&2
  exit 1
fi
DUMP_SHA="$(sha_of "$DUMP_FILE")"
printf '  dump: %s bytes, mode %s, %s CREATE TABLE, sha256 %s\n' "$(wc -c < "$DUMP_FILE" | tr -d ' ')" "$DUMP_MODE" "$DUMP_SCHEMA" "${DUMP_SHA:0:16}"
printf '  on disk: %s\n' "$(ls -l "$DUMP_FILE" | awk '{print $1" "$5" "$6" "$7" "$8}')"
echo "  undo the schema this script adds: DROP TABLE crm_clients; DROP TABLE crm_agent_cities; DROP TABLE crm_agents;"
echo "  restore the dump instead (adds rows, does NOT drop what this script created): npx wrangler d1 execute $DATABASE --remote -y -c wrangler.prod.toml --file=$DUMP_FILE"
if [[ -n "${DUMP_ONLY:-}" ]]; then
  echo "==> DUMP_ONLY set: stopping here, no migration applied"
  exit 0
fi

# ---- 2. what production believes it has already applied ---------------------
echo "==> 2. migration bookkeeping already on the database"
MIG_ROWS="$(d1 "SELECT id FROM d1_migrations ORDER BY id" | tr '\n' ' ')"
if [[ -z "$MIG_ROWS" ]]; then
  echo "  d1_migrations reads empty or unreadable — applying by file name, which is idempotent"
else
  echo "  recorded: $MIG_ROWS"
fi
BEFORE=$(d1 "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'crm_%' ORDER BY name")
EXISTING=$(printf '%s\n' "$BEFORE" | sed '/^$/d' | grep -c '^crm_' || true)
printf '  crm_* tables present before: %s\n' "${EXISTING:-0}"
if [[ "${EXISTING:-0}" == "${#TABLES[@]}" ]]; then
  echo "  the migration has already been applied; re-running it is a no-op"
fi

# ---- 3. apply ----------------------------------------------------------------
if [[ -z "${SKIP_APPLY:-}" ]]; then
  for migration in "${MIGRATIONS[@]}"; do
    echo "==> 3. apply $(basename "$migration") to $DATABASE"
    if ! npx wrangler d1 execute "$DATABASE" --remote -y -c wrangler.prod.toml --file="$migration"; then
      echo "  [FAIL] wrangler refused $migration — production may be partway; the dump above is the rollback" >&2
      exit 1
    fi
  done
  # `d1 execute --file` applies SQL but never writes d1_migrations — that ledger belongs
  # to `wrangler d1 migrations apply`, which this script deliberately does not use (it
  # applies every pending file; here exactly one file is the sanctioned write). Record
  # the row ourselves so re-runs stay idempotent and the QA gate's B/H sections read
  # 0012 as applied. -y: a remote write must never hang on a prompt.
  echo "==> 3b. record the ledger row wrangler's migrations apply would have written"
  for migration in "${MIGRATIONS[@]}"; do
    mname="$(basename "$migration")"
    ledger_out="$(npx wrangler d1 execute "$DATABASE" --remote -y -c wrangler.prod.toml --command \
      "INSERT OR IGNORE INTO d1_migrations (id, name, applied_at) VALUES ((SELECT COALESCE(MAX(id),0)+1 FROM d1_migrations), '$mname', strftime('%Y-%m-%d %H:%M:%S','now'))" 2>&1)" \
      || { echo "  [FAIL] could not record $mname in d1_migrations — schema applied but unrecorded" >&2
           echo "$ledger_out" | tail -3 >&2
           exit 1; }
    check 'ledger records the migration' '1' "$(d1 "SELECT COUNT(*) FROM d1_migrations WHERE name='$mname'")"
  done
else
  echo "==> 3. SKIP_APPLY set: verifying only"
fi

# ---- 4. read the schema back -------------------------------------------------
echo "==> 4. schema after"
AFTER=$(d1 "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'crm_%' ORDER BY name")
for table in "${TABLES[@]}"; do
  if printf '%s\n' "$AFTER" | grep -qx "$table"; then
    printf '  [ok  ] %-46s present\n' "$table"
  else
    printf '  [FAIL] %-46s missing\n' "$table"; FAILED=$((FAILED + 1))
  fi
done

INDEX_COUNT=$(d1 "SELECT count(*) AS n FROM sqlite_master WHERE type='index' AND name LIKE 'idx_crm_%'" | head -1)
check 'crm indexes exist' 1 "$([[ "${INDEX_COUNT:-0}" -ge 7 ]] && echo 1 || echo 0)"
FIRST_CALL_SQL=$(d1 "SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_crm_agent_cities_first_call'" | tr '\n' ' ')
check 'first-call uniqueness is a partial index' 1 "$(printf '%s' "$FIRST_CALL_SQL" | grep -q 'WHERE' && echo 1 || echo 0)"

# The same probe design as staging: a real row is written and read back, because
# SQLite never evaluates CHECK for a statement that writes nothing. Each probe id
# is marked, cleared before and cleared after, so production keeps no residue.
echo "==> 5. CHECK constraints on the live production database"
PROBE_IDS="'__crm_probe_valid__', '__crm_probe_status__', '__crm_probe_stage__'"
npx wrangler d1 execute "$DATABASE" --remote -y -c wrangler.prod.toml --command \
  "DELETE FROM crm_clients WHERE id IN ($PROBE_IDS)" >/dev/null 2>&1 || true
probe_write() { # <probe-id> <column> <value> -> prints rows that landed (0 or 1)
  npx wrangler d1 execute "$DATABASE" --remote -y -c wrangler.prod.toml --command \
    "INSERT INTO crm_clients (id, first_name, $2) VALUES ('$1', 'probe', '$3')" >/dev/null 2>&1 || true
  if [[ "$(d1 "SELECT count(*) AS n FROM crm_clients WHERE id = '$1'" | head -1)" == "1" ]]; then echo 1; else echo 0; fi
}
check 'a valid status write lands (probe control)' 1 "$(probe_write '__crm_probe_valid__' status 'active')"
check 'status = bogus refused (0 rows land)' 0 "$(probe_write '__crm_probe_status__' status 'bogus')"
check 'stage = bogus refused (0 rows land)' 0 "$(probe_write '__crm_probe_stage__' stage 'bogus')"
npx wrangler d1 execute "$DATABASE" --remote -y -c wrangler.prod.toml --command \
  "DELETE FROM crm_clients WHERE id IN ($PROBE_IDS)" >/dev/null 2>&1 || true
check 'no probe row survived' 0 "$(d1 "SELECT count(*) AS n FROM crm_clients WHERE id IN ($PROBE_IDS)" | head -1)"

echo "==> 6. row counts (seeding is a separate, explicitly run step)"
for table in "${TABLES[@]}"; do
  printf '  %-32s %s row(s)\n' "$table" "$(d1 "SELECT count(*) AS n FROM $table" | head -1)"
done

echo
if [[ "$FAILED" == 0 ]]; then
  echo "Owner CRM tables are live on $DATABASE."
  echo "  rollback of this step: DROP TABLE crm_clients; DROP TABLE crm_agent_cities; DROP TABLE crm_agents;"
  echo "  (the two child tables first — both reference crm_agents; the dump above is the belt)"
  echo "next: bash scripts/deploy-worker-prod.sh   # the Worker that serves /crm/* against this database"
else
  echo "$FAILED check(s) failed — do not deploy the CRM routes against this database yet"
  echo "  dump for rollback: $DUMP_FILE"
  exit 1
fi
