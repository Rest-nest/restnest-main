#!/usr/bin/env bash
# admin-sidebar-drawer-publish.sh — publish the #157 drawer repair to the served admin bundle.
#
# WHAT THIS IS. scripts/admin-sidebar-drawer-fix.sh patches /root/restnest-prod and proves the patch
# in a throwaway build. It deliberately stops there: it does not publish, because publishing is a
# production action and needs its own gate, its own snapshot and its own undo. This script is that
# second half. It takes the built dist, snapshots what /var/www serves today, refuses to prune
# anything it did not build, publishes, and then verifies the SERVED files rather than the build log.
#
# WHY VERIFY THE SERVED FILES AND NOT THE BUILD. A build can pass every control and still not be what
# nginx answers with: a stale rsync, a second writer, a vhost root that moved. The proof that the
# owner's browser gets the fix is a byte-identity check between the dist the controls passed and the
# files on disk under the vhost root, plus two HTTP 200s for the entry chunk and the stylesheet the
# index actually references.
#
# WHICH OF THOSE HOLDS WHEN THE SERVED ROOT IS A FIXTURE. The byte-identity check is about $SERVED and
# so it holds for a rehearsal. The two HTTP 200s are about the PUBLIC hostname, and a fixture's hashed
# filenames were never published there — so when $SERVED is not the root the hostname serves, those two
# probes are named-skipped instead of run, and the index probe is re-worded as box health. Setting
# PUBLISH_PROD_SERVED to the fixture path makes the hostname probes run against it.
#
# THE NEGATIVE CONTROL. The snapshot's JS chunk is checked for the ABSENCE of the `&&"open"` argument
# the patch inserts. If the chunk already carries it, the repair is not new and this script is
# publishing something else — so it reports that instead of claiming a fix. The chunk, not the
# stylesheet: .dashboard-sidebar.open has been compiled out of the owner's src/index.css all along, so
# its presence in the CSS proves nothing about whether the component ever applies the class.
#
# DRY RUN IS THE DEFAULT, and it writes nothing but a snapshot. Without PUBLISH_GO=1 the patch script
# runs in its own dry-run mode, so the owner's source tree is not touched either, and the steps that
# need a built dist are reported as not evaluated rather than quietly skipped. The snapshot is still
# taken, because the delete-guard needs a real file list to compare against; it goes to /root/scratch
# and nowhere else. To rehearse the publish half against a dist that already exists, pass
# PUBLISH_SKIP_PATCH=1 — that is what .local/publish-h/ does.
#
# NOT DONE BY THIS SCRIPT (deliberately): no nginx reload, no service restart, no git commit, no push
# to RestNestHQ/restnest (D-016), no change to /root/restnest-main, no edit of the owner's files
# beyond the one line the patch script inserts.
#
# Undo: this script's own snapshot is the undo for the publish, and the patch script's MANIFEST is the
# undo for the source edit. Neither command is printed here on purpose — an undo travels in its own
# message, so that it cannot be fired by accident alongside the step it reverses.
#
# usage:  PUBLISH_GO=1 bash scripts/admin-sidebar-drawer-publish.sh
# knobs:  PUBLISH_SKIP_PATCH=1  publish a dist that already exists (rehearsal, and re-publishes)
#         PUBLISH_SERVED=…      vhost root to write (fixtures only; production default below)
#         PUBLISH_PROD_SERVED=… what counts as "the root the hostname serves", for the HTTP controls
#                               only. Defaults to /var/www/restnest-prod-admin. A rehearsal whose
#                               fixture IS the root should set this to the fixture path, so the asset
#                               probes run against it instead of being named-skipped.
#         PUBLISH_EXPECT_SECTION=1  the dist carries the Owner CRM sidebar section, so the eight classes
#                                   that block names are proven styled in the built CSS and again in the
#                                   served CSS, and 'owner-crm' is proven to reach a chunk (steps 4b/7b).
#                                   Off by default: the drawer repair publishes without it.
set -uo pipefail

TARGET="${TARGET:-/root/restnest-prod}"
SOURCE="${SOURCE:-/root/restnest-main}"
SCRATCH="${SCRATCH:-/root/scratch}"
# The vhost root that https://admin.restnest.ca serves on this box (read off `nginx -T`, 2026-12-21).
# It is a variable and not a literal because the HTTP controls below compare $SERVED against it, and a
# rehearsal has to be able to say "this fixture IS the root the hostname serves" without writing to
# /var/www. That is what PUBLISH_PROD_SERVED is for — see the knob list above.
PROD_SERVED="${PUBLISH_PROD_SERVED:-/var/www/restnest-prod-admin}"
SERVED="${PUBLISH_SERVED:-$PROD_SERVED}"
GO="${PUBLISH_GO:-0}"
SKIP_PATCH="${PUBLISH_SKIP_PATCH:-0}"
SKIP_HTTP="${PUBLISH_SKIP_HTTP:-0}"
# Set to 1 when the dist carries the Owner CRM sidebar section rather than (or as well as) the drawer
# repair, so the eight emerald classes and the section id are proven in the built bundle and again in
# what is served. Off by default: the drawer repair publishes without it.
EXPECT_SECTION="${PUBLISH_EXPECT_SECTION:-0}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
SNAP="${PUBLISH_SNAP:-$SCRATCH/admin-before-drawer-$STAMP}"
BUILD="${PUBLISH_BUILD:-$SCRATCH/sidebar-drawer-build-$STAMP}"
BACKUP="${PUBLISH_BACKUP:-$SCRATCH/sidebar-drawer-backup-$STAMP}"
# DRAWER_LOG is a directory in the patch script (it mkdir -p's it and writes spa-build.log inside),
# so it cannot be this script's log file. Two paths, two jobs.
PLOGDIR="${PUBLISH_LOG_DIR:-$SCRATCH/drawer-publish-log-$STAMP}"
PLOG="${PUBLISH_LOG:-$SCRATCH/drawer-publish-$STAMP.log}"
SIDEBAR_REL="src/components/admin/Sidebar.tsx"
# The active-state class list the Owner CRM section block emits verbatim, in the shape the minifier
# leaves it in a chunk. See the note above section_controls for why this and not 'owner-crm'.
SECTION_NEEDLE="bg-emerald-600 border-emerald-600 text-white shadow-sm"
FIX="$BUILD/dist"
FAILURES=0

note() { printf '%s\n' "$*"; }
ok()   { printf '  [ok] %s\n' "$*"; }
bad()  { printf '  [FAIL] %s\n' "$*"; FAILURES=$((FAILURES + 1)); }
warn() { printf '  [note] %s\n' "$*"; }
skip() { printf '  [skip] %s\n' "$*"; }

# open_class_in <chunk-file> — prints yes, no, or absent.
#
# WHY THIS READS THE CHUNK AND NOT THE STYLESHEET. The repair is a class the component adds, so the
# artefact that carries it is the JavaScript. `.dashboard-sidebar.open` has been in the built
# stylesheet since before this work started: it is the owner's own rule in src/index.css, compiled
# verbatim, and it is the rule that un-hides the drawer. Its presence says nothing about whether the
# component ever applies the class — which is exactly what #157 is. Measured on the bundle served at
# the time of writing (index-Bh8q7SZA.js): the anchor is followed by
# `r?"translate-x-0":"-translate-x-full lg:translate-x-0",o?"lg:w-20":"lg:w-64"` and there is not one
# `&&"open"` in any served chunk. So the window below the anchor is the control, and "absent" means
# the chunk does not carry the sidebar at all.
open_class_in() {
  python3 - "$1" <<'PY'
import sys, re
p = sys.argv[1]
try:
    s = open(p, encoding='utf-8', errors='ignore').read()
except OSError:
    print('absent'); sys.exit(0)
ANCHOR = 'dashboard-sidebar transition-all duration-300 ease-in-out lg:translate-x-0'
i = s.find(ANCHOR)
if i < 0:
    print('absent'); sys.exit(0)
print('yes' if re.search(r'&&\s*["\']open["\']', s[i:i + 260]) else 'no')
PY
}

# find_chunk <dir> — the chunk that carries the sidebar's className anchor, or nothing.
#
# -s and not -q. `-q` suppresses -l's own output (measured: `grep -lqs <anchor> ./*.js` prints nothing
# and exits 0 whether or not a chunk matched), so pairing them made this helper unable ever to return a
# filename, and every step that reads a chunk then reported "chunk carrying the sidebar: none". -s keeps
# stderr quiet without stealing stdout.
find_chunk() {
  grep -sl "dashboard-sidebar transition-all duration-300 ease-in-out lg:translate-x-0" "$1"/*.js 2>/dev/null | head -1
}

# section_controls <css> <chunks-dir> <label> — the proof that the Owner CRM sidebar section is in the
# bundle, run against the built dist before the publish and against the served files after it.
#
# WHY THE CSS IS CHECKED CLASS BY CLASS. That is the #147 trap: an undefined colour token still emits
# the class name and no rule, so the block renders in whatever it inherits and the sidebar looks
# "unstyled" rather than broken. The needles are fixed strings because Tailwind escapes the variant
# colon — `hover:bg-emerald-50` lands in the stylesheet as `.hover\:bg-emerald-50:hover`, which a plain
# `.hover:bg-emerald-50` needle would not find. Same eight classes and same method as step 10 of
# scripts/admin-sidebar-owner-section.sh, so the two scripts prove the same thing the same way.
#
# This is opt-in (PUBLISH_EXPECT_SECTION=1) because the drawer repair publishes without it: the section
# is a different change with a different proof obligation, and a control that runs when its subject
# was never asked for would report a failure that means nothing.
# WHY THE POSITIVE CONTROL READS THE CLASS STRING AND NOT 'owner-crm'. 'owner-crm' is the section ID,
# and it is in the bundle whether or not the section is: App.tsx routes `case 'owner-crm'`, so the
# string ships with the CRM port from P4. Measured on the live vhost on 2026-12-21 (index-DV5K5dsA.js,
# the drawer-only build): `grep -l owner-crm` matched 1 chunk with 2 occurrences, while
# `grep -lF "bg-emerald-600 border-emerald-600 text-white shadow-sm"` matched 0. A needle that is
# already satisfied by the tree being repaired cannot fail, so it was not a control at all — it was a
# green light that would have stayed green with the section missing. The class string below is the
# active-state list the section block emits verbatim (scripts/admin-sidebar-owner-section.sh, the
# `"bg-emerald-600 border-emerald-600 text-white shadow-sm"` arm of its ternary), minified into the
# chunk as one string literal, and measured absent from the live bundle.
section_controls() {
  local css="$1" chunks="$2" label="$3"
  local cls needle hit
  if [ -z "$css" ]; then
    skip "section controls: not evaluated — no index-*.css under $label to read the eight classes against"
    return
  fi
  for cls in bg-emerald-600 border-emerald-600 text-white bg-white border-emerald-200 text-emerald-700 'hover:bg-emerald-50' shadow-sm; do
    needle=".$cls"
    needle="${needle//:/\\:}"
    if grep -qF "$needle" "$css"; then
      ok "styled in the $label CSS: $needle"
    else
      bad "UNSTYLED in the $label CSS: $needle — the Owner CRM section would render without this colour"
    fi
  done
  hit="$(grep -slF "$SECTION_NEEDLE" "$chunks"/*.js 2>/dev/null | head -1)"
  if [ -n "$hit" ]; then
    ok "positive control: the section's class string reaches the $label bundle ($(basename "$hit"))"
  else
    bad "positive control FAILED: no $label chunk carries '$SECTION_NEEDLE' — the section markup is not in what would be served"
  fi
}

printf '=== admin-sidebar-drawer-publish  mode=%s  stamp=%s ===\n' \
  "$([ "$GO" = "1" ] && echo APPLY || echo 'DRY RUN (no writes to the vhost root)')" "$STAMP"
printf 'self-check: this file is %s\n' "$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
printf 'this file: %s bytes, sha256 %s\n' \
  "$(wc -c < "$0" | tr -d ' ')" "$(sha256sum "$0" 2>/dev/null | cut -d' ' -f1 || shasum -a 256 "$0" | cut -d' ' -f1)"
printf 'log:        %s\n' "$PLOG"
echo

# --- 1. what is about to be written has to be what we think it is -------------
note "1. the vhost root"
[ -d "$SERVED" ] || { bad "$SERVED is not a directory — refusing to publish anywhere"; }
[ -f "$SERVED/index.html" ] && ok "index.html present ($(wc -c < "$SERVED/index.html" | tr -d ' ') bytes)" \
  || bad "$SERVED/index.html is absent — this is not the admin vhost root"
SERVED_COUNT="$(find "$SERVED" -type f 2>/dev/null | wc -l | tr -d ' ')"
printf '  files served today: %s\n' "$SERVED_COUNT"
SERVED_CSS="$(ls -1 "$SERVED"/assets/index-*.css 2>/dev/null | head -1)"
SERVED_JS="$(ls -1 "$SERVED"/assets/index-*.js 2>/dev/null | head -1)"
printf '  entry stylesheet:   %s\n' "${SERVED_CSS:-none}"
printf '  entry chunk:        %s\n' "${SERVED_JS:-none}"
SERVED_CHUNK="$(find_chunk "$SERVED/assets")"
printf '  chunk carrying the sidebar: %s\n' "${SERVED_CHUNK:-none}"
if [ -n "$SERVED_CHUNK" ]; then
  case "$(open_class_in "$SERVED_CHUNK")" in
    yes)    warn "the bundle served TODAY already adds the open class — the repair may already be live. The negative control in step 7 reports that rather than passing it." ;;
    no)     ok "the bundle served today does NOT add the open class — #157 is live, and the repair is new to this publish" ;;
    absent) bad "no served chunk carries the sidebar's className anchor — this is not the bundle this script thinks it is" ;;
  esac
else
  bad "no served chunk carries the sidebar's className anchor — /var/www is not serving this admin"
fi
# Their own stylesheet rule, recorded because it is the rule the fix depends on and a build must keep
# shipping it. Its presence is expected and is not evidence of the repair; open_class_in() above is.
if [ -n "$SERVED_CSS" ] && grep -qF '.dashboard-sidebar.open' "$SERVED_CSS"; then
  ok "the served stylesheet carries their .dashboard-sidebar.open rule — expected, and not evidence of the repair"
fi
echo

# --- 2. snapshot what is served, before anything is written -------------------
note "2. snapshot of what is served"
printf '  snapshot target: %s\n' "$SNAP"
if [ -d "$SERVED" ]; then
  if cp -a "$SERVED" "$SNAP" 2>/dev/null; then
    SNAP_COUNT="$(find "$SNAP" -type f 2>/dev/null | wc -l | tr -d ' ')"
    SNAP_SIZE="$(du -sh "$SNAP" 2>/dev/null | cut -f1)"
    if [ "$SNAP_COUNT" = "$SERVED_COUNT" ]; then
      ok "snapshot taken: $SNAP_COUNT files, $SNAP_SIZE — the same count as what was served"
    else
      bad "snapshot has $SNAP_COUNT files but $SERVED_COUNT were served — the copy is incomplete, so it is not a usable undo"
    fi
  else
    bad "cp -a failed — not publishing without an undo"
  fi
else
  bad "cannot snapshot a directory that does not exist"
fi
echo

# --- 3. the patch and its build ----------------------------------------------
note "3. the patch and its build"
# Found beside this file first and under SOURCE second, for the same reason the dead-class checker is:
# on the box these scripts are run from /root/scratch, where SOURCE is the repo that holds them.
PATCH_SH=""
for cand in "$(cd "$(dirname "$0")" && pwd)/admin-sidebar-drawer-fix.sh" "$SOURCE/scripts/admin-sidebar-drawer-fix.sh"; do
  if [ -f "$cand" ]; then PATCH_SH="$cand"; break; fi
done
if [ "$SKIP_PATCH" = "1" ]; then
  skip "the patch was not run (PUBLISH_SKIP_PATCH=1) — publishing whatever is already in $FIX"
  [ -d "$FIX/assets" ] && ok "a dist to publish exists: $FIX ($(find "$FIX" -type f | wc -l | tr -d ' ') files)" \
    || bad "PUBLISH_SKIP_PATCH=1 but there is no $FIX/assets — nothing to publish"
elif [ -z "$PATCH_SH" ]; then
  bad "no admin-sidebar-drawer-fix.sh beside this file and none under SOURCE=$SOURCE/scripts — the patch cannot be run, so nothing is published"
else
  # The patch follows this script's own gate. A dry run must not write the owner's source tree, so
  # without PUBLISH_GO=1 the patch script runs in its own dry-run mode: same anchors, same controls,
  # no write. That leaves no dist for steps 4-7 to read, and those are reported as not evaluated
  # rather than silently skipped — a dry run that cannot see the publish half says so.
  if [ "$GO" = "1" ]; then
    printf '  running %s with DRAWER_GO=1 (this builds in a copy; it takes a minute)\n' "$PATCH_SH"
    mkdir -p "$PLOGDIR" && chmod 700 "$PLOGDIR"
    ( TARGET="$TARGET" SOURCE="$SOURCE" SCRATCH="$SCRATCH" \
        DRAWER_GO=1 DRAWER_BUILD="$BUILD" DRAWER_BACKUP="$BACKUP" DRAWER_LOG="$PLOGDIR" \
        bash "$PATCH_SH" ) 2>&1 | tee -a "$PLOG"
  else
    printf '  running %s in DRY RUN — same anchors and controls, no write to %s\n' "$PATCH_SH" "$TARGET"
    ( TARGET="$TARGET" SOURCE="$SOURCE" SCRATCH="$SCRATCH" \
        DRAWER_BUILD="$BUILD" DRAWER_BACKUP="$BACKUP" DRAWER_LOG="$PLOGDIR" \
        bash "$PATCH_SH" ) 2>&1 | tee -a "$PLOG"
  fi
  PATCH_RC=${PIPESTATUS[0]}
  if [ "$PATCH_RC" = "0" ]; then
    ok "the patch script exited 0 — its own controls are in $PLOG and $PLOGDIR"
  else
    bad "the patch script exited $PATCH_RC — nothing is published, and the tree may carry a partial edit. Its own log names the restore command; this script did not write to the vhost root."
  fi
fi
echo

if [ "$FAILURES" -gt 0 ]; then
  printf 'admin-sidebar-drawer-publish: %s failure(s), nothing published\n' "$FAILURES"
  exit 1
fi
if [ "$GO" != "1" ] && [ "$SKIP_PATCH" != "1" ]; then
  note "4-7. not evaluated"
  skip "the dist, the delete-guard, the rsync and every served-file control were not evaluated: a dry run does not build, so there is nothing for them to read. They are evaluated by the PUBLISH_GO=1 run, and rehearsed against fixtures in .local/publish-h/."
  printf 'admin-sidebar-drawer-publish: %s failure(s), dry run — %s was not written\n' "$FAILURES" "$SERVED"
  exit "$((FAILURES > 0 ? 1 : 0))"
fi

# --- 4. the dist has to exist and look like the admin bundle ------------------
note "4. the dist to publish"
[ -d "$FIX/assets" ] || { bad "no $FIX/assets — the build produced nothing publishable"; }
[ -f "$FIX/index.html" ] && ok "index.html present ($(wc -c < "$FIX/index.html" | tr -d ' ') bytes)" \
  || bad "no index.html in the dist"
FIX_CSS="$(ls -1 "$FIX"/assets/index-*.css 2>/dev/null | head -1)"
FIX_JS="$(ls -1 "$FIX"/assets/index-*.js 2>/dev/null | head -1)"
FIX_CHUNK="$(find_chunk "$FIX/assets")"
printf '  built stylesheet:    %s\n' "${FIX_CSS:-none}"
printf '  built entry:         %s\n' "${FIX_JS:-none}"
printf '  built sidebar chunk: %s\n' "${FIX_CHUNK:-none}"
[ -n "$FIX_CSS" ] && [ -n "$FIX_JS" ] || bad "the dist has no index-*.css or index-*.js — refusing to publish a half-built bundle"
if [ -n "$FIX_CSS" ]; then
  # Their stylesheet, which this patch never edits. Both rules have to survive the build or the
  # drawer stays broken at <=1024px however correct the component is.
  if grep -qF '.dashboard-sidebar.open' "$FIX_CSS" && grep -qF -- '--tw-translate-x: -100%' "$FIX_CSS"; then
    ok "the built stylesheet still ships their .dashboard-sidebar.open rule and the base hide rule"
  else
    bad "the built stylesheet lost their .dashboard-sidebar.open rule or the base hide rule — publishing this would not fix #157"
  fi
fi
if [ -n "$FIX_CHUNK" ]; then
  case "$(open_class_in "$FIX_CHUNK")" in
    yes) ok "the built bundle adds the open class to the sidebar — the repair is in what would be served" ;;
    no)  bad "the built bundle does NOT add the open class — publishing this would not fix #157" ;;
    *)   bad "the built chunk carrying the anchor does not read as expected — the dist is not the admin bundle" ;;
  esac
else
  bad "no built chunk carries the sidebar's className anchor — the dist is not the admin bundle"
fi
if [ "$EXPECT_SECTION" = "1" ]; then
  note "4b. the Owner CRM section, because PUBLISH_EXPECT_SECTION=1"
  section_controls "$FIX_CSS" "$FIX/assets" built
fi
echo

# --- 5. the delete-guard: nothing pruned that this build did not create -------
note "5. what rsync --delete would remove"
# --delete is how stale hashed chunks leave the vhost root, and that is the point. But a file outside
# assets/ that the served tree has and the dist does not is not a stale chunk — it is something this
# build never produced (a hand-placed file, a vhost fixture), and pruning it would break serving in a
# way no control in this script would notice. So: prune inside assets/ freely, refuse on anything else.
WOULD_GO="$(cd "$SERVED" 2>/dev/null && find . -type f 2>/dev/null | sed 's#^\./##' | sort)"
WOULD_STAY="$(cd "$FIX" 2>/dev/null && find . -type f 2>/dev/null | sed 's#^\./##' | sort)"
PRUNED="$(comm -23 <(printf '%s\n' "$WOULD_GO") <(printf '%s\n' "$WOULD_STAY"))"
if [ -z "$PRUNED" ]; then
  ok "nothing would be pruned — the built dist is a superset of what is served"
else
  OUTSIDE="$(printf '%s\n' "$PRUNED" | grep -v '^assets/' || true)"
  INSIDE="$(printf '%s\n' "$PRUNED" | grep '^assets/' || true)"
  # grep -c prints 0 and exits 1 on no match, so an `|| echo 0` here would print the count twice.
  printf '  pruned inside assets/ (stale hashed chunks, expected): %s\n' "$(printf '%s\n' "$INSIDE" | grep -c .)"
  if [ -z "$OUTSIDE" ]; then
    ok "every pruned file is under assets/ — no hand-placed file is at risk"
  else
    bad "rsync --delete would remove these files the dist never built, and they are not under assets/:"
    printf '%s\n' "$OUTSIDE" | sed 's/^/        /'
  fi
fi
echo

# --- 6. publish ---------------------------------------------------------------
note "6. publish"
if [ "$GO" != "1" ]; then
  if [ "$FAILURES" -gt 0 ]; then
    printf 'admin-sidebar-drawer-publish: DRY RUN, %s failure(s) — not ready\n' "$FAILURES"
    exit 1
  fi
  printf '  DRY RUN: the snapshot and every check above ran; %s was NOT written\n' "$SERVED"
  printf '  re-run with PUBLISH_GO=1 to publish\n'
  exit 0
fi
[ "$FAILURES" -eq 0 ] || { printf 'admin-sidebar-drawer-publish: ABORT, %s failure(s) cannot be overridden\n' "$FAILURES"; exit 1; }
rsync -a --delete "$FIX/" "$SERVED/"
RSYNC_RC=$?
if [ "$RSYNC_RC" = "0" ]; then ok "rsync -a --delete $FIX/ -> $SERVED/ (rc=0)"; else bad "rsync exited $RSYNC_RC — the served tree may be half-written"; fi
echo

# --- 7. controls on what nginx will actually answer with ---------------------
note "7. controls on the served files"
if [ "$RSYNC_RC" = "0" ] && [ -d "$SERVED/assets" ]; then
  # Byte-identity between the dist the patch script's controls passed and the files on disk. This is
  # the claim that matters: every control the patch ran was about $FIX, and this is what makes those
  # controls about the vhost root too.
  DIFFCOUNT=0
  while IFS= read -r rel; do
    [ -n "$rel" ] || continue
    a="$(sha256sum "$FIX/$rel" 2>/dev/null | cut -d' ' -f1)"
    b="$(sha256sum "$SERVED/$rel" 2>/dev/null | cut -d' ' -f1)"
    if [ -n "$a" ] && [ "$a" = "$b" ]; then :; else DIFFCOUNT=$((DIFFCOUNT + 1)); printf '        %s\n' "$rel"; fi
  done <<EOFLIST
$(cd "$FIX" && find . -type f | sed 's#^\./##' | sort)
EOFLIST
  if [ "$DIFFCOUNT" = "0" ]; then
    ok "every file in the dist is byte-identical on disk under the vhost root ($(find "$FIX" -type f | wc -l | tr -d ' ') files)"
  else
    bad "$DIFFCOUNT file(s) in the dist are not byte-identical under $SERVED (listed above)"
  fi

  ENTRY="$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' "$SERVED/index.html" | head -1)"
  if [ -n "$ENTRY" ] && [ -f "$SERVED$ENTRY" ]; then
    ok "index.html references $ENTRY and that file exists ($(wc -c < "$SERVED$ENTRY" | tr -d ' ') bytes)"
  else
    bad "index.html references '${ENTRY:-nothing}' and the file is not on disk — the admin would load blank"
  fi
  STYLESHEET="$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.css' "$SERVED/index.html" | head -1)"
  if [ -n "$STYLESHEET" ] && [ -f "$SERVED$STYLESHEET" ]; then
    ok "index.html references $STYLESHEET and that file exists ($(wc -c < "$SERVED$STYLESHEET" | tr -d ' ') bytes)"
  else
    bad "index.html references '${STYLESHEET:-nothing}' and the file is not on disk"
  fi

  # The repair, read off the served chunk rather than off the build. The stylesheet is not evidence
  # of it: their .dashboard-sidebar.open rule has been compiled out of src/index.css all along, and
  # that rule is what un-hides the drawer — what was missing is the component applying the class.
  SERVED_NOW="$(ls -1 "$SERVED"/assets/index-*.css 2>/dev/null | head -1)"
  if [ -n "$SERVED_NOW" ] && grep -qF '.dashboard-sidebar.open' "$SERVED_NOW" && grep -qF -- '--tw-translate-x: -100%' "$SERVED_NOW"; then
    ok "the served stylesheet still ships their .dashboard-sidebar.open rule and the base hide rule"
  else
    bad "the served stylesheet lost one of the two rules the drawer depends on"
  fi
  SERVED_CHUNK_NOW="$(find_chunk "$SERVED/assets")"
  if [ -n "$SERVED_CHUNK_NOW" ]; then
    case "$(open_class_in "$SERVED_CHUNK_NOW")" in
      yes) ok "the served bundle adds the open class to the sidebar ($(basename "$SERVED_CHUNK_NOW"))" ;;
      no)  bad "the served bundle does NOT add the open class — #157 is still live" ;;
      *)   bad "the served chunk carrying the anchor does not read as expected" ;;
    esac
  else
    bad "no served chunk carries the sidebar's className anchor"
  fi
  # The negative control reads the SNAPSHOT's chunk: rsync --delete has just pruned the pre-publish
  # chunk out of the vhost root, so a control pointed at that path could only ever report "absent",
  # which is not the same fact as "the repair is new".
  PRE_CHUNK="$(find_chunk "$SNAP/assets")"
  if [ -n "$PRE_CHUNK" ]; then
    case "$(open_class_in "$PRE_CHUNK")" in
      no)    ok "negative control: the chunk in the snapshot does NOT add the open class ($(basename "$PRE_CHUNK")) — the repair is new, not pre-existing" ;;
      yes)   warn "negative control: the snapshot's chunk already added the open class — this publish did not introduce the repair" ;;
      *)     skip "negative control not evaluated: the snapshot's chunk carries no className anchor, so there is nothing to contrast against" ;;
    esac
  else
    skip "negative control not evaluated: the snapshot holds no chunk carrying the sidebar anchor"
  fi
  # `-q` with `-l` here is deliberate: this one wants an exit status, not a filename, so -q suppressing
  # -l's output is the point. (find_chunk above wants the filename and therefore uses -s alone.)
  if grep -lqs "dashboard-sidebar" "$SERVED"/assets/*.js 2>/dev/null; then
    ok "positive control: the served chunks still contain the dashboard-sidebar component"
  else
    bad "positive control FAILED: no served chunk mentions dashboard-sidebar"
  fi
  if [ "$EXPECT_SECTION" = "1" ]; then
    note "7b. the Owner CRM section in what is actually served, because PUBLISH_EXPECT_SECTION=1"
    section_controls "$SERVED_NOW" "$SERVED/assets" served
  fi

  # The dead-class checker is looked for beside this file first and under SOURCE second, because this
  # script is run from /root/scratch on the box where SOURCE is the repo that holds it.
  DEAD_SH=""
  for cand in "$(cd "$(dirname "$0")" && pwd)/tw-dead-classes.sh" "$SOURCE/scripts/tw-dead-classes.sh"; do
    if [ -f "$cand" ]; then DEAD_SH="$cand"; break; fi
  done
  if [ -z "$DEAD_SH" ]; then
    skip "deadness control: not evaluated — no tw-dead-classes.sh beside this file and none under SOURCE=$SOURCE, so nothing about dead colour classes is certified"
  elif [ -z "$SERVED_NOW" ]; then
    skip "deadness control: not evaluated — the served tree has no index-*.css to compare the chunks against"
  else
    DEAD_OUT="$(cd "$(dirname "$DEAD_SH")/.." && bash "$DEAD_SH" "$SERVED/assets" "$SERVED_NOW" 2>/dev/null)"
    DEAD_RC=$?
    if [ "$DEAD_RC" = "2" ]; then skip "deadness control: nothing to compare under $SERVED/assets"
    elif [ "$DEAD_RC" != "0" ]; then bad "deadness control exited $DEAD_RC — it did not complete, so nothing is certified"
    elif [ -z "$DEAD_OUT" ]; then ok "deadness: 0 colour classes used by a served chunk and unstyled by the served CSS"
    else bad "deadness: $(printf '%s' "$DEAD_OUT" | grep -c .) class(es) unstyled in what is served: $(printf '%s' "$DEAD_OUT" | tr '\n' ' ')"; fi
  fi

  # HTTP. The loopback probe sends the production Host header over PLAIN HTTP, and nginx's port-80
  # server block covering restnest.ca, www.restnest.ca and admin.restnest.ca is
  #
  #     listen 80; listen [::]:80; server_name restnest.ca www.restnest.ca admin.restnest.ca;
  #     return 301 https://$host$request_uri;
  #
  # (measured with `nginx -T` on the box, 2026-12-21). So 301 to the HTTPS origin is the CORRECT
  # answer to that probe, and this branch used to demand 200 — which made the 2026-12-21T114603Z
  # publish end at "1 failure(s), published" with rc=1 while the publish itself was sound. A control
  # that can only ever fail is worse than no control: it trains the operator to ignore a red exit
  # status on a production block. What is worth asserting is that port 80 redirects to TLS and that
  # the HTTPS origin answers 200 for the index and for both hashed files the index references.
  #
  # The Host header is load-bearing, not decoration: the same request without it answers 200 from a
  # different default vhost on port 80, so dropping it would test the wrong server block.
  if [ "$SKIP_HTTP" = "1" ]; then
    skip "HTTP controls: not evaluated — PUBLISH_SKIP_HTTP=1, so nothing was asked of nginx or of admin.restnest.ca. A rehearsal on a fixture cannot prove a vhost answers, and hitting the public hostname from a rehearsal would be a production read that proves nothing."
  else
    ORIGIN="https://admin.restnest.ca"
    PROBE="$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' -H "Host: admin.restnest.ca" --max-time 20 "http://127.0.0.1/" 2>/dev/null || echo '000 ')"
    CODE="${PROBE%% *}"
    REDIR="${PROBE#* }"
    case "$CODE" in
      301 | 302 | 307 | 308)
        if [ "$REDIR" = "$ORIGIN/" ]; then
          ok "port 80 for admin.restnest.ca redirects to TLS ($CODE -> $REDIR), which is what nginx's own return 301 is configured to do"
        else
          bad "port 80 redirected ($CODE) to '${REDIR:-nothing}' instead of $ORIGIN/ — the TLS redirect points somewhere else"
        fi ;;
      200)
        ok "port 80 answered 200 for admin.restnest.ca"
        warn "the TLS redirect did not fire on port 80, so this host is being served over plain HTTP. Not this publish's doing and not a reason to roll it back, but the vhost is worth a look." ;;
      000)
        bad "port 80 did not answer at all — curl could not connect, so nginx is down or not listening on this box" ;;
      *)
        bad "admin index at http://127.0.0.1/ with Host admin.restnest.ca answered $CODE" ;;
    esac
    CODE="$(curl -sS -o /dev/null -w '%{http_code}' -H 'Host: admin.restnest.ca' --max-time 20 "$ORIGIN/" 2>/dev/null || echo 000)"
    if [ "$SERVED" = "$PROD_SERVED" ]; then
      if [ "$CODE" = "200" ]; then ok "admin index HTTP 200 at $ORIGIN/"; else bad "admin index at $ORIGIN/ answered $CODE"; fi
    else
      # The index answers 200 whatever is on disk, so against a fixture this is a box-health reading
      # and not a reading about this run. It is kept because "nginx and TLS are up" is worth knowing
      # before you go publish for real — and it is worded so nobody mistakes it for a proof.
      if [ "$CODE" = "200" ]; then
        ok "box health, not this publish: $ORIGIN/ answered 200 — nginx and TLS are up. This run wrote to $SERVED, so it says nothing about whether those files were published."
      else
        bad "admin index at $ORIGIN/ answered $CODE — and this run wrote to $SERVED, not to $PROD_SERVED, so the vhost was already in that state before the run"
      fi
    fi
    # The asset probes ask the public hostname for files BY HASHED NAME, and those names are read from
    # index.html under $SERVED. When $SERVED is the root the hostname serves, they are the names nginx
    # answers with and a 404 is a real defect. When $SERVED is a scratch fixture — which is what a
    # rehearsal points this script at — the hashes were invented by the fixture build and exist nowhere
    # on the public hostname, so the probe can only ever answer 404. Measured: the section rehearsal of
    # 2026-12-21T120433Z ended at rc=1 with "[FAIL] /assets/index-C8YDLnFR.js answered 404" for a
    # publish that was sound and left production byte-identical before and after. Same lesson as the
    # port-80 probe above: a control that can only fail is worse than no control.
    if [ "$SERVED" != "$PROD_SERVED" ]; then
      skip "asset probes: not evaluated — the served root is $SERVED, not the root $ORIGIN serves ($PROD_SERVED), so ${ENTRY:-the entry chunk} and ${STYLESHEET:-the stylesheet} are hashes this run invented and never published to the hostname"
    else
      for p in "$ENTRY" "$STYLESHEET"; do
        [ -n "$p" ] || continue
        CODE="$(curl -sS -o /dev/null -w '%{http_code}' -H 'Host: admin.restnest.ca' --max-time 20 "$ORIGIN$p" 2>/dev/null || echo 000)"
        if [ "$CODE" = "200" ]; then ok "$p HTTP 200"; else bad "$p answered $CODE"; fi
      done
    fi
  fi
else
  bad "the served assets are unreadable after the publish — the controls below cannot run"
fi
echo

# --- 8. what moved, and what did not -----------------------------------------
note "8. result"
if [ -f "$BACKUP/Sidebar.tsx" ]; then
  printf '  source edit:  %s (%s -> %s lines)\n' "$SIDEBAR_REL" \
    "$(grep -c '' "$BACKUP/Sidebar.tsx")" "$(grep -c '' "$TARGET/$SIDEBAR_REL")"
else
  printf '  source edit:  %s not evaluated — PUBLISH_SKIP_PATCH=1, so this script neither patched it nor backed it up\n' "$SIDEBAR_REL"
fi
printf '  served root:  %s (%s files now, %s before)\n' "$SERVED" \
  "$(find "$SERVED" -type f 2>/dev/null | wc -l | tr -d ' ')" "$SERVED_COUNT"
printf '  snapshot:     %s\n' "$SNAP"
# PLOG and PLOGDIR are written only by step 3, so with PUBLISH_SKIP_PATCH=1 they are paths this script
# would have used and never files. Naming them anyway would be naming an artefact that does not exist.
if [ -f "$PLOG" ]; then printf '  publish log:  %s\n' "$PLOG"
else printf '  publish log:  not written — PUBLISH_SKIP_PATCH=1, so step 3 never ran and there was nothing to append to it\n'
fi
if [ -d "$PLOGDIR" ]; then printf '  patch log:    %s\n' "$PLOGDIR"
else printf '  patch log:    not written — same reason\n'
fi
printf '  NOT DONE:     no nginx reload, no service restart, no git commit, no push to RestNestHQ/restnest (D-016)\n'
printf '  STILL TRUE:   the <=1024px drawer has not been seen to open in a browser. The proof of that is\n'
printf '                a rendered walk at 390px, which belongs to P5 and is not something this script claims.\n'
if [ "$EXPECT_SECTION" = "1" ]; then
  printf '  ALSO TRUE:     the emerald section has not been looked at in a browser either. These controls\n'
  printf '                prove the eight classes are styled and that the section class string reaches the bundle; they\n'
  printf '                cannot prove it looks right. That is the owner walk, at 1440, 768 and 390.\n'
fi
echo
printf 'admin-sidebar-drawer-publish: %s failure(s), %s\n' "$FAILURES" "$([ "$GO" = "1" ] && echo published || echo 'dry run')"
exit "$((FAILURES > 0 ? 1 : 0))"