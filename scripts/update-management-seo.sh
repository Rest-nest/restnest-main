#!/usr/bin/env bash
# Set the staging D1 seo_settings row for /management so the served <title>,
# description and social tags match the page as it stands after the 2026-12-14
# owner-review rebuild (0f0368b); it was first written for the 2026-12-12 rebuild
# (34c7a6a).
#
# Why this row at all: the public site resolves metadata through
# getPageMetadata('/management') -> GET /api/seo-settings, and a row whose
# page_path is '/management' wins over the fallback in
# restnest-nextjs/src/app/management/page.tsx. Editing page.tsx alone changes
# nothing visible — which is how the rebuilt page kept serving the old
# "Luxury Property Management BC" title.
#
# Why a script and not the app: the Worker exposes SEO only for reads
# (worker/src/index.ts:3469 -> listSeoSettings). The one write path is the admin
# SPA's PATCH /admin/rows/seo_settings/<id>, which needs an admin session. This
# script goes straight to D1 instead, so the change is reviewable in one file.
#
# Keep these defaults equal, word for word, to the fallback object in
# restnest-nextjs/src/app/management/page.tsx: whichever of the two wins, the
# served tags are then identical, and a drift between them is a real defect
# rather than a cosmetic one.
#
# Usage:
#   ssh -t restnest bash /root/restnest-main/scripts/update-management-seo.sh
#   DRY_RUN=1 bash scripts/update-management-seo.sh     # read + print SQL, write nothing
#
# Every field can be overridden from the caller (META_TITLE=…, META_DESCRIPTION=…,
# KEYWORDS=…, OG_TITLE=…, OG_DESCRIPTION=…, OG_IMAGE_URL=…) so the copy can be
# adjusted without editing this file.
#
# The Cloudflare API token is prompted for, never read from a file, never echoed.
set -euo pipefail

WORKER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../worker" && pwd)"
DATABASE="${STAGING_D1:-restnest-staging}"
PAGE_PATH='/management'
BACKUP_DIR="${BACKUP_DIR:-/root/backups}"
PREVIEW_URL="${PREVIEW_URL:-http://127.0.0.1:3001${PAGE_PATH}}"
FAILED=0

META_TITLE="${META_TITLE:-Vacation Rental Management in Whistler & Kelowna | RestNest}"
META_DESCRIPTION="${META_DESCRIPTION:-RestNest is your short-term accommodation agent in Whistler and the Kelowna area: we market your home, coordinate bookings, support guests and handle property care.}"
KEYWORDS="${KEYWORDS:-property management, vacation rental management, vacation rental services, short term rental management, Whistler, Kelowna, British Columbia, owner services}"
OG_TITLE="${OG_TITLE:-Vacation Rental Management in Whistler & Kelowna}"
OG_DESCRIPTION="${OG_DESCRIPTION:-Full-service management for condos, townhomes, cabins and family homes, with pricing, bookings, guest support, day-to-day property care and monthly owner reporting.}"
OG_IMAGE_URL="${OG_IMAGE_URL:-/restnest-pool-twilight.webp}"

if [[ "${DATABASE,,}" == *prod* || "${DATABASE,,}" == *"restnest-ca"* ]]; then
  echo "refusing to write $DATABASE: this script is staging-only" >&2
  exit 1
fi
# Wrangler resolves the D1 binding from worker/wrangler.toml, so a stray cwd
# could point it at a different database or account.
cd "$WORKER_DIR"

if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  if [[ ! -t 0 ]]; then
    echo "no CLOUDFLARE_API_TOKEN and stdin is not a terminal." >&2
    echo "run it interactively so the token can be typed: ssh -t restnest bash $0" >&2
    exit 1
  fi
  read -rsp 'Cloudflare API token (D1 execute on restnest-staging, input hidden): ' CLOUDFLARE_API_TOKEN
  echo
fi
export CLOUDFLARE_API_TOKEN

# Raw --json payload for one statement. A rejected command returns non-zero and
# is treated as a read failure, never as "zero rows".
d1_raw() { # <sql>
  npx wrangler d1 execute "$DATABASE" --remote --json --command "$1" 2>/dev/null
}

check() { # <label> <expected> <actual>
  if [[ "$2" == "$3" ]]; then printf '  [ok  ] %-24s %s\n' "$1" "$3"
  else printf '  [FAIL] %-24s got %s\n' "$1" "$3"; FAILED=$((FAILED + 1)); fi
}

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_JSON="$BACKUP_DIR/management-seo-before-$STAMP.json"
UPDATE_SQL="$BACKUP_DIR/management-seo-update-$STAMP.sql"
ROLLBACK_SQL="$BACKUP_DIR/management-seo-rollback-$STAMP.sql"

echo "==> read the current $PAGE_PATH row(s) from $DATABASE"
if ! d1_raw "SELECT * FROM seo_settings WHERE page_path = '$PAGE_PATH'" > "$BACKUP_JSON"; then
  echo "  [FAIL] wrangler refused the read — nothing was written" >&2
  exit 1
fi
ROW_COUNT="$(python3 -c 'import json,sys
sys.stdout.reconfigure(encoding="utf-8")
s=open(sys.argv[1],encoding="utf-8").read()
try:
    p=json.loads(s[s.find("["):])
except Exception:
    print(0); sys.exit(0)
print(len(p[0].get("results") or []) if p and p[0].get("success", True) else -1)' "$BACKUP_JSON")"
if [[ "$ROW_COUNT" == "-1" ]]; then
  echo "  [FAIL] the read came back unsuccessful — nothing was written" >&2
  exit 1
fi
printf '  %s row(s) match page_path=%s\n' "$ROW_COUNT" "$PAGE_PATH"
if [[ "$ROW_COUNT" != "1" ]]; then
  echo "  refusing to write: getSEOByPath() takes the first row of" >&2
  echo "  'SELECT * FROM seo_settings ORDER BY created_at DESC', so with $ROW_COUNT" >&2
  echo "  matching rows the newest silently owns the page. Resolve them first." >&2
  exit 1
fi
# Rows that merely contain the word are reported, not touched: only an exact
# page_path match is what the site resolves.
NEAR=$(d1_raw "SELECT page_path FROM seo_settings WHERE page_path LIKE '%management%' AND page_path <> '$PAGE_PATH'" \
  | python3 -c 'import json,sys
try:
    p=json.loads(sys.stdin.read())
    print(", ".join(str(r.get("page_path")) for r in (p[0].get("results") or [])) if p and p[0].get("success", True) else "")
except Exception:
    print("")' || true)
[[ -n "$NEAR" ]] && printf '  other rows mentioning management (untouched): %s\n' "$NEAR"

echo "==> build the UPDATE and the rollback from the row as read"
META_TITLE="$META_TITLE" META_DESCRIPTION="$META_DESCRIPTION" KEYWORDS="$KEYWORDS" \
OG_TITLE="$OG_TITLE" OG_DESCRIPTION="$OG_DESCRIPTION" OG_IMAGE_URL="$OG_IMAGE_URL" \
PAGE_PATH="$PAGE_PATH" UPDATE_SQL="$UPDATE_SQL" ROLLBACK_SQL="$ROLLBACK_SQL" \
python3 - "$BACKUP_JSON" <<'PY'
import json, os, re, sys
from datetime import datetime, timezone
sys.stdout.reconfigure(encoding="utf-8")

raw = open(sys.argv[1], encoding="utf-8").read()
row = json.loads(raw[raw.find("["):])[0]["results"][0]

def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, int):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"

fields = {
    "meta_title": os.environ["META_TITLE"],
    "meta_description": os.environ["META_DESCRIPTION"],
    "keywords": os.environ["KEYWORDS"],
    "og_title": os.environ["OG_TITLE"],
    "og_description": os.environ["OG_DESCRIPTION"],
    "og_image_url": os.environ["OG_IMAGE_URL"],
    "noindex": 0,
    "nofollow": 0,
}
# Preserve the timestamp shape the stored row already uses. The Worker writes ISO
# with milliseconds (nowIso), the CSV import carried that format, and a bare
# 'YYYY-MM-DD' would silently drop the time of the change.
old = str(row.get("updated_at") or "")
now = datetime.now(timezone.utc)
if re.fullmatch(r"\d{4}-\d{2}-\d{2}", old):
    fields["updated_at"] = now.strftime("%Y-%m-%d")
else:
    stamp = now.strftime("%Y-%m-%d %H:%M:%S" if " " in old else "%Y-%m-%dT%H:%M:%S")
    if "." in old:
        digits = re.search(r"\.(\d+)", old).group(1)
        stamp += "." + f"{now.microsecond:06d}"[: len(digits)]
    # Staging rows are Postgres exports and carry '+00:00'; D1 does not add one.
    # Dropping the suffix would leave a naive timestamp, which JS reads as local
    # time, so the admin panel would show this edit at the wrong hour.
    suffix = re.search(r"(Z|[+-]\d{2}(?::?\d{2})?)$", old)
    if suffix:
        stamp += suffix.group(1)
    fields["updated_at"] = stamp

# Rollback restores every column this UPDATE changes, from the row as read.
restore = {k: row.get(k) for k in fields}

# The WHERE names the row twice on purpose: by id, and by the path it was found
# through, so the statement cannot land on a row that has since been re-pointed.
guard = f"WHERE id = {q(row['id'])} AND page_path = {q(os.environ['PAGE_PATH'])}"
for path, payload in ((os.environ["UPDATE_SQL"], fields), (os.environ["ROLLBACK_SQL"], restore)):
    sets = ",\n       ".join(f"{k} = {q(v)}" for k, v in payload.items())
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(f"UPDATE seo_settings\n   SET {sets}\n   {guard};\n")
print(f"  row id {row['id']}")
print(f"  before: meta_title={row.get('meta_title')!r}")
print(f"          og_title={row.get('og_title')!r}")
print(f"          og_image_url={row.get('og_image_url')!r} canonical_url={row.get('canonical_url')!r}")
print(f"          entity={row.get('entity_type')!r}/{row.get('entity_id')!r} noindex={row.get('noindex')} nofollow={row.get('nofollow')}")
print(f"          updated_at={old!r} -> {fields['updated_at']!r}")
print(f"  written: {os.environ['UPDATE_SQL']}")
print(f"  rollback: {os.environ['ROLLBACK_SQL']}")
PY

sed -n '1,12p' "$UPDATE_SQL" | sed 's/^/  | /'

if [[ -n "${DRY_RUN:-}" ]]; then
  echo "==> DRY_RUN set: the statements above were not executed"
  exit 0
fi

echo "==> apply"
if ! npx wrangler d1 execute "$DATABASE" --remote --file="$UPDATE_SQL"; then
  echo "  [FAIL] wrangler refused the UPDATE — the row may be unchanged; re-read before rolling back" >&2
  exit 1
fi

echo "==> read it back and assert each field"
AFTER="$(d1_raw "SELECT meta_title, meta_description, keywords, og_title, og_description, og_image_url, noindex, nofollow, updated_at FROM seo_settings WHERE page_path = '$PAGE_PATH'" \
  | python3 -c 'import json,sys
sys.stdout.reconfigure(encoding="utf-8")
try:
    p=json.loads(sys.stdin.read())
    row=(p[0].get("results") or [{}])[0]
except Exception:
    row={}
for k in ("meta_title","meta_description","keywords","og_title","og_description","og_image_url","noindex","nofollow","updated_at"):
    print(k + chr(9) + str(row.get(k)))')"

field() { printf '%s\n' "$AFTER" | grep -m1 "^$1$(printf '\t')" | cut -f2-; }
check 'meta_title' "$META_TITLE" "$(field meta_title)"
check 'meta_description' "$META_DESCRIPTION" "$(field meta_description)"
check 'keywords' "$KEYWORDS" "$(field keywords)"
check 'og_title' "$OG_TITLE" "$(field og_title)"
check 'og_description' "$OG_DESCRIPTION" "$(field og_description)"
check 'og_image_url' "$OG_IMAGE_URL" "$(field og_image_url)"
check 'noindex' 0 "$(field noindex)"
check 'nofollow' 0 "$(field nofollow)"
printf '  %-24s %s\n' 'updated_at' "$(field updated_at)"

echo "==> the served document (page ISR and the SEO fetch are both 60s, so allow up to 3 min)"
if [[ -n "${SKIP_LIVE:-}" ]]; then
  echo "  SKIP_LIVE set: the database is authoritative here, the page was not probed"
else
SERVED=''
for attempt in $(seq 1 12); do
  SERVED="$(curl -s --max-time 20 "$PREVIEW_URL" 2>/dev/null | python3 -c 'import sys,re
sys.stdout.reconfigure(encoding="utf-8")
h=sys.stdin.read()
m=re.search(r"<title[^>]*>(.*?)</title>", h, re.S)
print(m.group(1).strip() if m else "")' || true)"
  [[ "$SERVED" == "$META_TITLE" ]] && break
  sleep 15
done
check 'served <title>' "$META_TITLE" "$SERVED"
printf '  probed %s after %s attempt(s)\n' "$PREVIEW_URL" "$attempt"
fi

echo
if [[ "$FAILED" == 0 ]]; then
  echo "the /management SEO row on $DATABASE now matches the rebuilt page."
  echo "backup of the previous row: $BACKUP_JSON"
  echo "to undo (live-fire, rewrites the staging row — paste from a shell with the restnest ssh alias):"
  echo "  ssh -t restnest 'cd $WORKER_DIR && read -rsp \"token: \" CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN && npx wrangler d1 execute $DATABASE --remote --file=$ROLLBACK_SQL'"
else
  echo "$FAILED check(s) failed. Row backup: $BACKUP_JSON; rollback file: $ROLLBACK_SQL"
  echo "  restore it with: ssh -t restnest 'cd $WORKER_DIR && read -rsp \"token: \" CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN && npx wrangler d1 execute $DATABASE --remote --file=$ROLLBACK_SQL'"
  exit 1
fi
