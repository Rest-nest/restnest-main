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
# THE NEGATIVE CONTROL. The snapshot is checked for the absence of `.dashboard-sidebar.open` in the
# stylesheet it is about to replace. If that rule is already in what is served, the repair is not new
# and this script is publishing something else — so it reports that instead of claiming a fix.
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
set -uo pipefail

TARGET="${TARGET:-/root/restnest-prod}"
SOURCE="${SOURCE:-/root/restnest-main}"
SCRATCH="${SCRATCH:-/root/scratch}"
SERVED="${PUBLISH_SERVED:-/var/www/restnest-prod-admin}"
GO="${PUBLISH_GO:-0}"
SKIP_PATCH="${PUBLISH_SKIP_PATCH:-0}"
SKIP_HTTP="${PUBLISH_SKIP_HTTP:-0}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
SNAP="${PUBLISH_SNAP:-$SCRATCH/admin-before-drawer-$STAMP}"
BUILD="${PUBLISH_BUILD:-$SCRATCH/sidebar-drawer-build-$STAMP}"
BACKUP="${PUBLISH_BACKUP:-$SCRATCH/sidebar-drawer-backup-$STAMP}"
# DRAWER_LOG is a directory in the patch script (it mkdir -p's it and writes spa-build.log inside),
# so it cannot be this script's log file. Two paths, two jobs.
PLOGDIR="${PUBLISH_LOG_DIR:-$SCRATCH/drawer-publish-log-$STAMP}"
PLOG="${PUBLISH_LOG:-$SCRATCH/drawer-publish-$STAMP.log}"
SIDEBAR_REL="src/components/admin/Sidebar.tsx"
FIX="$BUILD/dist"
FAILURES=0

note() { printf '%s\n' "$*"; }
ok()   { printf '  [ok] %s\n' "$*"; }
bad()  { printf '  [FAIL] %s\n' "$*"; FAILURES=$((FAILURES + 1)); }
warn() { printf '  [note] %s\n' "$*"; }
skip() { printf '  [skip] %s\n' "$*"; }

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
if [ -n "$SERVED_CSS" ]; then
  if grep -qF '.dashboard-sidebar.open' "$SERVED_CSS"; then
    warn "the stylesheet served TODAY already contains .dashboard-sidebar.open — the repair may already be live, or a different build is being served. The negative control in step 6 will report this rather than pass it."
  else
    ok "the stylesheet served today does not contain .dashboard-sidebar.open — the repair is new to this publish"
  fi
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
if [ "$SKIP_PATCH" = "1" ]; then
  skip "the patch was not run (PUBLISH_SKIP_PATCH=1) — publishing whatever is already in $FIX"
  [ -d "$FIX/assets" ] && ok "a dist to publish exists: $FIX ($(find "$FIX" -type f | wc -l | tr -d ' ') files)" \
    || bad "PUBLISH_SKIP_PATCH=1 but there is no $FIX/assets — nothing to publish"
elif [ ! -f "$SOURCE/scripts/admin-sidebar-drawer-fix.sh" ]; then
  bad "$SOURCE/scripts/admin-sidebar-drawer-fix.sh is absent — the patch cannot be run, so nothing is published"
else
  # The patch follows this script's own gate. A dry run must not write the owner's source tree, so
  # without PUBLISH_GO=1 the patch script runs in its own dry-run mode: same anchors, same controls,
  # no write. That leaves no dist for steps 4-7 to read, and those are reported as not evaluated
  # rather than silently skipped — a dry run that cannot see the publish half says so.
  if [ "$GO" = "1" ]; then
    printf '  running scripts/admin-sidebar-drawer-fix.sh with DRAWER_GO=1 (this builds in a copy; it takes a minute)\n'
    mkdir -p "$PLOGDIR" && chmod 700 "$PLOGDIR"
    ( cd "$SOURCE" && TARGET="$TARGET" SOURCE="$SOURCE" SCRATCH="$SCRATCH" \
        DRAWER_GO=1 DRAWER_BUILD="$BUILD" DRAWER_BACKUP="$BACKUP" DRAWER_LOG="$PLOGDIR" \
        bash scripts/admin-sidebar-drawer-fix.sh ) 2>&1 | tee -a "$PLOG"
  else
    printf '  running scripts/admin-sidebar-drawer-fix.sh in DRY RUN — same anchors and controls, no write to %s\n' "$TARGET"
    ( cd "$SOURCE" && TARGET="$TARGET" SOURCE="$SOURCE" SCRATCH="$SCRATCH" \
        DRAWER_BUILD="$BUILD" DRAWER_BACKUP="$BACKUP" DRAWER_LOG="$PLOGDIR" \
        bash scripts/admin-sidebar-drawer-fix.sh ) 2>&1 | tee -a "$PLOG"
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
printf '  built stylesheet: %s\n' "${FIX_CSS:-none}"
printf '  built entry:      %s\n' "${FIX_JS:-none}"
[ -n "$FIX_CSS" ] && [ -n "$FIX_JS" ] || bad "the dist has no index-*.css or index-*.js — refusing to publish a half-built bundle"
if [ -n "$FIX_CSS" ]; then
  if grep -qF '.dashboard-sidebar.open' "$FIX_CSS"; then
    ok "the built stylesheet contains .dashboard-sidebar.open — the repair is in what would be served"
  else
    bad "the built stylesheet does NOT contain .dashboard-sidebar.open — publishing this would not fix #157"
  fi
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

  # The repair, read off the served stylesheet rather than off the build.
  SERVED_NOW="$(ls -1 "$SERVED"/assets/index-*.css 2>/dev/null | head -1)"
  if [ -n "$SERVED_NOW" ] && grep -qF '.dashboard-sidebar.open' "$SERVED_NOW"; then
    ok "the stylesheet served now contains .dashboard-sidebar.open"
  else
    bad "the stylesheet served now does NOT contain .dashboard-sidebar.open — #157 is still live"
  fi
  # The negative control reads the SNAPSHOT, not the path step 1 recorded: rsync --delete has just
  # pruned that file out of the vhost root, so a control pointed at it would report "absent" for the
  # wrong reason and would never be able to tell a new repair from a pre-existing one.
  PRE="$(ls -1 "$SNAP"/assets/index-*.css 2>/dev/null | head -1)"
  if [ -n "$PRE" ] && ! grep -qF '.dashboard-sidebar.open' "$PRE"; then
    ok "negative control: the stylesheet in the snapshot ($PRE) does not contain it — the repair is new, not pre-existing"
  else
    skip "negative control not evaluated: ${PRE:-the snapshot holds no index-*.css} is absent or already carried the rule, so there is nothing to contrast the repair against"
  fi
  if grep -lqs "dashboard-sidebar" "$SERVED"/assets/*.js 2>/dev/null; then
    ok "positive control: the served chunks still contain the dashboard-sidebar component"
  else
    bad "positive control FAILED: no served chunk mentions dashboard-sidebar"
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

  # HTTP, against the vhost locally and against the public hostname. A 200 on the index proves nginx
  # still has a root and a cert; a 200 on the two hashed files proves the index's references resolve.
  if [ "$SKIP_HTTP" = "1" ]; then
    skip "HTTP controls: not evaluated — PUBLISH_SKIP_HTTP=1, so nothing was asked of nginx or of admin.restnest.ca. A rehearsal on a fixture cannot prove a vhost answers, and hitting the public hostname from a rehearsal would be a production read that proves nothing."
  else
    for u in "http://127.0.0.1/" "https://admin.restnest.ca/"; do
      CODE="$(curl -sS -o /dev/null -w '%{http_code}' -H 'Host: admin.restnest.ca' --max-time 20 "$u" 2>/dev/null || echo 000)"
      if [ "$CODE" = "200" ]; then ok "admin index HTTP 200 at $u"; else bad "admin index at $u answered $CODE"; fi
    done
    for p in "$ENTRY" "$STYLESHEET"; do
      [ -n "$p" ] || continue
      CODE="$(curl -sS -o /dev/null -w '%{http_code}' -H 'Host: admin.restnest.ca' --max-time 20 "https://admin.restnest.ca$p" 2>/dev/null || echo 000)"
      if [ "$CODE" = "200" ]; then ok "$p HTTP 200"; else bad "$p answered $CODE"; fi
    done
  fi
else
  bad "the served assets are unreadable after the publish — the controls below cannot run"
fi
echo

# --- 8. what moved, and what did not -----------------------------------------
note "8. result"
printf '  source edit:  %s (%s -> %s lines)\n' "$SIDEBAR_REL" \
  "$(grep -c '' "$BACKUP/Sidebar.tsx" 2>/dev/null || echo '?')" "$(grep -c '' "$TARGET/$SIDEBAR_REL" 2>/dev/null || echo '?')"
printf '  served root:  %s (%s files now, %s before)\n' "$SERVED" \
  "$(find "$SERVED" -type f 2>/dev/null | wc -l | tr -d ' ')" "$SERVED_COUNT"
printf '  snapshot:     %s\n' "$SNAP"
printf '  publish log:  %s\n' "$PLOG"
printf '  patch log:    %s\n' "$PLOGDIR"
printf '  NOT DONE:     no nginx reload, no service restart, no git commit, no push to RestNestHQ/restnest (D-016)\n'
printf '  STILL TRUE:   the <=1024px drawer has not been seen to open in a browser. The proof of that is\n'
printf '                a rendered walk at 390px, which belongs to P5 and is not something this script claims.\n'
echo
printf 'admin-sidebar-drawer-publish: %s failure(s), %s\n' "$FAILURES" "$([ "$GO" = "1" ] && echo published || echo 'dry run')"
exit "$((FAILURES > 0 ? 1 : 0))"