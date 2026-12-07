#!/usr/bin/env bash
# RN-S5 — media content-type probe, run against a LOCAL miniflare sim only.
#
# What it proves, in the order it can be believed:
#
#   phase a  (pre-fix code) an object uploaded by an admin session comes back from
#            /media/* with the Content-Type the browser declared. That is the
#            finding itself, reproduced mechanically rather than read off a diff.
#   phase b  (fixed code)   the same object, still sitting in the same bucket, is
#            served as application/octet-stream with Content-Disposition:
#            attachment and a sandbox CSP — because the read path treats stored
#            metadata as an input, not an assertion. Real images from the live
#            bucket still render inline with their immutable cache and ETag, the
#            upload of a .html/.svg is refused with a nameable reason, and PDFs
#            (the owner-document flow) still open inline.
#   phase b  also measures the CORS half: `/media/*` no longer answers `*`, and the
#            admin origin's scripted read — the invoice → Google Drive copy, the only
#            one in the deployed apps — is still granted. Nothing that *renders* media
#            depends on CORS, so the gallery is the control group.
#
# Both phases run against one persisted state directory on purpose: phase b's
# "legacy object" is literally the object phase a wrote, which is the same
# situation as the objects already in the staging bucket that this change did not
# write and cannot rewrite.
#
# Usage:
#   bash scripts/rn-s5-media-check.sh a            # prints the SIM_WORK it used
#   SIM_WORK=<that dir> bash scripts/rn-s5-media-check.sh b
#
#   QA_PORT=8795 (default). The sim is started and stopped here; nothing is
#   written to the developer's own worker/.wrangler/state, which is only read.
#   No real credentials are used — the admin identity below is seeded into the
#   copied local database and exists nowhere else. Production is never contacted.
#   Real staging images are downloaded read-only so the inline case tests actual
#   bytes instead of a synthetic file.
set -uo pipefail
SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPTS_DIR/../worker" || exit 1

PHASE="${1:-a}"
PORT="${QA_PORT:-8795}"
BASE="http://127.0.0.1:$PORT"
ORIGIN='https://staging.restnest.ca'          # allowlisted in worker/wrangler.toml
# The live origin is only read from here to download two real objects to upload, so it
# must be the host the deployed catalog actually points at (scripts/media-config.sh) —
# after step 9 that is the media domain, not the Worker hostname.
. "$SCRIPTS_DIR/media-config.sh"
LIVE="${LIVE_API:-$MEDIA_ORIGIN}"
ADMIN=qa-rns5-admin@restnest.local
PASS='Qa-local-only-1234!'
WORK="${SIM_WORK:-/tmp/rn-s5-sim-$(date +%s)}"
STATE_DIR="$WORK/state"
FILES="$WORK/files"
JAR="$WORK/cookies.txt"
LOG="$WORK/sim.log"
SIM_PID=''
FAILED=0
CODE='' BODY='' KEY='' REASON='' LEGACY_HTML_KEY='' LEGACY_SVG_KEY=''

cleanup() {
  if [[ -n "$SIM_PID" ]]; then
    kill -TERM -- "-$SIM_PID" >/dev/null 2>&1 || kill -TERM "$SIM_PID" >/dev/null 2>&1
    for _ in 1 2 3 4 5; do kill -0 "$SIM_PID" >/dev/null 2>&1 || break; sleep 1; done
    kill -KILL -- "-$SIM_PID" >/dev/null 2>&1
  fi
  pkill -KILL -f "persist-to $WORK" >/dev/null 2>&1
  echo "==> sim work kept for inspection: $WORK"
}
trap cleanup EXIT INT TERM

check() { # <label> <expected> <actual>
  if [[ "$2" == "$3" ]]; then printf '  [ok  ] %-54s %s\n' "$1" "${3:0:40}"
  else printf '  [FAIL] %-54s got %s want %s\n' "$1" "${3:0:40}" "$2"; FAILED=$((FAILED + 1)); fi
}

d1() { npx wrangler d1 execute restnest-staging --local --persist-to "$STATE_DIR" --command "$1" >/dev/null 2>&1; }
scalar() {
  npx wrangler d1 execute restnest-staging --local --persist-to "$STATE_DIR" --json --command "$1" 2>/dev/null \
    | python3 -c 'import json,sys
s=sys.stdin.read()
try:
    rows=json.loads(s[s.find("["):])[0]["results"]
    print(list(rows[0].values())[0] if rows else "n/a")
except Exception:
    print("n/a")'
}

hdr() { # <key> <header-name> [origin] -> value from a GET on /media/<key>
  curl -s -m 20 -o /dev/null -D - ${3:+-H "Origin: $3"} "$BASE/media/$1" | tr -d '\r' \
    | awk -v h="$(printf '%s' "$2" | tr 'A-Z' 'a-z')" 'tolower($1)==h":"{sub(/^[^:]*:[ ]*/,""); print; exit}'
}
status() { curl -s -m 20 -o /dev/null -w '%{http_code}' "$BASE/media/$1"; }

field_of() { # <json> <top-level field> -> scalar string, '' when absent/unparseable
  printf '%s' "$1" | python3 -c 'import json,sys
try:
    print(json.load(sys.stdin).get(sys.argv[1], ""))
except Exception:
    print("")' "$2"
}

upload() { # <path> <declared type> <filename> <folder> -> CODE/BODY/KEY/REASON
  local out
  out=$(curl -s -m 30 -b "$JAR" -c "$JAR" -H "Origin: $ORIGIN" -w $'\n%{http_code}' \
    -F "file=@$1;type=$2;filename=$3" ${4:+-F "folder=$4"} "$BASE/admin/media")
  CODE="${out##*$'\n'}"; BODY="${out%$'\n'*}"
  KEY=$(printf '%s' "$BODY" | python3 -c 'import json,sys
try:
    print(json.load(sys.stdin)["object"]["key"])
except Exception:
    print("")')
  REASON=$(field_of "$BODY" reason)
}

echo "==> phase $PHASE on $BASE (work: $WORK)"
if [[ "$PHASE" == "a" && -d "$STATE_DIR" ]]; then
  echo '  [FAIL] that state directory already holds a run; pick a fresh SIM_WORK'
  exit 1
fi
[[ -d "$STATE_DIR" ]] || { mkdir -p "$WORK" && cp -a .wrangler/state "$STATE_DIR" || { echo '  [FAIL] no local state to copy'; exit 1; }; }
mkdir -p "$FILES"

if [[ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' "$BASE/health")" == 200 ]]; then
  echo "  [FAIL] a Worker is already answering on $BASE; free the port or set QA_PORT"
  exit 1
fi
setsid npx wrangler dev --local --port "$PORT" --ip 127.0.0.1 --persist-to "$STATE_DIR" >"$LOG" 2>&1 &
SIM_PID=$!
for _ in $(seq 1 120); do
  [[ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' "$BASE/health")" == 200 ]] && break
  sleep 1
done
check 'sim health' 200 "$(curl -s -m 5 -o /dev/null -w '%{http_code}' "$BASE/health")"

echo "==> seed a disposable qa admin in the copied database"
d1 "DELETE FROM auth_sessions WHERE user_id IN (SELECT id FROM users WHERE email = '$ADMIN');"
d1 "DELETE FROM user_credentials WHERE user_id IN (SELECT id FROM users WHERE email = '$ADMIN');"
d1 "DELETE FROM admin_user_roles WHERE user_id IN (SELECT id FROM users WHERE email = '$ADMIN');"
d1 "DELETE FROM users WHERE email = '$ADMIN';"
d1 "DELETE FROM rate_limits WHERE key LIKE 'login:%';"
ADMIN_ID=$(node -e 'console.log(require("crypto").randomUUID())')
HASH=$(node --input-type=module -e 'import { hashPassword } from "./src/auth-utils.mjs"; process.stdout.write(await hashPassword(process.argv[1]));' "$PASS")
NOW=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
d1 "INSERT INTO users (id, email, role, created_at, updated_at) VALUES ('$ADMIN_ID','$ADMIN','user','$NOW','$NOW');"
d1 "INSERT INTO user_credentials (user_id, password_hash, password_updated_at, created_at, updated_at) VALUES ('$ADMIN_ID','$HASH','$NOW','$NOW','$NOW');"
d1 "INSERT INTO admin_user_roles (user_id, email, role, updated_at) VALUES ('$ADMIN_ID','$ADMIN','super_admin','$NOW');"
rm -f "$JAR"
LOGIN=$(curl -s -m 25 -c "$JAR" -H "Origin: $ORIGIN" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$ADMIN\",\"password\":\"$PASS\"}" -o /dev/null -w '%{http_code}' "$BASE/auth/login")
check 'qa login minted a session' 200 "$LOGIN"
check 'session cookie present' 1 "$(grep -c restnest_session "$JAR")"

echo "==> fetch two objects that the live staging bucket actually serves (read-only)"
if [[ ! -f "$FILES/real.jpg" ]]; then
  curl -sS -m 60 "$LIVE/api/properties?include=images&limit=500" 2>/dev/null > "$FILES/properties.json"
  LIVE_URL=$(grep -oE 'https://[a-zA-Z0-9._-]+/media/[^"\\ )]+\.jpg' "$FILES/properties.json" | head -1)
  LIVE_URL_UP=$(grep -oE 'https://[a-zA-Z0-9._-]+/media/[^"\\ )]+\.JPG' "$FILES/properties.json" | head -1)
  [[ -n "$LIVE_URL" ]] && curl -sS -m 60 -o "$FILES/real.jpg" "$LIVE_URL"
  [[ -n "$LIVE_URL_UP" ]] && curl -sS -m 60 -o "$FILES/real-upper.JPG" "$LIVE_URL_UP"
  printf '  live jpg: %s\n  live JPG: %s\n' "${LIVE_URL:-none}" "${LIVE_URL_UP:-none}"
fi
printf '%%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%%%EOF\n' > "$FILES/lease.pdf"
printf '<!doctype html><script>alert(document.domain)</script>\n' > "$FILES/evil.html"
printf '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="9" height="9"/></svg>\n' > "$FILES/logo.svg"
check 'a real staging jpeg came down' 1 "$( [[ -s "$FILES/real.jpg" ]] && echo 1 || echo 0 )"

echo
echo "==> uploads through the admin session"
[[ -f "$WORK/keys.env" ]] && source "$WORK/keys.env"   # phase b reads the objects phase a wrote
upload "$FILES/evil.html" 'text/html' 'passport-scan.html' 'owner-documents'; HTML_CODE=$CODE; HTML_KEY=$KEY; HTML_REASON=$REASON
printf '  html   -> %s reason=%s key=%s\n' "$HTML_CODE" "${HTML_REASON:0:16}" "${HTML_KEY:0:60}"
upload "$FILES/logo.svg" 'image/svg+xml' 'logo.svg' 'branding'; SVG_CODE=$CODE; SVG_KEY=$KEY; SVG_REASON=$REASON
printf '  svg    -> %s reason=%s key=%s\n' "$SVG_CODE" "${SVG_REASON:0:16}" "${SVG_KEY:0:60}"
upload "$FILES/lease.pdf" 'application/pdf' 'lease.pdf' 'owner-documents'; PDF_CODE=$CODE; PDF_KEY=$KEY
printf '  pdf    -> %s key=%s\n' "$PDF_CODE" "${PDF_KEY:0:60}"
upload "$FILES/real.jpg" 'image/jpeg' 'real.jpg' 'properties'; JPG_CODE=$CODE; JPG_KEY=$KEY
printf '  jpeg   -> %s key=%s\n' "$JPG_CODE" "${JPG_KEY:0:60}"
if [[ -s "$FILES/real-upper.JPG" ]]; then
  upload "$FILES/real-upper.JPG" 'image/jpeg' 'real-upper.JPG' 'properties'; UPPER_CODE=$CODE; UPPER_KEY=$KEY
  printf '  .JPG   -> %s key=%s\n' "$UPPER_CODE" "${UPPER_KEY:0:60}"
fi

echo
echo "==> what /media/* tells a browser about those objects"
for k in "$HTML_KEY" "$SVG_KEY" "$PDF_KEY" "$JPG_KEY" "$LEGACY_HTML_KEY" "$LEGACY_SVG_KEY"; do
  [[ -n "$k" ]] || continue
  printf '  %-58s ct=%-24s cd=%-10s csp=%s\n' "${k:0:58}" "$(hdr "$k" content-type)" \
    "$( [[ -n "$(hdr "$k" content-disposition)" ]] && echo download || echo inline )" \
    "$( [[ -n "$(hdr "$k" content-security-policy)" ]] && echo sandbox || echo none )"
done

echo
if [[ "$PHASE" == "a" ]]; then
  echo "==> phase a expects the pre-fix behaviour: the declared type wins"
  check 'html upload accepted (pre-fix)' 201 "$HTML_CODE"
  check 'stored metadata served verbatim' text/html "$(hdr "$HTML_KEY" content-type)"
  check 'no download hint on it' '' "$(hdr "$HTML_KEY" content-disposition)"
  check 'svg upload accepted (pre-fix)' 201 "$SVG_CODE"
  check 'svg also comes back as a document' image/svg+xml "$(hdr "$SVG_KEY" content-type)"
  # The second half of the finding, on the same object: not a page only for whoever
  # holds the link, but readable into a blob from any origin, and cached as immutable
  # for a year once fetched.
  check 'any origin could read any object' '*' "$(hdr "$HTML_KEY" access-control-allow-origin https://attacker.example)"
  { printf 'LEGACY_HTML_KEY=%q\n' "$HTML_KEY"; printf 'LEGACY_SVG_KEY=%q\n' "$SVG_KEY"; } > "$WORK/keys.env"
  echo
  echo "SIM_WORK=$WORK"
  echo "HTML_KEY=$HTML_KEY"
  echo "SVG_KEY=$SVG_KEY"
else
  echo "==> phase b expects the fix on both boundaries"
  # Legacy objects: written by the old code, still carrying the old metadata. This
  # is the state of the staging bucket, which this change does not rewrite.
  if [[ -n "${LEGACY_HTML_KEY:-}" ]]; then
    check 'legacy html object is not a page' application/octet-stream "$(hdr "$LEGACY_HTML_KEY" content-type)"
    check 'legacy html downloads' attachment "$(hdr "$LEGACY_HTML_KEY" content-disposition | cut -d';' -f1)"
    check 'legacy html carries the sandbox' "default-src 'none'; sandbox" "$(hdr "$LEGACY_HTML_KEY" content-security-policy)"
    check 'legacy bytes are intact' "$(md5sum < "$FILES/evil.html" | cut -d' ' -f1)" \
      "$(curl -s -m 20 "$BASE/media/$LEGACY_HTML_KEY" | md5sum | cut -d' ' -f1)"
  else
    printf '  [SKIP] no legacy html key in %s/keys.env — run phase a first\n' "$WORK"
  fi
  if [[ -n "${LEGACY_SVG_KEY:-}" ]]; then
    check 'legacy svg object is not a document' application/octet-stream "$(hdr "$LEGACY_SVG_KEY" content-type)"
    check 'legacy svg downloads' attachment "$(hdr "$LEGACY_SVG_KEY" content-disposition | cut -d';' -f1)"
  fi
  # New writes are refused before anything reaches the bucket.
  check 'html upload refused' 415 "$HTML_CODE"
  check 'html refusal names the reason' unsafe_type "$HTML_REASON"
  check 'svg upload refused' 415 "$SVG_CODE"
  check 'svg refusal names the reason' unsafe_type "$SVG_REASON"
  check 'nothing new was stored' '' "$HTML_KEY"
  # The flows this must not break.
  check 'real jpeg renders inline' image/jpeg "$(hdr "$JPG_KEY" content-type)"
  check 'real jpeg has no download hint' '' "$(hdr "$JPG_KEY" content-disposition)"
  check 'jpeg bytes are intact' "$(md5sum < "$FILES/real.jpg" | cut -d' ' -f1)" \
    "$(curl -s -m 20 "$BASE/media/$JPG_KEY" | md5sum | cut -d' ' -f1)"
  check 'immutable cache kept' 'public, max-age=31536000, immutable' "$(hdr "$JPG_KEY" cache-control)"
  ETAG=$(hdr "$JPG_KEY" etag)
  check 'etag present' 1 "$( [[ -n "$ETAG" ]] && echo 1 || echo 0 )"
  check 'conditional GET still 304s' 304 \
    "$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H "If-None-Match: $ETAG" "$BASE/media/$JPG_KEY")"
  check 'HEAD works' 200 "$(curl -s -m 20 -I -o /dev/null -w '%{http_code}' "$BASE/media/$JPG_KEY")"
  check 'pdf renders inline (owner documents)' application/pdf "$(hdr "$PDF_KEY" content-type)"
  check 'pdf is not forced to download' '' "$(hdr "$PDF_KEY" content-disposition)"
  check 'pdf keeps its viewer (no sandbox)' '' "$(hdr "$PDF_KEY" content-security-policy)"
  if [[ -n "${UPPER_KEY:-}" ]]; then
    check 'uppercase .JPG still renders' image/jpeg "$(hdr "$UPPER_KEY" content-type)"
  fi

  echo
  echo "==> who may read those objects from a script (CORS)"
  # The wildcard is gone; the echo is not free, it is the admin invoice → Drive sync
  # (src/components/admin/accounting/InvoicesTab.tsx:177) surviving. Nothing that
  # *renders* media is here, because cross-origin subresources are not gated by CORS:
  # galleries, carousels, the `<iframe src="…pdf#view=FitH">` preview and `<a href>`
  # downloads behave exactly as they did with `*`.
  check 'unknown origin gets no grant' '' "$(hdr "$JPG_KEY" access-control-allow-origin https://attacker.example)"
  check 'a request with no Origin gets no grant' '' "$(hdr "$JPG_KEY" access-control-allow-origin)"
  check 'the admin origin is echoed, not *' "$ORIGIN" "$(hdr "$JPG_KEY" access-control-allow-origin "$ORIGIN")"
  check 'the pdf read the sync needs still works' "$ORIGIN" "$(hdr "$PDF_KEY" access-control-allow-origin "$ORIGIN")"
  check 'media sends no credentialed CORS' '' "$(hdr "$JPG_KEY" access-control-allow-credentials "$ORIGIN")"
  check 'the answer varies on Origin' 'Origin' "$(hdr "$JPG_KEY" vary "$ORIGIN")"

  echo
  echo "==> the catalog stores the type the read path emits"
  if [[ "$(scalar "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='media_objects'")" == 1 ]]; then
    check 'stored content_type for the jpeg' image/jpeg \
      "$(scalar "SELECT content_type FROM media_objects WHERE r2_key = '$JPG_KEY'")"
    # Rows catalogued by the old code stay in the table (this run reuses phase a's
    # state on purpose); what must not happen is this phase writing another one.
    check 'no html row catalogued by this phase' 0 \
      "$(scalar "SELECT count(*) FROM media_objects WHERE content_type LIKE '%html%' AND created_at >= '$NOW'")"
    printf '  legacy catalog rows still present: %s (the read path, not the catalog, decides)\n' \
      "$(scalar "SELECT count(*) FROM media_objects WHERE content_type LIKE '%html%' OR content_type LIKE '%svg%'")"
  else
    printf '  [SKIP] media_objects absent from the copied state\n'
  fi

  echo
  echo "==> an admin read carries no legacy media host (plan §5 step 3)"
  # §2 of the plan measured 2,250 media values in six D1 columns, 100% of them prefixed
  # with `supabase.restnest.ca`, reaching the panel through `/admin/rows/*` and
  # `/admin/accounting/invoices` — both of which returned plain `json()`, so the read-time
  # rewrite never applied and the admin UI kept loading owner documents from the legacy
  # origin. The rows are *seeded* here rather than read out of the snapshot, and the reason
  # is worth writing down: measured 2026-12-07 with node:sqlite over
  # `worker/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/`, the file this sim binds
  # (…3d995c45…, users=1 after seeding) is schema-only — 0 property_images, 0 blog_posts,
  # 0 accounting_invoices — while the 2,250-row figure lives in the older …6bf359b3… file
  # that no longer matches the binding id. So any assertion that leaned on snapshot media
  # rows would pass or fail on which file wrangler happens to open, not on the code.
  # Step 3 is a read-path change, so what is asserted is stored-legacy versus served-
  # rewritten, on each surface, and each seed is echoed back from D1 first: an INSERT that
  # silently failed would otherwise read as a step-3 regression. Pre-fix the served string
  # equals the stored one, so the "no legacy host" lines are what fail there.
  LEGACY=$(node --input-type=module -e 'import { LEGACY_MEDIA_PREFIX } from "./src/media-type.mjs"; process.stdout.write(LEGACY_MEDIA_PREFIX)')
  SEED_KEY='properties/qa-rn5/legacy-cover.jpg'
  SEED_URL="$LEGACY$SEED_KEY"
  REWRITTEN="$MEDIA_BASE_URL/$SEED_KEY"
  # D1 enforces foreign keys, so the image needs its parent property: measured the hard
  # way, an image row with a dangling property_id is rejected by the INSERT and the sim
  # then reports a clean read for a surface it never populated. The property is created
  # with nothing but an id and a title, so no public listing predicate can pick it up.
  d1 "DELETE FROM property_images WHERE id = 'qa-rn5-legacy-image';"
  d1 "DELETE FROM properties WHERE id = 'qa-rn5-prop';"
  d1 "INSERT INTO properties (id, created_at, updated_at, title) VALUES ('qa-rn5-prop','$NOW','$NOW','qa rn5 seed');"
  d1 "INSERT INTO property_images (id, created_at, property_id, image_url) VALUES ('qa-rn5-legacy-image','$NOW','qa-rn5-prop','$SEED_URL');"
  d1 "DELETE FROM blog_posts WHERE id = 'qa-rn5-legacy-post';"
  d1 "INSERT INTO blog_posts (id, created_at, updated_at, title, slug, featured_image_url, status) VALUES ('qa-rn5-legacy-post','$NOW','$NOW','qa legacy cover','qa-rn5-legacy-post','$SEED_URL','Draft');"
  d1 "DELETE FROM accounting_invoices WHERE id = 'qa-rn5-legacy-invoice';"
  d1 "INSERT INTO accounting_invoices (id, created_at, updated_at, vendor, description, date, amount, type, status, file_url) VALUES ('qa-rn5-legacy-invoice','$NOW','$NOW','qa vendor','qa legacy file','$NOW','1.00','expense','unpaid','$SEED_URL');"
  echo "  stored in D1 verbatim (the negative control), served as: $REWRITTEN"
  check '    property_images.image_url stored' "$SEED_URL" \
    "$(scalar "SELECT image_url FROM property_images WHERE id = 'qa-rn5-legacy-image'")"
  check '    blog_posts.featured_image_url stored' "$SEED_URL" \
    "$(scalar "SELECT featured_image_url FROM blog_posts WHERE id = 'qa-rn5-legacy-post'")"
  check '    accounting_invoices.file_url stored' "$SEED_URL" \
    "$(scalar "SELECT file_url FROM accounting_invoices WHERE id = 'qa-rn5-legacy-invoice'")"
  for probe in 'property_images:/admin/rows/property_images' \
               'blog_posts:/admin/rows/blog_posts' \
               'accounting_invoices:/admin/accounting/invoices'; do
    surface="${probe#*:}"
    body=$(curl -s -m 30 -b "$JAR" -H "Origin: $ORIGIN" "$BASE$surface?limit=500")
    # `"rows"` is the shape all three handlers return; an error answer (403
    # table_not_allowed, 401) has none, so this separates "not allowed" from "allowed and
    # clean". `accounting_invoices` is deliberately *not* in ADMIN_TABLES — the invoices
    # surface is its own route, which is why the loop names it separately.
    check "  $surface: answered a row list" 1 "$(printf '%s' "$body" | grep -q '"rows"' && echo 1 || echo 0)"
    check "  $surface: no legacy host served" 0 "$(printf '%s' "$body" | grep -o 'supabase\.restnest\.ca' | wc -l | tr -d ' ')"
    check "  $surface: seeded key on the media base" 1 "$(printf '%s' "$body" | grep -qF "$REWRITTEN" && echo 1 || echo 0)"
  done
  d1 "DELETE FROM property_images WHERE id = 'qa-rn5-legacy-image';"
  d1 "DELETE FROM properties WHERE id = 'qa-rn5-prop';"
  d1 "DELETE FROM blog_posts WHERE id = 'qa-rn5-legacy-post';"
  d1 "DELETE FROM accounting_invoices WHERE id = 'qa-rn5-legacy-invoice';"
  check '    the seed rows are gone' 0 \
    "$(scalar "SELECT (SELECT count(*) FROM properties WHERE id='qa-rn5-prop') + (SELECT count(*) FROM property_images WHERE id='qa-rn5-legacy-image') + (SELECT count(*) FROM blog_posts WHERE id='qa-rn5-legacy-post') + (SELECT count(*) FROM accounting_invoices WHERE id='qa-rn5-legacy-invoice')")"
fi

echo
if [[ "$FAILED" == 0 ]]; then echo "RESULT: phase $PHASE passed"; else echo "RESULT: phase $PHASE FAILED ($FAILED)"; fi
exit "$FAILED"
