#!/usr/bin/env bash
# Serve /crm/* on the staging host from the Worker instead of the SPA fallback.
#
# Why, measured 2026-12-22 before touching anything: the admin SPA at
#   https://staging.restnest.ca/
# rendered "Error: Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON". The
# network capture names the four calls that caused it — /crm/clients?status=active,
# /crm/clients?status=won, /crm/clients?order=updated and /crm/overview — and every
# one came back **200 text/html**, while /admin/crm/agents on the same origin came back
# 200 application/json. Re-probed by hand:
#   https://staging.restnest.ca/crm/clients?limit=1        -> 200 text/html, 526 bytes
#   https://restnest-staging-api.restnest.workers.dev/crm/clients?limit=1 -> 401 application/json
# 526 bytes is the admin's own index.html, so the request never reached the Worker: it
# fell through to `location / { try_files $uri $uri/ /index.html; }` and nginx answered
# with the SPA shell at 200. The SPA then tried to JSON.parse it.
#
# This is the same class of false positive as /health and /media/, which were fixed the
# same way on 2026-12-11 (scripts/add-health-location.sh, scripts/add-media-location.sh):
# the staging blocks proxy /auth/, /admin/, /api/, = /health and ^~ /media/ only, so a
# Worker path with no location of its own is served as a file. A probe returning 200
# proves nginx is serving files, never that the Worker answered.
#
# Why the QA gate did not catch it. scripts/qa-crm-check.sh addresses the Worker origin
# directly (WORKER_ORIGIN) and the headless walk served the built bundle with its own
# session shim, so no run had ever loaded the real SPA at the real origin and followed a
# /crm/* call through this nginx. The gate proved the Worker; it never proved the path
# from a browser to it. That gap is the reason this exists as a script rather than a
# one-line fix: the next Worker prefix added without a location will fail the same way.
#
# Both blocks that serve the host get it, for the reason scripts/add-media-location.sh
# gives: `restnest` on :80 (the default_server, and the one cert issuance relies on) and
# `restnest-tls` on :443 (Origin CA, the path a browser and the Cloudflare edge take).
# The :8443 preview block is untouched — it proxies everything to the Next.js app on
# 127.0.0.1:3001, and the public enquiry form posts to /api/owner-enquiries there, which
# is a Next.js route, not this Worker path.
#
# Form: `^~ /crm/` mirrors the Worker's own routes — the /crm/steps, /crm/clients,
# /crm/clients/:id{,/workflow,/stage,/notes,/status,/activities}, /crm/overview and
# /crm/photographers table in worker/src/index.ts. Bare `/crm` is deliberately NOT
# matched: `^~ /crm` without the slash would also match a future `/crm-library` SPA
# route, exactly the reasoning scripts/add-media-location.sh records for /media.
#
# The block carries the **variable** upstream (`set $rn_upstream` + `proxy_pass
# $rn_upstream`), not a literal name, because scripts/force-ipv4-worker-upstream.sh
# rewrote all five existing locations to that form: a literal name in proxy_pass is
# resolved once at config load and the Worker's two AAAA records stall intermittently
# from this box over IPv6. A literal here would reintroduce that for CRM traffic.
#
# It carries no transport instrumentation on purpose. scripts/instrument-staging-transport.sh
# put `proxy_connect_timeout` and the restnest-transport.log access_log in the :443
# /admin/ block alone, to watch the content runner's POST /admin/content/jobs/claim;
# /auth/, /api/, = /health and ^~ /media/ do not have it either. Matching /media/ is the
# convention for a newly added Worker location; copying /admin/ would make six blocks of
# two shapes.
#
# Idempotent, refuses unless it makes exactly one insertion per file, refuses a file that
# is not the staging host, backs up to /root/nginx-backup-<ts>/ and prints its own
# rollback. REHEARSAL=1 runs these same bytes against copies and stops before nginx -t,
# the reload and the probes, so nothing on the host is touched and what was rehearsed is
# what runs:
#   mkdir -p /tmp/rn-crm-rehearsal
#   cp -a /etc/nginx/sites-available/restnest /etc/nginx/sites-available/restnest-tls /tmp/rn-crm-rehearsal/
#   REHEARSAL=1 BACKUP_DIR_OVERRIDE=/tmp/rn-crm-rehearsal/backup \
#   SITES_OVERRIDE=/tmp/rn-crm-rehearsal/restnest:/tmp/rn-crm-rehearsal/restnest-tls \
#   bash scripts/add-crm-location.sh
#
# The rehearsal is not optional, and `bash -n` is not a substitute for it. The first draft
# of this script passed `bash -n` with rc=0 and still failed at run time: the emitted
# comment carried `token '<'`, and that apostrophe closed the single-quoted awk program
# early, so the following `<` became a redirection and awk was handed the rest of the
# program as a filename ("File name too long"). Syntax checking reads the shell's grammar;
# it cannot see that a quote inside a comment changed what the shell parsed. The emitted
# text now avoids quote characters entirely, and the same rehearsal that caught it is the
# check that the block lands above the SPA fallback rather than between a comment and its
# location.
#
# Usage: bash scripts/add-crm-location.sh
set -euo pipefail

SITES=(/etc/nginx/sites-available/restnest /etc/nginx/sites-available/restnest-tls)
# Overridable so a rehearsal can run *these exact bytes* against copies. A flag beats an
# edit: the /health script's first draft was caught by rehearsing a scratch copy with its
# nginx -t section deleted, which means what was rehearsed was not what ran.
if [[ -n "${SITES_OVERRIDE:-}" ]]; then
  IFS=':' read -r -a SITES <<<"$SITES_OVERRIDE"
fi
MARKER='location ^~ /crm/'
# Insert before whichever comes first: the :80 block labels its fallback with a comment
# directly above `location / {`, and anchoring on the location alone would leave that
# comment describing the CRM block instead.
ANCHOR='    location / {'
SPA_COMMENT='    # SPA history fallback.'

BROWSER_ORIGIN="${STAGING_BASE:-https://staging.restnest.ca}"
WORKER_ORIGIN="${WORKER_ORIGIN:-https://restnest-staging-api.restnest.workers.dev}"
UPSTREAM="$WORKER_ORIGIN"
UPSTREAM_HOST="${UPSTREAM#*://}"; UPSTREAM_HOST="${UPSTREAM_HOST%%/*}"

echo "browser origin : $BROWSER_ORIGIN"
echo "worker origin  : $WORKER_ORIGIN"

BACKUP_DIR="${BACKUP_DIR_OVERRIDE:-/root/nginx-backup-$(date +%Y%m%d%H%M%S)}"
mkdir -p "$BACKUP_DIR"
for f in "${SITES[@]}"; do
  [[ -f "$f" ]] || { echo "REFUSED: $f does not exist" >&2; exit 1; }
  # Staging-only guard. This box also serves restnest-prod and restnest-prod-admin, and
  # a location added to the wrong vhost would be a production change made by a script
  # that claims to be staging-only. The server_name has to name the staging host.
  if ! grep -q 'staging\.restnest\.ca' "$f"; then
    echo "REFUSED: $f does not name staging.restnest.ca; this script is staging-only" >&2
    exit 1
  fi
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
      print "    # Owner CRM API. Without this location every /crm/* path fell through to"
      print "    # the SPA fallback below and answered index.html at 200 text/html, so the"
      print "    # admin fetch of /crm/clients and /crm/overview parsed the app shell as JSON"
      print "    # and threw Unexpected token DOCTYPE. Same class as /health and /media/,"
      print "    # fixed the same way."
      print "    # The ^~ /crm/ prefix mirrors the Worker routes in worker/src/index.ts;"
      print "    # bare /crm is deliberately not matched, so it follows what /admin, /api,"
      print "    # /auth and /assets already follow: nginx 301s a bare URI to the slashed"
      print "    # form. Added by scripts/add-crm-location.sh."
      print "    location ^~ /crm/ {"
      print "        # In a variable, so the resolver above is consulted per request. No URI"
      print "        # part, which is what the literal form it replaces had too: the original"
      print "        # request URI is passed through unchanged."
      print "        set $rn_upstream \"" upstream "\";"
      print "        proxy_pass $rn_upstream;"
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

echo "==> rollback"
# Printed before the reload so it survives even if the reload or a probe fails: the undo
# is the backup directory, and a rollback nobody can read is not a rollback.
for f in "${SITES[@]}"; do
  echo "  cp -a $BACKUP_DIR/$(basename "$f") $f"
done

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
check() { # <label> <expected-substring> <actual>
  if [[ "$3" == *"$2"* ]]; then
    printf '  [ok  ] %-46s %s\n' "$1" "$3"
  else
    printf '  [FAIL] %-46s got %s want it to contain %s\n' "$1" "$3" "$2"; FAILED=$((FAILED + 1))
  fi
}

host_of() { local h=${1#*://}; h=${h%%/*}; h=${h%%:*}; printf '%s' "$h"; }
BROWSER_HOST="$(host_of "$BROWSER_ORIGIN")"

echo "==> the Worker answers /crm/* (the control this whole change is for)"
# The Worker origin, bypassing this nginx entirely. If this is not JSON the problem is the
# Worker, not the proxy, and no location block can fix it.
check 'worker origin /crm/clients is JSON' 'application/json' \
  "$(curl -s -m 40 -o /dev/null -w '%{http_code} %{content_type}' "$WORKER_ORIGIN/crm/clients?limit=1")"
check 'and it is a 401, not a 200 shell' '401' \
  "$(curl -s -m 40 -o /dev/null -w '%{http_code}' "$WORKER_ORIGIN/crm/clients?limit=1")"

echo "==> both listeners now reach the Worker"
# The browser path: Cloudflare edge to the :443 Origin CA block.
check 'https /crm/clients is JSON not html' 'application/json' \
  "$(curl -s -m 40 -o /dev/null -w '%{http_code} %{content_type}' "$BROWSER_ORIGIN/crm/clients?limit=1")"
check 'https /crm/clients is not the 526 B shell' '401' \
  "$(curl -s -m 40 -o /dev/null -w '%{http_code}' "$BROWSER_ORIGIN/crm/clients?limit=1")"
# The :80 block, addressed on the box so Cloudflare is out of the path.
check ':80 block /crm/clients is JSON' 'application/json' \
  "$(curl -s -m 40 -H "Host: $BROWSER_HOST" -o /dev/null -w '%{http_code} %{content_type}' "http://127.0.0.1/crm/clients?limit=1")"
# The :443 block, addressed on the box with --resolve so the TLS SNI still matches.
check ':443 block /crm/clients is JSON' 'application/json' \
  "$(curl -sk -m 40 --resolve "$BROWSER_HOST:443:127.0.0.1" -o /dev/null -w '%{http_code} %{content_type}' "https://$BROWSER_HOST/crm/clients?limit=1")"

echo "==> it is the Worker answering, not a fallback that happens to look right"
# A path the Worker does not route. A fallback would answer 200 text/html here; the Worker
# answers 404 application/json. This is the assertion that separates "proxied" from
# "served a file that looks like a proxied response".
check 'an unknown /crm path is the Worker 404' '404' \
  "$(curl -s -m 40 -o /dev/null -w '%{http_code}' "$BROWSER_ORIGIN/crm/definitely-not-a-route")"
check 'and that 404 is JSON' 'application/json' \
  "$(curl -s -m 40 -o /dev/null -w '%{content_type}' "$BROWSER_ORIGIN/crm/definitely-not-a-route")"

echo "==> bare /crm is nginx's own 301, as it is for /media /admin /api /auth"
check 'bare /crm redirects to the slashed form' '301' \
  "$(curl -s -m 40 -o /dev/null -w '%{http_code}' "$BROWSER_ORIGIN/crm")"

echo "==> controls: nothing else changed shape"
# The SPA fallback must still serve the shell for a real page load.
check 'the SPA shell still answers 200 html' '200 text/html' \
  "$(curl -s -m 40 -o /dev/null -w '%{http_code} %{content_type}' "$BROWSER_ORIGIN/")"
# A path that merely starts with the same letters must NOT be swallowed by the new prefix.
check '/crmfoo still falls through to the shell' '200 text/html' \
  "$(curl -s -m 40 -o /dev/null -w '%{http_code} %{content_type}' "$BROWSER_ORIGIN/crmfoo")"
# A path that is not CRM at all still falls through.
check '/nope-not-crm still falls through' '200 text/html' \
  "$(curl -s -m 40 -o /dev/null -w '%{http_code} %{content_type}' "$BROWSER_ORIGIN/nope-not-crm")"
# The prefixes that were already proxied must still be proxied.
check '/health still reaches the Worker' '200' \
  "$(curl -s -m 40 -o /dev/null -w '%{http_code}' "$BROWSER_ORIGIN/health")"
check '/admin/counts still reaches the Worker' 'application/json' \
  "$(curl -s -m 40 -o /dev/null -w '%{content_type}' "$BROWSER_ORIGIN/admin/counts")"

echo
if [[ "$FAILED" == 0 ]]; then
  echo "/crm/* now reaches the Worker on both listeners. The admin SPA can load its CRM."
  echo "rollback, if it is needed: $BACKUP_DIR"
else
  echo "$FAILED check(s) failed. The config is on disk and nginx was reloaded;"
  echo "roll it back with the cp -a lines printed above, then re-probe."
  exit 1
fi