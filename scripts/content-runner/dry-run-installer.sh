#!/usr/bin/env bash
# Dry-run install-runner.sh without touching the real host.
#
#   sudo bash scripts/content-runner/dry-run-installer.sh
#
# Both supported shapes are driven through the real script with every answer fed on
# stdin: the hardened default (dedicated user + the Hermes proxy over loopback) and the
# legacy one (hermes + cli). Everything it writes goes under a temp directory --
# ENV_FILE, INSTALL_DIR, WORK_DIR, UNIT_FILE and PROXY_UNIT_FILE are all redirected --
# and useradd/chown/systemctl/systemd-run are stubbed, so no account, no /etc file and
# no unit is created, enabled or reloaded.
#
# What it proves is the part a code review cannot: that the prompts line up with the
# variables, that the EnvironmentFile holds exactly the intended keys, that both unit
# templates render with no placeholder left behind, that the sandbox directives actually
# differ between the two shapes, and that a re-install gets a self-test unit it can start.
# `id` is deliberately NOT stubbed, but the cases ask for a synthetic service user, so the
# "create the missing user" branch runs the same way on any host.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
INSTALLER="$REPO_DIR/scripts/content-runner/install-runner.sh"

if [[ $EUID -ne 0 ]]; then
  echo "run as root (the installer itself refuses to run unprivileged): sudo bash $0" >&2
  exit 1
fi
[[ -f "$INSTALLER" ]] || { echo "missing $INSTALLER" >&2; exit 1; }

FAILED=0

# KEEP=1 leaves the stub tree in place after the run, so a failing case can be read
# instead of guessed at. The path prints at the end.
if [[ -n "${KEEP:-}" ]]; then
  trap 'printf "\nstub tree kept at %s\n" "$STUB_DIR" >&2' EXIT
fi

assert() { # <label> <expected> <actual>
  if [[ "$2" == "$3" ]]; then
    printf '  [%s] %-46s %s\n' 'ok  ' "$1" "$3"
  else
    printf '  [%s] %-46s %s (want %s)\n' 'FAIL' "$1" "$3" "$2"
    FAILED=$((FAILED + 1))
  fi
}

assert_contains() { # <label> <needle> <haystack file>
  if grep -qF -- "$2" "$3" 2>/dev/null; then
    printf '  [%s] %-46s %s\n' 'ok  ' "$1" "$2"
  else
    printf '  [%s] %-46s %s (absent)\n' 'FAIL' "$1" "$2"
    FAILED=$((FAILED + 1))
  fi
}

assert_absent() { # <label> <needle> <haystack file>
  if grep -qF -- "$2" "$3" 2>/dev/null; then
    printf '  [%s] %-46s %s (present)\n' 'FAIL' "$1" "$2"
    FAILED=$((FAILED + 1))
  else
    printf '  [%s] %-46s %s\n' 'ok  ' "$1" "$2"
  fi
}

# --- stubs: enough systemd for the script to finish, no more ----------------
STUB_DIR="$(mktemp -d)"
trap 'rm -rf "$STUB_DIR"' EXIT
BIN_DIR="$STUB_DIR/bin"
mkdir -p "$BIN_DIR"
for cmd in useradd chown; do
  cat >"$BIN_DIR/$cmd" <<EOF
#!/usr/bin/env bash
echo "[stub] $cmd \$*"
EOF
  chmod 755 "$BIN_DIR/$cmd"
done
# systemctl is only ever asked to enable/restart/reload here, so logging is enough -- with
# one exception. The purge step branches on `systemctl is-active` to avoid killing a test
# that is still running, and a stubbed systemd has nothing running. Answering that query
# like systemd does (exit 3 = inactive) is what lets the purge be tested at all; the plain
# echo stub used to return 0, which read as "active" and skipped every stale fragment.
cat >"$BIN_DIR/systemctl" <<'EOF'
#!/usr/bin/env bash
echo "[stub] systemctl $*"
if [[ "${1:-}" == "is-active" ]]; then exit 3; fi
EOF
chmod 755 "$BIN_DIR/systemctl"
# The installer only uses curl to wait for the proxy; answering "up" keeps the retry loop
# from costing 20 seconds and still proves the wait is wired before the self test.
cat >"$BIN_DIR/curl" <<'EOF'
#!/usr/bin/env bash
echo "[stub] curl $*"
exit 0
EOF
chmod 755 "$BIN_DIR/curl"
# The real self test is a Hermes/Worker round trip; here it only has to show that the
# installer hands systemd the same sandbox the unit declares -- and that a second run gets
# a transient unit it can actually start. systemd refuses to create a transient unit whose
# name is already loaded or has a fragment file, so the stub enforces that one rule; on the
# box it is what made a re-install exit before starting the runner.
mkdir -p "$STUB_DIR/run-systemd"
cat >"$BIN_DIR/systemd-run" <<'EOF'
#!/usr/bin/env bash
unit=''
for arg in "$@"; do
  case "$arg" in --unit=*) unit="${arg#--unit=}" ;; esac
done
printf '[stub] systemd-run'
for arg in "$@"; do printf ' %s' "$arg"; done
printf '\n'
if [[ -n "$unit" && -e "${RUN_SYSTEMD_DIR:?}/$unit.service" ]]; then
  printf 'Failed to start transient service unit: Unit %s.service was already loaded or has a fragment file.\n' "$unit" >&2
  exit 1
fi
# Left behind on purpose: that is the leak a real unit in "inactive" state keeps.
if [[ -n "$unit" ]]; then
  printf '[Service]\nExecStart=stub\n' >"${RUN_SYSTEMD_DIR}/$unit.service"
fi
EOF
chmod 755 "$BIN_DIR/systemd-run"

# Prompt order in install-runner.sh, for anyone adding a question:
#   user, mode, [create? -- only when the account is missing], api origin,
#   [production confirm -- only when the origin matches the production gate],
#   [http: url, model, key, proxy user, provider, y/n]  /  [cli: hermes bin],
#   [publication: supabase url, supabase key -- only under INCLUDE_PUBLICATION_ENV=1]
# `id` is not stubbed, so on a box where restnest-runner already exists the create? prompt
# never appears and every later answer shifts up by one -- which is how the api-origin
# assertion started failing here after the real install created the account. run_case takes
# the user and mode as arguments and injects the create? answer only when the host actually
# asks for it, so both shapes of box get the same case.
drive_installer() { # <case name> <output file> <user> <mode> <answers...>
  local -r name="$1"; shift
  local -r out="$1"; shift
  local -r wanted_user="$1"; shift
  local -r wanted_mode="$1"; shift
  local -r case_dir="$STUB_DIR/$name"
  local -a answers=("$wanted_user" "$wanted_mode")
  if ! id "$wanted_user" >/dev/null 2>&1; then
    answers+=("y")
  fi
  answers+=("$@")
  # Failures are left for the assertions to judge, so a crash prints its log instead of
  # ending the harness with no evidence.
  printf '%s\n' "${answers[@]}" | env \
    PATH="$BIN_DIR:$PATH" \
    ENV_FILE="$case_dir/content-runner.env" \
    INSTALL_DIR="$case_dir/lib" \
    WORK_DIR="$case_dir/lib-work" \
    UNIT_FILE="$case_dir/$name.service" \
    PROXY_UNIT_FILE="$case_dir/proxy.service" \
    RUN_SYSTEMD_DIR="$STUB_DIR/run-systemd" \
    INCLUDE_PUBLICATION_ENV="${INCLUDE_PUBLICATION_ENV:-0}" \
    REPO="$REPO_DIR" \
    bash "$INSTALLER" --no-worker-secret >"$out" 2>&1 || true
}

run_case() { # <name> <user> <mode> <answers...>
  local -r case_dir="$STUB_DIR/$1"
  mkdir -p "$case_dir"
  drive_installer "$1" "$case_dir/out" "${@:2}"
}

# Both cases run under a synthetic user, so the prompts they answer are the same prompts on
# every box: the create? question only exists for a missing account, and restnest-runner does
# exist on staging now that the install has run. `dryrun-runner` cannot exist (useradd is
# stubbed), so the create branch is exercised for real -- including its answer position --
# while nothing on the host changes. The hardening checks key off the literal name `hermes`,
# so only case 3 asks for it.
echo "==> case 1: defaults (dedicated user + Hermes proxy over loopback)"
# Seed the fragment the old fixed-name self test leaks, so case 1 runs in the state the
# staging VPS was actually left in: a loaded restnest-content-runner-selftest.service.
LEGACY_FRAGMENT="$STUB_DIR/run-systemd/restnest-content-runner-selftest.service"
printf '[Service]\nExecStart=stub\n' >"$LEGACY_FRAGMENT"
# Seven answers after the mode: origin, url, model, bearer, proxy user, provider, and the
# proxy y/n -- which has to be answered, not left to EOF, because a bare `read` failing
# under `set -e` ends the installer there.
run_case hardened dryrun-runner http "" "" "" "" "" "" y
ENV_H="$STUB_DIR/hardened/content-runner.env"
UNIT_H="$STUB_DIR/hardened/hardened.service"
PROXY_H="$STUB_DIR/hardened/proxy.service"
[[ -f "$ENV_H" ]] || { echo "installer produced no env file"; sed -n '1,80p' "$STUB_DIR/hardened/out"; exit 1; }

assert 'EnvironmentFile mode is 600' '600' "$(stat -c '%a' "$ENV_H")"
assert 'mode recorded'               'RUNNER_MODE=http' "$(grep '^RUNNER_MODE=' "$ENV_H")"
assert 'token length'                '64' "$(sed -n 's/^RUNNER_TOKEN=//p' "$ENV_H" | tr -d '\n' | wc -c | tr -d ' ')"
assert 'bearer generated on Enter'   '32' "$(sed -n 's/^RUNNER_HERMES_KEY=//p' "$ENV_H" | tr -d '\n' | wc -c | tr -d ' ')"
assert_contains 'proxy URL'          'RUNNER_HERMES_URL=http://127.0.0.1:8645/v1/chat/completions' "$ENV_H"
assert_contains 'model id'           'RUNNER_HERMES_MODEL=upstage/solar-mini-4-5:free' "$ENV_H"
assert_contains 'staging origin'     'RUNNER_API_ORIGIN=https://staging.restnest.ca' "$ENV_H"
assert_absent   'no CLI binary set'  'RUNNER_HERMES_BIN=' "$ENV_H"
assert_contains 'home hidden'        'ProtectHome=true' "$UNIT_H"
assert_contains 'docker socket gone' 'InaccessiblePaths=/var/run/docker.sock' "$UNIT_H"
assert_contains 'runs as the service user' 'User=dryrun-runner' "$UNIT_H"
assert_contains 'created the missing account' 'created dryrun-runner (system, nologin' "$STUB_DIR/hardened/out"
assert_contains 'runner waits for the proxy' 'Wants=network-online.target restnest-hermes-proxy.service' "$UNIT_H"
assert_contains 'proxy runs as hermes' 'User=hermes' "$PROXY_H"
assert_contains 'proxy binds loopback' '--host 127.0.0.1 --port 8645' "$PROXY_H"
assert_contains 'proxy upstream'     'proxy start --provider nous' "$PROXY_H"
assert_contains 'proxy cannot escalate' 'NoNewPrivileges=true' "$PROXY_H"
assert 'no runner placeholders left'   '0' "$(grep -c '@[A-Z_]*@' "$UNIT_H" || true)"
assert 'no proxy placeholders left'    '0' "$(grep -c '@[A-Z_]*@' "$PROXY_H" || true)"
assert_contains 'waits for the proxy'  'proxy answering' "$STUB_DIR/hardened/out"
assert_contains 'self test keeps ProtectHome' 'ProtectHome=true' "$STUB_DIR/hardened/out"
assert_contains 'self test keeps the socket rule' 'InaccessiblePaths=/var/run/docker.sock' "$STUB_DIR/hardened/out"
# The self test has to be the thing that runs, not something the installer skipped past:
# it says so, and it clears the leaked unit that would otherwise abort the run.
assert_contains 'stale unit cleared'   'stale self test unit(s) left by an earlier run' "$STUB_DIR/hardened/out"
assert 'legacy fixed-name unit gone'   'absent' "$([[ -e "$LEGACY_FRAGMENT" ]] && echo present || echo absent)"
SELFTEST_UNIT_H="$(sed -n 's/.*--unit=\([^ ]*\).*/\1/p' "$STUB_DIR/hardened/out" | head -1)"
assert 'self test unit name is unique' 'yes' \
  "$([[ "$SELFTEST_UNIT_H" =~ ^restnest-content-runner-selftest-[0-9]+-[0-9]+$ ]] && echo yes || echo no)"
assert 'own fragment cleaned on exit'  '0' "$(ls -1 "$STUB_DIR/run-systemd" | wc -l | tr -d ' ')"

echo "==> case 2: token and key survive a re-run (reinstall must not rotate)"
PREV_TOKEN="$(sed -n 's/^RUNNER_TOKEN=//p' "$ENV_H")"
PREV_KEY="$(sed -n 's/^RUNNER_HERMES_KEY=//p' "$ENV_H")"
# Re-seed both leak shapes: the legacy fixed name and one left by an interrupted run of
# the current installer. A re-install on a box that already ran once is the case that
# failed in the field, so the second run has to clear them and still reach "done".
printf '[Service]\nExecStart=stub\n' >"$LEGACY_FRAGMENT"
printf '[Service]\nExecStart=stub\n' >"$STUB_DIR/run-systemd/restnest-content-runner-selftest-999999-1700000000.service"
# One answer shorter than case 1 by design: the stored bearer is reused, so that prompt
# never fires on a re-install.
# Six answers after the mode -- one fewer than case 1, because the stored bearer means that
# prompt never fires. Nothing may be left to EOF here: `read` failing under `set -e` ends
# the installer, which is a real behaviour of the script and not a harness quirk.
drive_installer hardened "$STUB_DIR/hardened/out2" dryrun-runner http "" "" "" "" "" y
assert 'token unchanged' "$PREV_TOKEN" "$(sed -n 's/^RUNNER_TOKEN=//p' "$ENV_H")"
assert 'bearer unchanged' "$PREV_KEY" "$(sed -n 's/^RUNNER_HERMES_KEY=//p' "$ENV_H")"
assert_contains 'says it kept the key' 'keeping the stored Hermes key' "$STUB_DIR/hardened/out2"
assert_contains 're-run starts the unit' 'done. Follow it with' "$STUB_DIR/hardened/out2"
assert 'both stale units cleared'      '0' "$(ls -1 "$STUB_DIR/run-systemd" | wc -l | tr -d ' ')"
SELFTEST_UNIT_H2="$(sed -n 's/.*--unit=\([^ ]*\).*/\1/p' "$STUB_DIR/hardened/out2" | head -1)"
assert 're-run picks a different unit' 'yes' \
  "$([[ -n "$SELFTEST_UNIT_H2" && "$SELFTEST_UNIT_H2" != "$SELFTEST_UNIT_H" ]] && echo yes || echo no)"

echo "==> case 3: legacy shape (hermes + cli)"
run_case legacy hermes cli "" ""
ENV_L="$STUB_DIR/legacy/content-runner.env"
UNIT_L="$STUB_DIR/legacy/legacy.service"
[[ -f "$ENV_L" ]] || { echo "installer produced no env file"; sed -n '1,80p' "$STUB_DIR/legacy/out"; exit 1; }
assert 'home stays visible for the CLI'  'ProtectHome=false' "$(grep '^ProtectHome=' "$UNIT_L")"
assert 'socket rule not half-applied'   'InaccessiblePaths=' "$(grep '^InaccessiblePaths=' "$UNIT_L")"
assert_contains 'CLI binary recorded'   'RUNNER_HERMES_BIN=' "$ENV_L"
assert_absent   'no proxy url in cli mode' 'RUNNER_HERMES_URL=' "$ENV_L"
assert 'cli wants no proxy unit'       'Wants=network-online.target ' "$(grep '^Wants=' "$UNIT_L")"
assert_absent   'no proxy unit written'    'restnest-hermes-proxy.service' "$STUB_DIR/legacy/proxy.service"
assert_contains 'warns about sudo+docker'  'root-equivalent reach' "$STUB_DIR/legacy/out"
assert 'no runner placeholders left'     '0' "$(grep -c '@[A-Z_]*@' "$UNIT_L" || true)"

echo "==> case 5: production install with the publication bridge"
# The phase-7 production shape: a production origin, the typed PRODUCTION confirm, and
# the gated Supabase prompts. The prod preview host is the origin the rehearsal uses
# before content.restnest.ca exists in DNS, so the gate must cover it too.
INCLUDE_PUBLICATION_ENV=1 \
  run_case prod dryrun-runner http \
    "https://restnest-prod-api.restnest.workers.dev" PRODUCTION "" "" "" "" "" y \
    "https://supabase.restnest.ca" "test-key-value"
ENV_P="$STUB_DIR/prod/content-runner.env"
UNIT_P="$STUB_DIR/prod/prod.service"
[[ -f "$ENV_P" ]] || { echo "installer produced no env file"; sed -n '1,80p' "$STUB_DIR/prod/out"; exit 1; }
assert_contains 'prod origin recorded'      'RUNNER_API_ORIGIN=https://restnest-prod-api.restnest.workers.dev' "$ENV_P"
assert_contains 'production opt-in written' 'RUNNER_ALLOW_PRODUCTION_ORIGIN=1' "$ENV_P"
assert_contains 'supabase url recorded'     'SUPABASE_URL=https://supabase.restnest.ca' "$ENV_P"
assert_contains 'supabase key recorded'     'SUPABASE_SERVICE_ROLE_KEY=test-key-value' "$ENV_P"
assert 'unit journal id rendered'          'SyslogIdentifier=restnest-content-runner' "$(grep '^SyslogIdentifier=' "$UNIT_P")"
assert 'no runner placeholders left'       '0' "$(grep -c '@[A-Z_]*@' "$UNIT_P" || true)"

echo "==> case 6: a re-run without the gate keeps the publication credentials"
# A routine redeploy (no INCLUDE_PUBLICATION_ENV) must not silently drop the Supabase
# credential the first run recorded. The stored bearer and the stored service key skip
# their prompts, so this run answers fewer questions than case 5.
drive_installer prod "$STUB_DIR/prod/out6" dryrun-runner http \
  "https://restnest-prod-api.restnest.workers.dev" PRODUCTION "" "" "" "" y
assert_contains 'service key survives a plain re-run' 'SUPABASE_SERVICE_ROLE_KEY=test-key-value' "$ENV_P"
assert_contains 'url survives a plain re-run'         'SUPABASE_URL=https://supabase.restnest.ca' "$ENV_P"
assert_contains 'says it kept the publication config' 'keeping the stored publication configuration' "$STUB_DIR/prod/out6"

echo "==> case 4: a bad mode is refused, not installed"
if printf 'someuser\nssh\n' | env \
    PATH="$BIN_DIR:$PATH" \
    ENV_FILE="$STUB_DIR/refuse.env" \
    INSTALL_DIR="$STUB_DIR/refuse-lib" \
    WORK_DIR="$STUB_DIR/refuse-work" \
    UNIT_FILE="$STUB_DIR/refuse.service" \
    REPO="$REPO_DIR" \
    bash "$INSTALLER" --no-worker-secret >"$STUB_DIR/refuse.out" 2>&1; then
  assert 'exits non-zero' 'yes' 'no'
else
  assert 'exits non-zero' 'yes' 'yes'
fi
assert_absent 'nothing written for a refused mode' 'RUNNER_TOKEN=' "$STUB_DIR/refuse.env"

printf '\n'
if [[ $FAILED -gt 0 ]]; then
  echo "$FAILED dry-run check(s) failed" >&2
  exit 1
fi
echo 'installer dry-run checks passed'
