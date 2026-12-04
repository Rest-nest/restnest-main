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
# templates render with no placeholder left behind, and that the sandbox directives
# actually differ between the two shapes. `id` is deliberately NOT stubbed, so the
# "create the missing user" branch runs against the real account state.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
INSTALLER="$REPO_DIR/scripts/content-runner/install-runner.sh"

if [[ $EUID -ne 0 ]]; then
  echo "run as root (the installer itself refuses to run unprivileged): sudo bash $0" >&2
  exit 1
fi
[[ -f "$INSTALLER" ]] || { echo "missing $INSTALLER" >&2; exit 1; }

FAILED=0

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
for cmd in useradd chown systemctl; do
  cat >"$BIN_DIR/$cmd" <<EOF
#!/usr/bin/env bash
echo "[stub] $cmd \$*"
EOF
  chmod 755 "$BIN_DIR/$cmd"
done
# The installer only uses curl to wait for the proxy; answering "up" keeps the retry loop
# from costing 20 seconds and still proves the wait is wired before the self test.
cat >"$BIN_DIR/curl" <<'EOF'
#!/usr/bin/env bash
echo "[stub] curl $*"
exit 0
EOF
chmod 755 "$BIN_DIR/curl"
# The real self test is a Hermes/Worker round trip; here it only has to show that the
# installer hands systemd the same sandbox the unit declares.
cat >"$BIN_DIR/systemd-run" <<'EOF'
#!/usr/bin/env bash
printf '[stub] systemd-run'
for arg in "$@"; do printf ' %s' "$arg"; done
printf '\n'
EOF
chmod 755 "$BIN_DIR/systemd-run"

# Prompt order in install-runner.sh, for anyone adding a question:
#   user, mode, create?, api origin, [http: url, model, key, proxy user, provider, y/n]
run_case() { # <name> <answers...>
  local -r name="$1"; shift
  local -r case_dir="$STUB_DIR/$name"
  mkdir -p "$case_dir"
  # Failures are left for the assertions to judge, so a crash prints its log instead of
  # ending the harness with no evidence.
  printf '%s\n' "$@" | env \
    PATH="$BIN_DIR:$PATH" \
    ENV_FILE="$case_dir/content-runner.env" \
    INSTALL_DIR="$case_dir/lib" \
    WORK_DIR="$case_dir/lib-work" \
    UNIT_FILE="$case_dir/$name.service" \
    PROXY_UNIT_FILE="$case_dir/proxy.service" \
    REPO="$REPO_DIR" \
    bash "$INSTALLER" --no-worker-secret >"$case_dir/out" 2>&1 || true
}

echo "==> case 1: defaults (dedicated user + Hermes proxy over loopback)"
run_case hardened "" "" y "" "" "" "" "" "" y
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
assert_contains 'runs as the new user' 'User=restnest-runner' "$UNIT_H"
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

echo "==> case 2: token and key survive a re-run (reinstall must not rotate)"
PREV_TOKEN="$(sed -n 's/^RUNNER_TOKEN=//p' "$ENV_H")"
PREV_KEY="$(sed -n 's/^RUNNER_HERMES_KEY=//p' "$ENV_H")"
# useradd is stubbed, so the account still does not exist here and the create prompt
# has to be answered again -- on a real box the second run never sees it. The bearer
# prompt is absent by design: the stored value is reused, so one answer shorter.
printf '\n\ny\n\n\n\n\n\n\n' | env \
  PATH="$BIN_DIR:$PATH" \
  ENV_FILE="$ENV_H" \
  INSTALL_DIR="$STUB_DIR/hardened/lib" \
  WORK_DIR="$STUB_DIR/hardened/lib-work" \
  UNIT_FILE="$UNIT_H" \
  PROXY_UNIT_FILE="$PROXY_H" \
  REPO="$REPO_DIR" \
  bash "$INSTALLER" --no-worker-secret >"$STUB_DIR/hardened/out2" 2>&1 \
  || { sed -n '1,80p' "$STUB_DIR/hardened/out2"; exit 1; }
assert 'token unchanged' "$PREV_TOKEN" "$(sed -n 's/^RUNNER_TOKEN=//p' "$ENV_H")"
assert 'bearer unchanged' "$PREV_KEY" "$(sed -n 's/^RUNNER_HERMES_KEY=//p' "$ENV_H")"
assert_contains 'says it kept the key' 'keeping the stored Hermes key' "$STUB_DIR/hardened/out2"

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
