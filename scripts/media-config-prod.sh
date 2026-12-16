#!/usr/bin/env bash
# Prod twin of scripts/media-config.sh: the same three endpoints, read from
# worker/wrangler.prod.toml instead of the staging toml. Sourced, never run.
#
#   MEDIA_BASE_URL   the absolute prefix a stored media URL is rewritten to
#   MEDIA_ORIGIN     the prod Worker's own origin (serves /health and everything)
#   MEDIA_HOSTNAME   the bare cookieless media hostname; '' means the host gate
#                    is inert (correct until G6b binds media.restnest.ca)
set -euo pipefail

_MC_SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
_MC_TOML="$_MC_SELF_DIR/../worker/wrangler.prod.toml"

_mc_toml_var() { # <name> -> value of `NAME = "value"` in the prod toml, '' when absent
  [[ -f "$_MC_TOML" ]] || return 0
  awk -v k="$1" '
    $0 ~ "^[[:space:]]*" k "[[:space:]]*=" {
      sub(/^[^=]*=[[:space:]]*"?/, "")
      sub(/"?[[:space:]]*$/, "")
      print
      exit
    }' "$_MC_TOML"
}

MEDIA_BASE_URL="${MEDIA_BASE_URL:-$(_mc_toml_var MEDIA_PUBLIC_BASE_URL)}"
[[ -n "$MEDIA_BASE_URL" ]] || MEDIA_BASE_URL='https://restnest-prod-api.restnest.workers.dev/media'
MEDIA_BASE_URL="${MEDIA_BASE_URL%/}"

_MC_WORKER_NAME="$(_mc_toml_var name)"
MEDIA_ORIGIN="${MEDIA_ORIGIN:-https://${_MC_WORKER_NAME:-restnest-prod-api}.${RN_WORKERS_DEV_SUBDOMAIN:-restnest}.workers.dev}"
MEDIA_ORIGIN="${MEDIA_ORIGIN%/}"

MEDIA_HOSTNAME="${MEDIA_HOSTNAME:-$(_mc_toml_var MEDIA_HOST)}"
MEDIA_HOSTNAME="$(printf '%s' "$MEDIA_HOSTNAME" | tr 'A-Z' 'a-z')"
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
