#!/usr/bin/env bash
# G4 parity gate: compare the activated VPS origin against the live baseline
# captured before the flip (default /root/scratch/rn-g4-baseline-20261215).
#
# Modes:
#   bash scripts/compare-prod-parity.sh check     preflight only — is the prod
#                                                 unit running, are the two prod
#                                                 vhosts enabled, is the baseline
#                                                 set complete; writes nothing
#   bash scripts/compare-prod-parity.sh capture   fetch the origin artifacts only
#   bash scripts/compare-prod-parity.sh diff      compare a captured set against
#                                                 the baseline (WORK dir must hold
#                                                 the capture from `capture`)
#   bash scripts/compare-prod-parity.sh           capture + diff (the gate run)
#
# Every network action is a read-only GET against the local origin via
# curl --resolve. Nothing is written to production, nothing is POSTed, and no
# secret is ever read or printed.
#
# Known-delta class (reported, not failed): the admin bundle name may differ
# from live because live's admin SPA was redeployed on the Plesk box
# 2026-12-15 14:20, after the VPS clone at 1f09ce7. That delta is a G4-gate
# decision item, not a defect this script can adjudicate.
#
# Knobs: BASELINE_DIR WORK.

set -uo pipefail

BASELINE_DIR="${BASELINE_DIR:-/root/scratch/rn-g4-baseline-20261215}"
WORK="${WORK:-/root/scratch/rn-g4-parity-$(date +%Y%m%dT%H%M%S)}"
MODE="${1:-full}"

TREE_PREFIX="/root/restnest-prod/restnest-nextjs/src/app/api"
RESOLVE="restnest.ca:443:127.0.0.1"
BASE="https://restnest.ca"
PAGES=( "/" "/management" "/contact" "/faq" )

FAIL=0
ok()   { echo "[ok  ] $*"; }
fail() { echo "[FAIL] $*"; FAIL=$((FAIL + 1)); }
note() { echo "[note] $*"; }

preflight() {
  local f
  for f in sitemap-live.xml robots-live.txt head_.html head_management.html \
           head_contact.html head_faq.html admin-live.html api-routes.txt api-statuses.txt; do
    [[ -f "$BASELINE_DIR/$f" ]] || fail "baseline missing: $BASELINE_DIR/$f"
  done
  if systemctl is-active --quiet restnest-prod; then
    ok "restnest-prod unit active"
  else
    fail "origin not active: restnest-prod unit is not running — run scripts/activate-prod.sh first"
  fi
  ls /etc/nginx/sites-enabled | grep -qx restnest-prod \
    && ok "vhost restnest-prod enabled" || fail "vhost restnest-prod not enabled"
  ls /etc/nginx/sites-enabled | grep -qx restnest-prod-admin \
    && ok "vhost restnest-prod-admin enabled" || fail "vhost restnest-prod-admin not enabled"
}

capture() {
  mkdir -p "$WORK"
  curl -sk --connect-timeout 10 --resolve "$RESOLVE" "$BASE/sitemap.xml" -o "$WORK/sitemap-origin.xml" || fail "sitemap fetch"
  curl -sk --connect-timeout 10 --resolve "$RESOLVE" "$BASE/robots.txt"    -o "$WORK/robots-origin.txt"  || fail "robots fetch"
  local p n
  for p in "${PAGES[@]}"; do
    n=$(echo "$p" | tr '/' '_')
    curl -sk --connect-timeout 10 --resolve "$RESOLVE" "$BASE$p" -o "$WORK/head${n}.origin.html" || fail "head fetch $p"
  done
  local props u slug
  props=$(grep -oE 'https://restnest\.ca/properties/[^<]+' "$BASELINE_DIR/sitemap-live.xml" | head -3)
  for u in $props; do
    slug=$(basename "$u")
    curl -sk --connect-timeout 10 --resolve "$RESOLVE" "$u" -o "$WORK/head_property_${slug}.origin.html" || fail "head fetch $u"
  done
  curl -sk --connect-timeout 10 --resolve admin.restnest.ca:443:127.0.0.1 https://admin.restnest.ca/ \
    -o "$WORK/admin-origin.html" || fail "admin fetch"
  : > "$WORK/api-statuses-origin.txt"
  local f code
  while read -r f; do
    p=${f#"$TREE_PREFIX"}
    p=${p%/route.ts}
    if [[ "$p" == *'[...path]'* ]]; then
      code=$(curl -sk -o /dev/null -w '%{http_code}' --connect-timeout 10 --resolve "$RESOLVE" "$BASE/api/hostaway/foo")
      echo "$code /api/hostaway/[...path]" >> "$WORK/api-statuses-origin.txt"
    else
      p=$(echo "$p" | sed -E 's/\[([a-z]+)\]/x\1/g')
      code=$(curl -sk -o /dev/null -w '%{http_code}' --connect-timeout 10 --resolve "$RESOLVE" "$BASE/api$p")
      echo "$code /api$p" >> "$WORK/api-statuses-origin.txt"
    fi
  done < "$BASELINE_DIR/api-routes.txt"
  note "captured origin artifacts into $WORK"
}

compare() {
  [[ -f "$WORK/sitemap-origin.xml" ]] || { fail "no capture found under $WORK — run mode=capture first"; }
  diff <(grep -oE '<loc>[^<]+</loc>' "$BASELINE_DIR/sitemap-live.xml" | sort) \
       <(grep -oE '<loc>[^<]+</loc>' "$WORK/sitemap-origin.xml" | sort) >/dev/null 2>&1 \
    && ok "sitemap: identical <loc> set" || fail "sitemap <loc> set differs"
  if cmp -s "$BASELINE_DIR/robots-live.txt" "$WORK/robots-origin.txt"; then
    ok "robots.txt identical"
  else
    fail "robots.txt differs"
    diff -u "$BASELINE_DIR/robots-live.txt" "$WORK/robots-origin.txt" | head -8
  fi
  local p n bt bo ct co
  for p in "${PAGES[@]}"; do
    n=$(echo "$p" | tr '/' '_')
    bt=$(grep -oE '<title>[^<]*</title>' "$BASELINE_DIR/head${n}.html" | head -1)
    bo=$(grep -oE '<title>[^<]*</title>' "$WORK/head${n}.origin.html" | head -1)
    [[ "$bt" == "$bo" ]] && ok "title match $p" || fail "title differs $p (baseline: $bt | origin: $bo)"
    ct=$(grep -oE '<link[^>]*rel="canonical"[^>]*>' "$BASELINE_DIR/head${n}.html" | head -1)
    co=$(grep -oE '<link[^>]*rel="canonical"[^>]*>' "$WORK/head${n}.origin.html" | head -1)
    [[ "$ct" == "$co" ]] && ok "canonical match $p" || fail "canonical differs $p"
  done
  local props u slug
  props=$(grep -oE 'https://restnest\.ca/properties/[^<]+' "$BASELINE_DIR/sitemap-live.xml" | head -3)
  for u in $props; do
    slug=$(basename "$u")
    bt=$(grep -oE '<title>[^<]*</title>' "$BASELINE_DIR/head_property_${slug}.html" | head -1)
    bo=$(grep -oE '<title>[^<]*</title>' "$WORK/head_property_${slug}.origin.html" | head -1)
    [[ -n "$bo" && "$bt" == "$bo" ]] && ok "title match $u" || fail "title differs $u (baseline: $bt | origin: $bo)"
  done
  local at ao ab ob
  at=$(grep -oE '<title>[^<]*</title>' "$BASELINE_DIR/admin-live.html" | head -1)
  ao=$(grep -oE '<title>[^<]*</title>' "$WORK/admin-origin.html" | head -1)
  [[ "$at" == "$ao" ]] && ok "admin title match" || fail "admin title differs (baseline: $at | origin: $ao)"
  ab=$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' "$BASELINE_DIR/admin-live.html" | head -1)
  ob=$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' "$WORK/admin-origin.html" | head -1)
  if [[ "$ab" == "$ob" ]]; then
    ok "admin bundle matches live"
  else
    note "admin bundle differs — known class (live redeployed after the VPS clone): baseline=$ab origin=$ob — G4 gate decision item"
  fi
  local code path ocode
  while read -r code path; do
    [[ -n "$code" && -n "$path" ]] || continue
    ocode=$(awk -v p="$path" '$2==p {print $1}' "$WORK/api-statuses-origin.txt" | head -1)
    if [[ -z "$ocode" ]]; then
      fail "api route missing on origin: $path"
    elif [[ "$ocode" != "$code" ]]; then
      fail "api status differs $path (baseline: $code | origin: $ocode)"
    fi
  done < "$BASELINE_DIR/api-statuses.txt"
  while read -r ocode path; do
    [[ -n "$ocode" && -n "$path" ]] || continue
    awk -v p="$path" '$2==p {found=1} END{if(!found) exit 1}' "$BASELINE_DIR/api-statuses.txt" \
      || fail "api route new on origin: $path ($ocode)"
  done < "$WORK/api-statuses-origin.txt"
  local matched=0 total=0
  while read -r code path; do
    [[ -n "$code" && -n "$path" ]] || continue
    total=$((total + 1))
    ocode=$(awk -v p="$path" '$2==p {print $1}' "$WORK/api-statuses-origin.txt" | head -1)
    [[ "$ocode" == "$code" ]] && matched=$((matched + 1))
  done < "$BASELINE_DIR/api-statuses.txt"
  ok "api routes compared: $matched/$total identical"
}

case "$MODE" in
  check)   preflight ;;
  capture) preflight || exit 1; capture ;;
  diff)    compare ;;
  full)    preflight || exit 1; capture; compare ;;
  *)       echo "unknown mode '$MODE' (check|capture|diff|full)" >&2; exit 2 ;;
esac

if [[ $FAIL -eq 0 ]]; then
  echo "RESULT PASS — zero unexplained diffs"
  exit 0
else
  echo "RESULT FAIL — $FAIL unexplained diff(s)"
  exit 1
fi
