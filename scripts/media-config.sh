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
#                    slash — the base the Worker puts in responses today
#   MEDIA_ORIGIN     its scheme://host — the origin that serves /health, every non-media
#                    route, and must keep serving /media/* through the transition window
#   MEDIA_HOSTNAME   the bare cookieless media hostname, '' until step 8 binds the domain
#                    and step 9 flips the base onto it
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
MEDIA_ORIGIN="${MEDIA_ORIGIN:-$(printf '%s' "$MEDIA_BASE_URL" | awk -F/ 'NF > 2 { printf "%s//%s", $1, $3 }')}"
[[ -n "$MEDIA_ORIGIN" ]] || MEDIA_ORIGIN='https://restnest-staging-api.restnest.workers.dev'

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
