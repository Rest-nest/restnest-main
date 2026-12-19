#!/usr/bin/env bash
# tw-dead-classes.sh — print the Tailwind colour classes a built bundle USES and its stylesheet does
# not STYLE, one per line.
#
#   scripts/tw-dead-classes.sh <assets-dir|chunk-file> <css-file> [chunk-to-exclude]
#
# exit 0  every class used resolves, or these tokens did not (output is the dead list)
# exit 2  there is nothing to compare — no directory, no stylesheet, or no chunk to read
#
# WHY THIS EXISTS SEPARATELY. Tailwind resolves a utility name through its config, so a class the
# config never defines compiles to nothing and the element silently falls back to inherited styles.
# That is KNOWN_ISSUES #147: the CRM surface was written with `*-restnest-gold` for a token no config
# defined and its "Open" button rendered white-on-white. Production's own admin carries 18 occurrences
# of the same dead token across eight files, which the owner chose to fix on 2026-12-19 by aliasing
# `'restnest-gold': '#ac9576'` in their Tailwind config rather than editing their components.
#
# The alias is why a plain grep cannot answer the question. Counting occurrences of the string says
# the problem is present both before the fix and after it, and says it is clean when the bundle is
# missing entirely — three wrong answers from one pattern. The only honest form of the check is the
# pair this script takes: what the chunks reference, and what the stylesheet defines.
#
# Both of the scripts that need it call it rather than reimplementing it — `qa-crm-prod-check.sh` line
# G4 (the production gate) and `crm-prod-port.sh` control 11 (the port's build check). Two
# implementations of one property is how a gate ends up certifying something the build no longer does.

set -uo pipefail

DIR="${1:-}"
CSS="${2:-}"
EXCL="${3:-}"

if [ -z "$DIR" ] || [ -z "$CSS" ]; then
  echo "usage: tw-dead-classes.sh <assets-dir|chunk-file> <css-file> [chunk-to-exclude]" >&2
  exit 2
fi
[ -e "$DIR" ] || exit 2
[ -f "$CSS" ] || exit 2

if [ -f "$DIR" ]; then
  # One chunk, not a directory: this is how the gate attributes a failure to the CRM bundle alone.
  [ "$DIR" = "$EXCL" ] && exit 0
  files=("$DIR")
else
  files=()
  for f in "$DIR"/*.js; do
    [ -f "$f" ] || continue
    [ "$f" = "$EXCL" ] && continue
    files[${#files[@]}]="$f"
  done
fi
[ "${#files[@]}" -gt 0 ] || exit 2

# In a chunk the class is the authored string (`bg-restnest-gold/10`); the `\/` form belongs to the
# CSS selector, so the escaping happens on the lookup side, never on the operand.
used="$(grep -rhoE '[a-z]+-restnest-gold(/[0-9]+)?' "${files[@]}" 2>/dev/null | sed 's/\\//g' | sort -u)"
[ -n "$used" ] || exit 0
while IFS= read -r tok; do
  [ -n "$tok" ] || continue
  escaped="${tok//\//\\/}"
  grep -qF ".$escaped{" "$CSS" 2>/dev/null || printf '%s\n' "$tok"
done <<EOFTOK
$used
EOFTOK
exit 0
