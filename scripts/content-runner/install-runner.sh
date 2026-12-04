#!/usr/bin/env bash
# Install the RestNest content runner on the staging VPS (run this on the box).
#
#   sudo bash scripts/content-runner/install-runner.sh
#
# It asks for what it needs, generates the Worker<->runner token itself, writes a
# 0600 EnvironmentFile, renders and enables the systemd unit, and finishes with a
# self-test that validates config, Hermes and Worker reachability without claiming
# a job. Re-running converges everything and keeps the existing token, so the
# Worker secret stays valid across reinstalls.
#
# Nothing here reads somebody else's credential file and no secret is echoed: the
# token is generated, written, and piped straight into wrangler in one process.
# Production restnest.ca is out of scope -- the runner refuses it, and this script
# demands a typed confirmation before it will even write that origin down.
set -euo pipefail

REPO="${REPO:-/root/restnest-main}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="${INSTALL_DIR:-/usr/local/lib/restnest-content-runner}"
ENV_FILE="${ENV_FILE:-/etc/restnest/content-runner.env}"
WORK_DIR="${WORK_DIR:-/var/lib/restnest-content-runner}"
UNIT_NAME="restnest-content-runner"
UNIT_FILE="/etc/systemd/system/${UNIT_NAME}.service"
SKIP_WORKER_SECRET="${1:-}"

if [[ "$SKIP_WORKER_SECRET" == "-h" || "$SKIP_WORKER_SECRET" == "--help" ]]; then
  sed -n '2,15p' "${BASH_SOURCE[0]}"
  exit 0
fi

if [[ $EUID -ne 0 ]]; then
  echo "run as root: sudo bash scripts/content-runner/install-runner.sh" >&2
  exit 1
fi

NODE_BIN="$(command -v node || true)"
if [[ -z "$NODE_BIN" ]]; then
  echo "node is not on PATH; install Node 20+ first" >&2
  exit 1
fi
for file in runner-core.mjs run-drafts.mjs "$UNIT_NAME.service"; do
  if [[ ! -f "$SCRIPT_DIR/$file" ]]; then
    echo "missing $SCRIPT_DIR/$file" >&2
    exit 1
  fi
done

ask() { # <name> <prompt> <default>
  local -r name="$1" prompt="$2" fallback="$3"
  local current="${!1:-}" existing="$fallback"
  if [[ -n "$current" ]]; then
    existing="$current"
  fi
  local value=""
  printf '%s [%s]: ' "$prompt" "$existing"
  IFS= read -r value
  value="${value:-$existing}"
  printf -v "$name" '%s' "$value"
}

ask_hidden() { # <name> <prompt>
  local -r name="$1" prompt="$2"
  local value=""
  printf '%s: ' "$prompt" >&2
  IFS= read -rs value || true
  printf '\n' >&2
  printf -v "$name" '%s' "$value"
}

echo "==> content runner for $REPO"

RUNNER_USER=""
ask RUNNER_USER "service user (the account that owns Hermes)" "hermes"
if ! id "$RUNNER_USER" >/dev/null 2>&1; then
  echo "user '$RUNNER_USER' does not exist" >&2
  exit 1
fi
HERMES_BIN="/home/$RUNNER_USER/.local/bin/hermes"
if [[ ! -x "$HERMES_BIN" ]]; then
  echo "!! $HERMES_BIN is not executable by root; the self test will say whether" \
       "$RUNNER_USER can run it." >&2
fi

API_ORIGIN=""
ask API_ORIGIN "Worker origin" "https://staging.restnest.ca"
case "$API_ORIGIN" in
  *"://restnest.ca" | *"://restnest.ca/" | *"://www.restnest.ca" | *"://www.restnest.ca/")
    echo "!! $API_ORIGIN is production. A runner writes blog_posts rows, so it needs" \
         "written approval and RUNNER_ALLOW_PRODUCTION_ORIGIN=1 in $ENV_FILE." >&2
    read -r -p "   type PRODUCTION to continue: " confirm
    if [[ "${confirm:-}" != "PRODUCTION" ]]; then
      echo "aborted"
      exit 1
    fi
    ;;
esac

RUNNER_MODE=""
ask RUNNER_MODE "Hermes mode -- cli (hermes -z) or http (API server)" "cli"
if [[ "$RUNNER_MODE" != "cli" && "$RUNNER_MODE" != "http" ]]; then
  echo "RUNNER_MODE must be cli or http" >&2
  exit 1
fi

# --- the token -------------------------------------------------------------
# Generated here rather than pasted: only these two sides ever need it, and a typed
# secret is a secret that lands in shell history.
mkdir -p "$(dirname "$ENV_FILE")"
if [[ -f "$ENV_FILE" && "$(stat -c '%a' "$ENV_FILE")" != "600" ]]; then
  echo "!! $ENV_FILE is mode $(stat -c '%a' "$ENV_FILE"), not 600; refusing to touch it" >&2
  exit 1
fi

TOKEN=""
if [[ -f "$ENV_FILE" ]]; then
  TOKEN="$(sed -n 's/^RUNNER_TOKEN=//p' "$ENV_FILE" | head -1)"
  if [[ -n "$TOKEN" ]]; then
    echo "==> keeping the existing runner token (${#TOKEN} characters)"
  fi
fi
if [[ -z "$TOKEN" ]]; then
  TOKEN="$(openssl rand -hex 32)"
  echo "==> generated a new runner token"
fi

HERMES_KEY=""
HERMES_URL=""
if [[ "$RUNNER_MODE" == "http" ]]; then
  ask HERMES_URL "Hermes API URL" "http://127.0.0.1:57427/api/v1/chat/completions"
  if [[ -f "$ENV_FILE" ]]; then
    HERMES_KEY="$(sed -n 's/^RUNNER_HERMES_KEY=//p' "$ENV_FILE" | head -1)"
  fi
  if [[ -n "$HERMES_KEY" ]]; then
    echo "==> keeping the stored Hermes key"
  else
    ask_hidden HERMES_KEY "Hermes API server key (input hidden)"
    if [[ -z "$HERMES_KEY" ]]; then
      echo "http mode needs the Hermes key" >&2
      exit 1
    fi
  fi
fi

umask 077
{
  echo "# RestNest content runner -- written by scripts/content-runner/install-runner.sh"
  echo "# Root-only (0600). systemd reads it as PID 1 before dropping to $RUNNER_USER,"
  echo "# and run-drafts.mjs strips RUNNER_TOKEN from the Hermes child environment."
  echo "RUNNER_TOKEN=$TOKEN"
  echo "RUNNER_MODE=$RUNNER_MODE"
  echo "RUNNER_API_ORIGIN=$API_ORIGIN"
  echo "RUNNER_WORK_DIR=$WORK_DIR"
  echo "RUNNER_HERMES_BIN=$HERMES_BIN"
  echo "RUNNER_POLL_SECONDS=20"
  echo "RUNNER_MAX_JOBS=1"
  if [[ -n "$HERMES_URL" ]]; then echo "RUNNER_HERMES_URL=$HERMES_URL"; fi
  if [[ -n "$HERMES_KEY" ]]; then echo "RUNNER_HERMES_KEY=$HERMES_KEY"; fi
} >"$ENV_FILE"
chmod 600 "$ENV_FILE"
chown root:root "$ENV_FILE"
echo "==> wrote $ENV_FILE"

# --- code the service user can read ---------------------------------------
# /root is not traversable by $RUNNER_USER, so the runner is copied out of the repo
# rather than loosening permissions on /root. Redeploy is `git pull && re-run`.
install -d -m 0755 "$INSTALL_DIR"
install -m 0644 "$SCRIPT_DIR/runner-core.mjs" "$INSTALL_DIR/runner-core.mjs"
install -m 0644 "$SCRIPT_DIR/run-drafts.mjs" "$INSTALL_DIR/run-drafts.mjs"
install -d -m 0755 "$WORK_DIR"
chown "$RUNNER_USER:$RUNNER_USER" "$WORK_DIR"
chmod 700 "$WORK_DIR"
echo "==> installed $INSTALL_DIR, prepared $WORK_DIR for $RUNNER_USER"

sed -e "s|@NODE@|$NODE_BIN|g" \
  -e "s|@REPO@|$REPO|g" \
  -e "s|@USER@|$RUNNER_USER|g" \
  -e "s|@ENV_FILE@|$ENV_FILE|g" \
  -e "s|@INSTALL_DIR@|$INSTALL_DIR|g" \
  -e "s|@WORK_DIR@|$WORK_DIR|g" \
  "$SCRIPT_DIR/$UNIT_NAME.service" >"$UNIT_FILE"
echo "==> wrote $UNIT_FILE"

# --- hand the same token to the Worker ------------------------------------
push_worker_secret() {
  local -r secret="$1"
  (cd "$REPO/worker" && printf '%s' "$secret" | npx wrangler secret put HUDS_RUNNER_TOKEN)
}

if [[ "$SKIP_WORKER_SECRET" == "--no-worker-secret" ]]; then
  echo "==> skipped the Worker secret; set it later with:"
  echo "    set -a; . $ENV_FILE; set +a; cd $REPO/worker && printf '%s' \"\$RUNNER_TOKEN\" | npx wrangler secret put HUDS_RUNNER_TOKEN"
elif [[ -n "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  echo "==> pushing HUDS_RUNNER_TOKEN to the staging Worker"
  push_worker_secret "$TOKEN"
else
  read -rsp "Cloudflare API token for wrangler secret put (hidden, Enter to skip): " CF_TOKEN || true
  printf '\n' >&2
  if [[ -n "${CF_TOKEN:-}" ]]; then
    echo "==> pushing HUDS_RUNNER_TOKEN to the staging Worker"
    CLOUDFLARE_API_TOKEN="$CF_TOKEN" push_worker_secret "$TOKEN"
    CF_TOKEN=""
  else
    echo "==> skipped; set it with:"
    echo "    set -a; . $ENV_FILE; set +a; cd $REPO/worker && printf '%s' \"\$RUNNER_TOKEN\" | npx wrangler secret put HUDS_RUNNER_TOKEN"
  fi
fi

systemctl daemon-reload
systemctl enable "$UNIT_NAME.service" >/dev/null 2>&1

# --- self test through systemd, so no secret lands in argv or in my shell --
echo "==> self test (claims no job)"
SELFTEST_STATUS=0
systemd-run --quiet --wait --unit="${UNIT_NAME}-selftest" \
  --property="EnvironmentFile=$ENV_FILE" \
  --property="User=$RUNNER_USER" \
  --property="Group=$RUNNER_USER" \
  --property="WorkingDirectory=$WORK_DIR" \
  --property="NoNewPrivileges=yes" \
  "$NODE_BIN" "$INSTALL_DIR/run-drafts.mjs" --self-test || SELFTEST_STATUS=$?

if [[ "$SELFTEST_STATUS" -ne 0 ]]; then
  echo "!! self test failed (exit $SELFTEST_STATUS); the unit is installed but not started" >&2
  echo "   journalctl -u ${UNIT_NAME}-selftest -n 40 --no-pager" >&2
  exit "$SELFTEST_STATUS"
fi

systemctl restart "$UNIT_NAME.service"
sleep 2
systemctl --no-pager --full --lines=8 status "$UNIT_NAME.service" || true
printf '\n'
echo "done. Follow it with: journalctl -u $UNIT_NAME -f"
echo "Then: turn generation on in Content Studio settings, queue a topic, and the"
echo "draft lands as READY_FOR_REVIEW for a human to approve."
