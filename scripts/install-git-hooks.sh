#!/usr/bin/env bash
# install-git-hooks.sh — point this clone at the repository's own hooks, so the RN-S4 guard runs before
# a commit rather than after a push.
#
# WHY A HOOK AND NOT JUST CI. The leaked D1 snapshot sat on the public default branch for three days.
# CI catches it only once it is already on GitHub, where unreachable-but-referenced objects stay
# downloadable by SHA until the platform garbage-collects — the reason task #54 exists at all. The
# pre-commit hook is the only place in this loop where the file can be stopped before it reaches a
# remote. `core.hooksPath` keeps the hook text in the repo so it is reviewable and updated with the
# code, instead of being copied silently into each clone's .git directory.
#
# Usage:  ./scripts/install-git-hooks.sh          install (idempotent)
#         ./scripts/install-git-hooks.sh --check  report only, change nothing
#
# It refuses to overwrite a different hooksPath rather than assuming the operator's setup is spare.
set -euo pipefail

MODE="install"
[[ "${1:-}" == "--check" ]] && MODE="check"

root=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "install-git-hooks: run this inside a git repository"; exit 1; }
cd "$root"

hook="hooks/pre-commit"
guard="scripts/secret-state-guard.sh"

for f in "$hook" "$guard"; do
  [[ -f "$f" ]] || { echo "install-git-hooks: $f is missing from the working tree — pull main first"; exit 1; }
done

current=$(git config --local --get core.hooksPath || true)
if [[ "$MODE" == check ]]; then
  if [[ "$current" == "hooks" ]] && [[ -x "$hook" ]]; then
    echo "install-git-hooks[--check]: installed — core.hooksPath=hooks, $hook executable"
    exit 0
  fi
  echo "install-git-hooks[--check]: NOT installed (core.hooksPath='${current:-unset}', $hook $([[ -x "$hook" ]] && echo executable || echo not-executable))"
  exit 1
fi

if [[ -n "$current" && "$current" != "hooks" ]]; then
  echo "install-git-hooks: this clone already uses core.hooksPath='$current'."
  echo "                 Not overwriting it. Either add a call to $guard --staged to that hook, or"
  echo "                 run: git config --local --unset core.hooksPath && $0"
  exit 1
fi

chmod +x "$hook" "$guard"
git config --local core.hooksPath hooks

# Self-confirming check last, because an installer that only prints "done" is not evidence.
ok=1
[[ "$(git config --local --get core.hooksPath)" == "hooks" ]] || { echo "  [FAIL] core.hooksPath did not take"; ok=0; }
[[ -x "$hook" ]] || { echo "  [FAIL] $hook is not executable"; ok=0; }
[[ -x "$guard" ]] || { echo "  [FAIL] $guard is not executable"; ok=0; }
# The hook must be executable *in the index* too, or the next clone gets a hook git will never run.
if [[ -n "$(git ls-files -- "$hook")" ]] && [[ "$(git ls-files -s "$hook" | awk '{print $1}')" != "100755" ]]; then
  echo "  [warn] $hook is tracked as $(git ls-files -s "$hook" | awk '{print $1}') — a hook that is not executable in the index does not run in the next clone."
  echo "         fix: git update-index --chmod=+x $hook && git commit -m 'make the pre-commit hook executable in the index'"
fi
# Prove the wiring, not just the config: run the hook exactly as git would, with nothing staged.
out=$("$hook"; echo "rc=$?")
printf '%s\n' "$out" | grep -q 'rc=0' || { echo "  [FAIL] the hook did not pass on a clean index:"; printf '%s\n' "$out" | sed 's/^/         /'; ok=0; }

if (( ok == 0 )); then echo "install-git-hooks: FAILED"; exit 1; fi
echo "install-git-hooks: installed in $root"
echo "  core.hooksPath=hooks · $hook ran clean against the current index"
echo "  next: ./scripts/secret-state-guard.sh --self-test"
