#!/usr/bin/env bash
# crm-prod-port.sh — port the Owner CRM surface into the production admin tree.
#
# WHAT THIS IS. D-024 Path A puts the Owner CRM (Phase 1, staging-proven at 136/136)
# into RestNest production. Production's SPA and Next app live in the owner's own
# lineage (`/root/restnest-prod`, remote RestNestHQ/restnest) which we never push to
# (D-016), so the CRM has to be *applied* to their working tree rather than merged.
# This script is that application, and it is the only thing in this repository that
# writes into /root/restnest-prod.
#
# DRY RUN IS THE DEFAULT. Without PROD_PORT_GO=1 nothing is written: every check runs,
# every planned action is printed, and the script exits 0 only if the port is possible.
# Writes also require the tree to be free of collisions with the owner's own work, and
# any patched file that is dirty needs a second, separate acknowledgement
# (PROD_PORT_DIRTY_OK=1) because their uncommitted edits are the reason backups are not
# enough — `git checkout -- src/App.tsx` would destroy work, so the rollback here is
# byte-exact copies taken by this script.
#
# TWO-STAGE BY DESIGN. Stage 1 writes into the production tree. Stage 2 builds in a
# throwaway copy under /root/scratch (the production tree is never built by this
# script: `tsc -b && vite build` there would overwrite /var/www's inputs mid-flight).
# A build failure in the copy leaves the patched tree in place with a printed restore
# command, which is the intended state: fix and re-run, or restore.
#
# Rollback:  PROD_PORT_RESTORE=<backup dir> bash scripts/crm-prod-port.sh
#            (restores every patched file from the backups, deletes every new file)
set -uo pipefail

TARGET="${TARGET:-/root/restnest-prod}"
SOURCE="${SOURCE:-/root/restnest-main}"
SCRATCH="${SCRATCH:-/root/scratch}"
GO="${PROD_PORT_GO:-0}"
DIRTY_OK="${PROD_PORT_DIRTY_OK:-0}"
RESTORE_DIR="${PROD_PORT_RESTORE:-}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="${PROD_PORT_BACKUP:-$SCRATCH/crm-port-backup-$STAMP}"
LOG_DIR="$SCRATCH/crm-port-log-$STAMP"
FAILURES=0

note() { printf '%s\n' "$*"; }
ok()   { printf '  [ok] %s\n' "$*"; }
bad()  { printf '  [FAIL] %s\n' "$*"; FAILURES=$((FAILURES + 1)); }
warn() { printf '  [note] %s\n' "$*"; }

# Files the port creates (target-relative). Everything here is deleted by --restore.
NEW_FILES=(
  "src/components/crm/CrmPanel.tsx"
  "src/components/crm/CrmToday.tsx"
  "src/components/crm/CrmClients.tsx"
  "src/components/crm/CrmClientDetail.tsx"
  "src/components/crm/CrmChecklist.tsx"
  "src/components/crm/CrmScriptPanel.tsx"
  "src/components/crm/CrmAddClientDialog.tsx"
  "src/components/crm/crm-shared.tsx"
  "src/hooks/useCrmClients.ts"
  "src/hooks/useCrmClient.ts"
  "src/hooks/useCrmAgents.ts"
  "src/lib/crm/api.ts"
  "src/lib/crm/steps.ts"
  "src/lib/crm/types.ts"
  "src/lib/crm/pipeline.json"
  "src/components/crm/CrmAccessGate.tsx"
  "restnest-nextjs/src/app/owners/page.tsx"
  "restnest-nextjs/src/app/owners/owners-form.tsx"
  "restnest-nextjs/src/app/api/owner-enquiries/route.ts"
  "restnest-nextjs/src/lib/owner-enquiry-options.ts"
  "restnest-nextjs/src/lib/restnest-crm-api.ts"
)
# Files the port patches (target-relative). Each is backed up byte-exact before writing.
PATCH_FILES=(
  "src/App.tsx"
  "src/components/admin/Sidebar.tsx"
  "src/lib/restnest-admin.ts"
  "tsconfig.app.json"
  # #147, decided 2026-12-19: their eight admin files carry 18 `*-restnest-gold` classes and the
  # served CSS styles none of them, which makes a selected amenity chip white-on-white in the live
  # guest editor. The owner chose to alias the token to the brand hex rather than edit their
  # components, so this port is the run that makes those 18 paint. One line, adjacent to the `gold`
  # key the config already has.
  "tailwind.config.js"
)

sha_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# --- restore mode -------------------------------------------------------------
if [ -n "$RESTORE_DIR" ]; then
  printf 'crm-prod-port[restore] target=%s backups=%s\n' "$TARGET" "$RESTORE_DIR"
  [ -d "$RESTORE_DIR" ] || { echo "[FAIL] no such backup dir: $RESTORE_DIR"; exit 1; }
  [ -f "$RESTORE_DIR/MANIFEST" ] || { echo "[FAIL] $RESTORE_DIR has no MANIFEST — refusing to guess"; exit 1; }
  RESTORED=0; DELETED=0
  while IFS=$'\t' read -r kind path backup; do
    [ -n "${path:-}" ] || continue
    case "$kind" in
      patched)
        if [ -f "$backup" ]; then
          cp -p "$backup" "$TARGET/$path" && { ok "restored $path"; RESTORED=$((RESTORED + 1)); } || bad "restore failed: $path"
        else
          bad "no backup for patched file $path"
        fi ;;
      new)
        if [ -e "$TARGET/$path" ]; then
          rm -f "$TARGET/$path" && { ok "removed $path"; DELETED=$((DELETED + 1)); } || bad "remove failed: $path"
        fi ;;
    esac
  done < "$RESTORE_DIR/MANIFEST"
  find "$TARGET/src/components/crm" "$TARGET/src/lib/crm" -type d -empty -delete 2>/dev/null
  find "$TARGET/restnest-nextjs/src/app/owners" "$TARGET/restnest-nextjs/src/app/api/owner-enquiries" -type d -empty -delete 2>/dev/null
  printf 'restore done: %s patched file(s) back, %s new file(s) removed, rc=%s\n' "$RESTORED" "$DELETED" "$FAILURES"
  exit "$((FAILURES > 0 ? 1 : 0))"
fi

printf '=== crm-prod-port  mode=%s  target=%s  source=%s  stamp=%s ===\n' \
  "$([ "$GO" = "1" ] && echo APPLY || echo 'DRY RUN (no writes)')" "$TARGET" "$SOURCE" "$STAMP"
printf 'self-check: this file is %s\n' "$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
echo

# --- 1. the tree being written has to be the tree we think it is --------------
note "1. target identity"
[ -d "$TARGET/.git" ] || { bad "$TARGET is not a git working tree"; }
TGT_REMOTE="$(git -C "$TARGET" remote get-url origin 2>/dev/null || echo none)"
case "$TGT_REMOTE" in
  *RestNestHQ/restnest*) ok "origin is the owner's repository ($(printf '%s' "$TGT_REMOTE" | sed 's#.*github.com[:/]##'))" ;;
  *) bad "refusing to write: origin is '$TGT_REMOTE', expected RestNestHQ/restnest (D-016)" ;;
esac
if grep -rqs "restnestnew.clubemkt.digital" "$TARGET/package.json" "$TARGET/vite.config.ts" 2>/dev/null; then
  bad "target mentions another client's host (restnestnew.clubemkt.digital) — wrong tree, refusing"
fi
[ -f "$TARGET/src/App.tsx" ] && ok "SPA present ($(grep -c '' "$TARGET/src/App.tsx") lines)" || bad "no $TARGET/src/App.tsx"
[ -d "$TARGET/restnest-nextjs/src/app" ] && ok "Next app present ($(find "$TARGET/restnest-nextjs/src/app" -maxdepth 1 -type d | wc -l | tr -d ' ') dirs)" || bad "no Next app in target"
BASELINE_DIRTY="$(git -C "$TARGET" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
printf "  owner's uncommitted paths before the port: %s\n" "$BASELINE_DIRTY"
echo

# --- 2. the source has to carry the CRM surface we are porting ----------------
note "2. source revision and payload"
SRC_HEAD="$(git -C "$SOURCE" rev-parse --short HEAD 2>/dev/null || echo none)"
printf '  source HEAD: %s\n' "$SRC_HEAD"
missing_src=0
for rel in "${NEW_FILES[@]}"; do
  case "$rel" in
    src/components/crm/CrmAccessGate.tsx|restnest-nextjs/src/lib/restnest-crm-api.ts) continue ;;  # generated, not copied
  esac
  if [ ! -f "$SOURCE/$rel" ]; then printf '   MISSING %s\n' "$rel"; missing_src=$((missing_src + 1)); fi
done
if [ "$missing_src" -gt 0 ]; then
  bad "$missing_src CRM file(s) absent from $SOURCE — the box clone is stale; run git -C $SOURCE merge --ff-only origin/main first"
else
  ok "all ${#NEW_FILES[@]} payload files resolve (2 are generated at apply time)"
fi
[ -f "$SOURCE/scripts/crm-prod-port.sh" ] || warn "source has no copy of this script (expected when running from a fresh clone)"
echo

# --- 3. every symbol the CRM imports must already exist in the target ---------
note "3. dependency surface in the target (module + named export)"
python3 - "$TARGET" <<'PY'
# utf-8
import os, re, sys
target = sys.argv[1]
spa_need = {
    'src/components/ui/accordion.tsx': ['Accordion','AccordionContent','AccordionItem','AccordionTrigger'],
    'src/components/ui/badge.tsx': ['Badge'],
    'src/components/ui/button.tsx': ['Button'],
    'src/components/ui/card.tsx': ['Card','CardContent','CardHeader','CardTitle'],
    'src/components/ui/checkbox.tsx': ['Checkbox'],
    'src/components/ui/dialog.tsx': ['Dialog','DialogContent','DialogHeader','DialogTitle'],
    'src/components/ui/input.tsx': ['Input'],
    'src/components/ui/label.tsx': ['Label'],
    'src/components/ui/progress.tsx': ['Progress'],
    'src/components/ui/select.tsx': ['Select','SelectContent','SelectItem','SelectTrigger','SelectValue'],
    'src/components/ui/switch.tsx': ['Switch'],
    'src/components/ui/textarea.tsx': ['Textarea'],
    'src/hooks/use-toast.ts': ['useToast'],
    'src/lib/utils.ts': ['cn'],
    'src/lib/supabase.ts': ['supabase'],
    'src/lib/restnest-admin.ts': ['RestnestApiError','restnestFetch'],
}
next_need = {
    'restnest-nextjs/src/lib/analytics.ts': ['trackContactSubmit','trackEvent','trackPageView'],
    'restnest-nextjs/src/lib/seo.ts': ['getPageMetadata'],
}
def exports_of(path):
    txt = open(path, encoding='utf-8', errors='ignore').read()
    names = set()
    for blk in re.findall(r'export\s*\{([^}]*)\}', txt, re.S):
        for n in blk.split(','):
            n = n.strip().split(' as ')[0].strip()
            if n: names.add(n)
    names |= set(re.findall(r'export\s+(?:async\s+)?(?:const|function|class|type|interface|enum)\s+([A-Za-z0-9_]+)', txt))
    return names
bad = 0
for group, need in (('SPA', spa_need), ('Next', next_need)):
    for rel, syms in need.items():
        p = os.path.join(target, rel)
        if not os.path.isfile(p):
            print(f'  [FAIL] {group} ABSENT {rel} (needs {", ".join(syms)})'); bad += 1; continue
        have = exports_of(p)
        miss = [s for s in syms if s not in have]
        if miss:
            print(f'  [FAIL] {group} {rel} does not export: {", ".join(miss)}'); bad += 1
        else:
            print(f'  [ok] {group} {rel} ({len(have)} exports)')
# restnestAdminEnabled is the one symbol the port must add, not find.
ra = os.path.join(target, 'src/lib/restnest-admin.ts')
if os.path.isfile(ra) and 'restnestAdminEnabled' in exports_of(ra):
    print('  [note] prod already exports restnestAdminEnabled — the patch will skip it')
sys.exit(1 if bad else 0)
PY
[ $? -eq 0 ] || bad "dependency check failed — the CRM would not compile in the target"
echo

# --- 4. collisions with the owner's own work ---------------------------------
note "4. collisions: nothing the port creates may already exist"
COLLIDE=0
for rel in "${NEW_FILES[@]}"; do
  if [ -e "$TARGET/$rel" ]; then bad "already present: $rel (the port refuses to overwrite any CRM path)"; COLLIDE=$((COLLIDE + 1)); fi
done
[ "$COLLIDE" = "0" ] && ok "no collision: 0 of ${#NEW_FILES[@]} target paths exist"
grep -qs "owner-crm" "$TARGET/src/App.tsx" && bad "App.tsx already routes 'owner-crm' — is the port already applied?"
grep -qs "owner-crm" "$TARGET/src/components/admin/Sidebar.tsx" && bad "Sidebar already lists 'owner-crm'"
echo

# --- 5. anchors: each insertion point must be found exactly once -------------
note "5. insertion anchors"
python3 - "$TARGET" <<'PY'
# utf-8
import os, re, sys
t = sys.argv[1]
def lines(rel):
    # A missing file is a failed check, not a traceback: every anchor below requires at least one
    # match, so returning nothing makes the run report "[FAIL] <file> <anchor>: line -" and refuse
    # before writing — which is the sentence an operator needs on the box at P3.
    p = os.path.join(t, rel)
    if not os.path.isfile(p):
        return []
    return open(p, encoding='utf-8', errors='ignore').read().split('\n')
checks = []
app = lines('src/App.tsx')
lazy = [i for i, l in enumerate(app) if re.match(r'^const \w+ = lazy\(', l)]
switch = [i for i, l in enumerate(app) if re.match(r'^\s+switch \(effectiveSection\) \{', l)]
defaults = [i for i, l in enumerate(app) if l.rstrip() == '      default:']
checks.append(('App.tsx lazy block', len(lazy), len(lazy) > 0, f'last at line {lazy[-1]+1 if lazy else "-"}, {len(lazy)} imports'))
checks.append(('App.tsx switch(effectiveSection)', len(switch), len(switch) == 1, f'line {switch[0]+1 if switch else "-"}'))
checks.append(('App.tsx 6-space default:', len(defaults), len(defaults) == 1, f'line {defaults[0]+1 if defaults else "-"}'))
side = lines('src/components/admin/Sidebar.tsx')
crm = [i for i, l in enumerate(side) if l.startswith('const crmItems = [')]
lastimp = [i for i, l in enumerate(side) if re.match(r'^import .*;$', l)]
checks.append(('Sidebar.tsx crmItems array', len(crm), len(crm) == 1, f'line {crm[0]+1 if crm else "-"}'))
checks.append(('Sidebar.tsx import block', len(lastimp), len(lastimp) > 0, f'last import at line {lastimp[-1]+1 if lastimp else "-"}'))
ra = lines('src/lib/restnest-admin.ts')
cls = [i for i, l in enumerate(ra) if l.startswith('export class RestnestApiError')]
checks.append(('restnest-admin.ts RestnestApiError', len(cls), len(cls) == 1, f'line {cls[0]+1 if cls else "-"} (append point follows)'))
ts = lines('tsconfig.app.json')
md = [i for i, l in enumerate(ts) if '"moduleDetection"' in l]
rj = [i for i, l in enumerate(ts) if 'resolveJsonModule' in l]
checks.append(('tsconfig.app.json moduleDetection', len(md), len(md) == 1, f'line {md[0]+1 if md else "-"}'))
checks.append(('tsconfig.app.json resolveJsonModule absent', len(rj), len(rj) == 0, f'{len(rj)} present'))
# #147's alias anchor. The brand line must be the one place the alias can go, and if the tree already
# carries an alias it must already name the brand hex — an alias to a different colour would make the
# gate's G10 pass while the palette silently diverges. A pre-existing correct alias is not a failure:
# the patch step skips then, so a re-run after a partial apply cannot double the key.
tw = lines('tailwind.config.js')
goldline = [i for i, l in enumerate(tw) if re.search(r"['\"]gold['\"]\s*:\s*['\"]#ac9576['\"]", l)]
alias = [i for i, l in enumerate(tw) if 'restnest-gold' in l]
brand_ok = all('#ac9576' in tw[i] for i in alias)
checks.append(('tailwind.config.js gold: #ac9576 anchor', len(goldline), len(goldline) == 1, f'line {goldline[0]+1 if goldline else "-"}'))
checks.append(('tailwind.config.js restnest-gold alias (absent, or already the brand hex)', len(alias), brand_ok,
               f'{len(alias)} present' + ('' if brand_ok or not alias else ', none of them #ac9576')))
fail = 0
for name, n, good, detail in checks:
    print(f"  {'[ok]' if good else '[FAIL]'} {name}: {detail}")
    if not good: fail += 1
# the Next route being copied must import the module production does not have
src_route = '/root/restnest-main/restnest-nextjs/src/app/api/owner-enquiries/route.ts'
if os.path.isfile(src_route):
    txt = open(src_route, encoding='utf-8').read()
    hits = len(re.findall(r"@/lib/restnest-api", txt))
    print(f"  {'[ok]' if hits == 1 else '[FAIL]'} route.ts imports @/lib/restnest-api {hits} time(s) (rewritten to restnest-crm-api)")
    if hits != 1: fail += 1
sys.exit(1 if fail else 0)
PY
[ $? -eq 0 ] || bad "anchor check failed — refusing to guess insertion points"
echo

# --- 6. the owner's uncommitted work -----------------------------------------
note "6. working-tree state of the files this port patches"
DIRTY=0
for rel in "${PATCH_FILES[@]}"; do
  st="$(git -C "$TARGET" status --porcelain -- "$rel" | head -1)"
  if [ -n "$st" ]; then
    printf '  [dirty] %-40s %s\n' "$rel" "$st"; DIRTY=$((DIRTY + 1))
  else
    printf '  [clean] %s\n' "$rel"
  fi
done
if [ "$DIRTY" -gt 0 ]; then
  warn "$DIRTY patched file(s) carry the owner's uncommitted edits (production tree sits at $(git -C "$TARGET" rev-parse --short HEAD) + $(git -C "$TARGET" status --porcelain | wc -l | tr -d ' ') dirty paths)."
  warn "This script only inserts lines; it never rewrites one of theirs. Backups are byte-exact copies, not git checkouts, so restoring cannot lose their work."
  if [ "$DIRTY_OK" != "1" ]; then
    bad "set PROD_PORT_DIRTY_OK=1 to confirm you have read the dirty-path report above"
  fi
fi
echo

# --- 7. plan ------------------------------------------------------------------
note "7. plan"
printf '  create %d files  (%d copied from %s, 2 generated)\n' "${#NEW_FILES[@]}" "$(( ${#NEW_FILES[@]} - 2 ))" "$SOURCE"
printf '  patch  %d files   App.tsx (+2 lines: lazy import, case) · Sidebar.tsx (+2: import, crmItems entry) · restnest-admin.ts (+1 block: restnestAdminEnabled + CrmIdentity + crmSessionIdentity) · tsconfig.app.json (+1: resolveJsonModule) · tailwind.config.js (+1: the restnest-gold alias, #147)\n' "${#PATCH_FILES[@]}"
printf '  build  in a copy  %s/crm-port-build-%s (node_modules symlinked, never the real tree)\n' "$SCRATCH" "$STAMP"
printf '  controls  built SPA bundle must contain "owner-crm" and must NOT contain "restnest-staging";\n          the built CSS must style .bg-restnest-gold, and no chunk may use a colour class it leaves unstyled\n'
printf '  backups   %s (0600 files, 0700 dir) + MANIFEST for --restore\n' "$BACKUP_DIR"
echo

if [ "$GO" != "1" ]; then
  if [ "$FAILURES" -gt 0 ]; then
    printf 'DRY RUN result: %s check(s) failed — the port is not ready.\n' "$FAILURES"
    exit 1
  fi
  printf 'DRY RUN result: all checks passed. Re-run with PROD_PORT_GO=1 (and PROD_PORT_DIRTY_OK=1 if the tree is dirty) to write.\n'
  exit 0
fi

[ "$FAILURES" -eq 0 ] || { printf 'ABORT: %s check(s) failed and PROD_PORT_GO=1 cannot override a failed check.\n' "$FAILURES"; exit 1; }

# --- 8. backups before any write ---------------------------------------------
note "8. backups"
mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR" || { echo "[FAIL] cannot create $BACKUP_DIR"; exit 1; }
mkdir -p "$LOG_DIR" && chmod 700 "$LOG_DIR"
: > "$BACKUP_DIR/MANIFEST"
for rel in "${PATCH_FILES[@]}"; do
  src="$TARGET/$rel"
  dst="$BACKUP_DIR/$(printf '%s' "$rel" | tr '/' '_')"
  cp -p "$src" "$dst" && chmod 600 "$dst" || { bad "backup failed for $rel"; }
  printf 'patched\t%s\t%s\n' "$rel" "$dst" >> "$BACKUP_DIR/MANIFEST"
  printf '  backed up %-40s %s  sha256=%s\n' "$rel" "$(stat -c '%s B' "$dst" 2>/dev/null || stat -f '%z B' "$dst")" "$(sha_of "$dst" | cut -c1-16)"
done
for rel in "${NEW_FILES[@]}"; do
  printf 'new\t%s\t\n' "$rel" >> "$BACKUP_DIR/MANIFEST"
done
chmod 600 "$BACKUP_DIR/MANIFEST"
[ "$FAILURES" -eq 0 ] || { echo "ABORT after backup: $FAILURES failure(s); nothing was written."; exit 1; }
echo

# --- 9. write ------------------------------------------------------------------
note "9. writing"
mkdir -p "$TARGET/src/components/crm" "$TARGET/src/lib/crm" "$TARGET/src/hooks" \
         "$TARGET/restnest-nextjs/src/app/owners" "$TARGET/restnest-nextjs/src/app/api/owner-enquiries" "$TARGET/restnest-nextjs/src/lib"
for rel in "${NEW_FILES[@]}"; do
  case "$rel" in
    src/components/crm/CrmAccessGate.tsx|restnest-nextjs/src/lib/restnest-crm-api.ts) continue ;;
  esac
  cp -p "$SOURCE/$rel" "$TARGET/$rel" && printf '  copied  %s\n' "$rel" || bad "copy failed: $rel"
done

# 9a. the API client production's Next tree does not have (#146): literal origin, no fallback.
cat > "$TARGET/restnest-nextjs/src/lib/restnest-crm-api.ts" <<'GEN'
// restnest-crm-api — the Worker client for the public /owners enquiry form.
//
// Production's Next tree has no src/lib/restnest-api.ts, so the enquiry route copied
// from staging would fail its import at their build. This module provides exactly the
// one function that route uses, `apiPost`, with the production Worker host written as a
// literal and NO environment fallback: RESTNEST_API_ORIGIN is defined nowhere on this
// box, and a default that could be pointed at the staging Worker is a path that writes
// real owner enquiries into the staging database. See KNOWN_ISSUES #146.
//
// apiPost mirrors the staging module's behaviour line for line except for the origin,
// because the route depends on the details: it reads `error.status` to turn a 429 into
// "try again later" for the owner, and it expects the parsed body on the error. Dropping
// either would make the form report a rate limit as a generic failure.
const API_ORIGIN = 'https://content.restnest.ca'

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${API_ORIGIN}${path}`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(`RestNest API ${path} failed: ${response.status}`)
    ;(error as Error & { status?: number; data?: unknown }).status = response.status
    ;(error as Error & { status?: number; data?: unknown }).data = data
    throw error
  }
  return data as T
}
GEN
printf '  wrote   restnest-nextjs/src/lib/restnest-crm-api.ts (origin literal, status+data on error)\n'

# 9b. the CRM access gate: prod's role model fail-opens to super_admin, so CRM
#     visibility must come from the Worker session's crm claim instead.
cat > "$TARGET/src/components/crm/CrmAccessGate.tsx" <<'GEN'
// CrmAccessGate — production's Owner CRM visibility gate.
//
// Production resolves the panel role from Supabase `admin_user_roles` and fail-opens to
// `super_admin` when no row exists (App.tsx), which would show the CRM to every login.
// Owner CRM agents have no Supabase row by design: their identity is the `crm` payload
// the Worker issues on /auth/me (task #12, the crm_agent claim). So this gate asks the
// Worker, not Supabase. It is presentation only — the Worker still answers 403 for
// /crm/* without the claim, and an unreachable Worker fails closed to the notice.
//
// It deliberately does not touch workerMe(): ContentAutomationManager consumes that
// function and this port must not change what it returns.
import { useEffect, useState, type ReactNode } from 'react';
import { restnestFetch, RestnestApiError } from '@/lib/restnest-admin';

interface CrmIdentity { agentId?: string | null; cities?: string[] | null }
interface MeResponse { user?: { is_admin?: boolean } | null; crm?: CrmIdentity | null }

type State = 'checking' | 'allowed' | 'denied';

export function CrmAccessGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('checking');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await restnestFetch<MeResponse>('/auth/me');
        const allowed = Boolean(me?.crm?.agentId) || Boolean(me?.user?.is_admin);
        if (!cancelled) setState(allowed ? 'allowed' : 'denied');
      } catch (error) {
        if (cancelled) return;
        // 401 is simply "not signed in to the content service": no CRM identity, so no CRM.
        if (error instanceof RestnestApiError && error.status === 401) setState('denied');
        else setState('denied');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (state === 'allowed') return <>{children}</>;
  if (state === 'checking') {
    return (
      <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-500">
        Checking CRM access…
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">Owner CRM is not available for this session</h2>
      <p className="mt-2 text-sm text-gray-600">
        The CRM panel needs a RestNest content-service session with an agent or admin identity.
        Sign in again, or ask an administrator to be listed as a CRM agent.
      </p>
    </div>
  );
}
GEN
printf '  wrote   src/components/crm/CrmAccessGate.tsx (Worker-session gate, not the Supabase role)\n'

# 9c. patch: tsconfig.app.json gains resolveJsonModule (src/lib/crm/steps.ts imports pipeline.json)
python3 - "$TARGET" <<'PY'
# utf-8
import sys, os
t = sys.argv[1]
p = os.path.join(t, 'tsconfig.app.json')
lines = open(p, encoding='utf-8').read().split('\n')
anchor = [i for i, l in enumerate(lines) if '"moduleDetection"' in l]
assert len(anchor) == 1, f'anchor count {len(anchor)}'
assert not any('resolveJsonModule' in l for l in lines), 'already patched'
lines.insert(anchor[0], '    "resolveJsonModule": true,')
open(p, 'w', encoding='utf-8').write('\n'.join(lines))
print(f'  patched tsconfig.app.json (+resolveJsonModule at line {anchor[0]+1})')
PY
[ $? -eq 0 ] || bad "tsconfig patch failed"

# 9d. patch: restnest-admin.ts gains the one symbol the CRM needs
python3 - "$TARGET" <<'PY'
# utf-8
import sys, os
t = sys.argv[1]
p = os.path.join(t, 'src/lib/restnest-admin.ts')
txt = open(p, encoding='utf-8').read()
if 'restnestAdminEnabled' in txt:
    print('  skipped restnest-admin.ts (restnestAdminEnabled already present)'); raise SystemExit(0)
block = '''
// --- added by the Owner CRM port (D-024) -------------------------------------
// The CRM data layer asks one question before it talks to the Worker at all: is this
// build pointed at a Worker? In production the answer is always yes, because API_ORIGIN
// above defaults to the content Worker host; the function exists so the copied module
// behaves exactly as it does in the staging lineage instead of being edited to fit.
export function restnestAdminEnabled(): boolean {
  return true;
}

/** Owner CRM identity carried by /auth/me as a sibling of `user` (Worker mode only). */
export interface CrmIdentity {
  agentId?: string | null;
  cities?: string[] | null;
}

/**
 * Read the CRM identity for the current Worker session without changing workerMe(),
 * which ContentAutomationManager already depends on. CrmAccessGate consumes this.
 */
export async function crmSessionIdentity(): Promise<CrmIdentity | null> {
  try {
    const data = await restnestFetch<{ crm?: CrmIdentity | null }>('/auth/me');
    return data?.crm ?? null;
  } catch {
    return null;
  }
}
'''
idx = txt.rstrip().endswith('}')
assert 'export class RestnestApiError' in txt, 'anchor missing'
# append at end of file: the module has no default export to disturb.
open(p, 'w', encoding='utf-8').write(txt.rstrip('\n') + '\n' + block)
print('  patched src/lib/restnest-admin.ts (+restnestAdminEnabled, +CrmIdentity, +crmSessionIdentity)')
PY
[ $? -eq 0 ] || bad "restnest-admin patch failed"

# 9e. patch: Sidebar.tsx — one import line, one crmItems entry
python3 - "$TARGET" <<'PY'
# utf-8
import sys, os, re
t = sys.argv[1]
p = os.path.join(t, 'src/components/admin/Sidebar.tsx')
lines = open(p, encoding='utf-8').read().split('\n')
if any("id: 'owner-crm'" in l for l in lines):
    print('  skipped Sidebar.tsx (already lists owner-crm)'); raise SystemExit(0)
imp = [i for i, l in enumerate(lines) if re.match(r'^import .*;$', l)]
assert imp, 'no import block'
lines.insert(imp[-1] + 1, "import { Handshake } from 'lucide-react';")
crm = [i for i, l in enumerate(lines) if l.startswith('const crmItems = [')]
assert len(crm) == 1, f'crmItems anchors: {len(crm)}'
close = [i for i in range(crm[0], len(lines)) if lines[i].rstrip() == '];']
assert close, 'crmItems array never closes'
lines.insert(close[0], "  { name: 'Owner CRM', id: 'owner-crm', icon: Handshake },")
open(p, 'w', encoding='utf-8').write('\n'.join(lines))
print(f'  patched src/components/admin/Sidebar.tsx (+import at {imp[-1]+2}, +nav entry at {close[0]+1})')
PY
[ $? -eq 0 ] || bad "Sidebar patch failed"

# 9f. patch: App.tsx — lazy imports after the last lazy line, case before the switch's default:
python3 - "$TARGET" <<'PY'
# utf-8
import sys, os, re
t = sys.argv[1]
p = os.path.join(t, 'src/App.tsx')
lines = open(p, encoding='utf-8').read().split('\n')
if any("case 'owner-crm':" in l for l in lines):
    print('  skipped App.tsx (already routes owner-crm)'); raise SystemExit(0)
lazy = [i for i, l in enumerate(lines) if re.match(r'^const \w+ = lazy\(', l)]
assert lazy, 'no lazy import block'
switch = [i for i, l in enumerate(lines) if re.search(r'switch \(effectiveSection\) \{', l)]
assert len(switch) == 1, f'switch anchors: {len(switch)}'
defaults = [i for i, l in enumerate(lines) if l.rstrip() == '      default:' and i > switch[0]]
assert len(defaults) == 1, f'default: anchors after the switch: {len(defaults)}'
case_block = [
    "      case 'owner-crm':",
    "        return (",
    "          <CrmAccessGate>",
    "            <CrmPanel />",
    "          </CrmAccessGate>",
    "        );",
]
lines[defaults[0]:defaults[0]] = case_block
last = lazy[-1]
lines[last + 1:last + 1] = [
    "const CrmPanel = lazy(() => import('@/components/crm/CrmPanel').then((module) => ({ default: module.CrmPanel })));",
    "const CrmAccessGate = lazy(() => import('@/components/crm/CrmAccessGate').then((module) => ({ default: module.CrmAccessGate })));",
]
open(p, 'w', encoding='utf-8').write('\n'.join(lines))
print(f'  patched src/App.tsx (+2 lazy imports after line {last+1}, +case owner-crm before default:)')
PY
[ $? -eq 0 ] || bad "App.tsx patch failed"

# 9h. patch: tailwind.config.js gains the `restnest-gold` alias (#147, owner's decision 2026-12-19).
#     Their tree uses one token name in two spellings: `gold` is defined, `restnest-gold` is not, so
#     18 class occurrences in eight admin files compile to nothing. The served CSS proves it today —
#     zero rules for any of them — and one of them is `bg-restnest-gold text-white` in the guest
#     editor, i.e. white text on the page background for a selected amenity. Aliasing keeps the fix
#     out of their components; the cost is that eight files start painting, so this line is the
#     reason the visual walk in P5 has to look at the sidebar and the guest form, not only the CRM.
python3 - "$TARGET" <<'PY'
# utf-8
import sys, os, re
t = sys.argv[1]
p = os.path.join(t, 'tailwind.config.js')
lines = open(p, encoding='utf-8').read().split('\n')
if any('restnest-gold' in l for l in lines):
    print('  skipped tailwind.config.js (alias already present)'); raise SystemExit(0)
anchor = [i for i, l in enumerate(lines) if re.search(r"['\"]gold['\"]\s*:\s*['\"]#ac9576['\"]", l)]
assert len(anchor) == 1, f'gold anchors: {len(anchor)} — refusing to guess where the alias goes'
indent = re.match(r'^\s*', lines[anchor[0]]).group(0)
lines[anchor[0] + 1:anchor[0] + 1] = [f"{indent}'restnest-gold': '#ac9576',"]
open(p, 'w', encoding='utf-8').write('\n'.join(lines))
print(f'  patched tailwind.config.js (+restnest-gold alias after line {anchor[0]+1})')
PY
[ $? -eq 0 ] || bad "tailwind.config.js alias patch failed"

# 9g. rewrite the copied route's import to the module this port generated (#146).
#     Without this the route still asks for @/lib/restnest-api, which production does not
#     have, and their build fails on an import the staging tree never noticed.
python3 - "$TARGET" <<'PY'
# utf-8
import sys, os
t = sys.argv[1]
targets = [
    'restnest-nextjs/src/app/api/owner-enquiries/route.ts',
    'restnest-nextjs/src/app/owners/owners-form.tsx',
    'restnest-nextjs/src/app/owners/page.tsx',
    'restnest-nextjs/src/lib/owner-enquiry-options.ts',
]
total = 0
for rel in targets:
    p = os.path.join(t, rel)
    if not os.path.isfile(p):
        continue
    txt = open(p, encoding='utf-8').read()
    n = txt.count("@/lib/restnest-api'")
    if not n:
        continue
    open(p, 'w', encoding='utf-8').write(txt.replace("@/lib/restnest-api'", "@/lib/restnest-crm-api'"))
    print(f'  rewrote {rel}: {n} import(s) -> @/lib/restnest-crm-api')
    total += n
if total != 1:
    print(f'  [FAIL] expected exactly 1 import to rewrite, saw {total}')
    sys.exit(1)
PY
[ $? -eq 0 ] || bad "route import rewrite failed — the Next build would not resolve the API client"

echo

# --- 10. build in a copy: the production tree is never built here --------------
# Why a copy: /root/restnest-prod/dist is the served artefact's neighbour, and
# `tsc -b && vite build` in place would leave a half-written bundle behind if the
# CRM's imports turned out not to resolve. A copy fails privately.
note "10. build in a throwaway copy (this takes a minute; the live tree is untouched)"
BUILD_DIR="$SCRATCH/crm-port-build-$STAMP"
SPA_LOG="$LOG_DIR/spa-build.log"
NX_LOG="$LOG_DIR/next-typecheck.log"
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
  [ -d "$TARGET/restnest-nextjs/node_modules" ] && ln -sfn "$TARGET/restnest-nextjs/node_modules" "$BUILD_DIR/restnest-nextjs/node_modules"
  ok "copy ready: $BUILD_DIR (node_modules symlinked, env files excluded)"
  ( cd "$BUILD_DIR" && npm run build ) > "$SPA_LOG" 2>&1
  SPA_RC=$?
  if [ "$SPA_RC" = "0" ]; then
    ok "SPA build in the copy: rc=0  ($(grep -c '' "$SPA_LOG") log lines, $(ls "$BUILD_DIR"/dist/assets/CrmPanel-*.js 2>/dev/null | wc -l | tr -d ' ') CRM chunk(s))"
  else
    bad "SPA build in the copy: rc=$SPA_RC — see $SPA_LOG (last lines below)"
    tail -12 "$SPA_LOG" | sed 's/^/      /'
  fi
  if [ -x "$TARGET/restnest-nextjs/node_modules/.bin/next" ]; then
    ( cd "$BUILD_DIR/restnest-nextjs" && ../node_modules/.bin/tsc --noEmit -p tsconfig.json ) > "$NX_LOG" 2>&1
    NX_RC=$?
    if [ "$NX_RC" = "0" ]; then
      ok "Next typecheck in the copy: rc=0 (best-effort: a full `next build` is P3's job)"
    else
      warn "Next typecheck rc=$NX_RC — reported, not fatal: their own tree may already differ. Read $NX_LOG before P3."
      tail -8 "$NX_LOG" | sed 's/^/      /'
    fi
  else
    warn "no Next toolchain in the copy — skipped; P3 builds it for real"
  fi
else
  bad "could not copy the target into $BUILD_DIR — build stage skipped, so the port is UNVERIFIED"
fi
echo

# --- 11. controls -------------------------------------------------------------
note "11. controls on the built output"
if [ -d "$BUILD_DIR/dist/assets" ]; then
  STAGE_HITS="$(cat "$BUILD_DIR"/dist/assets/*.js 2>/dev/null | grep -c "restnest-staging" || true)"
  if [ "$STAGE_HITS" = "0" ]; then
    ok "negative control: 0 occurrences of restnest-staging in the built bundle (#146's leak path is closed)"
  else
    bad "negative control FAILED: $STAGE_HITS occurrence(s) of restnest-staging in the built bundle"
  fi
  CRM_HITS="$(grep -l "owner-crm" "$BUILD_DIR"/dist/assets/*.js 2>/dev/null | wc -l | tr -d ' ')"
  if [ "$CRM_HITS" -gt 0 ]; then
    ok "positive control: 'owner-crm' present in $CRM_HITS chunk(s)"
  else
    bad "positive control FAILED: no built chunk mentions owner-crm — the port did not reach the bundle"
  fi
  GOLD_HITS="$(grep -o "[A-Za-z]-restnest-gold" "$BUILD_DIR"/dist/assets/CrmPanel-*.js 2>/dev/null | wc -l | tr -d ' ')"
  if [ "${GOLD_HITS:-0}" = "0" ]; then
    ok "colour token: the CRM chunk emits no *-restnest-gold utility (#147 holds in the target's Tailwind too)"
  else
    bad "colour token: $GOLD_HITS *-restnest-gold occurrence(s) in the CRM chunk — the target names its brand token differently"
  fi
  # #147's other half: the alias has to reach the stylesheet, not just the config file. This is the
  # same property the production gate's G4 measures, from the same script, so a config edit that the
  # build did not pick up cannot pass here and fail there.
  BUILT_CSS="$(ls "$BUILD_DIR"/dist/assets/index-*.css 2>/dev/null | head -1)"
  if [ -n "$BUILT_CSS" ]; then
    if grep -Eq 'bg-restnest-gold\{[^}]*172 149 118' "$BUILT_CSS"; then
      ok "alias compiled: $BUILT_CSS styles .bg-restnest-gold as #ac9576"
    else
      bad "alias did not compile: no .bg-restnest-gold rule in $BUILT_CSS — the config patch is in the file but not in the build"
    fi
    DEAD_OUT="$(cd "$SOURCE" && bash scripts/tw-dead-classes.sh "$BUILD_DIR/dist/assets" "$BUILT_CSS")"
    DEAD_RC=$?
    if [ "$DEAD_RC" = "2" ]; then
      warn "deadness control skipped: no chunks or no stylesheet under $BUILD_DIR/dist/assets to compare"
    elif [ -z "$DEAD_OUT" ]; then
      ok "deadness: 0 colour classes used by a chunk and unstyled by the built CSS (their 18 are live now)"
    else
      bad "deadness: $(printf '%s' "$DEAD_OUT" | grep -c .) class(es) still unstyled after the alias: $(printf '%s' "$DEAD_OUT" | tr '\n' ' ')"
    fi
  else
    warn "alias/deadness controls skipped: the copy produced no index-*.css to read"
  fi
else
  warn "controls skipped: no built assets to read"
fi
echo

# --- 12. what changed, and how to undo it -------------------------------------
note "12. result"
printf '  target now reports %s changed/untracked path(s) (was %s before the port)\n' \
  "$(git -C "$TARGET" status --porcelain | wc -l | tr -d ' ')" "$BASELINE_DIRTY"
git -C "$TARGET" status --porcelain -- src/components/crm src/lib/crm src/hooks/useCrmClients.ts src/hooks/useCrmClient.ts src/hooks/useCrmAgents.ts src/App.tsx src/components/admin/Sidebar.tsx src/lib/restnest-admin.ts tsconfig.app.json tailwind.config.js restnest-nextjs/src/app/owners restnest-nextjs/src/app/api/owner-enquiries restnest-nextjs/src/lib 2>/dev/null | sed 's/^/    /'
echo
printf 'port finished at %s\n  backups: %s\n  logs:    %s\n  build:   %s\n' "$(date -u +%FT%TZ)" "$BACKUP_DIR" "$LOG_DIR" "$BUILD_DIR"
printf "\nROLLBACK (byte-exact; restores the %d patched files and deletes the %d new ones,\nso the owner's uncommitted work is never touched by git):\n" "${#PATCH_FILES[@]}" "${#NEW_FILES[@]}"
printf '  PROD_PORT_RESTORE=%s bash scripts/crm-prod-port.sh\n' "$BACKUP_DIR"
printf '\nNOT DONE BY THIS SCRIPT (deliberately): no deploy, no dist publication, no Next\nrestart, no D1 migration, no DNS. Those are P1/P3 and each needs its own gate.\n'
[ "$FAILURES" -eq 0 ] || printf '\n%s check(s) failed after writes — run the rollback above before retrying.\n' "$FAILURES"
exit "$((FAILURES > 0 ? 1 : 0))"
