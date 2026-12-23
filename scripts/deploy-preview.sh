#!/usr/bin/env bash
# Rebuild and publish the public site preview (Supabase-backed) on the VPS.
# Served by nginx on :8443 -> https://staging.restnest.ca:8443 (Cloudflare-proxied).
#
# NEXT_PUBLIC_MEDIA_HOST is a *build-time* value and this script is where it comes from.
# restnest-nextjs/src/lib/media-hosts.js reads it while next.config.js is evaluated, and it
# is the only source of the media host in images.remotePatterns and of the layout.tsx
# preconnect pair. Built without it, the optimizer answers `400 "url" parameter is not
# allowed` for every absolute media URL the Worker hands the browser — measured live on
# 2026-12-08, the evening plan step 9b moved MEDIA_PUBLIC_BASE_URL onto
# media-staging.restnest.ca: /properties/<slug> emitted 30 loader URLs on the new host and
# all 30 failed, while the same object through the old workers.dev host optimized fine.
# Nothing in that build was wrong; the allowlist was simply compiled before the host
# existed. So the value is read from worker/wrangler.toml here rather than typed into an
# env file — the script and the Worker then cannot disagree, and it follows the var flip on
# its own. An operator export still wins, and an empty MEDIA_HOST exports empty, which is
# the pre-step-9 behaviour.
set -euo pipefail

APP_DIR=/root/restnest-main/restnest-nextjs
SERVICE=restnest-preview
FAILED=0

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Sourced, never run; see scripts/media-config.sh for why these are read and not written
# down. It resolves the toml from its own directory, so the cd below cannot misplace it.
. "$SCRIPTS_DIR/media-config.sh"
NEXT_PUBLIC_MEDIA_HOST="${NEXT_PUBLIC_MEDIA_HOST:-$MEDIA_HOSTNAME}"
export NEXT_PUBLIC_MEDIA_HOST

# NEXT_PUBLIC_SITE_URL is a *build-time* value and this script is where staging sets it, for
# the same reason NEXT_PUBLIC_MEDIA_HOST is set here: src/lib/site-url.js is the one place
# every absolute URL on a page is resolved from, and both it and src/app/sitemap.ts used to
# hold a hard-coded 'https://restnest.ca' literal -- so a staging build emitted production
# canonical, og:url and og:image URLs. Measured 2026-12-13: staging /management emitted
# https://restnest.ca/restnest-pool-twilight.webp for its og:image and that 404s, while the
# same file on this preview is 200 image/webp 546,542 B. An operator export still wins.
#
# The default is the origin nginx actually serves this preview on. :8443 and not the bare
# host, because staging.restnest.ca on :443 is the *admin* origin, whose history fallback
# answers an asset path with the SPA shell at 200 text/html -- a 200 that is not the asset.
PREVIEW_SITE_URL='https://staging.restnest.ca:8443'
NEXT_PUBLIC_SITE_URL="${NEXT_PUBLIC_SITE_URL:-$PREVIEW_SITE_URL}"
export NEXT_PUBLIC_SITE_URL

cd "$APP_DIR"

if [[ ! -f .env.production.local ]]; then
  echo "missing .env.production.local (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY)" >&2
  exit 1
fi

# Validated with the module that will consume it, not with a shell pattern: normalizeSiteUrl()
# answers the production origin for anything it refuses, so "is it a well-formed URL" asked in
# bash is a different question from "will the build use the value I set". A bash-only check was
# rehearsed against the module and rejected -- it accepted `https://` and `https://host:99999`,
# both of which the module refuses, so the build would have shipped production canonical,
# og:url and og:image URLs out of a staging preview with nothing in the log saying so. The test
# below is the module's own answer: if the value does not normalize to itself, stop.
#
# This is a hard exit, not a FAILED counter: the rest of the script builds and restarts, and a
# wrong origin baked into a prerendered page is not something a later assertion can undo.
echo "==> validate NEXT_PUBLIC_SITE_URL against src/lib/site-url.js"
if ! node - "$APP_DIR/src/lib/site-url.js" <<'NODE'
const { PRODUCTION_SITE_URL, normalizeSiteUrl } = require(process.argv[2])
const input = process.env.NEXT_PUBLIC_SITE_URL ?? ''
const stripped = input.replace(/\/+$/, '')
const resolved = normalizeSiteUrl(input)
if (resolved !== stripped) {
  process.stderr.write(
    'NEXT_PUBLIC_SITE_URL=' + JSON.stringify(input) +
    ' does not normalize to itself (module returns ' + JSON.stringify(resolved) +
    '); a build would fall back to ' + PRODUCTION_SITE_URL + '\n'
  )
  process.exit(1)
}
process.stdout.write('  module returns ' + resolved + '\n')
NODE
then
  echo "  [FAIL] refusing to build: NEXT_PUBLIC_SITE_URL is malformed" >&2
  exit 1
fi

if [[ -n "$NEXT_PUBLIC_MEDIA_HOST" ]]; then
  echo "==> building with NEXT_PUBLIC_MEDIA_HOST=$NEXT_PUBLIC_MEDIA_HOST (MEDIA_HOST in worker/wrangler.toml)"
else
  echo "==> NEXT_PUBLIC_MEDIA_HOST is empty: MEDIA_HOST is unset in worker/wrangler.toml"
  echo "    this build keeps the pre-step-9 allowlist, so media must still be same-origin with the API"
fi
# Printed, not assumed: the origin is baked into a prerendered page at build time, so the
# build log is the only place that says which one was used without fetching a page.
echo "==> building with NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL (the origin nginx serves this preview on)"

echo "==> npm ci"
npm ci --no-audit --no-fund

echo "==> next build"
npm run build

# Asserted before the restart, not after: a build whose compiled allowlist lacks the host
# is the failure this script exists to catch, and restarting would put it live first.
# `required-server-files.json` is what the running server reads its image config from.
echo "==> assert the compiled image allowlist"
if [[ -z "$NEXT_PUBLIC_MEDIA_HOST" ]]; then
  echo "  [skip] nothing to assert while the media host is unset"
elif python3 - "$APP_DIR/.next/required-server-files.json" "$NEXT_PUBLIC_MEDIA_HOST" <<'PY'
import json, sys
path, host = sys.argv[1], sys.argv[2]
patterns = json.load(open(path)).get('config', {}).get('images', {}).get('remotePatterns', [])
hosts = {p.get('hostname') for p in patterns}
print('  remotePatterns: ' + ', '.join(sorted(h or '-' for h in hosts)))
sys.exit(0 if host in hosts else 1)
PY
then
  echo "  [ok  ] remotePatterns carries $NEXT_PUBLIC_MEDIA_HOST"
else
  echo "  [FAIL] the build's images.remotePatterns has no $NEXT_PUBLIC_MEDIA_HOST" >&2
  FAILED=$((FAILED + 1))
fi

echo "==> assemble standalone"
cp -r .next/static .next/standalone/.next/static
cp -r public/. .next/standalone/public/

echo "==> restart $SERVICE"
systemctl restart "$SERVICE"
sleep 2
systemctl is-active "$SERVICE"

echo "==> verify"
curl -fsS -o /dev/null -w "local %{http_code}\n" http://127.0.0.1:3001/
curl -fsS -o /dev/null -w "public %{http_code}\n" https://staging.restnest.ca:8443/

# End to end, through the running server: ask the optimizer for one real object. The
# sample comes from the API origin because the media host answers /media/* and nothing
# else — asking it for a catalog is a 404 by design (plan §6).
echo "==> verify the optimizer accepts the configured media host"
SAMPLE="$(curl -fsS -m 30 "$MEDIA_ORIGIN/api/properties?include=images&limit=5" \
  | grep -oE 'https://[a-zA-Z0-9._-]+/media/[^"\\ )]+' | head -1 || true)"
if [[ -z "$SAMPLE" ]]; then
  echo "  [warn] no media URL sampled from $MEDIA_ORIGIN; optimizer not probed"
else
  # The catalog is what decides the host the browser is told to fetch. If it still names
  # another host, the allowlist assertion above passed for a URL nobody uses — worth
  # saying out loud, not worth failing on: the transition window keeps both answering.
  if [[ -n "$NEXT_PUBLIC_MEDIA_HOST" && "$SAMPLE" != "https://$NEXT_PUBLIC_MEDIA_HOST/media/"* ]]; then
    echo "  [warn] the catalog names ${SAMPLE%%/media/*}, not $NEXT_PUBLIC_MEDIA_HOST"
  fi
  code="$(curl -s -m 60 -o /dev/null -w '%{http_code}' -G \
    --data-urlencode "url=$SAMPLE" --data-urlencode 'w=640' --data-urlencode 'q=75' \
    http://127.0.0.1:3001/_next/image || echo 000)"
  [[ "$code" == 200 ]] \
    && echo "  [ok  ] optimizer serves $SAMPLE" \
    || { echo "  [FAIL] optimizer answered $code for $SAMPLE (want 200 — a 400 means remotePatterns lacks the host)"; FAILED=$((FAILED + 1)); }
fi

if (( FAILED == 0 )); then
  echo "==> PASS — the public preview is live with media host $NEXT_PUBLIC_MEDIA_HOST"
  exit 0
fi
echo "==> FAIL — $FAILED check(s) did not hold; the preview is running but its images are not"
exit 1
