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
# Defaults: a dedicated `restnest-runner` system account (created if missing, no
# groups, nologin) driving Hermes over loopback HTTP, with /home hidden and the
# docker socket made inaccessible in the unit. The model gateway itself runs as a
# separate unit (restnest-hermes-proxy.service) as the account that owns the Hermes
# login, so the queue-facing process needs none of that account's reach. `hermes` +
# `cli` is still accepted but gives up both sandbox settings -- see RN-S31 in
# docs/security/SECURITY_REVIEW_2026-12.md.
#
# Nothing here reads somebody else's credential file and no secret is echoed: the
# token is generated, written, and piped straight into wrangler in one process.
# Production is reachable only through a deliberate path: the origin gate demands
# a typed confirmation and writes RUNNER_ALLOW_PRODUCTION_ORIGIN=1, the Supabase
# publication prompts only appear under INCLUDE_PUBLICATION_ENV=1, and a
# production install must pass --no-worker-secret because the inline wrangler
# push targets the *staging* Worker config (deploy-worker-prod.sh pushes
# HUDS_RUNNER_TOKEN to the prod Worker).
set -euo pipefail

REPO="${REPO:-/root/restnest-main}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="${INSTALL_DIR:-/usr/local/lib/restnest-content-runner}"
ENV_FILE="${ENV_FILE:-/etc/restnest/content-runner.env}"
WORK_DIR="${WORK_DIR:-/var/lib/restnest-content-runner}"
# Overridable so the same script installs the production unit side by side with
# the staging one (UNIT_NAME=restnest-content-runner-prod + its own ENV_FILE,
# INSTALL_DIR and WORK_DIR), and so the dry-run harness can redirect the systemd
# paths. The template file name is separate: the repo can hold one template
# while two installed units are rendered from it.
UNIT_NAME="${UNIT_NAME:-restnest-content-runner}"
UNIT_TEMPLATE="${UNIT_TEMPLATE:-restnest-content-runner.service}"
# The code the service runs, in one place, because `run-drafts.mjs` imports the others and
# only these files are copied out of the repo. A new module that is not listed here installs
# a runner that cannot start: ERR_MODULE_NOT_FOUND at the next restart, which is the worst
# possible moment to discover it. That is not hypothetical -- worker-transport.mjs was added
# to run-drafts.mjs without touching this list, and the runner would have died on its next
# restart with the queue left unclaimed.
RUNNER_CODE_FILES=(runner-core.mjs worker-transport.mjs publication-executor.mjs weekly-topics.mjs run-drafts.mjs)
RUNNER_FILES=("${RUNNER_CODE_FILES[@]}" "$UNIT_TEMPLATE")
# Overridable so the script can be exercised against a scratch directory (the harness
# in scripts/content-runner/) without touching a real systemd path.
UNIT_FILE="${UNIT_FILE:-/etc/systemd/system/${UNIT_NAME}.service}"
# Where systemd keeps transient units, i.e. the self test's own unit. Overridable for the
# same reason as UNIT_FILE: scripts/content-runner/dry-run-installer.sh is the only place
# the stale-fragment handling below can be exercised.
RUN_SYSTEMD_DIR="${RUN_SYSTEMD_DIR:-/run/systemd/system}"
SKIP_WORKER_SECRET="${1:-}"

if [[ "$SKIP_WORKER_SECRET" == "-h" || "$SKIP_WORKER_SECRET" == "--help" ]]; then
  awk 'NR > 1 { if ($0 ~ /^#/ || $0 ~ /^[[:space:]]*$/) print; else exit }' "${BASH_SOURCE[0]}"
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
for file in "${RUNNER_FILES[@]}"; do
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

# The defaults are the hardened shape, so pressing Enter through this script installs
# the safe one: a dedicated account that owns nothing else on the box, talking to
# Hermes over loopback HTTP. `hermes` + `cli` still works when typed -- but that
# account is in sudo and docker, which the unit then cannot sandbox away (RN-S31).
RUNNER_USER=""
ask RUNNER_USER "service user (created if missing)" "restnest-runner"

RUNNER_MODE=""
ask RUNNER_MODE "Hermes mode -- http (API server) or cli (hermes -z)" "http"
if [[ "$RUNNER_MODE" != "cli" && "$RUNNER_MODE" != "http" ]]; then
  echo "RUNNER_MODE must be cli or http" >&2
  exit 1
fi

if ! id "$RUNNER_USER" >/dev/null 2>&1; then
  # hermes missing means the box is not what this script assumes, so stop. A name
  # the operator typed is the other case: creating that account is what they asked
  # for, and a system user with no groups and nologin is the point of it.
  if [[ "$RUNNER_USER" == "hermes" ]]; then
    echo "user 'hermes' does not exist" >&2
    exit 1
  fi
  read -r -p "user '$RUNNER_USER' does not exist. create it (system account, nologin, no groups)? [y/N] " create
  if [[ "${create:-}" != "y" && "${create:-}" != "Y" ]]; then
    echo "aborted"
    exit 1
  fi
  # -U so the private group exists: the unit says Group=@USER@, and a system account
  # without it would land in `users` and inherit that group's reach instead of none.
  useradd --system --no-create-home --home-dir "$WORK_DIR" --shell /usr/sbin/nologin -U "$RUNNER_USER"
  echo "==> created $RUNNER_USER (system, nologin, no supplementary groups)"
fi

# cli mode shells out to the Hermes binary, which reads its credentials from the home
# of the account that owns Hermes -- so it only works as that account. http mode needs
# nothing from any home, which is exactly why the dedicated user + http combination is
# the one this script defaults to.
HERMES_BIN=""
if [[ "$RUNNER_MODE" == "cli" ]]; then
  if [[ "$RUNNER_USER" != "hermes" ]]; then
    echo "!! cli mode runs Hermes as $RUNNER_USER, and that account has no Hermes" \
         "config or credentials -- every run will fail on auth. Press Enter to take" \
         "the path anyway, or Ctrl-C and re-run with the hermes user." >&2
  fi
  ask HERMES_BIN "Hermes CLI path" "/home/$RUNNER_USER/.local/bin/hermes"
  if [[ ! -x "$HERMES_BIN" ]]; then
    echo "!! $HERMES_BIN is not executable by root; the self test will say whether" \
         "$RUNNER_USER can run it." >&2
  fi
fi

API_ORIGIN=""
ask API_ORIGIN "Worker origin" "https://staging.restnest.ca"
PRODUCTION_ORIGIN=""
case "$API_ORIGIN" in
  *"://restnest.ca" | *"://restnest.ca/" | *"://www.restnest.ca" | *"://www.restnest.ca/" | \
  *"://content.restnest.ca" | *"://content.restnest.ca/" | \
  *"://restnest-prod-api.restnest.workers.dev" | *"://restnest-prod-api.restnest.workers.dev/")
    echo "!! $API_ORIGIN is production. A runner writes blog_posts rows, so it needs" \
         "written approval and RUNNER_ALLOW_PRODUCTION_ORIGIN=1 in $ENV_FILE." >&2
    read -r -p "   type PRODUCTION to continue: " confirm
    if [[ "${confirm:-}" != "PRODUCTION" ]]; then
      echo "aborted"
      exit 1
    fi
    PRODUCTION_ORIGIN=1
    ;;
esac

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

# http mode means the Hermes *proxy* (`hermes proxy start`), which is the OpenAI-compatible
# surface on this box. The dashboard on :57427 is not -- it has no completions route, only
# /ws and a session API (checked against its own /openapi.json, 358 paths, 2026-12-04).
HERMES_KEY=""
HERMES_URL=""
HERMES_MODEL=""
PROXY_UNIT=""
if [[ "$RUNNER_MODE" == "http" ]]; then
  ask HERMES_URL "Hermes proxy completions URL" "http://127.0.0.1:8645/v1/chat/completions"
  # The default is a zero-priced catalogue id, measured 2026-12-04: a paid id answers
  # 404 insufficient_credits_for_paid on this account's balance, and only two of the 416
  # offered models cost nothing. --self-test re-reads the catalogue and says which case
  # the chosen id is in, so a typo here is an install-time message and not three burns.
  ask HERMES_MODEL "upstream model id (curl \$URL/../models lists them; a :free id needs no credits)" "upstage/solar-mini-4-5:free"

  if [[ -f "$ENV_FILE" ]]; then
    HERMES_KEY="$(sed -n 's/^RUNNER_HERMES_KEY=//p' "$ENV_FILE" | head -1)"
  fi
  if [[ -n "$HERMES_KEY" ]]; then
    echo "==> keeping the stored Hermes key"
  else
    ask_hidden HERMES_KEY "Hermes proxy bearer (Enter generates one; the proxy accepts any value)"
    if [[ -z "$HERMES_KEY" ]]; then
      HERMES_KEY="$(openssl rand -hex 16)"
      echo "==> generated a placeholder bearer (the proxy attaches the account's own credential)"
    fi
  fi

  PROXY_USER=""
  ask PROXY_USER "account that owns the Hermes login" "hermes"
  PROXY_PROVIDER=""
  ask PROXY_PROVIDER "proxy upstream provider (hermes proxy providers)" "nous"
  PROXY_BIN="/home/$PROXY_USER/.local/bin/hermes"
  if [[ ! -x "$PROXY_BIN" ]]; then
    echo "!! $PROXY_BIN is not executable; the proxy unit would fail to start." >&2
  fi
  read -r -p "install and start the proxy as a service (restnest-hermes-proxy)? [Y/n] " proxy_yes
  if [[ "${proxy_yes:-Y}" == "Y" || "${proxy_yes:-Y}" == "y" || -z "${proxy_yes:-}" ]]; then
    if [[ -f "$SCRIPT_DIR/restnest-hermes-proxy.service" ]]; then
      PROXY_UNIT="restnest-hermes-proxy"
    else
      echo "!! $SCRIPT_DIR/restnest-hermes-proxy.service is missing; the runner will" \
           "expect a proxy you start yourself." >&2
    fi
  fi
fi

# --- publication: the Supabase bridge (D-020) ------------------------------
# The runner alone holds the Supabase service key that writes the live blog, so
# both halves are kept out of a default install: the prompts only appear under
# INCLUDE_PUBLICATION_ENV=1, and values already in the env file are preserved on
# a re-run whether or not the prompts were asked. A re-run with the gate off is
# a routine redeploy, so it must not silently drop the publication credential.
SUPABASE_URL=""
SUPABASE_KEY=""
if [[ -f "$ENV_FILE" ]]; then
  SUPABASE_URL="$(sed -n 's/^SUPABASE_URL=//p' "$ENV_FILE" | head -1)"
  SUPABASE_KEY="$(sed -n 's/^SUPABASE_SERVICE_ROLE_KEY=//p' "$ENV_FILE" | head -1)"
fi
if [[ "${INCLUDE_PUBLICATION_ENV:-0}" == "1" ]]; then
  ask SUPABASE_URL "Supabase REST base (empty disables the publication step)" "https://supabase.restnest.ca"
  if [[ -n "$SUPABASE_URL" && "$SUPABASE_URL" != https://* ]]; then
    echo "SUPABASE_URL must be https (the service key never travels http)" >&2
    exit 1
  fi
  if [[ -n "$SUPABASE_URL" ]]; then
    if [[ -n "$SUPABASE_KEY" ]]; then
      echo "==> keeping the stored Supabase service key"
    else
      ask_hidden SUPABASE_KEY "Supabase service-role key (hidden; the runner writes blog_posts with it)"
      if [[ -z "$SUPABASE_KEY" ]]; then
        echo "SUPABASE_URL was set but the key is empty; disabling the publication step" >&2
        SUPABASE_URL=""
      fi
    fi
  fi
else
  if [[ -n "$SUPABASE_URL" || -n "$SUPABASE_KEY" ]]; then
    echo "==> keeping the stored publication configuration"
  fi
fi

umask 077
{
  echo "# RestNest content runner -- written by scripts/content-runner/install-runner.sh"
  echo "# Root-only (0600). systemd reads it as PID 1 before dropping to $RUNNER_USER,"
  echo "# and run-drafts.mjs strips the write credentials from the Hermes child environment."
  echo "RUNNER_TOKEN=$TOKEN"
  echo "RUNNER_MODE=$RUNNER_MODE"
  echo "RUNNER_API_ORIGIN=$API_ORIGIN"
  echo "RUNNER_WORK_DIR=$WORK_DIR"
  if [[ -n "$HERMES_BIN" ]]; then echo "RUNNER_HERMES_BIN=$HERMES_BIN"; fi
  echo "RUNNER_POLL_SECONDS=20"
  echo "RUNNER_MAX_JOBS=1"
  if [[ -n "$PRODUCTION_ORIGIN" ]]; then echo "RUNNER_ALLOW_PRODUCTION_ORIGIN=1"; fi
  if [[ -n "$HERMES_URL" ]]; then echo "RUNNER_HERMES_URL=$HERMES_URL"; fi
  if [[ -n "$HERMES_MODEL" ]]; then echo "RUNNER_HERMES_MODEL=$HERMES_MODEL"; fi
  if [[ -n "$HERMES_KEY" ]]; then echo "RUNNER_HERMES_KEY=$HERMES_KEY"; fi
  if [[ -n "$SUPABASE_URL" ]]; then echo "SUPABASE_URL=$SUPABASE_URL"; fi
  if [[ -n "$SUPABASE_KEY" ]]; then echo "SUPABASE_SERVICE_ROLE_KEY=$SUPABASE_KEY"; fi
} >"$ENV_FILE"
chmod 600 "$ENV_FILE"
chown root:root "$ENV_FILE"
echo "==> wrote $ENV_FILE"

# --- code the service user can read ---------------------------------------
# /root is not traversable by $RUNNER_USER, so the runner is copied out of the repo
# rather than loosening permissions on /root. Redeploy is `git pull && re-run`.
install -d -m 0755 "$INSTALL_DIR"
for file in "${RUNNER_CODE_FILES[@]}"; do
  install -m 0644 "$SCRIPT_DIR/$file" "$INSTALL_DIR/$file"
done
install -d -m 0755 "$WORK_DIR"
chown "$RUNNER_USER:$RUNNER_USER" "$WORK_DIR"
chmod 700 "$WORK_DIR"
echo "==> installed $INSTALL_DIR, prepared $WORK_DIR for $RUNNER_USER"

# --- unit hardening, which depends on who the service user is ---------------
# The runner needs no home directory in http mode, and it never needs the docker
# socket. On this host `hermes` is in sudo *and* docker, and
# /var/run/docker.sock is srw-rw---- root:docker -- root-equivalent for any
# process running as that user, and this is the process that handles model text
# from a queue. A dedicated account therefore gets /home and the socket taken
# away. Running as hermes cannot: ProtectHome would hide the Hermes config the CLI
# reads, and denying the socket could break whatever Hermes itself does, so there
# the exposure stays a documented residual (RN-S31) instead of a silent half-fix.
PROTECT_HOME='true'
INACCESSIBLE_PATHS='/var/run/docker.sock'
if [[ "$RUNNER_USER" == "hermes" ]]; then
  PROTECT_HOME='false'
  INACCESSIBLE_PATHS=''
  echo "!! running as hermes: that account is in sudo and docker, so the runner" \
       "inherits root-equivalent reach. A dedicated user + http mode closes it." >&2
fi

sed -e "s|@NODE@|$NODE_BIN|g" \
  -e "s|@REPO@|$REPO|g" \
  -e "s|@USER@|$RUNNER_USER|g" \
  -e "s|@ENV_FILE@|$ENV_FILE|g" \
  -e "s|@INSTALL_DIR@|$INSTALL_DIR|g" \
  -e "s|@WORK_DIR@|$WORK_DIR|g" \
  -e "s|@UNIT_NAME@|$UNIT_NAME|g" \
  -e "s|@PROTECT_HOME@|$PROTECT_HOME|g" \
  -e "s|@INACCESSIBLE_PATHS@|$INACCESSIBLE_PATHS|g" \
  -e "s|@PROXY_UNIT@|${PROXY_UNIT:+$PROXY_UNIT.service}|g" \
  "$SCRIPT_DIR/$UNIT_TEMPLATE" >"$UNIT_FILE"
echo "==> wrote $UNIT_FILE"

# --- the model gateway, which is a separate trust zone ---------------------
# Rendered from its own template because the answer to "who runs this" is different:
# the proxy must be the account with the Hermes login, while the runner must not be.
if [[ -n "$PROXY_UNIT" ]]; then
  PROXY_HOST="127.0.0.1"
  PROXY_PORT="8645"
  PROXY_UNIT_FILE="${PROXY_UNIT_FILE:-/etc/systemd/system/$PROXY_UNIT.service}"
  sed -e "s|@REPO@|$REPO|g" \
    -e "s|@PROXY_USER@|$PROXY_USER|g" \
    -e "s|@PROXY_BIN@|$PROXY_BIN|g" \
    -e "s|@PROXY_PROVIDER@|$PROXY_PROVIDER|g" \
    -e "s|@PROXY_HOST@|$PROXY_HOST|g" \
    -e "s|@PROXY_PORT@|$PROXY_PORT|g" \
    "$SCRIPT_DIR/$PROXY_UNIT.service" >"$PROXY_UNIT_FILE"
  echo "==> wrote $PROXY_UNIT_FILE (user $PROXY_USER, provider $PROXY_PROVIDER, $PROXY_HOST:$PROXY_PORT)"
fi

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

# The proxy has to be up before the self test can see it, and it has to be the hermes
# account's own process, so this is the one place the installer starts something it does
# not run as.
if [[ -n "$PROXY_UNIT" ]]; then
  systemctl enable "$PROXY_UNIT.service" >/dev/null 2>&1
  systemctl restart "$PROXY_UNIT.service"
  echo "==> waiting for $PROXY_UNIT on $PROXY_HOST:$PROXY_PORT"
  PROXY_READY=0
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if curl -s -m 3 -o /dev/null "http://$PROXY_HOST:$PROXY_PORT/v1/models"; then PROXY_READY=1; break; fi
    sleep 2
  done
  if [[ "$PROXY_READY" == 1 ]]; then
    echo "==> proxy answering"
  else
    echo "!! $PROXY_HOST:$PROXY_PORT/v1/models did not answer; journalctl -u $PROXY_UNIT -n 30" \
         "--no-pager will say why (a stopped proxy means jobs fail and re-queue)." >&2
  fi
fi

# --- self test through systemd, so no secret lands in argv or in my shell --
# The transient unit carries the same sandbox directives as the real service. Testing
# unsandboxed and then starting sandboxed is how an install passes a self test and
# then dies on the first claim, so the probe has to run in the cage it will live in.
#
# The unit name carries this process's pid and the clock, and stale fragments are cleared
# first, because a transient unit keeps its fragment in $RUN_SYSTEMD_DIR for as long as
# systemd still holds it. With a fixed name a *second* install on the same box cannot even
# start the test:
#   Failed to start transient service unit: Unit restnest-content-runner-selftest.service
#   was already loaded or has a fragment file.
# and since a failed self test stops the installer before `systemctl restart`, that leaves
# the runner installed and enabled but never running. Exactly how 2026-12-04 went wrong.
purge_stale_selftest_units() {
  local fragment unit_name removed=0
  shopt -s nullglob
  for fragment in "$RUN_SYSTEMD_DIR/${UNIT_NAME}-selftest.service" \
                  "$RUN_SYSTEMD_DIR/${UNIT_NAME}-selftest-"*.service; do
    # The first word is a literal path, so nullglob leaves it behind when nothing matches.
    # Without this test the loop would count a fragment that never existed -- and, on a real
    # box, hand `systemctl stop` a unit name it has no business touching.
    if [[ ! -f "$fragment" ]]; then
      continue
    fi
    unit_name="$(basename "$fragment")"
    unit_name="${unit_name%.service}"
    # Only names this script could have written: the legacy fixed name and the
    # "<unit>-selftest-<pid>-<epoch>" shape. Anything else in that directory stays alone.
    if [[ ! "$unit_name" =~ ^"${UNIT_NAME}"-selftest(-[0-9]+-[0-9]+)?$ ]]; then
      continue
    fi
    # A live test belongs to a concurrent run; leaving it is cheaper than stopping it.
    if systemctl is-active --quiet "$unit_name" 2>/dev/null; then
      continue
    fi
    systemctl stop "$unit_name" >/dev/null 2>&1 || true
    rm -f "$fragment"
    systemctl reset-failed "$unit_name" >/dev/null 2>&1 || true
    removed=$((removed + 1))
  done
  shopt -u nullglob
  if [[ "$removed" -gt 0 ]]; then
    systemctl daemon-reload >/dev/null 2>&1 || true
    echo "==> cleared $removed stale self test unit(s) left by an earlier run"
  fi
}

SELFTEST_UNIT="${UNIT_NAME}-selftest-$$-$(date +%s)"
purge_stale_selftest_units

# An interrupted run (Ctrl-C during --wait) leaves the unit loaded, so the trap removes
# this run's own fragment whatever the self test decides.
cleanup_selftest_unit() {
  if [[ -z "${SELFTEST_UNIT:-}" || ! -e "$RUN_SYSTEMD_DIR/$SELFTEST_UNIT.service" ]]; then
    return 0
  fi
  systemctl stop "$SELFTEST_UNIT" >/dev/null 2>&1 || true
  rm -f "$RUN_SYSTEMD_DIR/$SELFTEST_UNIT.service"
  systemctl reset-failed "$SELFTEST_UNIT" >/dev/null 2>&1 || true
}
trap cleanup_selftest_unit EXIT

echo "==> self test (claims no job)"
SELFTEST_ARGS=(
  --quiet --wait
  --unit="$SELFTEST_UNIT"
  --property="EnvironmentFile=$ENV_FILE"
  --property="User=$RUNNER_USER"
  --property="Group=$RUNNER_USER"
  --property="WorkingDirectory=$WORK_DIR"
  --property="NoNewPrivileges=yes"
  --property="PrivateTmp=yes"
  --property="ProtectSystem=full"
  --property="ProtectHome=$PROTECT_HOME"
)
if [[ -n "$INACCESSIBLE_PATHS" ]]; then
  SELFTEST_ARGS+=(--property="InaccessiblePaths=$INACCESSIBLE_PATHS")
fi

SELFTEST_STATUS=0
systemd-run "${SELFTEST_ARGS[@]}" "$NODE_BIN" "$INSTALL_DIR/run-drafts.mjs" --self-test || SELFTEST_STATUS=$?

if [[ "$SELFTEST_STATUS" -ne 0 ]]; then
  echo "!! self test failed (exit $SELFTEST_STATUS); the unit is installed but not started" >&2
  echo "   journalctl -u $SELFTEST_UNIT -n 40 --no-pager" >&2
  exit "$SELFTEST_STATUS"
fi

systemctl restart "$UNIT_NAME.service"
sleep 2
systemctl --no-pager --full --lines=8 status "$UNIT_NAME.service" || true
[[ -n "$PROXY_UNIT" ]] && systemctl --no-pager --full --lines=6 status "$PROXY_UNIT.service" || true
printf '\n'
echo "done. Follow it with: journalctl -u $UNIT_NAME -f${PROXY_UNIT:+ -u $PROXY_UNIT}"
echo "Then: set the approved source domains in Content Studio settings (an empty list"
echo "means every source stays pending and the prompt ships no approved sources), turn"
echo "generation on, queue a topic, and the draft lands as READY_FOR_REVIEW for a human"
echo "to approve. Publishing stays manual (ADR-004)."
