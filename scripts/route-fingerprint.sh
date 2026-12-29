#!/usr/bin/env bash
# route-fingerprint.sh — read-only fingerprint of every RestNest HTTP surface, with a
# prod/staging parity check and a baseline diff. Run it from anywhere; it needs no host
# access, no key and no credential.
#
#   bash scripts/route-fingerprint.sh
#   bash scripts/route-fingerprint.sh --out /tmp/fp-$(date -u +%Y%m%dT%H%M%SZ).txt
#   bash scripts/route-fingerprint.sh --baseline /tmp/fp-<earlier>.txt   # before/after a deploy
#   bash scripts/route-fingerprint.sh --no-bundles                       # skip section D
#   NO_RETRY=1 bash scripts/route-fingerprint.sh                         # raw first answers
#
# WHY THIS EXISTS. On 2026-12-29 the production admin showed "The overview could not load /
# not_found" under Owner CRM > Sales overview. Nothing was wrong with the UI: the production
# Worker answers 404 for /crm/overview, /crm/photographers and /admin/crm/photographers while
# the staging Worker answers 401 for the same three. That distinction — 401 means the route is
# deployed and refusing an anonymous caller, 404 means the route is not in the deployed build
# at all — is the whole diagnosis, and it is readable in ten seconds from a laptop. This script
# makes that reading repeatable, so "we broke a connection" is a diff instead of an argument.
#
# HOW TO READ A LINE.
#   public         200/204/3xx  the route answers without a session
#   guarded        401/403      the route IS deployed and is refusing this anonymous caller
#   absent         404          the route is NOT in the deployed build
#   method-gated   405/501      the route exists but rejects GET
#   error          5xx          the origin itself is failing
#   net            curl failed  — never reported as absent, because a timeout is not a 404
#
# A 404 ON A WRITE ROUTE IS NOT A MISSING ROUTE. /api/inquiries, /api/owner-enquiries,
# /api/analytics/events, /api/subscribers and /admin/amenities are POST (or PATCH) handlers —
# worker/src/index.ts:5158,5173 — and this script never POSTs: a POST to production is a
# production action even with an empty body. Those rows are marked `any`, are excluded from the
# parity verdict, and say so. To prove one of them, run scripts/qa-crm-prod-check.sh on the box,
# which is built to probe write routes safely.
#
# WHAT IT NEVER DOES. GET only. No POST/PUT/PATCH/DELETE, no wrangler, no D1, no SQL, nothing
# written outside --out, no credential typed or minted, no session cookie stored or replayed,
# and no environment or secret file is read — not for a value, not for a name. Section D reads
# only what the edge already hands to any browser, because a built SPA bundle is public by
# construction.
#
# BASH 3.2. macOS still ships /bin/bash 3.2: no associative arrays, no mapfile, no grep -P.

set -uo pipefail

PROD_WORKER="${PROD_WORKER:-https://content.restnest.ca}"
STAGING_WORKER="${STAGING_WORKER:-https://restnest-staging-api.restnest.workers.dev}"
PROD_SPA="${PROD_SPA:-https://admin.restnest.ca}"
STAGING_SPA="${STAGING_SPA:-https://staging.restnest.ca}"
MAX_TIME="${MAX_TIME:-20}"
RETRY_WAIT="${RETRY_WAIT:-20}"
NO_RETRY="${NO_RETRY:-0}"

OUT=""
BASELINE=""
BUNDLES=1
NEXT=""
for arg in "$@"; do
  if [ "${NEXT:-}" = out ];  then OUT="$arg"; NEXT=""; continue; fi
  if [ "${NEXT:-}" = base ]; then BASELINE="$arg"; NEXT=""; continue; fi
  case "$arg" in
    --out)        NEXT=out ;;
    --baseline)   NEXT=base ;;
    --no-bundles) BUNDLES=0 ;;
    -h|--help)    sed -n '2,40p' "$0"; exit 0 ;;
    *)
      echo "route-fingerprint: unknown argument: $arg" >&2
      echo "usage: route-fingerprint.sh [--out FILE] [--baseline FILE] [--no-bundles]" >&2
      exit 2 ;;
  esac
done
if [ -n "$NEXT" ]; then echo "route-fingerprint: $NEXT needs a value" >&2; exit 2; fi
if [ -n "$BASELINE" ] && [ ! -f "$BASELINE" ]; then
  echo "route-fingerprint: baseline not found: $BASELINE" >&2; exit 2
fi

# path|mode
#   same — prod and staging must agree, because the route is deployed on both
#   gap  — a deliberate, recorded prod/staging difference (see GAP note below)
#   any  — do not compare (write-only route, or host-local behaviour)
#
# The three `gap` rows are the staging-only state measured 2026-12-29: the Sales-overview
# backend was published to the staging Worker and withheld from production by the owner's
# standing instruction. They are listed so the run reports them as KNOWN instead of shouting
# about a new break. Flipping a row to `same` is what "it shipped to production" looks like;
# leaving it `gap` after the deploy is harmless, but a route that drifts back to 404 on
# staging turns the row into a visible asymmetry.
WORKER_ROUTES="
/health|same
/auth/me|same
/crm/overview|gap
/crm/photographers|gap
/crm/clients|same
/crm/steps|same
/admin/crm/agents|same
/admin/crm/photographers|gap
/admin/crm/routing|same
/admin/counts|same
/admin/users|same
/admin/content/topics|same
/admin/analytics/overview|same
/api/properties|same
/api/blog-posts|same
/api/experiences|same
/api/locations|same
/api/seo-settings|same
/api/amenities|same
/api/inquiries|any
/api/owner-enquiries|any
/api/analytics/events|any
/api/subscribers|any
/admin/amenities|any
"

class_of() {
  case "$1" in
    200|204|3*)   echo public ;;
    401|403)      echo guarded ;;
    404)          echo absent ;;
    405|501)      echo method-gated ;;
    5*)           echo error ;;
    000|''|net)   echo net ;;
    *)            echo other ;;
  esac
}

fetch_code() {
  local code
  code=$(curl -s --max-time "$MAX_TIME" -o /dev/null -w '%{http_code}' "$1" 2>/dev/null)
  if [ $? -ne 0 ]; then echo net; else echo "${code:-net}"; fi
}

SNAP=$(mktemp -t routefp.XXXXXX)
trap 'rm -f "$SNAP"' EXIT

GAPS_KNOWN=0
GAPS_UNEXPECTED=0
IDENTFAIL=0
BUILDFAIL=0
NETFAIL=0
DRIFT=0
stamp=$(date -u +%Y-%m-%dT%H:%M:%SZ)

echo "route-fingerprint $stamp"
echo "prod worker     $PROD_WORKER"
echo "staging worker  $STAGING_WORKER"
echo "prod SPA        $PROD_SPA"
echo "staging SPA     $STAGING_SPA"
echo

echo "== A. service identity — a fingerprint aimed at the wrong build proves nothing"
for pair in "prod|$PROD_WORKER|restnest-prod-api" "staging|$STAGING_WORKER|restnest-staging-api"; do
  kind=$(echo "$pair" | cut -d'|' -f1)
  host=$(echo "$pair" | cut -d'|' -f2)
  want=$(echo "$pair" | cut -d'|' -f3)
  body=$(curl -s --max-time "$MAX_TIME" "$host/health" 2>/dev/null)
  if echo "$body" | grep -qF "\"service\":\"$want\""; then
    printf '   [ ok ] %-8s /health self-identifies as %s\n' "$kind" "$want"
    printf 'A\t%s\t/health\t200\t%s\n' "$kind" "$want" >> "$SNAP"
  else
    printf '   [FAIL] %-8s /health said: %s\n' "$kind" "${body:-<no answer>}"
    IDENTFAIL=$((IDENTFAIL + 1))
    printf 'A\t%s\t/health\tnet\tunidentified\n' "$kind" >> "$SNAP"
  fi
done
echo

echo "== B. Worker routes, prod vs staging"
printf '   %-30s %-16s %-16s %s\n' "path" "prod" "staging" "verdict"
while IFS='|' read -r path mode; do
  [ -n "${path:-}" ] || continue
  cp=$(fetch_code "$PROD_WORKER$path")
  cs=$(fetch_code "$STAGING_WORKER$path")
  kp=$(class_of "$cp"); ks=$(class_of "$cs")
  note=""
  if [ "$cp" = net ] || [ "$cs" = net ]; then
    verdict="NETWORK-FAIL"
  elif [ "$mode" = any ]; then
    verdict="not-compared"
    [ "$path" = "/api/inquiries" ] || [ "$path" = "/api/owner-enquiries" ] ||
    [ "$path" = "/api/analytics/events" ] || [ "$path" = "/api/subscribers" ] ||
    [ "$path" = "/admin/amenities" ] && note="write route (POST/PATCH), never probed here"
  elif [ "$kp" = "$ks" ]; then
    verdict="same"
  else
    if [ "$NO_RETRY" = 0 ]; then
      note="re-probed after ${RETRY_WAIT}s"
      sleep "$RETRY_WAIT"
      cp=$(fetch_code "$PROD_WORKER$path"); kp=$(class_of "$cp")
      cs=$(fetch_code "$STAGING_WORKER$path"); ks=$(class_of "$cs")
      if [ "$kp" = "$ks" ]; then
        verdict="same (agreed on retry)"
      elif [ "$mode" = gap ]; then
        verdict="KNOWN-GAP (confirmed on retry)"
      else
        verdict="UNEXPECTED-GAP (confirmed on retry)"
      fi
    elif [ "$mode" = gap ]; then
      verdict="KNOWN-GAP"
    else
      verdict="UNEXPECTED-GAP"
    fi
  fi
  if [ "$verdict" = "KNOWN-GAP" ] || [ "${verdict#KNOWN-GAP }" != "$verdict" ]; then
    GAPS_KNOWN=$((GAPS_KNOWN + 1))
  fi
  if [ "${verdict#UNEXPECTED-GAP}" != "$verdict" ]; then
    GAPS_UNEXPECTED=$((GAPS_UNEXPECTED + 1))
  fi
  if [ "$verdict" = "NETWORK-FAIL" ]; then
    NETFAIL=$((NETFAIL + 1))
  fi
  printf '   %-30s %-16s %-16s %s%s\n' "$path" "$cp/$kp" "$cs/$ks" "$verdict" \
    "${note:+   ($note)}"
  printf 'B\tprod\t%s\t%s\t%s\n' "$path" "$cp" "$kp" >> "$SNAP"
  printf 'B\tstg\t%s\t%s\t%s\n' "$path" "$cs" "$ks" >> "$SNAP"
done <<EOF
$WORKER_ROUTES
EOF
echo

echo "== C. SPA hosts — does the admin origin proxy the Worker, or does the build go cross-origin?"
printf '   %-28s %-20s %s\n' "host+path" "answer" "reading"
for spec in "prod|$PROD_SPA" "staging|$STAGING_SPA"; do
  kind=$(echo "$spec" | cut -d'|' -f1)
  host=$(echo "$spec" | cut -d'|' -f2)
  for p in / /crm/overview /auth/me; do
    c=$(fetch_code "$host$p")
    k=$(class_of "$c")
    case "$k" in
      public)  r="SPA served here" ;;
      absent)  r="no Worker proxy on this host" ;;
      guarded) r="proxied to a Worker, session required" ;;
      net)     r="unreachable" ;;
      *)       r="check manually" ;;
    esac
    printf '   %-28s %-20s %s\n' "$kind$p" "$c/$k" "$r"
    printf 'C\t%s\t%s\t%s\t%s\n' "$kind" "$p" "$c" "$k" >> "$SNAP"
  done
done
echo

if [ "$BUNDLES" -eq 1 ]; then
  echo "== D. what is baked into each served admin build (public by construction)"
  for spec in "prod|$PROD_SPA" "staging|$STAGING_SPA"; do
    kind=$(echo "$spec" | cut -d'|' -f1)
    host=$(echo "$spec" | cut -d'|' -f2)
    d=$(mktemp -d -t rnbundle.XXXXXX)
    curl -s --max-time "$MAX_TIME" "$host/" -o "$d/index.html" 2>/dev/null
    entry=$(grep -o 'assets/index-[A-Za-z0-9_.-]*\.js' "$d/index.html" 2>/dev/null | head -1)
    if [ -z "$entry" ]; then
      printf '   [FAIL] %-8s no entry chunk in the served HTML\n' "$kind"
      BUILDFAIL=$((BUILDFAIL + 1))
      rm -rf "$d"
      continue
    fi
    curl -s --max-time 60 "$host/$entry" -o "$d/entry.js" 2>/dev/null
    crmchunk=$(grep -o 'assets/CrmPanel-[A-Za-z0-9_.-]*\.js' "$d/entry.js" 2>/dev/null | head -1)
    if [ -n "$crmchunk" ]; then
      curl -s --max-time 60 "$host/$crmchunk" -o "$d/crm.js" 2>/dev/null
    fi
    prod_hits=$(grep -oF 'https://content.restnest.ca' "$d/entry.js" 2>/dev/null | wc -l | tr -d ' ')
    stg_hits=$(grep -oF 'restnest-staging-api' "$d/entry.js" 2>/dev/null | wc -l | tr -d ' ')
    overview_hits=$(cat "$d"/*.js 2>/dev/null | grep -oF '/crm/overview' | wc -l | tr -d ' ')
    bridge_hits=$(cat "$d"/*.js 2>/dev/null | grep -oF 'auth/bridge' | wc -l | tr -d ' ')
    printf '   %-8s entry=%s crm-chunk=%s prod-origin=%s staging-origin=%s /crm/overview=%s auth/bridge=%s\n' \
      "$kind" "$(basename "$entry")" "${crmchunk:+present}" "$prod_hits" "$stg_hits" \
      "$overview_hits" "$bridge_hits"
    if [ "$kind" = prod ] && [ "${stg_hits:-0}" -gt 0 ]; then
      printf '   [FAIL] the production build carries a staging hostname\n'
      BUILDFAIL=$((BUILDFAIL + 1))
    fi
    if [ -z "$crmchunk" ] || [ "${overview_hits:-0}" -eq 0 ]; then
      printf '   [note] the Sales overview is not reachable from this build\n'
    fi
    printf 'D\t%s\tentry\t%s\tprod=%s,stg=%s,overview=%s,bridge=%s\n' \
      "$kind" "$(basename "$entry")" "$prod_hits" "$stg_hits" "$overview_hits" "$bridge_hits" >> "$SNAP"
    rm -rf "$d"
  done
  echo
  echo "   D exists because the entry chunk is not the app. The CRM lives in a lazily loaded"
  echo "   chunk, and a grep of the entry alone wrongly reported the Sales overview absent."
  echo
fi

echo "== summary"
echo "   known prod/staging gaps : $GAPS_KNOWN"
echo "   unexpected gaps         : $GAPS_UNEXPECTED"
echo "   identity failures       : $IDENTFAIL"
echo "   build failures          : $BUILDFAIL"
echo "   network failures        : $NETFAIL"

if [ -n "$OUT" ]; then
  { echo "# route-fingerprint $stamp"; cat "$SNAP"; } > "$OUT"
  echo "   snapshot                : $OUT ($(wc -l < "$OUT" | tr -d ' ') lines)"
fi

if [ -n "$BASELINE" ]; then
  echo "   drift vs $(basename "$BASELINE")"
  while IFS='	' read -r sec kind path code cls; do
    case "${sec:-}" in ''|'#'*) continue ;; esac
    # The section must be part of the key: /health and /auth/me each appear under two
    # sections with different answers, and matching on kind+path alone compares the wrong rows.
    line=$(grep "^$sec	$kind	$path	" "$SNAP" | head -1)
    if [ -z "$line" ]; then
      echo "     [gone ] $sec $kind $path (was $code)"
      DRIFT=$((DRIFT + 1))
      continue
    fi
    now_code=$(echo "$line" | cut -f4)
    if [ "$now_code" != "$code" ]; then
      echo "     [drift] $sec $kind $path  $code -> $now_code"
      DRIFT=$((DRIFT + 1))
    fi
  done < "$BASELINE"
  echo "   drift lines             : $DRIFT"
fi

if [ "$GAPS_UNEXPECTED" -gt 0 ] || [ "$IDENTFAIL" -gt 0 ] || [ "$BUILDFAIL" -gt 0 ] ||
   [ "$NETFAIL" -gt 0 ] || [ "$DRIFT" -gt 0 ]; then
  echo "   verdict                 : CHANGES TO LOOK AT"
  exit 1
fi
echo "   verdict                 : parity as recorded, no drift"
exit 0
