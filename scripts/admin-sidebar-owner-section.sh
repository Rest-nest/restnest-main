#!/usr/bin/env bash
# admin-sidebar-owner-section.sh — give the Owner CRM its own section in the production admin sidebar.
#
# WHAT THIS IS. The owner asked on 2026-12-20: "make the owners admin a section outside of the crm
# tab, up on top and with a different color on the sidebar." On production the Owner CRM entry is
# one line inside `crmItems` (src/components/admin/Sidebar.tsx), so it only appears when the CRM
# group is expanded and it is styled with the same gold as everything else in that group. This
# script lifts it out of `crmItems`, renders it as its own block at the top of the navigation area,
# and colours it emerald instead of gold.
#
# It does NOT touch routing: App.tsx's `case 'owner-crm'` already renders CrmPanel, and the section
# id stays 'owner-crm', so localStorage, deep links and the agent bounce logic are all unaffected.
#
# THE MOBILE DRAWER REPAIR IS NOT HERE ANY MORE. It used to be — this script carried both the emerald
# section and the `isOpen && "open"` class that un-hides the <=1024px drawer — and when the section was
# rolled back at 10:12 UTC on 2026-12-20 the bug repair went back with it (KNOWN_ISSUES #157, re-open).
# That is D-026: a bug repair never travels inside a reversible design patch. The repair now lives in
# scripts/admin-sidebar-drawer-fix.sh and publishes on its own. This script therefore *requires* it to
# have landed: step 3 fails, naming that script, if the sidebar element does not already carry the
# `open` class. The two patches touch different lines of the same file and do not collide.
#
# DRY RUN IS THE DEFAULT. Without SIDEBAR_GO=1 nothing is written. Writes also back the file up
# byte-exact first and record a MANIFEST, because /root/restnest-prod carries the owner's own
# uncommitted edits and `git checkout --` on it would destroy work.
#
# The production tree is never built here: the build runs in a throwaway copy under /root/scratch
# with node_modules symlinked, exactly as scripts/crm-prod-port.sh does, so a broken bundle cannot
# be left next to what /var/www serves.
#
# Rollback:  SIDEBAR_RESTORE=<backup dir> bash scripts/admin-sidebar-owner-section.sh
#
# NOT DONE BY THIS SCRIPT (deliberately): no publish to /var/www/restnest-prod-admin, no restart,
# no deploy. Publication is a production action and needs its own approval.
set -uo pipefail

TARGET="${TARGET:-/root/restnest-prod}"
SOURCE="${SOURCE:-/root/restnest-main}"
SCRATCH="${SCRATCH:-/root/scratch}"
GO="${SIDEBAR_GO:-0}"
RESTORE_DIR="${SIDEBAR_RESTORE:-}"
SKIP_BUILD="${SIDEBAR_SKIP_BUILD:-0}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="${SIDEBAR_BACKUP:-$SCRATCH/sidebar-owner-backup-$STAMP}"
LOG_DIR="${SIDEBAR_LOG:-$SCRATCH/sidebar-owner-log-$STAMP}"
BUILD_DIR="${SIDEBAR_BUILD:-$SCRATCH/sidebar-owner-build-$STAMP}"
SIDEBAR_REL="src/components/admin/Sidebar.tsx"
# The marker is written into the patched file's comment block, so a re-run can tell "already done"
# from "never done" without guessing from the shape of the code.
MARKER="OWNER-CRM-SECTION"
FAILURES=0

note() { printf '%s\n' "$*"; }
ok()   { printf '  [ok] %s\n' "$*"; }
bad()  { printf '  [FAIL] %s\n' "$*"; FAILURES=$((FAILURES + 1)); }
warn() { printf '  [note] %s\n' "$*"; }

# --- restore mode -------------------------------------------------------------
if [ -n "$RESTORE_DIR" ]; then
  printf 'admin-sidebar-owner-section[restore] target=%s backups=%s\n' "$TARGET" "$RESTORE_DIR"
  [ -d "$RESTORE_DIR" ] || { echo "[FAIL] no such backup dir: $RESTORE_DIR"; exit 1; }
  [ -f "$RESTORE_DIR/MANIFEST" ] || { echo "[FAIL] $RESTORE_DIR has no MANIFEST — refusing to guess"; exit 1; }
  RESTORED=0
  while IFS=$'\t' read -r kind path backup; do
    [ -n "${path:-}" ] || continue
    [ "$kind" = "patched" ] || continue
    if [ -f "$backup" ]; then
      cp -p "$backup" "$TARGET/$path" && { ok "restored $path"; RESTORED=$((RESTORED + 1)); } || bad "restore failed: $path"
    else
      bad "no backup for $path"
    fi
  done < "$RESTORE_DIR/MANIFEST"
  printf 'restore done: %s file(s) back, rc=%s\n' "$RESTORED" "$FAILURES"
  exit "$((FAILURES > 0 ? 1 : 0))"
fi

printf '=== admin-sidebar-owner-section  mode=%s  target=%s  stamp=%s ===\n' \
  "$([ "$GO" = "1" ] && echo APPLY || echo 'DRY RUN (no writes)')" "$TARGET" "$STAMP"
printf 'self-check: this file is %s\n' "$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
echo

# --- 1. the tree being written has to be the tree we think it is --------------
note "1. target identity"
[ -d "$TARGET/.git" ] || { bad "$TARGET is not a git working tree"; }
TGT_REMOTE="$(git -C "$TARGET" remote get-url origin 2>/dev/null || echo none)"
case "$TGT_REMOTE" in
  *RestNestHQ/restnest*) ok "origin is the owner's repository ($(printf '%s' "$TGT_REMOTE" | sed 's#.*github.com[:/]##')) — we never push here (D-016)" ;;
  *) bad "refusing to write: origin is '$TGT_REMOTE', expected RestNestHQ/restnest" ;;
esac
[ -f "$TARGET/$SIDEBAR_REL" ] && ok "sidebar present ($(grep -c '' "$TARGET/$SIDEBAR_REL") lines)" || bad "no $TARGET/$SIDEBAR_REL"
[ -f "$TARGET/src/App.tsx" ] && ok "SPA entry present" || bad "no $TARGET/src/App.tsx"
BASELINE_DIRTY="$(git -C "$TARGET" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
printf "  owner's uncommitted paths before the patch: %s\n" "$BASELINE_DIRTY"
echo

# --- 2. the routing this section depends on already exists --------------------
note "2. routing and dependencies"
if grep -qs "case 'owner-crm'" "$TARGET/src/App.tsx"; then
  ok "App.tsx already routes 'owner-crm' — no routing change is needed"
else
  bad "App.tsx has no case 'owner-crm': the port (scripts/crm-prod-port.sh) is not applied to this tree"
fi
if grep -qs "Handshake" "$TARGET/$SIDEBAR_REL"; then
  ok "Sidebar.tsx already imports Handshake (the port added it)"
else
  warn "Sidebar.tsx does not mention Handshake — the patch will add the import itself"
fi
# D-026's gate. This patch used to carry the drawer repair as its own hunk; it does not any more, so
# the repair has to have landed before this runs, or the design patch would silently ship a tree whose
# mobile drawer still cannot open.
if grep -qE 'isOpen[[:space:]]*&&[[:space:]]*["'"'"']open["'"'"']' "$TARGET/$SIDEBAR_REL"; then
  ok "the sidebar element already carries the 'open' class — scripts/admin-sidebar-drawer-fix.sh has landed"
else
  bad "the sidebar element carries no 'open' class, so the <=1024px drawer cannot open (KNOWN_ISSUES #157). Run scripts/admin-sidebar-drawer-fix.sh first and re-run this — D-026 keeps a bug repair out of a reversible design patch."
fi
echo

# --- 3. anchors: every insertion and removal point must be found exactly once -
note "3. anchors"
python3 - "$TARGET" "$MARKER" <<'PY'
# utf-8
import sys, os, re
t, marker = sys.argv[1], sys.argv[2]
p = os.path.join(t, 'src/components/admin/Sidebar.tsx')
if not os.path.isfile(p):
    print('  [FAIL] Sidebar.tsx absent'); sys.exit(1)
src = open(p, encoding='utf-8', errors='ignore').read()
lines = src.split('\n')
ENTRY = "  { name: 'Owner CRM', id: 'owner-crm', icon: Handshake },"
fail = 0

def report(name, n, good, detail=''):
    global fail
    print(f"  {'[ok]' if good else '[FAIL]'} {name}: {detail}")
    if not good: fail += 1

if marker in src:
    report('already patched (marker present)', 1, True, 're-running is a no-op; use SIDEBAR_RESTORE to undo')
    sys.exit(0)

report('crmItems entry to remove', sum(1 for l in lines if l == ENTRY),
       sum(1 for l in lines if l == ENTRY) == 1,
       'exactly one line matches the entry text' if any(l == ENTRY for l in lines) else 'the Owner CRM line is not in crmItems in the expected shape')

nav = [i for i, l in enumerate(lines) if l.strip() == '{/* Navigation */}']
report('{/* Navigation */} comment', len(nav), len(nav) == 1, f'line {nav[0]+1 if nav else "-"}')

container = [i for i in range(nav[0], len(lines))] if nav else []
container = [i for i in container if lines[i].lstrip().startswith('<div className="flex-1')]
report('navigation container <div className="flex-1', len(container), len(container) == 1,
       f'line {container[0]+1 if container else "-"} (the section is inserted right after it)')

hand = [i for i, l in enumerate(lines) if re.search(r"import \{[^}]*\bHandshake\b[^}]*\} from 'lucide-react';", l)]
report('Handshake import', len(hand), len(hand) <= 1, f'{len(hand)} present')

# The colour has to be one Tailwind will actually emit. The default palette is available because the
# config only uses `extend`, but that is an assumption about their config, so it is checked here
# rather than assumed — a class no config defines compiles to nothing (#147).
tw = os.path.join(t, 'tailwind.config.js')
if os.path.isfile(tw):
    twtxt = open(tw, encoding='utf-8', errors='ignore').read()
    # `extend` is what keeps Tailwind's default palette alive next to the brand keys. Without it a
    # `colors` override replaces the palette entirely and emerald-* would compile to nothing.
    has_extend = bool(re.search(r'\bextend\s*:', twtxt))
    has_colors = bool(re.search(r"['\"]?colors['\"]?\s*:\s*\{", twtxt))
    report('tailwind.config.js extends colors (default palette survives)', 1, has_extend and has_colors,
           f'extend={has_extend} colors={{…}}={has_colors} — the build control below proves emerald-* compiles')
else:
    report('tailwind.config.js present', 0, False, 'cannot confirm the default palette')

sys.exit(1 if fail else 0)
PY
[ $? -eq 0 ] || bad "anchor check failed — refusing to guess insertion points"
echo

# --- 4. the working-tree state of the one file this patches -------------------
note "4. working-tree state of the patched file"
ST="$(git -C "$TARGET" status --porcelain -- "$SIDEBAR_REL" | head -1)"
if [ -n "$ST" ]; then
  printf '  [dirty] %s\n' "$ST"
  warn "this file carries the owner's uncommitted edits. The patch only removes one line and inserts one block; the backup is a byte-exact copy, not a git checkout, so restoring cannot lose their work."
else
  printf '  [clean] %s\n' "$SIDEBAR_REL"
fi
echo

# --- 5. plan ------------------------------------------------------------------
note "5. plan"
printf '  remove   the line  { name: %s, id: %s, icon: Handshake },  from crmItems\n' "'Owner CRM'" "'owner-crm'"
printf '  insert   one block right after the navigation container opens: a bordered emerald button\n'
printf '           (active: bg-emerald-600 text-white · idle: bg-white border-emerald-200 text-emerald-700)\n'
printf '  leave    the sidebar element'"'"'s className list alone — the mobile drawer repair\n'
printf '           (isOpen && "open", KNOWN_ISSUES #157) is its own patch, already landed\n'
printf '  keep     the section id %s, so App.tsx, localStorage and deep links are untouched\n' "'owner-crm'"
printf '  build    in a copy %s (node_modules symlinked, the live tree is never built)\n' "$BUILD_DIR"
printf '  controls built CSS must style every emerald class the block uses, and no chunk may use a\n'
printf '           colour class the stylesheet leaves unstyled (scripts/tw-dead-classes.sh)\n'
printf '  backups  %s (0600 file, 0700 dir) + MANIFEST\n' "$BACKUP_DIR"
echo

note "5b. the mobile drawer repair is a separate patch now (D-026)"
printf '  src/index.css (their file, untouched by either script) hides the sidebar at <=1024px with\n'
printf '  `.dashboard-sidebar { transform: translateX(-100%%) }` and un-hides it only via\n'
printf '  `.dashboard-sidebar.open`. The component never added that class, so Header.tsx'\''s\n'
printf '  lg:hidden Menu button (which sets sidebarOpen=true) could never open the drawer:\n'
printf '  the utility `translate-x-0` loses to the later, unlayered media rule.\n'
printf '  KNOWN_ISSUES #157. scripts/admin-sidebar-drawer-fix.sh adds `isOpen && "open"` by itself\n'
printf '  and step 2 above refuses to run until that has landed, so the design patch cannot ship\n'
printf '  without the repair and cannot be reverted without taking the repair down with it.\n'
echo

if [ "$GO" != "1" ]; then
  if [ "$FAILURES" -gt 0 ]; then
    printf 'DRY RUN result: %s check(s) failed — the patch is not ready.\n' "$FAILURES"
    exit 1
  fi
  printf 'DRY RUN result: all checks passed. Re-run with SIDEBAR_GO=1 to write.\n'
  exit 0
fi
[ "$FAILURES" -eq 0 ] || { printf 'ABORT: %s check(s) failed and SIDEBAR_GO=1 cannot override a failed check.\n' "$FAILURES"; exit 1; }

# --- 6. backup before any write ----------------------------------------------
note "6. backup"
mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR" || { echo "[FAIL] cannot create $BACKUP_DIR"; exit 1; }
mkdir -p "$LOG_DIR" && chmod 700 "$LOG_DIR"
cp -p "$TARGET/$SIDEBAR_REL" "$BACKUP_DIR/Sidebar.tsx" && chmod 600 "$BACKUP_DIR/Sidebar.tsx" \
  && ok "byte-exact backup: $BACKUP_DIR/Sidebar.tsx ($(wc -c < "$BACKUP_DIR/Sidebar.tsx" | tr -d ' ') bytes)" \
  || { bad "backup failed — not writing"; exit 1; }
printf 'patched\tsrc/components/admin/Sidebar.tsx\t%s\n' "$BACKUP_DIR/Sidebar.tsx" > "$BACKUP_DIR/MANIFEST"
echo

# --- 7. the patch -------------------------------------------------------------
note "7. patching $SIDEBAR_REL"
python3 - "$TARGET" "$MARKER" <<'PY'
# utf-8
import sys, os, re
t, marker = sys.argv[1], sys.argv[2]
p = os.path.join(t, 'src/components/admin/Sidebar.tsx')
src = open(p, encoding='utf-8').read()
lines = src.split('\n')

section_done = marker in src
if section_done:
    print('  skipped: the section is already applied'); sys.exit(0)

if not section_done:
  ENTRY = "  { name: 'Owner CRM', id: 'owner-crm', icon: Handshake },"
  hits = [i for i, l in enumerate(lines) if l == ENTRY]
  assert len(hits) == 1, f'crmItems entry anchor: expected 1, found {len(hits)}'
  lines = [l for i, l in enumerate(lines) if i != hits[0]]
  print(f'  removed the Owner CRM line from crmItems (was line {hits[0]+1})')

  if not any(re.search(r"import \{[^}]*\bHandshake\b[^}]*\} from 'lucide-react';", l) for l in lines):
      imp = [i for i, l in enumerate(lines) if re.match(r'^import .*;$', l)]
      assert imp, 'no import block'
      lines.insert(imp[-1] + 1, "import { Handshake } from 'lucide-react';")
      print('  added the Handshake import')

  nav = [i for i, l in enumerate(lines) if l.strip() == '{/* Navigation */}']
  assert len(nav) == 1, f'Navigation comment anchor: {len(nav)}'
  container = [i for i in range(nav[0], len(lines)) if lines[i].lstrip().startswith('<div className="flex-1')]
  assert len(container) == 1, f'navigation container anchor: {len(container)}'
  at = container[0] + 1

  block = '''            {/* %s — owner request 2026-12-20: its own section, outside the CRM group, at the top
                  of the sidebar, in its own colour. The CRM group below stays gold; this one is
                  emerald so the owner-facing pipeline is never mistaken for it. The id stays
                  'owner-crm', so App.tsx and any saved activeSection keep working. */}
              <button
                onClick={() => {
                  setActiveSection('owner-crm');
                  if (window.innerWidth < 1024) setIsOpen(false);
                }}
                className={cn(
                  "w-full flex items-center rounded-lg border px-4 py-3 transition-colors duration-200",
                  isCollapsed && "lg:justify-center lg:px-2",
                  activeSection === 'owner-crm'
                    ? "bg-emerald-600 border-emerald-600 text-white shadow-sm"
                    : "bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                )}
                title="Owner CRM"
              >
                <Handshake className={cn("h-5 w-5 flex-shrink-0", !isCollapsed && "mr-3")} />
                {!isCollapsed && <span className="text-sm font-semibold">Owner CRM</span>}
              </button>
  ''' % marker
  lines[at:at] = block.rstrip('\n').split('\n')

open(p, 'w', encoding='utf-8').write('\n'.join(lines))
print(f'  inserted the section at line {at+1} ({len(block.rstrip(chr(10)).split(chr(10)))} lines)')
print('  left the sidebar element className list untouched — the drawer repair is its own patch')
PY
PATCH_RC=$?
if [ "$PATCH_RC" = "0" ]; then ok "patch applied"; else bad "patch failed (rc=$PATCH_RC) — restore with SIDEBAR_RESTORE=$BACKUP_DIR"; fi
echo

# --- 8. read-back: the file on disk has to say what we think it says ----------
note "8. read-back"
if [ -f "$TARGET/$SIDEBAR_REL" ]; then
  if grep -qs "$MARKER" "$TARGET/$SIDEBAR_REL"; then ok "marker present in the written file"; else bad "marker absent — the write did not land"; fi
  LEFT="$(grep -c "{ name: 'Owner CRM', id: 'owner-crm'" "$TARGET/$SIDEBAR_REL" | tr -d ' ')"
  if [ "$LEFT" = "0" ]; then ok "crmItems no longer lists Owner CRM (0 occurrences)"; else bad "crmItems still lists Owner CRM ($LEFT)"; fi
  ITEMS="$(python3 - "$TARGET/$SIDEBAR_REL" <<'PY'
import sys, re
txt = open(sys.argv[1], encoding='utf-8').read()
m = re.search(r'const crmItems = \[(.*?)\n\];', txt, re.S)
print(len(re.findall(r"id:\s*'", m.group(1))) if m else -1)
PY
)"
  if [ "$ITEMS" = "4" ]; then ok "crmItems now has 4 entries (Owners, Guests, Bookings, Re-Engagement)"; else bad "crmItems has $ITEMS entries, expected 4"; fi
  if grep -qs "setActiveSection('owner-crm')" "$TARGET/$SIDEBAR_REL"; then ok "the new block sets the section id 'owner-crm'"; else bad "no setActiveSection('owner-crm') in the file"; fi
  # This patch no longer adds the drawer class; it only confirms the separate repair is still there.
  if grep -qE 'isOpen[[:space:]]*&&[[:space:]]*["'"'"']open["'"'"']' "$TARGET/$SIDEBAR_REL"; then
    ok "the drawer repair from scripts/admin-sidebar-drawer-fix.sh is still in place — this patch did not touch it"
  else
    bad "the drawer repair is gone from the file, and this patch should not remove it"
  fi
fi
echo

# --- 9. build in a copy: the production tree is never built here --------------
if [ "$SKIP_BUILD" = "1" ]; then
  note "9. build — skipped (SIDEBAR_SKIP_BUILD=1), so the patch is UNVERIFIED"
else
  note "9. build in a throwaway copy (this takes a minute; the live tree is untouched)"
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

  # --- 10. controls on the built output --------------------------------------
  note "10. controls on the built output"
  if [ -d "$BUILD_DIR/dist/assets" ]; then
    BUILT_CSS="$(ls "$BUILD_DIR"/dist/assets/index-*.css 2>/dev/null | head -1)"
    if [ -n "$BUILT_CSS" ]; then
      # Every class the new block names has to have a rule. This is the #147 trap: an undefined
      # token still emits the class name and no CSS, so the element silently renders in the
      # inherited colour and the sidebar looks "unstyled" rather than broken. The needle is a
      # fixed string because Tailwind escapes the variant colon in the selector — a hover class
      # lands in the stylesheet as `.hover\:bg-emerald-50:hover`, which no plain regex needle
      # written as `.bg-emerald-50` would find, and a missing match here would be a false alarm.
      for cls in bg-emerald-600 border-emerald-600 text-white bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50 shadow-sm; do
        needle=".$cls"
        needle="${needle//:/\\:}"
        if grep -qF "$needle" "$BUILT_CSS"; then
          ok "styled in the built CSS: $needle"
        else
          bad "UNSTYLED in the built CSS: $needle — the block would render without this colour"
        fi
      done
      # Same guard as scripts/admin-sidebar-drawer-fix.sh: a missing checker exits 127 with no output,
      # and empty output is what the passing branch tests for, so without this the control would print
      # "deadness: 0" for a box that never ran it.
      DEAD_SH="$SOURCE/scripts/tw-dead-classes.sh"
      if [ ! -f "$DEAD_SH" ]; then
        warn "deadness control: not evaluated — $DEAD_SH is absent from SOURCE=$SOURCE. This block's whole point is that emerald-* compiles, so a missing checker is reported, not passed."
      else
        DEAD_OUT="$(cd "$SOURCE" && bash scripts/tw-dead-classes.sh "$BUILD_DIR/dist/assets" "$BUILT_CSS" 2>/dev/null)"
        DEAD_RC=$?
        if [ "$DEAD_RC" = "2" ]; then
          warn "deadness control skipped: nothing to compare under $BUILD_DIR/dist/assets"
        elif [ "$DEAD_RC" != "0" ]; then
          bad "deadness control exited $DEAD_RC — it did not complete, so nothing about dead classes is certified"
        elif [ -z "$DEAD_OUT" ]; then
          ok "deadness: 0 colour classes used by a chunk and unstyled by the built CSS"
        else
          bad "deadness: $(printf '%s' "$DEAD_OUT" | grep -c .) class(es) unstyled: $(printf '%s' "$DEAD_OUT" | tr '\n' ' ')"
        fi
      fi
    else
      warn "CSS controls skipped: no index-*.css in the build"
    fi
    # The positive control reads the block's own class string, not the section id. 'owner-crm' is in
    # the bundle whether or not this section exists — App.tsx routes `case 'owner-crm'`, so the string
    # ships with the CRM port from P4 — which makes it a needle the tree already satisfies. Measured on
    # the live vhost on 2026-12-21 (the drawer-only build, index-DV5K5dsA.js): `owner-crm` matched 1
    # chunk with 2 occurrences, this class string matched 0. A control that cannot fail is not a
    # control, so the needle is the active-state list this block emits verbatim.
    SECTION_NEEDLE="bg-emerald-600 border-emerald-600 text-white shadow-sm"
    if grep -lqsF "$SECTION_NEEDLE" "$BUILD_DIR"/dist/assets/*.js 2>/dev/null; then
      ok "positive control: the section's class string reaches the built bundle"
    else
      bad "positive control FAILED: no built chunk carries '$SECTION_NEEDLE' — the section markup is not in the build"
    fi
  else
    warn "controls skipped: no built assets to read"
  fi
  echo
fi

# --- 11. result and how to undo it -------------------------------------------
note "11. result"
printf '  target now reports %s changed/untracked path(s) (was %s before the patch)\n' \
  "$(git -C "$TARGET" status --porcelain 2>/dev/null | wc -l | tr -d ' ')" "$BASELINE_DIRTY"
git -C "$TARGET" status --porcelain -- "$SIDEBAR_REL" 2>/dev/null | sed 's/^/    /'
echo
printf 'sidebar patch finished at %s\n  backups: %s\n  logs:    %s\n' "$(date -u +%FT%TZ)" "$BACKUP_DIR" "$LOG_DIR"
if [ "$SKIP_BUILD" != "1" ] && [ -d "$BUILD_DIR/dist" ]; then printf '  build:   %s/dist\n' "$BUILD_DIR"; fi
printf '\nROLLBACK (byte-exact copy of the one file the patch touched):\n'
printf '  SIDEBAR_RESTORE=%s bash scripts/admin-sidebar-owner-section.sh\n' "$BACKUP_DIR"
printf '\nNOT DONE BY THIS SCRIPT (deliberately): no publish to /var/www/restnest-prod-admin, no\nrestart, no deploy. The live sidebar still shows the old layout until it is published.\n'
[ "$FAILURES" -eq 0 ] || printf '\n%s check(s) failed after writes — run the rollback above before retrying.\n' "$FAILURES"
exit "$((FAILURES > 0 ? 1 : 0))"