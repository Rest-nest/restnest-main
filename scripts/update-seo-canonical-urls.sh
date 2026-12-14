#!/usr/bin/env bash
# Rewrite the staging D1 `seo_settings.canonical_url` column from an absolute production URL to a
# path, so the public site resolves the canonical against the origin the build was made with instead
# of emitting the live site's URL from a preview.
#
# Why the column and not the code alone: buildMetadataFromSEO (restnest-nextjs/src/lib/seo.ts) is
# the only place a stored canonical_url can reach the document, and it feeds one value to both
# <link rel="canonical"> and og:url. It used to read `seo?.canonical_url || ...`, so whatever the
# column held went out verbatim. Measured over GET /api/seo-settings on 2026-12-13: 47 rows, 47
# absolute production canonicals, 0 relative, 0 null. A preview build therefore told search engines
# that every one of its pages lived on restnest.ca, and no value of NEXT_PUBLIC_SITE_URL could
# reach it -- src/lib/site-url.js resolves the origin, but it never saw this column.
#
# Why a path and not the staging origin: a host and a port baked into 47 rows is wrong the moment
# the preview moves, which is the defect class DECISIONS.md D-013 exists to prevent. A path follows
# the build. src/lib/site-url.js and the toAbsoluteUrl() wrap in seo.ts make a path correct, and an
# absolute value still passes through untouched, so a row an operator later edits in the admin SPA
# keeps working either way.
#
# Two derivations are cross-checked before anything is written: for a row that has a page_path, the
# stored canonical minus the origin must equal the page_path. If they disagree the row is not what
# it looks like and the script refuses rather than guessing. The homepage is the one legal
# difference -- its canonical is the origin plus '/' , which strips to an empty string.
#
# The Cloudflare API token is prompted for, never read from a file, never echoed.
#
# Usage:
#   DRY_RUN=1 bash scripts/update-seo-canonical-urls.sh    # read + print, write nothing
#   ssh -t restnest bash /root/restnest-main/scripts/update-seo-canonical-urls.sh
#   SHOW_ROLLBACK_COMMAND=1 bash scripts/update-seo-canonical-urls.sh   # also prints the undo command
#
# The end of a successful run prints the rollback file's path, never a command that would apply it.
# SHOW_ROLLBACK_COMMAND=1 opts in to the command as well; it changes nothing else about the run. The
# gate for that is in restnest-nextjs/src/lib/site-url.test.mjs, so an edit that puts the live-fire
# line back into the unconditional tail fails the suite rather than going unnoticed.
#
# After it runs, the preview must be rebuilt: canonical is resolved during the build for a
# prerendered page, so the database is right and the served <head> is still the old one until
# scripts/deploy-preview.sh runs again. The script says so at the end rather than doing it, because
# a rebuild restarts a service and that is a separate decision.
set -euo pipefail

WORKER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../worker" && pwd)"
REPO_ROOT="$(cd "$WORKER_DIR/.." && pwd)"
DATABASE="${STAGING_D1:-restnest-staging}"
BACKUP_DIR="${BACKUP_DIR:-/root/backups}"
PRODUCTION_ORIGIN="${PRODUCTION_ORIGIN:-https://restnest.ca}"
PREVIEW_URL="${PREVIEW_URL:-http://127.0.0.1:3001/management}"

# Lowercased with tr rather than ${DATABASE,,}: the sibling script uses the bash-4 parameter
# expansion, and /bin/bash on a Mac is 3.2, where that expansion is a syntax error. A script that
# cannot be run against a fake wrangler on the workstation is a script that reaches the server
# untested, so it stays inside bash 3.
DATABASE_LOWER="$(printf '%s' "$DATABASE" | tr '[:upper:]' '[:lower:]')"
case "$DATABASE_LOWER" in
  *prod*|*restnest-ca*|*"restnest.ca"*)
    echo "refusing to write $DATABASE: this script is staging-only" >&2
    exit 1
    ;;
esac

# Wrangler resolves the D1 binding from worker/wrangler.toml, so a stray cwd could point it at a
# different database or account.
cd "$WORKER_DIR"

if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  if [[ ! -t 0 ]]; then
    echo "no CLOUDFLARE_API_TOKEN and stdin is not a terminal." >&2
    echo "run it interactively so the token can be typed: ssh -t restnest bash $0" >&2
    exit 1
  fi
  read -rsp 'Cloudflare API token (D1 execute on '"$DATABASE"', input hidden): ' CLOUDFLARE_API_TOKEN
  echo
fi
export CLOUDFLARE_API_TOKEN

# --no-install rather than a bare `npx wrangler`: the box has a global wrangler at /usr/bin, and
# letting npx fetch one from the registry puts a download in the middle of a data change on a path
# that has already been measured as lossy. Fail early if it does not resolve.
if ! npx --no-install wrangler --version >/dev/null 2>&1; then
  echo "refusing to continue: 'npx --no-install wrangler' does not resolve" >&2
  exit 1
fi

d1_raw() { # <sql>
  npx --no-install wrangler d1 execute "$DATABASE" --remote --json --command "$1" 2>/dev/null
}

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_JSON="$BACKUP_DIR/seo-canonical-before-$STAMP.json"
AFTER_JSON="$BACKUP_DIR/seo-canonical-after-$STAMP.json"
PLAN_TSV="$BACKUP_DIR/seo-canonical-plan-$STAMP.tsv"
# The new updated_at per row, kept apart from the plan because the plan's fourth column is the
# canonical and a reader that wanted the stamp had to parse it back out of the UPDATE SQL. The
# first apply on 2026-12-13 read back only id, page_path and canonical_url, so the timestamp half of
# the same statement was never observed -- it is written by a statement whose canonical effect was
# proven, but "written by a proven statement" is not the same as "read back and compared".
STAMPS_TSV="$BACKUP_DIR/seo-canonical-stamps-$STAMP.tsv"
UPDATE_SQL="$BACKUP_DIR/seo-canonical-update-$STAMP.sql"
ROLLBACK_SQL="$BACKUP_DIR/seo-canonical-rollback-$STAMP.sql"

echo "==> read every seo_settings row from $DATABASE"
if ! d1_raw "SELECT id, page_path, canonical_url, updated_at FROM seo_settings ORDER BY page_path, id" > "$BACKUP_JSON"; then
  echo "  [FAIL] wrangler refused the read - nothing was written" >&2
  exit 1
fi
ROWS_READ="$(python3 -c 'import json,sys
sys.stdout.reconfigure(encoding="utf-8")
raw=open(sys.argv[1],encoding="utf-8").read()
p=json.loads(raw[raw.find("["):])
if not p or not p[0].get("success", True):
    print(-1); sys.exit(0)
print(len(p[0].get("results") or []))' "$BACKUP_JSON")"
printf '  rows read: %s\n' "$ROWS_READ"
if [[ "$ROWS_READ" == "-1" ]]; then
  echo "  [FAIL] the read came back unsuccessful - nothing was written" >&2
  exit 1
fi
if [[ "$ROWS_READ" == "0" ]]; then
  echo "  [FAIL] zero rows: an empty table is not this migration's precondition" >&2
  exit 1
fi

echo "==> derive a path for every row from the row as read"
BACKUP_JSON="$BACKUP_JSON" PLAN_TSV="$PLAN_TSV" STAMPS_TSV="$STAMPS_TSV" UPDATE_SQL="$UPDATE_SQL" ROLLBACK_SQL="$ROLLBACK_SQL" \
PRODUCTION_ORIGIN="$PRODUCTION_ORIGIN" \
python3 - "$BACKUP_JSON" <<'PY'
import json, os, re, sys
from datetime import datetime, timezone
sys.stdout.reconfigure(encoding="utf-8")

raw = open(sys.argv[1], encoding="utf-8").read()
payload = json.loads(raw[raw.find("["):])
rows = payload[0].get("results") or []
origin = os.environ["PRODUCTION_ORIGIN"]
now = datetime.now(timezone.utc)


def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, int):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def stamp(shape):
    """Preserve the timestamp shape the row already uses, as update-management-seo.sh does.

    A bare 'YYYY-MM-DD' would silently drop the time of the change, and dropping a '+00:00'
    suffix would leave a naive timestamp that JS reads as local time, so the admin panel would
    show this edit at the wrong hour.
    """
    shape = shape or ""
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", shape):
        return now.strftime("%Y-%m-%d")
    fmt = "%Y-%m-%d %H:%M:%S" if " " in shape else "%Y-%m-%dT%H:%M:%S"
    out = now.strftime(fmt)
    if "." in shape:
        digits = re.search(r"\.(\d+)", shape).group(1)
        out += "." + f"{now.microsecond:06d}"[: len(digits)]
    suffix = re.search(r"(Z|[+-]\d{2}(?::?\d{2})?)$", shape)
    if suffix:
        out += suffix.group(1)
    return out


plan, updates, rollbacks, skipped, refused = [], [], [], [], []
for row in rows:
    cid = str(row.get("id"))
    canon = row.get("canonical_url")
    page_path = row.get("page_path")
    if not isinstance(canon, str) or not canon.startswith(origin):
        # Already relative, already null, or already on another origin. Reported, never touched:
        # the statement's own WHERE clause would skip them too, but saying so is clearer.
        skipped.append((cid, page_path, canon))
        continue
    stripped = canon[len(origin):]
    if ";" in stripped or ";" in str(page_path or ""):
        refused.append((cid, "a semicolon in the path would break statement splitting"))
        continue
    if page_path:
        if stripped.rstrip("/") != str(page_path).rstrip("/"):
            refused.append((cid, "canonical_url %r does not end with page_path %r" % (canon, page_path)))
            continue
        target = str(page_path) if str(page_path).startswith("/") else "/" + str(page_path)
    else:
        # An entity row (blog, property): page_path is NULL, so the only source for the path is
        # the canonical itself. Nulling these instead would make every one of them claim the
        # homepage as canonical, because getEntityMetadata passes no fallback path.
        target = stripped
    if not target.startswith("/"):
        target = "/" + target
    if origin in target:
        refused.append((cid, "the derived path still contains the origin"))
        continue
    new_stamp = stamp(str(row.get("updated_at") or ""))
    plan.append((cid, str(page_path or ""), canon, target, new_stamp))
    # The WHERE names the row twice: by id, and by the value it was read with, so a row that has
    # since been re-pointed by someone else is not silently rewritten.
    updates.append(
        "UPDATE seo_settings\n"
        "   SET canonical_url = %s,\n"
        "       updated_at = %s\n"
        " WHERE id = %s AND canonical_url = %s;" % (q(target), q(new_stamp), q(cid), q(canon))
    )
    rollbacks.append(
        "UPDATE seo_settings\n"
        "   SET canonical_url = %s,\n"
        "       updated_at = %s\n"
        " WHERE id = %s AND canonical_url = %s;" % (q(canon), q(row.get("updated_at")), q(cid), q(target))
    )

with open(os.environ["PLAN_TSV"], "w", encoding="utf-8") as fh:
    for cid, pp, before, after, _ in plan:
        fh.write("%s\t%s\t%s\t%s\n" % (cid, pp, before, after))
with open(os.environ["STAMPS_TSV"], "w", encoding="utf-8") as fh:
    for cid, _pp, _before, _target, new_stamp in plan:
        fh.write("%s\t%s\n" % (cid, new_stamp))
with open(os.environ["UPDATE_SQL"], "w", encoding="utf-8") as fh:
    fh.write("\n".join(updates) + ("\n" if updates else ""))
with open(os.environ["ROLLBACK_SQL"], "w", encoding="utf-8") as fh:
    fh.write("\n".join(rollbacks) + ("\n" if rollbacks else ""))

print("  rows read:      %d" % len(rows))
print("  to rewrite:     %d" % len(plan))
print("  untouched:      %d (already relative, null or on another origin)" % len(skipped))
print("  refused:        %d" % len(refused))
for cid, pp, canon in skipped[:6]:
    print("    skipped   id=%s page_path=%r canonical_url=%r" % (cid, pp, canon))
for cid, why in refused:
    print("    REFUSED   id=%s: %s" % (cid, why))
for cid, pp, before, after, _ in plan[:4]:
    print("    %s\n      before %r\n      after  %r" % (cid, before, after))
if len(plan) > 4:
    print("    ... %d more, full list in the plan file" % (len(plan) - 4))
print("  backup:     %s" % os.environ["BACKUP_JSON"])
print("  plan:       %s" % os.environ["PLAN_TSV"])
print("  stamps:     %s" % os.environ["STAMPS_TSV"])
print("  statements: %s" % os.environ["UPDATE_SQL"])
print("  rollback:   %s" % os.environ["ROLLBACK_SQL"])
if not plan:
    sys.stderr.write("nothing to rewrite: no row holds a canonical_url on the production origin\n")
    sys.exit(1)
if refused:
    sys.stderr.write("refusing to write: %d row(s) did not derive cleanly\n" % len(refused))
    sys.exit(1)
PY

PLAN_COUNT="$(grep -c '' "$PLAN_TSV")"
printf '  plan rows: %s\n' "$PLAN_COUNT"

if [[ -n "${DRY_RUN:-}" ]]; then
  echo "==> DRY_RUN set: the statements above were not executed"
  echo "    backup of every row as read: $BACKUP_JSON"
  exit 0
fi

echo "==> apply $PLAN_COUNT statement(s) as one batch"
if ! npx --no-install wrangler d1 execute "$DATABASE" --remote --file="$UPDATE_SQL"; then
  echo "  [FAIL] wrangler refused the batch - rows may be partly unchanged" >&2
  echo "         re-read before rolling back: $ROLLBACK_SQL" >&2
  exit 1
fi

echo "==> read every row back and compare it with the plan"
if ! d1_raw "SELECT id, page_path, canonical_url, updated_at FROM seo_settings ORDER BY page_path, id" > "$AFTER_JSON"; then
  echo "  [FAIL] the read-back was refused - the rows are written but unverified" >&2
  echo "         rollback file: $ROLLBACK_SQL" >&2
  exit 1
fi

AFTER_JSON="$AFTER_JSON" PLAN_TSV="$PLAN_TSV" STAMPS_TSV="$STAMPS_TSV" PRODUCTION_ORIGIN="$PRODUCTION_ORIGIN" \
python3 - <<'PY'
import json, os, sys
sys.stdout.reconfigure(encoding="utf-8")

raw = open(os.environ["AFTER_JSON"], encoding="utf-8").read()
payload = json.loads(raw[raw.find("["):])
if not payload or not payload[0].get("success", True):
    sys.stderr.write("the read-back came back unsuccessful\n")
    sys.exit(1)
after = {str(r.get("id")): r.get("canonical_url") for r in (payload[0].get("results") or [])}
after_stamp = {str(r.get("id")): r.get("updated_at") for r in (payload[0].get("results") or [])}

plan = [line.rstrip("\n").split("\t") for line in open(os.environ["PLAN_TSV"], encoding="utf-8")]
planned = {cid: target for cid, _pp, _before, target in plan}
origin = os.environ["PRODUCTION_ORIGIN"]

mismatches = [(cid, target, after.get(cid)) for cid, target in planned.items() if after.get(cid) != target]
for cid, target, actual in mismatches:
    print("  [FAIL] %s expected %r got %r" % (cid, target, actual))
print("  [%s] %-24s %d/%d rows hold the derived path"
      % ("ok  " if not mismatches else "FAIL", "rewritten",
         len(planned) - len(mismatches), len(planned)))

# A subset of the mismatches above, printed separately because it is the assertion that matters to
# anyone reading the log: no planned row may still carry the production origin.
still = sorted(cid for cid in planned if str(after.get(cid) or "").startswith(origin))
print("  [%s] %-24s %d planned row(s) still on the production origin"
      % ("ok  " if not still else "FAIL", "origin removed", len(still)))

relative = sum(1 for v in after.values() if isinstance(v, str) and v.startswith("/"))
print("  [%s] %-24s %d of %d row(s) overall hold a relative canonical"
      % ("ok  " if relative == len(planned) else "FAIL", "relative canonicals",
         relative, len(planned)))

empties = sorted(cid for cid, v in after.items() if not isinstance(v, str) or not v.strip())
print("  [%s] %-24s %d row(s) null or blank"
      % ("ok  " if not empties else "FAIL", "no empty canonical", len(empties)))

# The same UPDATE statement sets updated_at, so a row whose canonical changed proves the statement
# ran -- but it does not prove the timestamp survived as written. The first apply on 2026-12-13 read
# back only three columns, so this check did not exist and the stamp went unobserved.
expected_stamps = {}
for line in open(os.environ["STAMPS_TSV"], encoding="utf-8"):
    line = line.rstrip("\n")
    if line:
        cid, new_stamp = line.split("\t")
        expected_stamps[cid] = new_stamp
if not any(v is not None for v in after_stamp.values()):
    print("  [warn] %-24s updated_at was not in the read-back payload" % "timestamp unchecked")
else:
    stamp_bad = [(cid, expected_stamps[cid], after_stamp.get(cid))
                 for cid in expected_stamps if after_stamp.get(cid) != expected_stamps[cid]]
    for cid, want, got in stamp_bad[:6]:
        print("  [FAIL] %s expected updated_at %r got %r" % (cid, want, got))
    print("  [%s] %-24s %d/%d row(s) hold the written timestamp"
          % ("ok  " if not stamp_bad else "FAIL", "timestamp written",
             len(expected_stamps) - len(stamp_bad), len(expected_stamps)))

failed = len(mismatches) + len(empties) + (0 if relative == len(planned) else 1)
if any(v is not None for v in after_stamp.values()):
    failed += sum(1 for cid in expected_stamps if after_stamp.get(cid) != expected_stamps[cid])
print("  rows in the table: %d   failed checks: %d" % (len(after), failed))
sys.exit(1 if failed else 0)
PY

echo
echo "the staging seo_settings rows on $DATABASE now hold a path, not an absolute production URL."
echo "backup of every row as read: $BACKUP_JSON"
echo
echo "next step - the served <head> will not change until the preview is rebuilt, because canonical"
echo "is resolved during the build for a prerendered page:"
echo "  bash $REPO_ROOT/scripts/deploy-preview.sh"
echo
echo "rollback file (a file, not a command): $ROLLBACK_SQL"
echo "  $PLAN_COUNT statement(s), each guarded on id AND on the rewritten canonical_url."
echo
echo "This script used to end by printing a runnable undo command. It no longer does: on"
echo "2026-12-13 20:35 CET that final line was pasted and reverted 47 rows that had been correct for"
echo "91 minutes, and nothing about the run looked different from the apply. A line printed at the end"
echo "of a successful run reads like a next step, so the command is now opt-in and the path is always"
echo "shown -- the file is what survives being quoted to someone else."
if [[ "${SHOW_ROLLBACK_COMMAND:-0}" == "1" ]]; then
  echo
  echo "live-fire (rewrites the staging rows -- paste only from a shell with the restnest ssh alias):"
  echo "  ssh -t restnest 'cd $WORKER_DIR && read -rsp \"token: \" CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN && npx --no-install wrangler d1 execute $DATABASE --remote --file=$ROLLBACK_SQL'"
else
  echo "  rerun with SHOW_ROLLBACK_COMMAND=1 to print the command itself instead of this note"
fi