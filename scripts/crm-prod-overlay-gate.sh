#!/usr/bin/env bash
# crm-prod-overlay-gate.sh — decide whether an admin bundle may replace what production serves today,
# and if so replace it without losing anything.
#
# WHY THIS EXISTS. Two measured facts, both from 2026-12-22:
#   1. admin.restnest.ca is served by nginx on the Plesk box from
#      /var/www/vhosts/restnest.ca/admin.restnest.ca/dist (#117), and whatever lands there is overwritten
#      by the next build of RestNestHQ/restnest, because the CRM and the Content Automation panel are
#      uncommitted files in that tree (#174, #177).
#   2. The CRM bundle and the live bundle are mutually destructive. The live bundle carries their guest
#      rewards work (PortalRewards 300 occurrences, GuestPortalOperations 210, 'Reason shown to guest' 2);
#      the CRM bundle carries 0 of each. The CRM bundle carries owner-crm/CrmPanel/CrmAccessGate; the live
#      bundle carries 0 of each. Publishing either over the other deletes a feature set.
#
# THE TRAP THIS SCRIPT IS BUILT AROUND. Comparing Vite chunk *filenames* says the CRM bundle is a strict
# superset of the live bundle — every live chunk name exists in ours, nine chunks added. That verdict is
# WRONG, because PortalRewards and GuestPortalOperations are not their own chunks: they are inlined into
# chunks whose names are unchanged, so a filename diff cannot see them. Only the bytes decide. So this gate
# greps content, in both directions, and a name-superset result is reported as context and never as a pass.
#
# Subcommands:
#   inventory  <bundle-dir>                       print the marker table for one bundle (TSV: marker, files, hits)
#   check      --live <dir> --candidate <dir>     the destructive test; writes an inventory artefact on PASS
#   check      --live-inventory <tsv> --candidate <dir>
#                                               the same test when the live bundle lives on another box: run
#                                               `inventory` there (NO_EVIDENCE=1 writes nothing), carry the TSV
#                                               back, compare here. This is how the gate was run against the
#                                               Plesk docroot on 2026-12-22 without putting a file on that box.
#   publish    --live <dir> --candidate <dir> --edge <url> GO=PROD-OVERLAY-GO
#                                               re-check, back up, replace, verify disk against edge
#
# The live dir defaults to the Plesk docroot when run there; the check reads files only. `publish` is the
# only subcommand that writes, it needs the literal token, and it prints the path of its own backup — never
# a runnable undo command (D-015), because restoring a bundle is a human decision with a diff in front of it.
set -uo pipefail

LIVE="${LIVE_DIR:-/var/www/vhosts/restnest.ca/admin.restnest.ca/dist}"
LIVE_INV="${LIVE_INVENTORY:-}"
CAND="${CAND_DIR:-}"
EDGE="${EDGE_URL:-https://admin.restnest.ca}"
GO="${GO:-}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_ROOT="${BACKUP_ROOT:-/var/www/vhosts/restnest.ca/private}"
EVIDENCE_DIR="${EVIDENCE_DIR:-${TMPDIR:-/tmp}/crm-overlay-gate}"
INVENTORY="marker	files	hits"

# Content that must SURVIVE a publish — theirs, measured in the live bundle on 2026-12-22 13:22 UTC
# (PortalRewards 300 occurrences, GuestPortalOperations 210, 'Reason shown to guest' 2, 'Only administrators
# can add' 1, 'This wallet is unavailable' 1). Markers are |-separated because several contain spaces, and
# they are matched with grep -F, so a space is a space and not a wildcard.
# The gate fails these markers present-but-zero in the candidate. It does not require them to exist live:
# if production loses a feature before we publish, the gate stays quiet about it and the live-inventory
# table above the verdict still shows the hole.
# MINIFICATION IS THE TRAP INSIDE THE TRAP. The served bundle is a dev-mode build (#117): component names
# appear hundreds of times as plain identifiers (PortalRewards 300, GuestPortalOperations 210, AnalyticsManager
# 281). A minified build renames those identifiers away, so a name marker reads 0 in a candidate that ships
# the feature intact — the first real run of this gate produced exactly that false verdict. So every guarded
# marker below is a user-visible string literal, which survives any amount of minification. The identifier
# names are still printed, under INFO, so the dev-vs-minified shape stays visible.
THEIRS='Rewards administration|Reason shown to guest|Only administrators can add points|This wallet is unavailable|Review points credits|Filter bookings|Guest, email, home or reservation|Enter a reason|Confirm points credit decision'
# Reported, never enforced: identifiers, comparable only between two builds of the same mode.
INFO='PortalRewards|GuestPortalOperations|bookingFilters'
# Content that must ARRIVE with the candidate — ours. A candidate without these is not our CRM.
OURS='owner-crm|CrmPanel|CrmAccessGate'
# Everything counted in the verdict table. Deliberately excludes $INFO: the table enforces what it prints,
# and an identifier name is not comparable across a dev-mode bundle and a minified one.
COUNTED="$THEIRS|$OURS|ContentAutomation|BlogManager|GuestsManager|AnalyticsManager|OwnersManager|InquiriesManager|PropertiesManager|SEOManager|UsersManager|AccountingSystem|ReEngagementDashboard|ExperiencesManager|BookingsManager"

fail() { printf 'ABORT: %s\n' "$1"; exit 1; }

count_marker() { # $1 dir, $2 marker -> "files hits"
  local d="$1" m="$2"
  printf '%s %s' \
    "$(grep -rlF "$m" "$d/assets" 2>/dev/null | wc -l | tr -d ' ')" \
    "$(grep -rhoF "$m" "$d/assets" 2>/dev/null | wc -l | tr -d ' ')"
}

describe() { # $1 label, $2 dir
  local d="$2"
  printf '%-10s dir=%s\n' "$1" "$d"
  [ -d "$d/assets" ] || { printf '             ASSETS DIR ABSENT\n'; return 1; }
  printf '             index_sha=%s entry=%s assets=%s\n' \
    "$(sha256sum "$d/index.html" 2>/dev/null | cut -c1-8)" \
    "$(grep -oE 'assets/[A-Za-z0-9._-]+\.js' "$d/index.html" 2>/dev/null | head -1)" \
    "$(ls -1 "$d/assets" 2>/dev/null | wc -l | tr -d ' ')"
  return 0
}

chunk_names() { # $1 dir -> stripped chunk names, sorted, unique
  ls -1 "$1/assets" 2>/dev/null | sed -E 's/-[A-Za-z0-9_-]{8}\.(js|css|svg|png|webp|jpg|jpeg)$//' | sort -u
}

inventory() {
  local d="${1:-}" m r
  [ -n "$d" ] || fail 'inventory needs a bundle dir'
  describe inventory "$d" || fail 'no assets dir'
  printf '%s\n' "$INVENTORY"
  local oifs="$IFS"; IFS='|'
  for m in $COUNTED; do
    r="$(count_marker "$d" "$m")"; printf '%s\t%s\t%s\n' "$m" "${r%% *}" "${r##* }"
  done
  IFS="$oifs"
}

live_hits() { # $1 marker -> "files hits" for the live side, whether that side is a dir or an inventory file
  if [ -n "$LIVE_INV" ]; then
    awk -F'\t' -v m="$1" '$1==m {print $2, $3; found=1} END {if (!found) print "0 0"}' "$LIVE_INV"
  else
    count_marker "$LIVE" "$1"
  fi
}

describe_live() {
  if [ -n "$LIVE_INV" ]; then
    printf 'live       inventory=%s\n' "$LIVE_INV"
    printf '             markers=%s\n' "$(awk -F'\t' 'NF==3 && $1!="marker"' "$LIVE_INV" | wc -l | tr -d ' ')"
  else
    describe live "$LIVE" || return 1
  fi
}

check() {
  local lost=0 missing_ours=0 namelost=0 m r cf ch lf lh lost_list="" missing_list="" name_list=""
  [ -n "$CAND" ] || fail 'check needs --candidate <dir>'
  if [ -n "$LIVE_INV" ]; then
    [ -r "$LIVE_INV" ] || fail "live inventory not readable: $LIVE_INV"
  else
    [ -d "$LIVE/assets" ] || fail "live bundle not readable at $LIVE — run this on the box that serves admin.restnest.ca, or pass --live-inventory"
  fi
  [ -d "$CAND/assets" ] || fail "candidate has no assets dir at $CAND"
  echo "=== crm-prod-overlay-gate.sh check stamp $STAMP utc $(date -u +%FT%TZ) READ-ONLY ==="
  describe_live
  describe candidate "$CAND" || fail 'candidate unreadable'

  echo
  printf '%-34s %-12s %-12s %s\n' marker 'live f/h' 'cand f/h' verdict
  local oifs="$IFS"; IFS='|'
  for m in $COUNTED; do
    r="$(live_hits "$m")"; lf="${r%% *}"; lh="${r##* }"
    r="$(count_marker "$CAND" "$m")"; cf="${r%% *}"; ch="${r##* }"
    verdict='ok'
    if [ "$lh" -gt 0 ] && [ "$ch" -eq 0 ]; then verdict='LOST — live has it, candidate does not'; lost=$((lost+1)); lost_list="$lost_list '$m'"; fi
    if [ "$lh" -eq 0 ] && [ "$ch" -gt 0 ]; then verdict='new in candidate'; fi
    for o in $OURS; do
      [ "$m" = "$o" ] && [ "$ch" -eq 0 ] && { verdict='MISSING — this is not a CRM build'; missing_ours=$((missing_ours+1)); missing_list="$missing_list $m"; }
    done
    printf '%-34s %-12s %-12s %s\n' "$m" "$lf/$lh" "$cf/$ch" "$verdict"
  done

  echo
  echo '--- INFO: identifier names, printed and not enforced (a minified candidate renames them away) ---'
  for m in $INFO; do
    r="$(live_hits "$m")"; lf="${r%% *}"; lh="${r##* }"
    r="$(count_marker "$CAND" "$m")"; printf '  %-34s live %s/%s   candidate %s/%s\n' "$m" "$lf" "$lh" "${r%% *}" "${r##* }"
  done

  echo
  echo "--- chunk-name relation (context only, never a verdict — see the header) ---"
  local live_only='' cand_only
  if [ -n "$LIVE_INV" ]; then
    printf '  name comparison skipped: the live side is an inventory file, its chunk list lives on the other box\n'
    printf '  candidate chunk names: %s\n' "$(chunk_names "$CAND" | tr '\n' ' ')"
  else
    live_only="$(comm -23 <(chunk_names "$LIVE") <(chunk_names "$CAND") | tr '\n' ' ')"
    cand_only="$(comm -13 <(chunk_names "$LIVE") <(chunk_names "$CAND") | tr '\n' ' ')"
    printf '  live-only names (empty is expected, names survive inlining): %s\n' "${live_only:-none}"
    printf '  candidate-only names: %s\n' "${cand_only:-none}"
    for m in $live_only; do [ -n "$m" ] && namelost=$((namelost+1)) && name_list="$name_list $m"; done
  fi
  IFS="$oifs"
  [ "$namelost" -eq 0 ] || echo "  A live chunk name is absent from the candidate: a lazy route disappeared."

  # The artefact is optional by design: a read-only pass on the production box must be able to decline to
  # write anything at all (NO_EVIDENCE=1), which is how this gate was run against the live docroot.
  local artefact="$EVIDENCE_DIR/overlay-check-$STAMP.tsv"
  [ "${NO_EVIDENCE:-0}" = "1" ] || mkdir -p "$EVIDENCE_DIR" 2>/dev/null
  if [ "${NO_EVIDENCE:-0}" = "1" ]; then
    echo '  inventory artefact: suppressed, this run wrote nothing (NO_EVIDENCE=1)'
  else
  { printf 'live\t%s\n' "$LIVE"; printf 'candidate\t%s\n' "$CAND"; printf '%s\n' "$INVENTORY"
    local iifs="$IFS"; IFS='|'
    for m in $COUNTED; do r="$(live_hits "$m")"; lf="${r%% *}"; lh="${r##* }"
                         r="$(count_marker "$CAND" "$m")"; printf '%s\t%s/%s\t%s/%s\n' "$m" "$lf" "$lh" "${r%% *}" "${r##* }"; done
    IFS="$iifs"
  } > "$artefact" 2>/dev/null && echo "  inventory artefact: $artefact"
  fi

  echo
  echo "=== OVERLAY GATE VERDICT ==="
  [ "$lost" -eq 0 ] || echo "FEATURE LOSS: $lost marker(s) live today are absent from the candidate:$lost_list"
  [ "$missing_ours" -eq 0 ] || echo "NOT A CRM BUILD: candidate lacks:$missing_list"
  [ "$namelost" -eq 0 ] || echo "CHUNK NAME LOSS: $namelost live chunk name(s) absent from the candidate:$name_list"
  if [ "$lost" -eq 0 ] && [ "$missing_ours" -eq 0 ] && [ "$namelost" -eq 0 ]; then
    echo "OVERLAY GATE PASS — the candidate carries every feature the live bundle has, and carries the CRM."
    echo "checked candidate index sha: $(sha256sum "$CAND/index.html" 2>/dev/null | cut -d' ' -f1)"
    return 0
  fi
  echo "OVERLAY GATE FAIL — do not publish this candidate. Rebuild it from the tree production builds from"
  echo "(their origin/main) plus the port, not from an older base."
  return 1
}

publish() {
  [ "$GO" = "PROD-OVERLAY-GO" ] || fail 'publish writes to production. Re-run with GO=PROD-OVERLAY-GO after the check passes.'
  [ -z "$LIVE_INV" ] || fail 'publish needs the live dir on the box that serves the bundle, not an inventory file'
  [ -n "$CAND" ] || fail 'publish needs --candidate <dir>'
  echo "=== crm-prod-overlay-gate.sh publish stamp $STAMP utc $(date -u +%FT%TZ) WRITES TO PRODUCTION ==="
  check || fail 'the overlay check refused this candidate, nothing was written'
  local checked_sha want
  want="$(sha256sum "$CAND/index.html" 2>/dev/null | cut -d' ' -f1)"
  [ -n "$want" ] || fail 'candidate index unreadable'
  BACKUP="$BACKUP_ROOT/admin-dist-before-overlay-$STAMP"
  echo
  echo "--- back up what is live, before writing ---"
  cp -a "$LIVE" "$BACKUP" || fail 'backup failed, nothing was written'
  echo "backup path: $BACKUP ($(find "$BACKUP" -type f | wc -l) files, $(du -sk "$BACKUP" | cut -f1) KiB)"
  echo "rollback is a human decision on that tree; its path is above and no restore command is printed here (D-015)."
  echo
  echo "--- replace ---"
  rsync -a --delete --exclude='.htaccess' "$CAND/" "$LIVE/" || fail 'rsync failed — restore from the backup path above'
  echo "rsync rc=0"
  echo
  echo "--- verify the served bytes, not the copy ---"
  printf 'disk index sha: %s\n' "$(sha256sum "$LIVE/index.html" | cut -d' ' -f1)"
  printf 'checked sha   : %s\n' "$want"
  [ "$(sha256sum "$LIVE/index.html" | cut -d' ' -f1)" = "$want" ] || fail 'disk index differs from the checked candidate'
  ENTRY="$(grep -oE 'assets/[A-Za-z0-9._-]+\.js' "$LIVE/index.html" | head -1)"
  curl -sS -o "/tmp/overlay-edge-$STAMP.html" --max-time 30 -H 'Cache-Control: no-cache' \
    -w 'edge index http=%{http_code} bytes=%{size_download}\n' "$EDGE/" || echo '  edge fetch failed'
  printf 'edge index sha: %s\n' "$(sha256sum "/tmp/overlay-edge-$STAMP.html" 2>/dev/null | cut -c1-8)"
  curl -sS -o "/tmp/overlay-edge-$STAMP.js" --max-time 60 -w 'edge entry http=%{http_code} bytes=%{size_download}\n' "$EDGE/$ENTRY" || echo '  edge entry fetch failed'
  printf 'edge entry markers: owner-crm=%s CrmPanel=%s\n' \
    "$(grep -oF 'owner-crm' "/tmp/overlay-edge-$STAMP.js" 2>/dev/null | wc -l)" \
    "$(grep -oF 'CrmPanel' "/tmp/overlay-edge-$STAMP.js" 2>/dev/null | wc -l)"
  local pifs="$IFS"; IFS='|'
  for m in $THEIRS; do
    r="$(count_marker "$LIVE" "$m")"; printf '  still on disk after publish: %-34s files=%s hits=%s\n' "$m" "${r%% *}" "${r##* }"
  done
  IFS="$pifs"
  echo "PUBLISH_DONE stamp=$STAMP backup=$BACKUP"
}

CMD="${1:-check}"; shift || true
POS=""
while [ $# -gt 0 ]; do
  case "$1" in
    --live) LIVE="${2:-}"; shift 2 ;;
    --candidate) CAND="${2:-}"; shift 2 ;;
    --edge) EDGE="${2:-}"; shift 2 ;;
    --live-inventory) LIVE_INV="${2:-}"; shift 2 ;;
    -*) fail "unknown flag: $1" ;;
    *) POS="$1"; shift ;;            # a bare path is the bundle dir for `inventory`
  esac
done
case "$CMD" in
  inventory) inventory "${POS:-${CAND:-$LIVE}}" ;;
  check) check ;;
  publish) publish ;;
  *) fail "unknown subcommand: $CMD (inventory | check | publish)" ;;
esac
