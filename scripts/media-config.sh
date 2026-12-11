#!/usr/bin/env bash
# Shared media endpoints for the RN-S5 tooling (plan §5, step 7).
#
# Sourced, never run. Four scripts used to hard-code `restnest-staging-api…workers.dev`
# as "the media origin", which is true only for as long as `MEDIA_PUBLIC_BASE_URL` says
# so — and steps 8-9 exist to make it stop saying so. A census that pins the old host
# quietly measures a host nobody serves any more, which is the failure mode this file
# exists to remove: read the deployed configuration instead and the tools follow the var
# flip on their own.
#
# Every value is overridable from the environment first, because a rehearsal against a
# sim (`STAGING_BASE=http://127.0.0.1:8787`) has to be able to point the same probes
# somewhere else without editing this file.
#
#   MEDIA_BASE_URL   the absolute prefix a stored media URL is rewritten to, no trailing
#                    slash — since step 9b that is the cookieless media origin, not the
#                    Worker's dev hostname
#   MEDIA_ORIGIN     the Worker's own origin: serves /health, every non-media route, and
#                    /media/* straight from R2. Deliberately NOT derived from
#                    MEDIA_BASE_URL any more — the two are different hosts now
#   MEDIA_HOSTNAME   the bare cookieless media hostname, bound on 2026-12-08 (plan §12);
#                    '' would mean the host gate is inert
#
# usage:
#   SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
#   . "$SCRIPTS_DIR/media-config.sh"

# Resolved from this file, not the caller: the consumers all `cd ../worker` first, so a
# relative path here would be read against the wrong directory.
_MC_SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
_MC_TOML="$_MC_SELF_DIR/../worker/wrangler.toml"

_mc_toml_var() { # <name> -> value of `NAME = "value"` in worker/wrangler.toml, '' when absent
  [[ -f "$_MC_TOML" ]] || return 0
  awk -v k="$1" '
    $0 ~ "^[[:space:]]*" k "[[:space:]]*=" {
      sub(/^[^=]*=[[:space:]]*"?/, "")
      sub(/"?[[:space:]]*$/, "")
      print
      exit
    }' "$_MC_TOML"
}

# The literals are the fallback for a checkout without wrangler.toml — the values that
# file holds today — so a tool never comes up with no target at all.
MEDIA_BASE_URL="${MEDIA_BASE_URL:-$(_mc_toml_var MEDIA_PUBLIC_BASE_URL)}"
[[ -n "$MEDIA_BASE_URL" ]] || MEDIA_BASE_URL='https://restnest-staging-api.restnest.workers.dev/media'
MEDIA_BASE_URL="${MEDIA_BASE_URL%/}"

# The Worker's OWN origin, and since step 9b it can no longer be derived from
# MEDIA_BASE_URL: that var is now the cookieless media host, while three consumers read
# MEDIA_ORIGIN as "the origin that still carries everything" — the census's catalog, the
# media check's LIVE_API, and the gate's live API side. Pointing them at the media base would
# send two of them at a host whose /health is a 404, and a media assertion run there proves
# only that the media host serves media, which is the thing already assumed. Derived from the
# tracked toml's `name` plus the account's workers.dev subdomain, so it follows a Worker
# rename instead of pinning a host; RN_WORKERS_DEV_SUBDOMAIN overrides the latter.
#
# Why not https://staging.restnest.ca, the other obvious "everything" host: until 2026-12-11
# it had no `location /media`, so nginx answered every media path there with the SPA's
# index.html at 200 text/html instead of the bytes, and a media assertion against it passed
# without testing anything (KNOWN_ISSUES, RN-S5). scripts/add-media-location.sh added
# `location ^~ /media/` to both staging blocks that day, and its gate proved md5 equality
# against this origin and against the media host for two real keys, so that particular
# vacuous pass is gone. The rule survives it: probe the origin that runs the bundle, so a
# broken proxy cannot hide a Worker fault and a Worker fault cannot hide a broken proxy.
_MC_WORKER_NAME="$(_mc_toml_var name)"
MEDIA_ORIGIN="${MEDIA_ORIGIN:-https://${_MC_WORKER_NAME:-restnest-staging-api}.${RN_WORKERS_DEV_SUBDOMAIN:-restnest}.workers.dev}"
MEDIA_ORIGIN="${MEDIA_ORIGIN%/}"

# Deliberately narrower than "whatever the file says", in the same direction as
# `normalizeMediaHost()` in worker/src/media-type.mjs: a comma list, a wildcard, a space
# or a slash here means a misconfiguration, and a tool that parsed it anyway would probe
# a hostname no request can carry rather than say so.
MEDIA_HOSTNAME="${MEDIA_HOSTNAME:-$(_mc_toml_var MEDIA_HOST)}"
MEDIA_HOSTNAME="$(printf '%s' "$MEDIA_HOSTNAME" | tr 'A-Z' 'a-z')"   # as normalizeMediaHost does
MEDIA_HOSTNAME="${MEDIA_HOSTNAME#*://}"
MEDIA_HOSTNAME="${MEDIA_HOSTNAME%%/*}"
MEDIA_HOSTNAME="${MEDIA_HOSTNAME%%\?*}"
MEDIA_HOSTNAME="${MEDIA_HOSTNAME##*@}"
MEDIA_HOSTNAME="${MEDIA_HOSTNAME%%:*}"
MEDIA_HOSTNAME="${MEDIA_HOSTNAME%.}"
case "$MEDIA_HOSTNAME" in
  *,*|*\**|*%*|*/*|*[[:space:]]*|*..*) MEDIA_HOSTNAME='' ;;
  *[!A-Za-z0-9._-]*) MEDIA_HOSTNAME='' ;;
esac
