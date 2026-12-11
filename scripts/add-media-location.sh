#!/usr/bin/env bash
# Serve /media/* on the staging host from the Worker instead of the SPA fallback.
#
# Why, measured 2026-12-11 before touching anything: a real object
#   https://staging.restnest.ca/media/properties/chateau-okanagan/gallery/1.webp
# answered **200 text/html, 526 bytes** -- the admin SPA's shell -- while the same path on
# the Worker origin answered **200 image/webp, 212,616 bytes**. The staging blocks proxy
# /auth/, /admin/ and /api/ only, so every media path fell through to
# `location / { try_files $uri $uri/ /index.html; }`. That is the same class of false
# positive as /health, which received `location = /health` the same day
# (scripts/add-health-location.sh): a probe returning 200 proves nginx is serving files,
# never that the Worker answered.
#
# Nothing requests this path today -- zero " /media" lines in /var/log/nginx/access.log --
# because rows store absolute media-host URLs (plan step 9b) and the media host is a CF
# CNAME plus zone route that never reaches this nginx. So the location is defensive: it
# removes the trap, so that a root-relative or hard-coded /media reference can never
# silently serve HTML at 200 to a browser or to a gate.
#
# Both blocks that serve the host get it: `restnest` on :80 (the default_server, and the
# one cert issuance relies on) and `restnest-tls` on :443 (Origin CA, the path a browser
# and the Cloudflare edge take). The :8443 preview block is untouched -- it proxies
# everything to the Next.js app on 127.0.0.1:3001, and the public site's media comes from
# absolute URLs through images.remotePatterns, not from this host.
#
# Form: `^~ /media/` mirrors the Worker's own contract, `url.pathname.startsWith('/media/')`
# (worker/src/index.ts). A bare `/media` is deliberately NOT matched: `^~ /media` without the
# slash would also match a future `/media-library` SPA route.
#
# Measured 2026-12-11 after the apply, bare /media is no longer the SPA shell: nginx answers
# it 301 -> /media/, and /media/ then answers the Worker's `404 not_found`. The 301 is nginx's
# own, not Cloudflare's (`server: nginx/1.24.0`, 178 bytes, on both listeners), and it is not
# new behaviour -- nginx does the same to a bare URI that is a proper prefix of a configured
# `location X/`, measured identically for the pre-existing /admin, /api, /auth and /assets,
# while /mediafoo and /nope stay 200. Before this location bare /media fell through to the
# fallback and answered 200 text/html, which is the false positive this script exists to
# remove; the first draft of this header claimed it kept falling through, and the apply
# disproved that in one line of output.
#
# Hosts are read from scripts/media-config.sh rather than hard-coded here, for the reason
# that file gives: a tool that pins a host measures a host nobody serves any more once a
# var flips. Every value is overridable from the environment, so a rehearsal against a sim
# can point the same probes elsewhere.
#
# Idempotent, refuses unless it makes exactly one insertion per file, backs up to
# /root/nginx-backup-<ts>/ and prints its own rollback. Rehearse it first -- that is how the
# /health script's first draft was caught inserting between a comment and its location.
# REHEARSAL=1 runs these same bytes against copies and stops before nginx -t, the reload and
# the probes, so nothing on the host is touched and what was rehearsed is what runs:
#   mkdir -p /tmp/rn-media-rehearsal
#   cp -a /etc/nginx/sites-available/restnest /etc/nginx/sites-available/restnest-tls /tmp/rn-media-rehearsal/
#   REHEARSAL=1 BACKUP_DIR_OVERRIDE=/tmp/rn-media-rehearsal/backup \
#   SITES_OVERRIDE=/tmp/rn-media-rehearsal/restnest:/tmp/rn-media-rehearsal/restnest-tls \
#   bash scripts/add-media-location.sh
#
# Usage: bash scripts/add-media-location.sh
set -euo pipefail

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPTS_DIR/media-config.sh"

SITES=(/etc/nginx/sites-available/restnest /etc/nginx/sites-available/restnest-tls)
# Overridable so a rehearsal can run *these exact bytes* against copies. The /health script
# was rehearsed by deleting its nginx -t section from a scratch copy, which means what was
# rehearsed was not what ran; a flag beats an edit. SITES_OVERRIDE is a colon-separated list.
if [[ -n "${SITES_OVERRIDE:-}" ]]; then
  IFS=':' read -r -a SITES <<<"$SITES_OVERRIDE"
fi
MARKER='location ^~ /media/'
# Insert before whichever comes first: the :80 block labels its fallback with a comment
# directly above `location / {`, and anchoring on the location alone would leave that
# comment describing the media block instead.
ANCHOR='    location / {'
SPA_COMMENT='    # SPA history fallback.'

BROWSER_ORIGIN="${STAGING_BASE:-https://staging.restnest.ca}"
WORKER_ORIGIN="${MEDIA_ORIGIN:-https://restnest-staging-api.restnest.workers.dev}"
UPSTREAM="$WORKER_ORIGIN"
UPSTREAM_HOST="${UPSTREAM#*://}"; UPSTREAM_HOST="${UPSTREAM_HOST%%/*}"
# The bare host of the prefix stored rows are rewritten to (MEDIA_BASE_URL ends in /media).
MEDIA_HOST_ORIGIN="${MEDIA_BASE_URL%/media}"

echo "browser origin : $BROWSER_ORIGIN"
echo "worker origin  : $WORKER_ORIGIN"
echo "media host     : $MEDIA_HOST_ORIGIN"
ORIGINS=("$BROWSER_ORIGIN" "$WORKER_ORIGIN")
if [[ "$MEDIA_HOST_ORIGIN" == "$WORKER_ORIGIN" ]]; then
  echo "note: the media host IS the Worker origin here (a sim, or a pre-step-9b config), so"
  echo "      the byte comparison below degenerates to two origins. Not a failure."
else
  ORIGINS+=("$MEDIA_HOST_ORIGIN")
fi

BACKUP_DIR="${BACKUP_DIR_OVERRIDE:-/root/nginx-backup-$(date +%Y%m%d%H%M%S)}"
mkdir -p "$BACKUP_DIR"
for f in "${SITES[@]}"; do
  [[ -f "$f" ]] || { echo "REFUSED: $f does not exist" >&2; exit 1; }
  cp -a "$f" "$BACKUP_DIR/"
done
echo "backup: $BACKUP_DIR"

for f in "${SITES[@]}"; do
  echo "==> $f"
  if grep -q "$MARKER" "$f"; then
    echo "  skip (already has $MARKER)"
    continue
  fi

  # Match each file's own convention for the scheme header: the :80 block uses $scheme
  # (which is "http" there), the :443 block hard-codes https.
  case "$f" in
    *restnest-tls) scheme='https' ;;
    *)             scheme='$scheme' ;;
  esac

  awk -v anchor="$ANCHOR" -v spa="$SPA_COMMENT" -v scheme="$scheme" \
      -v upstream="$UPSTREAM" -v uh="$UPSTREAM_HOST" '
    !done && (index($0, anchor) == 1 || index($0, spa) == 1) {
      done = 1
      print "    # R2 objects, served by the Worker. Without this location every media path"
      print "    # fell through to the SPA fallback below and answered index.html at 200"
      print "    # text/html, so a real image came back as the admin shell and a broken"
      print "    # img looked like a 200 to a probe. The ^~ /media/ prefix mirrors the"
      print "    # Worker media-prefix contract (startsWith on /media/); bare /media is"
      print "    # deliberately not matched, so it follows what /admin, /api, /auth and"
      print "    # /assets already follow: nginx 301s a bare URI to the slashed form."
      print "    # Added by scripts/add-media-location.sh."
      print "    location ^~ /media/ {"
      print "        proxy_pass " upstream ";"
      print "        proxy_http_version 1.1;"
      print "        proxy_set_header Host " uh ";"
      print "        proxy_set_header X-Forwarded-Host $host;"
      print "        proxy_set_header X-Forwarded-Proto " scheme ";"
      print "        proxy_set_header X-Origin-Scheme " scheme ";"
      print "        proxy_set_header X-Real-IP $remote_addr;"
      print "        proxy_ssl_server_name on;"
      print "    }"
      print ""
    }
    { print }
    END { if (!done) exit 1 }
  ' "$f" > "$f.new" || {
    echo "REFUSED: neither \"$ANCHOR\" nor \"$SPA_COMMENT\" found in $f; not touching it" >&2
    rm -f "$f.new"
    exit 1
  }

  # Same guard shape as scripts/instrument-staging-transport.sh: exactly one insertion,
  # or the file is discarded and nothing is reloaded.
  n=$(grep -c "$MARKER" "$f.new")
  if [[ "$n" != "1" ]]; then
    echo "REFUSED: expected exactly one insertion, got $n" >&2
    rm -f "$f.new"
    exit 1
  fi
  mv "$f.new" "$f"
  echo "  inserted one $MARKER block (X-Forwarded-Proto $scheme)"
done

if [[ "${REHEARSAL:-0}" == "1" ]]; then
  # Rehearsal: the edits above are real, but they landed on copies named by SITES_OVERRIDE.
  # Stop before nginx -t, before the reload and before the probes, all of which would act on
  # the live origin that a rehearsal has not changed. Print the resulting diff so the block's
  # placement can be read rather than assumed.
  echo "REHEARSAL: stopping here. No reload, no probe, no live config touched."
  for f in "${SITES[@]}"; do
    echo "  --- $f"
    diff -u "$BACKUP_DIR/$(basename "$f")" "$f" | sed 's/^/    /' || true
  done
  exit 0
fi

echo "==> nginx -t"
# If nginx rejects the result, restore the backup and stop. Under `set -e` a bare `nginx -t`
# would exit *after* the mv above and leave on disk a config nothing can reload, printing no
# rollback. The running process keeps the old config either way -- only a reload swaps it --
# but a broken file in sites-available is a landmine for the next restart or renewal.
if ! nginx -t; then
  echo "nginx rejected the new config; restoring from $BACKUP_DIR" >&2
  for f in "${SITES[@]}"; do
    cp -a "$BACKUP_DIR/$(basename "$f")" "$f"
  done
  echo "restored. nginx was never reloaded, so the running config is unchanged." >&2
  exit 1
fi

echo "==> reload"
systemctl reload nginx
sleep 2

FAILED=0
WORK=$(mktemp -d /tmp/rn-media-verify-XXXXXX)
echo "evidence dir: $WORK"

host_of() { local h=${1#*://}; h=${h%%/*}; h=${h%%:*}; printf '%s' "$h"; }
BROWSER_HOST="$(host_of "$BROWSER_ORIGIN")"

probe() { # <label> <url>
  local label=$1 url=$2 line
  line=$(curl -s -m 40 -o /dev/null -w '%{http_code} %{content_type} %{size_download} bytes' "$url")
  printf '  %-32s %s\n' "$label" "$line"
}

# Measured 2026-12-11 against the deployed Worker, not assumed: the envelope is
# {rows, limit, offset}, and each row carries a `property_images` list whose members hold
# the URL in `image_url` -- not `url`. The first draft of this block looked for `url`, found
# nothing, and would have exited 1 having proved nothing. Hence the recursive walk below:
# it does not care which key or nesting holds the URL, so a schema drift cannot silently
# empty the list.
echo "==> discover real keys from the deployed API (one lowercase ext, one uppercase if present)"
mapfile -t PATHS < <(curl -s -m 30 "$WORKER_ORIGIN/api/properties?include=images&limit=50" | python3 -c '
import json, re, sys
d = json.load(sys.stdin)
rows = d.get("rows") if isinstance(d, dict) else None
if not isinstance(rows, list):
    rows = d.get("data") if isinstance(d.get("data"), list) else []
def walk(o):
    if isinstance(o, str):
        if "/media/" in o:
            yield o
    elif isinstance(o, list):
        for i in o:
            yield from walk(i)
    elif isinstance(o, dict):
        for v in o.values():
            yield from walk(v)
seen, urls = set(), []
for r in rows:
    for u in walk(r):
        if u not in seen:
            seen.add(u); urls.append(u)
print("found %d absolute media URLs across %d rows" % (len(urls), len(rows)), file=sys.stderr)
# An extension counts as "uppercase" when some dot in the final path segment is followed by
# a capital before the next slash. The bucket carries such objects -- the first API page of 33
# rows yielded `…/1772216989217-2.JPG` -- and mediaResponseMeta treats a declared type as an
# input rather than an assertion, so re-measuring one is worth the extra key.
up_re = re.compile(r"\.[^/]*[A-Z]")
low = next((u for u in urls if not up_re.search(u)), None)
up  = next((u for u in urls if up_re.search(u)), None)
for u in (low, up):
    if not u:
        continue
    k = u.split("/media/", 1)[1]
    if ".." not in k and not k.startswith("/"):
        print(k)
')
if [[ ${#PATHS[@]} -lt 1 ]]; then
  echo "  [FAIL] discovered no media key; the byte comparison below would prove nothing"
  exit 1
fi
echo "  lowercase-ext key: ${PATHS[0]}"
if [[ ${#PATHS[@]} -ge 2 ]]; then
  echo "  uppercase-ext key: ${PATHS[1]}"
else
  echo "  (no uppercase-ext key on this page; that control is skipped, not passed)"
fi

echo "==> the same object from every origin must be the same bytes"
for i in "${!PATHS[@]}"; do
  p="${PATHS[$i]}"
  for origin in "${ORIGINS[@]}"; do
    name=$(host_of "$origin")
    curl -s -m 60 -o "$WORK/body-$i-$name" "$origin/media/$p" || true
  done
  printf '  key %s\n' "$p"
  ls -l "$WORK"/body-$i-* 2>/dev/null | awk '{print "    " $5 " bytes  " $9}'
  distinct=$(md5sum "$WORK"/body-$i-* 2>/dev/null | awk '{print $1}' | sort -u | wc -l | tr -d ' ')
  if [[ "$distinct" == "1" ]]; then
    echo "    [ok] one md5 across ${#ORIGINS[@]} origin(s): $(md5sum "$WORK"/body-$i-* | head -1 | cut -d' ' -f1)"
  else
    echo "    [FAIL] md5 differs across origins"
    md5sum "$WORK"/body-$i-* | sed 's/^/      /'
    FAILED=1
  fi
done

# The probes above all go to $BROWSER_ORIGIN, which resolves to Cloudflare edge IPs, and the
# zone 301s plain HTTP to HTTPS at the edge -- so they can only ever reach :443 of the
# restnest-tls block. That leaves the :80 block (the default_server, and the one ACME
# issuance relies on) asserted by nothing but a config diff. --resolve sends curl to the
# origin itself and -k is needed because the Origin CA cert is not in curl's trust store.
# Same reasoning as scripts/add-health-location.sh, which measured the 301 before trusting it.
echo "==> the origin's own listeners, which the Cloudflare edge never exercises"
for spec in "80 http" "443 https"; do
  read -r port sch <<<"$spec"
  args=(--resolve "$BROWSER_HOST:$port:127.0.0.1")
  if [[ "$sch" == "https" ]]; then args+=(-k); fi
  line=$(curl -s -m 60 "${args[@]}" -o "$WORK/listener-$port" \
    -w '%{http_code} %{content_type} %{size_download} bytes' \
    "$sch://$BROWSER_HOST/media/${PATHS[0]}" || true)
  printf '  listener :%-4s %-6s %s\n' "$port" "$sch" "$line"
  got=$(md5sum "$WORK/listener-$port" 2>/dev/null | awk '{print $1}')
  ref=$(md5sum "$WORK/body-0-$BROWSER_HOST" 2>/dev/null | awk '{print $1}')
  if [[ -n "$got" && "$got" == "$ref" ]]; then
    echo "    [ok] byte-identical to the Cloudflare-path body ($got)"
  else
    echo "    [FAIL] differs from the Cloudflare-path body (ref '${ref:-<missing>}', got '${got:-<missing>}')"
    FAILED=1
  fi
done

echo "==> headers survive the proxy (browser origin)"
curl -s -m 40 -D - -o /dev/null "$BROWSER_ORIGIN/media/${PATHS[0]}" > "$WORK/headers.txt" || true
grep -iE '^(HTTP/|content-type|cache-control|etag|last-modified|x-content-type-options|content-length|content-disposition|accept-ranges|cf-cache-status|x-robots-tag):' "$WORK/headers.txt" | sed 's/^/  /' || true
# Expectations are measured, not guessed: straight from the Worker origin these are
# content-type image/webp, cache-control public max-age immutable, an etag, and
# x-content-type-options nosniff -- and there is no accept-ranges, no content-disposition
# and no last-modified. Asserting a header the Worker never sends would make this gate fail
# on a correct proxy, so only the four observed ones are asserted.
hdr() { grep -i "^$1:" "$WORK/headers.txt" | head -1 | sed 's/^[^:]*:[[:space:]]*//' | tr -d '\r'; }
ct=$(hdr content-type); xcto=$(hdr x-content-type-options); cc=$(hdr cache-control); et=$(hdr etag)
if [[ "$ct" == image/* ]]; then
  echo "  [ok] content-type: $ct"
else
  echo "  [FAIL] content-type is '${ct:-<absent>}', not image/*"
  FAILED=1
fi
if [[ "$xcto" == "nosniff" ]]; then
  echo "  [ok] x-content-type-options: $xcto"
else
  echo "  [FAIL] x-content-type-options is '${xcto:-<absent>}', not nosniff"
  FAILED=1
fi
if [[ "$cc" == *max-age* ]]; then
  echo "  [ok] cache-control: $cc"
else
  echo "  [FAIL] cache-control is '${cc:-<absent>}', with no max-age"
  FAILED=1
fi
if [[ -n "$et" ]]; then
  echo "  [ok] etag present ($et) -- a browser can revalidate instead of re-downloading"
else
  echo "  [FAIL] etag absent; the proxy stripped it or the Worker never sent it"
  FAILED=1
fi
if [[ -n "$(hdr content-disposition)" ]]; then
  echo "  [note] content-disposition: $(hdr content-disposition) -- the Worker type rule fired; correct but not inline"
fi

echo "==> a missing object must 404 as the Worker, not as the SPA shell"
missing_line=$(curl -s -m 30 -o "$WORK/missing" -w '%{http_code} %{content_type} %{size_download}' \
  "$BROWSER_ORIGIN/media/no-such-object-rn-probe.jpg")
echo "  $missing_line"
missing_code=${missing_line%% *}
missing_type=$(awk '{print $2}' <<<"$missing_line")
if [[ "$missing_code" == "404" && "$missing_type" != text/html* ]]; then
  echo "  [ok] the Worker's 404, not the SPA shell"
else
  echo "  [FAIL] expected a 404 that is not text/html"
  FAILED=1
fi
head -c 80 "$WORK/missing" | sed 's/^/    body: /'; echo

echo "==> negative controls: the prefix must not over-match, and nothing else may move"
probe '/mediafoo (no over-match)'  "$BROWSER_ORIGIN/mediafoo"
probe '/media bare (301 expected)' "$BROWSER_ORIGIN/media"
probe '/health (unchanged)'        "$BROWSER_ORIGIN/health"
probe '/ (SPA shell)'              "$BROWSER_ORIGIN/"
probe '/api/properties?limit=1'    "$BROWSER_ORIGIN/api/properties?limit=1"
echo "  expect /mediafoo 200 text/html (the SPA, so '^~ /media/' did not become '/media'),"
echo "  bare /media 301 -> /media/ then 404 as the Worker, /health the Worker JSON, / text/html,"
echo "  /api/properties json"

if [[ "$(curl -s -m 30 -o /dev/null -w '%{content_type}' "$BROWSER_ORIGIN/mediafoo")" == text/html* ]]; then
  echo "  [ok] /mediafoo still reaches the SPA, so '^~ /media/' did not become '/media'"
else
  echo "  [FAIL] /mediafoo no longer reaches the SPA"
  FAILED=1
fi

# Bare /media is the one path whose answer changed shape rather than disappearing. nginx
# 301s it to /media/ now that /media/ is a configured prefix location -- the same thing it
# already did to /admin, /api, /auth and /assets -- and /media/ answers the Worker's
# `404 not_found`. The assertion rejects 200 rather than demanding a 301: the false positive
# being removed is "a media-shaped path answers the SPA shell at 200", and demanding a
# specific redirect would instead break the day nginx normalises the path some other way.
bare_line=$(curl -s -m 30 -L -o "$WORK/bare-media" -w '%{http_code} %{content_type}' "$BROWSER_ORIGIN/media" || true)
bare_code=${bare_line%% *}
echo "  bare /media after redirects: ${bare_line:-<no response>}"
if [[ -z "$bare_code" ]]; then
  echo "  [FAIL] bare /media produced no response at all"
  FAILED=1
elif [[ "$bare_code" == "200" ]]; then
  echo "  [FAIL] bare /media still answers 200 -- the SPA shell, which is what this removes"
  FAILED=1
else
  echo "  [ok] bare /media no longer answers 200, so no media-shaped path serves the SPA shell"
  echo "       body: $(head -c 40 "$WORK/bare-media" 2>/dev/null | tr -d '\n')"
fi

case "$(curl -s -m 30 "$BROWSER_ORIGIN/health")" in
  *'"ok":true'*'"service":"restnest-staging-api"'*) echo "  [ok] /health still the Worker's JSON" ;;
  *) echo "  [FAIL] /health changed"; FAILED=1 ;;
esac

echo
if [[ $FAILED == 0 ]]; then echo "RESULT: all probes passed"; else echo "RESULT: FAILURES above"; fi
echo
echo "rollback (needs a reload):"
echo "  cp -a $BACKUP_DIR/restnest $BACKUP_DIR/restnest-tls /etc/nginx/sites-available/ && nginx -t && systemctl reload nginx"
exit $FAILED