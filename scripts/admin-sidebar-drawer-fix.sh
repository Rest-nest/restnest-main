#!/usr/bin/env bash
# admin-sidebar-drawer-fix.sh — repair KNOWN_ISSUES #157: the production admin's mobile sidebar drawer
# can never be opened, because the component never adds the class the stylesheet un-hides it with.
#
# THE BUG, MEASURED ON THE BOX (2026-12-20). /root/restnest-prod/src/index.css hides the sidebar below
# 1024px and un-hides it only through a second selector:
#
#     @media (max-width: 1024px) {
#       .dashboard-sidebar   { @apply transform -translate-x-full; }
#       .dashboard-sidebar.open { @apply translate-x-0; }
#     }
#
# Neither rule sits in a @layer (the file's only @layer blocks start at lines 235 and 260), so they are
# unlayered and outrank every Tailwind utility regardless of source order — which is what the earlier
# measurement found in the compiled stylesheet (the media rule at offset 61913 vs the `translate-x-0`
# utility at 12807). Sidebar.tsx does add `translate-x-0` when isOpen is true, and that utility simply
# loses. Header.tsx's `lg:hidden` Menu button (line 172-175) calls setSidebarOpen(true), App.tsx passes
# it as `isOpen={sidebarOpen}` (line 157), the state flips, the overlay renders, and the panel itself
# stays off-screen. Below 1024px the admin is unreachable by touch.
#
# THE FIX IS ONE LINE. Add the class the stylesheet is waiting for:
#
#     isOpen && "open",
#
# inserted into the cn(...) argument list of the sidebar element. Nothing else changes: no CSS edit, no
# routing edit, no new dependency, and the class is inert above 1024px because `.dashboard-sidebar.open`
# only exists inside that media query.
#
# WHY THIS IS ITS OWN SCRIPT AND NOT A HUNK OF THE SIDEBAR DESIGN PATCH. It was, once — both hunks lived
# in scripts/admin-sidebar-owner-section.sh, the section went out at 10:00 UTC and came back at 10:12,
# and the drawer repair went back with it. That is D-026: a bug repair never travels inside a reversible
# design patch. This script carries the repair alone, so it can be published, reverted, or skipped
# without touching the owner's colour decision. scripts/admin-sidebar-owner-section.sh now refuses to run
# unless this one has already landed, which is what keeps the two from being re-coupled.
#
# DRY RUN IS THE DEFAULT. Without DRAWER_GO=1 nothing is written. Writes back the file up byte-exact
# first and record a MANIFEST, because /root/restnest-prod carries the owner's own uncommitted edits
# (57 dirty paths as of this writing) and `git checkout --` on it would destroy work.
#
# The production tree is never built here: the build runs in a throwaway copy under /root/scratch with
# node_modules symlinked, exactly as scripts/crm-prod-port.sh and the sidebar section script do, so a
# broken bundle cannot be left next to what /var/www serves.
#
# Rollback:  DRAWER_RESTORE=<backup dir> bash scripts/admin-sidebar-drawer-fix.sh
#
# NOT DONE BY THIS SCRIPT (deliberately): no publish to /var/www/restnest-prod-admin, no restart, no
# deploy. Publication is a production action and needs its own approval; the block for it is handed
# separately, after this one has been run.
set -uo pipefail

TARGET="${TARGET:-/root/restnest-prod}"
SOURCE="${SOURCE:-/root/restnest-main}"
SCRATCH="${SCRATCH:-/root/scratch}"
GO="${DRAWER_GO:-0}"
RESTORE_DIR="${DRAWER_RESTORE:-}"
SKIP_BUILD="${DRAWER_SKIP_BUILD:-0}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="${DRAWER_BACKUP:-$SCRATCH/sidebar-drawer-backup-$STAMP}"
LOG_DIR="${DRAWER_LOG:-$SCRATCH/sidebar-drawer-log-$STAMP}"
BUILD_DIR="${DRAWER_BUILD:-$SCRATCH/sidebar-drawer-build-$STAMP}"
SIDEBAR_REL="src/components/admin/Sidebar.tsx"
CSS_REL="src/index.css"
# The anchor line this patch inserts after. It is matched on its stripped form so a re-indent in the
# owner's tree cannot silently move the insertion point, and counted so a duplicate fails loudly
# instead of patching the wrong element.
ANCHOR_LINE='"dashboard-sidebar transition-all duration-300 ease-in-out lg:translate-x-0",'
# Written into the patched file so a re-run can tell "already done" from "never done" without guessing,
# and so the line still says why it is there once someone reads it in six months.
FIXED_RE='isOpen[[:space:]]*&&[[:space:]]*["'"'"']open["'"'"']'
FAILURES=0

note() { printf '%s\n' "$*"; }
ok()   { printf '  [ok] %s\n' "$*"; }
bad()  { printf '  [FAIL] %s\n' "$*"; FAILURES=$((FAILURES + 1)); }
warn() { printf '  [note] %s\n' "$*"; }
skip() { printf '  [skip] %s\n' "$*"; }

# --- restore mode -------------------------------------------------------------
if [ -n "$RESTORE_DIR" ]; then
  printf 'admin-sidebar-drawer-fix[restore] target=%s backups=%s\n' "$TARGET" "$RESTORE_DIR"
  [ -d "$RESTORE_DIR" ] || { echo "[FAIL] no such backup dir: $RESTORE_DIR"; exit 1; }
  [ -f "$RESTORE_DIR/MANIFEST" ] || { echo "[FAIL] $RESTORE_DIR has no MANIFEST — refusing to guess"; exit 1; }
  RESTORED=0
  while IFS=$'\t' read -r kind path backup; do
    [ -n "${path:-}" ] || continue
    [ "$kind" = "patched" ] || continue
    if [ -f "$backup" ]; then
      # sha before and after: "restored" has to mean the bytes are the backup's bytes, not that cp ran.
      BEFORE="$(shasum -a 256 "$TARGET/$path" 2>/dev/null | cut -d' ' -f1)"
      cp -p "$backup" "$TARGET/$path" && { ok "restored $path"; RESTORED=$((RESTORED + 1)); } || bad "restore failed: $path"
      AFTER="$(shasum -a 256 "$TARGET/$path" 2>/dev/null | cut -d' ' -f1)"
      WANT="$(shasum -a 256 "$backup" | cut -d' ' -f1)"
      if [ "$AFTER" = "$WANT" ]; then ok "byte-exact: sha256 $AFTER"; else bad "  sha mismatch after restore: got $AFTER want $WANT"; fi
      [ -n "$BEFORE" ] && printf '  was: %s\n' "$BEFORE"
    else
      bad "no backup for $path"
    fi
  done < "$RESTORE_DIR/MANIFEST"
  printf 'restore done: %s file(s) back, %s failure(s), %s\n' "$RESTORED" "$FAILURES" "$(date -u +%FT%TZ)"
  exit "$((FAILURES > 0 ? 1 : 0))"
fi

printf '=== admin-sidebar-drawer-fix  mode=%s  target=%s  stamp=%s ===\n' \
  "$([ "$GO" = "1" ] && echo APPLY || echo 'DRY RUN (no writes)')" "$TARGET" "$STAMP"
printf 'self-check: this file is %s\n' "$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
printf 'this file: %s bytes, sha256 %s\n' "$(wc -c < "$0" | tr -d ' ')" "$(shasum -a 256 "$0" | cut -d' ' -f1)"
echo

# --- 1. the tree being written has to be the tree we think it is --------------
note "1. target identity"
[ -d "$TARGET/.git" ] || bad "$TARGET is not a git working tree"
TGT_REMOTE="$(git -C "$TARGET" remote get-url origin 2>/dev/null || echo none)"
case "$TGT_REMOTE" in
  *RestNestHQ/restnest*) ok "origin is the owner's repository ($(printf '%s' "$TGT_REMOTE" | sed 's#.*github.com[:/]##')) — we never push here (D-016)" ;;
  *) bad "refusing to write: origin is '$TGT_REMOTE', expected RestNestHQ/restnest" ;;
esac
[ -f "$TARGET/$SIDEBAR_REL" ] && ok "$SIDEBAR_REL present ($(grep -c '' "$TARGET/$SIDEBAR_REL" | tr -d ' ') lines, $(wc -c < "$TARGET/$SIDEBAR_REL" | tr -d ' ') bytes)" \
  || bad "no $TARGET/$SIDEBAR_REL"
[ -f "$TARGET/$CSS_REL" ] && ok "$CSS_REL present ($(wc -c < "$TARGET/$CSS_REL" | tr -d ' ') bytes)" || bad "no $TARGET/$CSS_REL"
[ -f "$TARGET/src/App.tsx" ] && ok "SPA entry present" || bad "no $TARGET/src/App.tsx"
[ -f "$TARGET/src/components/admin/Header.tsx" ] && ok "Header.tsx present (it owns the Menu button that opens the drawer)" || warn "no Header.tsx — cannot confirm the button that triggers the drawer"
BASELINE_DIRTY="$(git -C "$TARGET" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
printf "  owner's uncommitted paths before the patch: %s\n" "$BASELINE_DIRTY"
echo

# --- 2. is the bug actually present? ------------------------------------------
note "2. the bug"
ALREADY="$(grep -cE "$FIXED_RE" "$TARGET/$SIDEBAR_REL" 2>/dev/null | tr -d ' ')"
if [ "$ALREADY" = "0" ]; then
  ok "the sidebar element carries no 'open' class — #157 is present in this tree"
  if grep -qs "setSidebarOpen(true)" "$TARGET/src/components/admin/Header.tsx"; then
    ok "Header.tsx calls setSidebarOpen(true), so the state flips and nothing moves — the symptom matches"
  else
    warn "Header.tsx does not call setSidebarOpen(true); the trigger for the drawer is elsewhere"
  fi
else
  skip "$ALREADY occurrence(s) of the 'open' class already in the file — #157 is already repaired here, nothing to do"
  PREVIOUS="$(ls -1d "$SCRATCH"/sidebar-drawer-backup-* 2>/dev/null | tail -1)"
  if [ -n "$PREVIOUS" ]; then
    printf '\nre-run is a no-op. To re-verify from scratch:\n  DRAWER_RESTORE=%s bash %s\n  DRAWER_GO=1 bash %s\n' "$PREVIOUS" "$0" "$0"
  else
    printf '\nre-run is a no-op; no backup directory under %s to restore from.\n' "$SCRATCH"
  fi
  printf '\nadmin-sidebar-drawer-fix: 0 failure(s), %s\n' "$(date -u +%FT%TZ)"
  exit 0
fi
echo

# --- 3. the coupling this fix relies on has to exist in their CSS -------------
note "3. the coupling in $CSS_REL (read-only — this script never edits their stylesheet)"
python3 - "$TARGET" <<'PY'
# utf-8
import sys, os, re
t = sys.argv[1]
p = os.path.join(t, 'src/index.css')
fail = 0
def report(name, good, detail=''):
    global fail
    print("  %s %s%s" % ('[ok]' if good else '[FAIL]', name, (': ' + detail) if detail else ''))
    if not good: fail += 1

if not os.path.isfile(p):
    report('src/index.css present', False, 'the coupling cannot be confirmed'); sys.exit(1)
src = open(p, encoding='utf-8', errors='ignore').read()
lines = src.split('\n')

# Brace-matched @media blocks. Naive matching is fine here: the file has no nested at-rules and no
# braces inside strings, and a mis-parse would show up as a FAIL rather than a silent pass.
def media_blocks(text):
    out = []
    for m in re.finditer(r'@media[^{]*\{', text):
        s = m.end() - 1
        depth = 0
        for i in range(s, len(text)):
            if text[i] == '{': depth += 1
            elif text[i] == '}':
                depth -= 1
                if depth == 0:
                    out.append((m.group(0).strip(), s, i)); break
    return out

mb = media_blocks(src)
report('@media blocks in the file', len(mb) > 0, '%d found' % len(mb))

target = None
for cond, a, b in mb:
    body = src[a:b + 1]
    if 'max-width' in cond and '1024' in cond and '.dashboard-sidebar' in body:
        target = (cond, a, b); break
if target is None:
    report('the <=1024px media query that hides the drawer', False,
           'no @media with max-width:1024 containing .dashboard-sidebar — the fix would add a class no rule waits for')
else:
    cond, a, b = target
    body = src[a:b + 1]
    report('the <=1024px media query that hides the drawer', True, cond)

    open_sel = [i for i, l in enumerate(lines) if '.dashboard-sidebar.open' in l]
    report('.dashboard-sidebar.open exists', len(open_sel) >= 1,
           'line(s) %s' % ','.join(str(i + 1) for i in open_sel))

    if open_sel:
        pos = src.find('.dashboard-sidebar.open')
        in_media = a < pos < b
        report('  and it sits inside that media query', in_media,
               'so the class is inert above 1024px and cannot disturb the desktop layout' if in_media
               else 'the rule is outside the media query — it would apply at every width')
    else:
        report('  and it sits inside that media query', False, 'no selector to locate')

    # The other half of the coupling: the rule that hides it by default. Without it there is nothing
    # to un-hide and this whole issue would not exist.
    base = re.search(r'\.dashboard-sidebar\s*\{([^}]*)\}', body)
    report('the base rule hides the drawer by default', base is not None and 'translate' in base.group(1).lower(),
           (base.group(1).strip().replace('\n', ' ')[:90] if base else 'no .dashboard-sidebar rule inside the media query'))

    # Why the utility the component already adds cannot win: these rules are unlayered.
    layer_lines = [i + 1 for i, l in enumerate(lines) if '@layer' in l]
    first_dash = next((i + 1 for i, l in enumerate(lines) if '.dashboard-sidebar' in l), 0)
    wrapping = [n for n in layer_lines if n < first_dash]
    report('the dashboard rules are unlayered (so no utility can outrank them)', not wrapping,
           ('the only @layer blocks start at line(s) %s, all after .dashboard-sidebar at line %d'
            % (','.join(str(n) for n in layer_lines), first_dash)) if not wrapping
           else '@layer opens before .dashboard-sidebar at line %d — re-measure before trusting this fix' % first_dash)

sys.exit(1 if fail else 0)
PY
[ $? -eq 0 ] || bad "the CSS coupling is not confirmed — refusing to patch on an assumption"
echo

# --- 4. anchors in the file this patches --------------------------------------
note "4. anchors in $SIDEBAR_REL"
python3 - "$TARGET" "$ANCHOR_LINE" <<'PY'
# utf-8
import sys, os, re
t, anchor = sys.argv[1], sys.argv[2]
p = os.path.join(t, 'src/components/admin/Sidebar.tsx')
fail = 0
def report(name, good, detail=''):
    global fail
    print("  %s %s%s" % ('[ok]' if good else '[FAIL]', name, (': ' + detail) if detail else ''))
    if not good: fail += 1

if not os.path.isfile(p):
    report('Sidebar.tsx present', False, 'absent'); sys.exit(1)
lines = open(p, encoding='utf-8', errors='ignore').read().split('\n')

hits = [i for i, l in enumerate(lines) if l.strip() == anchor]
report('the sidebar className anchor', len(hits) == 1,
       ('line %d, inserted after it' % (hits[0] + 1)) if len(hits) == 1
       else ('expected exactly 1, found %d — refusing to guess which element to patch' % len(hits)))

if len(hits) == 1:
    i = hits[0]
    above = '\n'.join(lines[max(0, i - 4):i])
    report('  it is inside a className={cn(...)} expression', 'className={cn(' in above,
           'the anchor is one of cn() arguments, so adding one more is type-safe' if 'className={cn(' in above
           else 'no className={cn( within the 4 lines above — the anchor is not where this patch expects')
    report('  cn() is imported', any(re.search(r"import \{[^}]*\bcn\b[^}]*\} from", l) for l in lines),
           'the falsy `isOpen &&` form needs cn() to drop it, which is how the other entries already work')
else:
    print('  [skip] the two cn() sub-checks were not evaluated: the anchor count is %d, not 1' % len(hits))

src = '\n'.join(lines)
report('isOpen is a prop', len(re.findall(r'\bisOpen\b', src)) >= 2,
       '%d occurrence(s): declared in SidebarProps and read in the render' % len(re.findall(r'\bisOpen\b', src)))
report('the mobile overlay is gated on isOpen', '{isOpen && (' in src,
       'the backdrop already appears; only the panel itself is missing its class')
report('no "open" class yet (the bug)', not re.search(r'isOpen\s*&&\s*[\'"]open[\'"]', src),
       '0 occurrences' if not re.search(r'isOpen\s*&&\s*[\'"]open[\'"]', src)
       else 'already patched — step 2 should have stopped this run before reaching here')

sys.exit(1 if fail else 0)
PY
[ $? -eq 0 ] || bad "anchor check failed — refusing to guess the insertion point"
echo

# --- 5. working-tree state and file mode --------------------------------------
note "5. working-tree state of the patched file"
ST="$(git -C "$TARGET" status --porcelain -- "$SIDEBAR_REL" | head -1)"
if [ -n "$ST" ]; then
  printf '  [dirty] %s\n' "$ST"
  warn "this file carries the owner's uncommitted edits. The patch inserts one line after one anchor; the backup is a byte-exact copy, not a git checkout, so restoring cannot lose their work."
else
  printf '  [clean] %s\n' "$SIDEBAR_REL"
fi
# GNU stat's -f means "filesystem status", not "format": on Linux `stat -f '%Lp' file` prints a
# filesystem dump and exits non-zero, so a BSD-first ordering appends that dump to $MODE here — the
# line then reads as noise and the 0600 test below never matches, which silences the warning it is
# supposed to raise. GNU form first, BSD form second, and anything that is not a bare octal is
# reported as unknown rather than printed as though it were a mode. (Measured on the box: bash
# 5.2.21 / GNU coreutils, /root/restnest-prod/src/components/admin/Sidebar.tsx.)
MODE="$(stat -c '%a' "$TARGET/$SIDEBAR_REL" 2>/dev/null || stat -f '%Lp' "$TARGET/$SIDEBAR_REL" 2>/dev/null || echo '')"
case "$MODE" in
  '' | *[!0-7]*) MODE='?' ;;
esac
SIBLINGS="$(ls -l "$(dirname "$TARGET/$SIDEBAR_REL")" 2>/dev/null | awk 'NR > 1 && $NF != "Sidebar.tsx" && $1 ~ /^-/ {print $1; exit}')"
printf '  file mode: %s (a sibling in the same directory reads %s)\n' "$MODE" "${SIBLINGS:-unknown}"
if [ "$MODE" = '?' ]; then
  warn "file mode: not evaluated — neither 'stat -c' nor 'stat -f' returned a mode on this platform, so the 0600 note below is skipped rather than passed"
elif [ "$MODE" = "600" ]; then
  warn "0600 came from the 10:12 UTC rollback restoring Sidebar.tsx from a 0600 backup with cp -p. It is cosmetic — builds run as root and the file is never served — and this script does not change it, because a mode change is not part of a bug repair. chmod 644 is the owner's call."
fi
echo

# --- 6. plan ------------------------------------------------------------------
note "6. plan"
printf '  insert   exactly one line after the sidebar element'"'"'s className anchor:\n'
printf '             isOpen && "open", // #157: index.css un-hides the <=1024px drawer only via .open\n'
printf '  touch     nothing else — no CSS edit, no routing edit, no dependency, no re-format\n'
printf '  leave     the anchor line, the translate-x-0 utility and the desktop layout exactly as they are\n'
printf '  build     in a copy %s (node_modules symlinked, the live tree is never built)\n' "$BUILD_DIR"
printf '  controls  the shipped stylesheet must still style .dashboard-sidebar.open inside its media\n'
printf '            query, the base hide rule must still be there, no chunk may use a colour class the\n'
printf '            stylesheet leaves unstyled (scripts/tw-dead-classes.sh), and the bundle must still\n'
printf '            contain the dashboard-sidebar component\n'
printf '  backups   %s (0600 file, 0700 dir) + MANIFEST\n' "$BACKUP_DIR"
echo
note "6b. what these controls cannot prove"
printf '  A build control can prove the CSS rule the fix depends on ships and that the component is in\n'
printf '  the bundle. It cannot prove the class reaches the DOM at 390px — that is a runtime fact, and\n'
printf '  the proof for it is the rendered walk: open the admin at 390px, tap Menu, and the panel has to\n'
printf '  slide in. That step belongs to P5 and is not something this script claims.\n'
echo

if [ "$GO" != "1" ]; then
  if [ "$FAILURES" -gt 0 ]; then
    printf 'DRY RUN result: %s check(s) failed — the patch is not ready.\n' "$FAILURES"
    exit 1
  fi
  printf 'DRY RUN result: all checks passed, %s failure(s). Re-run with DRAWER_GO=1 to write.\n' "$FAILURES"
  exit 0
fi
[ "$FAILURES" -eq 0 ] || { printf 'ABORT: %s check(s) failed and DRAWER_GO=1 cannot override a failed check.\n' "$FAILURES"; exit 1; }

# --- 7. backup before any write ----------------------------------------------
note "7. backup"
mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR" || { echo "[FAIL] cannot create $BACKUP_DIR"; exit 1; }
mkdir -p "$LOG_DIR" && chmod 700 "$LOG_DIR"
cp -p "$TARGET/$SIDEBAR_REL" "$BACKUP_DIR/Sidebar.tsx" && chmod 600 "$BACKUP_DIR/Sidebar.tsx" \
  && ok "byte-exact backup: $BACKUP_DIR/Sidebar.tsx ($(wc -c < "$BACKUP_DIR/Sidebar.tsx" | tr -d ' ') bytes, sha256 $(shasum -a 256 "$BACKUP_DIR/Sidebar.tsx" | cut -d' ' -f1))" \
  || { bad "backup failed — not writing"; exit 1; }
printf 'patched\tsrc/components/admin/Sidebar.tsx\t%s\n' "$BACKUP_DIR/Sidebar.tsx" > "$BACKUP_DIR/MANIFEST"
BEFORE_SHA="$(shasum -a 256 "$TARGET/$SIDEBAR_REL" | cut -d' ' -f1)"
printf '  live file sha256 before the patch: %s\n' "$BEFORE_SHA"
echo

# --- 8. the patch -------------------------------------------------------------
note "8. patching $SIDEBAR_REL"
python3 - "$TARGET" "$ANCHOR_LINE" <<'PY'
# utf-8
import sys, os, re
t, anchor = sys.argv[1], sys.argv[2]
p = os.path.join(t, 'src/components/admin/Sidebar.tsx')
src = open(p, encoding='utf-8').read()
lines = src.split('\n')

if any(re.search(r'isOpen\s*&&\s*[\'"]open[\'"]', l) for l in lines):
    print('  skipped: the open class is already in the file')
    sys.exit(0)

hits = [i for i, l in enumerate(lines) if l.strip() == anchor]
assert len(hits) == 1, 'sidebar className anchor: expected 1, found %d' % len(hits)
i = hits[0]
indent = lines[i][:len(lines[i]) - len(lines[i].lstrip())]
new = indent + 'isOpen && "open", // #157: index.css un-hides the <=1024px drawer only via .open'
lines.insert(i + 1, new)
# open(p,'w') truncates in place, so the inode and the file's mode survive the write.
open(p, 'w', encoding='utf-8').write('\n'.join(lines))
print('  inserted one line after line %d (indent %d spaces):' % (i + 1, len(indent)))
print('    %s' % new.strip())
print('  file went from %d to %d lines' % (len(src.split('\n')), len(lines)))
PY
PATCH_RC=$?
if [ "$PATCH_RC" = "0" ]; then ok "patch applied"; else bad "patch failed (rc=$PATCH_RC) — restore with DRAWER_RESTORE=$BACKUP_DIR"; fi
echo

# --- 9. read-back: the file on disk has to say what we think it says ----------
note "9. read-back"
if [ -f "$TARGET/$SIDEBAR_REL" ]; then
  NOW="$(grep -cE "$FIXED_RE" "$TARGET/$SIDEBAR_REL" | tr -d ' ')"
  if [ "$NOW" = "1" ]; then ok 'exactly one occurrence of the open class in the written file'; else bad "$NOW occurrences of the open class, expected 1"; fi
  ANCHOR_NOW="$(grep -cF "$ANCHOR_LINE" "$TARGET/$SIDEBAR_REL" | tr -d ' ')"
  if [ "$ANCHOR_NOW" = "1" ]; then ok 'the anchor line is still present, unmodified'; else bad "the anchor line now appears $ANCHOR_NOW times, expected 1"; fi
  LINES_NOW="$(grep -c '' "$TARGET/$SIDEBAR_REL" | tr -d ' ')"
  printf '  file is now %s lines (was %s before the patch)\n' "$LINES_NOW" "$((LINES_NOW - 1))"
  python3 - "$TARGET/$SIDEBAR_REL" <<'PY'
# utf-8
import sys, re
txt = open(sys.argv[1], encoding='utf-8').read()
# The insertion has to land inside the same cn(...) call as the anchor, on the next line, at the same
# indent. Checking the two lines together is what distinguishes "the class was added" from "a string
# that looks like it was added landed somewhere else in the file".
m = re.search(r'className=\{cn\(\s*\n((?:\s*[^\n]*\n)+?)\s*\)\}', txt)
if not m:
    print('  [FAIL] could not read the sidebar cn(...) call back'); sys.exit(1)
args = [l.strip() for l in m.group(1).split('\n') if l.strip()]
opens = [a for a in args if re.search(r'isOpen\s*&&\s*["\']open["\']', a)]
if len(opens) == 1 and opens[0].startswith('isOpen && "open",'):
    print('  [ok] the cn() argument list now reads: %s' % ' | '.join(a.split('//')[0].strip() for a in args))
else:
    print('  [FAIL] the open class is not an argument of the sidebar cn() call'); sys.exit(1)
PY
  [ $? -eq 0 ] || bad "the class is not where the patch put it"
  git -C "$TARGET" status --porcelain -- "$SIDEBAR_REL" 2>/dev/null | sed 's/^/    /'
fi
echo

# --- 10. build in a copy: the production tree is never built here -------------
if [ "$SKIP_BUILD" = "1" ]; then
  note "10. build — skipped (DRAWER_SKIP_BUILD=1), so the patch is UNVERIFIED against a real bundle"
  warn "the read-back proves the line is in the source; it does not prove the bundle compiles or that the stylesheet still styles .dashboard-sidebar.open. Do not publish on this run alone."
else
  note "10. build in a throwaway copy (this takes a minute; the live tree is untouched)"
  mkdir -p "$BUILD_DIR"
  copy_ok=0
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --exclude node_modules --exclude .git --exclude dist --exclude .next --exclude '.env*' \
      "$TARGET/" "$BUILD_DIR/" && copy_ok=1
  else
    ( cd "$TARGET" && tar -cf - --exclude=node_modules --exclude=.git --exclude=dist --exclude=.next --exclude='.env*' . ) \
      | ( cd "$BUILD_DIR" && tar -xf - ) && copy_ok=1
  fi
  if [ "$copy_ok" = "1" ]; then
    ln -sfn "$TARGET/node_modules" "$BUILD_DIR/node_modules"
    ok "copy ready: $BUILD_DIR (node_modules symlinked, env files excluded)"
    BUILD_LOG="$LOG_DIR/spa-build.log"
    ( cd "$BUILD_DIR" && npm run build ) > "$BUILD_LOG" 2>&1
    BUILD_RC=$?
    if [ "$BUILD_RC" = "0" ]; then
      ok "SPA build in the copy: rc=0  ($(grep -c '' "$BUILD_LOG") log lines)"
    else
      bad "SPA build in the copy: rc=$BUILD_RC — see $BUILD_LOG (last lines below)"
      tail -15 "$BUILD_LOG" | sed 's/^/      /'
    fi
  else
    bad "could not copy the target into $BUILD_DIR — the patch is UNVERIFIED"
  fi
  echo

  # --- 11. controls on the built output --------------------------------------
  note "11. controls on the built output"
  if [ -d "$BUILD_DIR/dist/assets" ]; then
    BUILT_CSS="$(ls "$BUILD_DIR"/dist/assets/index-*.css 2>/dev/null | head -1)"
    BUILT_JS="$(ls "$BUILD_DIR"/dist/assets/index-*.js 2>/dev/null | head -1)"
    if [ -n "$BUILT_CSS" ]; then
      python3 - "$BUILT_CSS" <<'PY'
# utf-8
import sys, re
css = open(sys.argv[1], encoding='utf-8', errors='ignore').read()
fail = 0
def report(name, good, detail=''):
    global fail
    print("  %s %s%s" % ('[ok]' if good else '[FAIL]', name, (': ' + detail) if detail else ''))
    if not good: fail += 1

SEL = '.dashboard-sidebar.open'
idx = css.find(SEL)
report('the shipped stylesheet styles .dashboard-sidebar.open', idx >= 0,
       'the class this patch adds has a rule in the bundle that will be served' if idx >= 0
       else 'no rule for the class — the fix would change nothing in production')

if idx >= 0:
    b = css.find('{', idx)
    depth, end = 0, -1
    for i in range(b, len(css)):
        if css[i] == '{': depth += 1
        elif css[i] == '}':
            depth -= 1
            if depth == 0: end = i; break
    block = css[b + 1:end] if end > b else ''
    report('  its declaration block is non-empty', bool(block.strip()), block.strip()[:110])
    report('  and it moves the drawer back', 'translate' in block.lower(),
           'the compiled rule sets a transform, which is what un-hides the panel' if 'translate' in block.lower()
           else 'no transform in the rule — re-measure, the @apply may not have compiled')

    # The rule has to stay inside the media query: that is what makes it inert above 1024px.
    inside = None
    for m in re.finditer(r'@media[^{]*\{', css):
        s = m.end() - 1
        depth = 0
        for i in range(s, len(css)):
            if css[i] == '{': depth += 1
            elif css[i] == '}':
                depth -= 1
                if depth == 0:
                    if s < idx < i: inside = m.group(0).strip()
                    break
    report('  and it is still inside a media query', inside is not None,
           inside or 'no @media wraps it — the rule would apply at every width')

    # The other half: the rule that hides the drawer by default must survive too, or the panel would
    # simply always be visible and the "bug" would have been replaced by a different one.
    media_span = None
    for m in re.finditer(r'@media[^{]*\{', css):
        s = m.end() - 1
        depth = 0
        for i in range(s, len(css)):
            if css[i] == '{': depth += 1
            elif css[i] == '}':
                depth -= 1
                if depth == 0:
                    if s < idx < i: media_span = (s, i)
                    break
    if media_span:
        body = css[media_span[0]:media_span[1]]
        base = re.search(r'\.dashboard-sidebar\s*\{([^}]*)\}', body)
        report('  the base hide rule survived alongside it', base is not None and 'translate' in base.group(1).lower(),
               (base.group(1).strip()[:90] if base else 'no .dashboard-sidebar rule inside the media query'))
    else:
        report('  the base hide rule survived alongside it', False, 'could not locate the enclosing media block')

sys.exit(1 if fail else 0)
PY
      [ $? -eq 0 ] || bad "the built stylesheet does not carry the coupling this fix depends on"
    else
      bad "no index-*.css in the build — the colour and drawer rules cannot be checked"
    fi
    if [ -n "$BUILT_JS" ]; then
      # The checker has to exist before its silence can mean anything. `bash missing-script` exits 127
      # with no output, and an empty output is exactly what the passing branch tests for — so without
      # this guard a box without the script would print "deadness: 0" and certify a control that never
      # ran. That is the same class of lie as a gate inventing a count for an artefact it cannot read.
      DEAD_SH="$SOURCE/scripts/tw-dead-classes.sh"
      if [ ! -f "$DEAD_SH" ]; then
        skip "deadness control: not evaluated — $DEAD_SH is absent from SOURCE=$SOURCE. This patch adds no colour class, but this is the control that would catch one going unstyled, so its absence is reported rather than passed."
      else
        DEAD_OUT="$(cd "$SOURCE" && bash scripts/tw-dead-classes.sh "$BUILD_DIR/dist/assets" "$BUILT_CSS" 2>/dev/null)"
        DEAD_RC=$?
        if [ "$DEAD_RC" = "2" ]; then
          skip "deadness control: nothing to compare under $BUILD_DIR/dist/assets"
        elif [ "$DEAD_RC" != "0" ]; then
          bad "deadness control exited $DEAD_RC — it did not complete, so nothing about dead classes is certified"
        elif [ -z "$DEAD_OUT" ]; then
          ok "deadness: 0 colour classes used by a chunk and unstyled by the built CSS"
        else
          bad "deadness: $(printf '%s' "$DEAD_OUT" | grep -c .) class(es) unstyled: $(printf '%s' "$DEAD_OUT" | tr '\n' ' ')"
        fi
      fi
      if grep -lqs "dashboard-sidebar" "$BUILD_DIR"/dist/assets/*.js 2>/dev/null; then
        ok "positive control: the sidebar component (and its class list) reaches the built bundle"
      else
        bad "positive control FAILED: no built chunk mentions dashboard-sidebar"
      fi
    else
      bad "no index-*.js in the build — the bundle cannot be checked"
    fi
  else
    bad "no built assets to read — the patch is UNVERIFIED"
  fi
  echo
fi

# --- 12. result and how to undo it -------------------------------------------
note "12. result"
printf '  target now reports %s changed/untracked path(s) (was %s before the patch)\n' \
  "$(git -C "$TARGET" status --porcelain 2>/dev/null | wc -l | tr -d ' ')" "$BASELINE_DIRTY"
echo
printf 'drawer patch finished at %s\n  backups: %s\n  logs:    %s\n' "$(date -u +%FT%TZ)" "$BACKUP_DIR" "$LOG_DIR"
if [ "$SKIP_BUILD" != "1" ] && [ -d "$BUILD_DIR/dist" ]; then printf '  build:   %s/dist\n' "$BUILD_DIR"; fi
printf '\nROLLBACK (byte-exact copy of the one line this patch added):\n'
printf '  DRAWER_RESTORE=%s bash scripts/admin-sidebar-drawer-fix.sh\n' "$BACKUP_DIR"
printf '\nNOT DONE BY THIS SCRIPT (deliberately): no publish to /var/www/restnest-prod-admin, no\nrestart, no deploy. The live admin still cannot open its drawer at <=1024px until it is published.\n'
printf 'PUBLISHING IT ALSO REQUIRES THE BUILT ASSETS, which live in %s/dist, not in the tree.\n' "$BUILD_DIR"
[ "$FAILURES" -eq 0 ] || printf '\n%s check(s) failed after writes — run the rollback above before retrying.\n' "$FAILURES"
printf '\nadmin-sidebar-drawer-fix: %s failure(s), %s\n' "$FAILURES" "$(date -u +%FT%TZ)"
exit "$((FAILURES > 0 ? 1 : 0))"