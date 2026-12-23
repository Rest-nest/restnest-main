#!/usr/bin/env bash
# Apply the content-automation schema (worker/migrations/0008 + 0009) to the
# *staging* D1 database and read the schema back, so the content panel is known to
# have its tables before an admin opens it. Production is never a target: the
# database is hard-coded to restnest-staging and a name that looks like production
# is refused.
#
# Usage: bash scripts/content-db-migrate.sh
#   The Cloudflare API token is prompted for, never read from a file, never echoed.
#   Verify without applying: SKIP_APPLY=1 bash scripts/content-db-migrate.sh
#
# Why not `wrangler d1 migrations apply`: restnest-staging was populated from a
# Supabase export, and 0001-0007 were never recorded in wrangler's d1_migrations
# table. `migrations apply` would replay 0001 from scratch and abort on the first
# table that already exists, so this script runs the content files by name — both
# are idempotent (CREATE … IF NOT EXISTS, DROP INDEX IF EXISTS, INSERT … ON
# CONFLICT DO NOTHING) and so are safe to re-run.
set -euo pipefail

WORKER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../worker" && pwd)"
DATABASE="${STAGING_D1:-restnest-staging}"
# MIGRATION_FILE applies one named file only (it was the original contract, and
# re-running 0008 alone is still how a partial apply is repaired). By default both
# content migrations run in order, because 0009 changes an index 0008 creates and
# a database with only 0008 applied is a database where Generate 500s on retry.
if [[ -n "${MIGRATION_FILE:-}" ]]; then
  # Absolute, or relative to wherever the operator invoked the script — the apply
  # below happens inside worker/, so a repo-root path would otherwise vanish.
  case "$MIGRATION_FILE" in
    /*) MIGRATIONS=("$MIGRATION_FILE") ;;
    *) MIGRATIONS=("$PWD/$MIGRATION_FILE") ;;
  esac
else
  MIGRATIONS=("$WORKER_DIR/migrations/0008_content_automation.sql" "$WORKER_DIR/migrations/0009_content_job_requeue.sql")
fi
TABLES=(content_topics content_generation_jobs content_articles content_research_sources
  content_reviews content_article_revisions content_publication_jobs content_media
  content_automation_settings)
FAILED=0

if [[ "${DATABASE,,}" == *prod* || "${DATABASE,,}" == *"restnest-ca"* ]]; then
  echo "refusing to migrate $DATABASE: this script is staging-only" >&2
  exit 1
fi
for migration in "${MIGRATIONS[@]}"; do
  [[ -f "$migration" ]] || { echo "migration not found: $migration" >&2; exit 1; }
done
# Every wrangler call below runs inside worker/ so it reads the same
# wrangler.toml the deploy does — the D1 binding is resolved by name here, and a
# stray cwd could resolve a different account.
cd "$WORKER_DIR"

if [[ -z "${SKIP_APPLY:-}" && -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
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
BEFORE=$(d1 "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'content_%' ORDER BY name" || true)
EXISTING=$(printf '%s\n' "$BEFORE" | grep -c '^content_' || true)
printf '  %s content_* table(s) present\n' "$EXISTING"
if [[ "$EXISTING" == "${#TABLES[@]}" ]]; then
  echo "  the migration has already been applied; re-running it is a no-op"
fi

if [[ -z "${SKIP_APPLY:-}" ]]; then
  for migration in "${MIGRATIONS[@]}"; do
    echo "==> apply $(basename "$migration")"
    # Wrangler prints the statements it runs; a non-zero exit is the only signal
    # used here, because the transcript can contain nothing the panel depends on.
    if ! (cd "$WORKER_DIR" && npx wrangler d1 execute "$DATABASE" --remote --file="$migration"); then
      echo "  [FAIL] wrangler refused $migration" >&2
      exit 1
    fi
  done
else
  echo "==> SKIP_APPLY set: verifying only"
fi

echo "==> schema after"
AFTER=$(d1 "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'content_%' ORDER BY name" || true)
for table in "${TABLES[@]}"; do
  if printf '%s\n' "$AFTER" | grep -qx "$table"; then
    printf '  [ok  ] %-46s present\n' "$table"
  else
    printf '  [FAIL] %-46s missing\n' "$table"; FAILED=$((FAILED + 1))
  fi
done
# Indexes are not decoration: the queue is claimed through (status, created_at),
# and a missing one turns every claim into a table scan.
INDEX_COUNT=$(d1 "SELECT count(*) AS n FROM sqlite_master WHERE type='index' AND name LIKE 'idx_content_%'" | head -1)
check 'content indexes exist' 1 "$([[ "${INDEX_COUNT:-0}" -ge 6 ]] && echo 1 || echo 0)"
# 0009 is an index *change*, so a table count cannot prove it ran. Without this
# predicate a topic that has already produced one job can never be queued again.
INDEX_SQL=$(d1 "SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_content_jobs_idempotency'" | tr '\n' ' ')
check 'the job key is unique only while pending' 1 \
  "$(printf '%s' "$INDEX_SQL" | grep -qE "IS NOT NULL AND .status. IN \('queued', 'running'\)" && echo 1 || echo 0)"
printf '  index: %s\n' "${INDEX_SQL:0:150}"

echo "==> the seeded settings row"
SEED=$(d1 "SELECT weekly_target, approval_required, generation_enabled, default_language FROM content_automation_settings WHERE id='default'" | head -1)
check 'one settings row' 1 "$(printf '%s\n' "$SEED" | grep -c '|' || true)"
check 'weekly target'   5 "$(printf '%s' "$SEED" | cut -d'|' -f1)"
check 'approval required' 1 "$(printf '%s' "$SEED" | cut -d'|' -f2)"
check 'generation stays off' 0 "$(printf '%s' "$SEED" | cut -d'|' -f3)"
check 'default language' en "$(printf '%s' "$SEED" | cut -d'|' -f4)"

# ADR-004 on the real database, not just in the migration text: turning approval
# off has to fail here, or the constraint did not survive the deploy.
echo "==> ADR-004: approval_required cannot be switched off"
if npx wrangler d1 execute "$DATABASE" --remote --command \
  "UPDATE content_automation_settings SET approval_required = 0 WHERE id = 'default'" >/dev/null 2>&1; then
  echo '  [FAIL] the database accepted approval_required = 0'; FAILED=$((FAILED + 1))
else
  echo '  [ok  ] the CHECK constraint refused it'
fi
check 'approval_required is still 1' 1 \
  "$(d1 "SELECT approval_required FROM content_automation_settings WHERE id='default'" | head -1)"

echo "==> nothing else was written"
for table in "${TABLES[@]}"; do
  printf '  %-32s %s row(s)\n' "$table" "$(d1 "SELECT count(*) AS n FROM $table" | head -1)"
done

echo
if [[ "$FAILED" == 0 ]]; then
  echo "content tables are ready on $DATABASE"
  echo "next: bash scripts/deploy-worker.sh"
else
  echo "$FAILED check(s) failed — do not point the panel at this database yet"
  exit 1
fi
