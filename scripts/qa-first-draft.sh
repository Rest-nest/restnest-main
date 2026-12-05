#!/usr/bin/env bash
# Drive the first real AI draft through the content queue, end to end, and clean
# up after itself.
#
# In order it: checks the deployed Worker authenticates a runner at all (503 means
# no HUDS_RUNNER_TOKEN and every later step would only time out); creates a
# disposable admin (users + user_credentials + admin_user_roles) whose random
# password is never printed; snapshots content_automation_settings; writes one
# approved source domain plus a short word target; POSTs a topic whose research
# sources were checked live with curl before being recorded, so a 'verified'
# stamp means the URL answered rather than that this script hoped it would;
# queues it; waits for the runner to claim the job, call Hermes and post the
# draft back; prints the job, the article, the validation report and the ADR-004
# invariants. On every exit path it logs out, deletes the QA identity and
# restores the settings snapshot. The content rows stay for a human to look at
# unless SCRUB=1.
#
# Usage:
#   bash scripts/qa-first-draft.sh                          # staging D1 + deployed Worker
#   CLOUDFLARE_API_TOKEN=… bash scripts/qa-first-draft.sh   # skip the prompt
#   TARGET=sim bash scripts/qa-first-draft.sh               # local sim, this script is the runner
#   DEPLOY=1 bash scripts/qa-first-draft.sh                 # push the Worker first, then run
#   DRY_RUN=1 bash scripts/qa-first-draft.sh                # print the plan, change nothing
#
# Knobs: WAIT_SECONDS (420) POLL_SECONDS (10) WORD_COUNT (320) APPROVED_DOMAIN
# (gov.bc.ca) SCRUB (0) KEEP_SETTINGS (0) KEEP_QA_USER (0) DEPLOY (0) QA_BASE STAGING_D1.
#
# Why TARGET=sim exists: the staging run costs a model call and leaves a draft in
# the review queue. The sim walks the same routes against a throwaway copy of the
# local database, with run-drafts.mjs --once driven here instead of by systemd, so
# a mistake in this script is caught without spending staging's quota.
#
# Why the identity is built with D1 writes rather than POST /admin/users: that
# route requires an admin session, and the point of this script is to avoid
# borrowing a real one. No stored credential, cookie file or secret is read here.

set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKER_DIR="$REPO/worker"
RUNNER_SCRIPT="$REPO/scripts/content-runner/run-drafts.mjs"

TARGET="${TARGET:-staging}"
DATABASE="${STAGING_D1:-restnest-staging}"
BASE="${QA_BASE:-https://staging.restnest.ca}"
ORIGIN="${QA_ORIGIN:-https://staging.restnest.ca}"
WAIT_SECONDS="${WAIT_SECONDS:-420}"
POLL_SECONDS="${POLL_SECONDS:-10}"
WORD_COUNT="${WORD_COUNT:-320}"
APPROVED_DOMAIN="${APPROVED_DOMAIN:-gov.bc.ca}"
PORT="${QA_PORT:-8795}"
SCRUB="${SCRUB:-0}"
KEEP_SETTINGS="${KEEP_SETTINGS:-0}"
KEEP_QA_USER="${KEEP_QA_USER:-0}"
DRY_RUN="${DRY_RUN:-0}"

ADMIN_EMAIL="qa-draft-$(openssl rand -hex 3)@restnest.local"
ADMIN_PASS="$(openssl rand -base64 18)"   # in memory only; never printed, never written to a file
RUNNER_TOKEN="${RUNNER_TOKEN:-qa-draft-$(openssl rand -hex 6)}"

JAR="$(mktemp)"
SNAPSHOT="$(mktemp)"
WORK="$(mktemp -d)"
STATE_DIR="$WORK/state"
SIM_LOG="$WORK/sim.log"
STARTED_AT="$(date -u +%FT%TZ)"
# journalctl parses bare times in the machine's zone, so the UTC stamp above is not
# usable as --since. Keep a local-format one for the journal read.
JOURNAL_SINCE="$(date '+%Y-%m-%d %H:%M:%S')"

FAILED=0
CREATED_USER=0
STOPPED_RUNNER=0
TOPIC_ID=''
JOB_ID=''
ARTICLE_ID=''
SIM_PID=''
SETTINGS_READ=0
CODE=''
BODY=''

# --- the two sources this topic cites, both read on 2026-12-04 ----------------
# Province of British Columbia pages that answer 200 from this box and carry the
# sentences quoted in claim_summary. verified_source() re-checks them at run time.
SOURCE_1_URL='https://www2.gov.bc.ca/gov/content/housing-tenancy/residential-tenancies/starting-a-tenancy'
SOURCE_1_TITLE='Start a new tenancy - Province of British Columbia'
SOURCE_1_CLAIM='Landlords must prepare a written agreement for every tenancy, and the page lists what a tenancy agreement covers and how a landlord may screen applicants.'
SOURCE_2_URL='https://www2.gov.bc.ca/gov/content/housing-tenancy/residential-tenancies/during-a-tenancy'
SOURCE_2_TITLE='During a tenancy - Province of British Columbia'
SOURCE_2_CLAIM='Once a tenancy is underway the landlord is responsible for most repairs, the tenant handles basic upkeep and must report maintenance needs, and landlord access to the unit is limited to defined situations.'

TOPIC_TITLE='Booking a longer stay in B.C.: what the written agreement should settle'
TOPIC_DESCRIPTION='A guest-facing guide to booking a month or more in British Columbia. Explain, for a traveller rather than a lawyer, what a written agreement should settle up front: the term, what is included, how repairs and upkeep are divided, and how a dispute gets resolved. Use only the approved research sources for anything about rights, responsibilities or process. Do not state prices, dates, forms, fees or hotline numbers. Do not describe RestNest properties, availability or reviews. Roughly WORDCOUNT words, Markdown headings, plain language.'
TOPIC_KEYWORD='long stay rental British Columbia'
TOPIC_SUPPORTING='extended stay rental BC, written tenancy agreement, month to month stay, tenant responsibilities, maintenance and repairs'
TOPIC_INTENT='informational'
TOPIC_DESTINATION='British Columbia'

say() { printf '%s\n' "$*"; }
head2() { printf '\n==> %s\n' "$*"; }

kill_tree() { # <pid> — descendants before their parent: killing the wrapper first
  local pid="$1" child
  for child in $(pgrep -P "$pid" 2>/dev/null); do kill_tree "$child"; done   # orphans workerd,
  kill -KILL "$pid" >/dev/null 2>&1                                         # which then adopts
}                                                                           # init and keeps
                                                                            # serving a state
                                                                            # directory nobody
                                                                            # can find again

check() { # <label> <expected> <actual>
  if [[ "$2" == "$3" ]]; then printf '  [ok  ] %-52s %s\n' "$1" "$3"
  else printf '  [FAIL] %-52s got %s want %s\n' "$1" "$3" "$2"; FAILED=$((FAILED + 1)); fi
}

observe() { printf '  [    ] %-52s %s\n' "$1" "$2"; }

sqlq() { printf '%s' "${1//\'/\'\'}"; }   # escape for a SQL string literal

pick() { # <python expression over d> — reads the JSON body on stdin
  python3 -c 'import json, sys
try:
    d = json.loads(sys.stdin.read())
except Exception:
    print("n/a"); raise SystemExit(0)
try:
    print(eval(sys.argv[1]))
except Exception:
    print("n/a")' "$1"
}

# --- refusals first ----------------------------------------------------------
refuse() { printf 'refusing: %s\n' "$*" >&2; exit 2; }

case "$TARGET" in
  sim)
    BASE="http://127.0.0.1:$PORT"
    ORIGIN='https://staging.restnest.ca'   # the sim allowlists the staging host
    ;;
  staging)
    case "$BASE" in
      https://staging.restnest.ca*|https://*.restnest-staging*) : ;;
      *) [[ "${QA_ALLOW_BASE:-0}" == 1 ]] || refuse "$BASE is not the staging origin (QA_ALLOW_BASE=1 to override)" ;;
    esac
    case "$BASE" in
      *restnest.ca*|*prod*) [[ "$BASE" == https://staging.restnest.ca* ]] || refuse "$BASE looks like production" ;;
    esac
    ;;
  *) refuse "TARGET must be sim or staging, got $TARGET" ;;
esac
low="${DATABASE,,}"
[[ "$low" == *prod* || "$low" == *"restnest-ca"* ]] && refuse "D1 database $DATABASE looks like production"
[[ -d "$WORKER_DIR" && -f "$WORKER_DIR/wrangler.toml" ]] || refuse "no worker/wrangler.toml under $REPO; run this from a checkout"

# --- helpers over the target -------------------------------------------------
# sim writes go to a throwaway copy of the local state; staging writes go to the
# deployed database and need the Cloudflare token in the environment.
if [[ "$TARGET" == sim ]]; then D1_ARGS=(--local --persist-to "$STATE_DIR"); else D1_ARGS=(--remote); fi

d1() { # <sql> — one statement; prints wrangler output, non-zero on refusal
  if [[ "$DRY_RUN" == 1 ]]; then printf '  [dry ] d1 %s\n' "${1:0:96}"; return 0; fi
  ( cd "$WORKER_DIR" && npx wrangler d1 execute "$DATABASE" "${D1_ARGS[@]}" --command "$1" 2>&1 )
}

d1val() { # <sql> -> first column of the first row, or empty
  [[ "$DRY_RUN" == 1 ]] && { printf 'dry\n'; return 0; }
  ( cd "$WORKER_DIR" && npx wrangler d1 execute "$DATABASE" "${D1_ARGS[@]}" \
      --json --command "$1" 2>/dev/null ) \
    | python3 -c 'import json, sys
s = sys.stdin.read()
try:
    rows = json.loads(s[s.find("["):])[0]["results"]
except Exception:
    print(""); raise SystemExit(0)
print("" if not rows else ("" if list(rows[0].values())[0] is None else str(list(rows[0].values())[0])))'
}

req() { # <method> <path> <json|""> -> CODE / BODY as the signed-in QA admin
  local method="$1" path="$2" body="$3" args out
  args=(-s -m 30 -w $'\n%{http_code}' -X "$method" -b "$JAR" -c "$JAR" -H "Origin: $ORIGIN"
    -H 'Content-Type: application/json')
  [[ -n "$body" ]] && args+=(-d "$body")
  out="$(curl "${args[@]}" "$BASE$path")"
  CODE="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
}

anon() { # <method> <path> <token> <json|""> -> CODE / BODY as a runner (Bearer, no cookie)
  local args out
  args=(-s -m 30 -w $'\n%{http_code}' -X "$1" -H "Origin: $ORIGIN" -H "Authorization: Bearer $3")
  [[ -n "$4" ]] && args+=(-H 'Content-Type: application/json' -d "$4")
  out="$(curl "${args[@]}" "$BASE$2")"
  CODE="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
}

cleanup() {
  local rc=$?
  trap - EXIT INT TERM
  say
  head2 'cleanup'

  if [[ "$DRY_RUN" == 1 ]]; then say '  nothing was created; nothing to remove'; else

  if [[ "$KEEP_SETTINGS" != 1 && "$SETTINGS_READ" == 1 && -s "$SNAPSHOT" ]]; then
    restore="$(python3 -c 'import json, sys
d = json.load(open(sys.argv[1]))
keep = ("weekly_target", "preferred_word_count", "generation_enabled", "approved_source_domains")
print(json.dumps({k: d[k] for k in keep if k in d}))' "$SNAPSHOT" 2>/dev/null)"
    if [[ -n "$restore" ]]; then
      req PUT /admin/content/settings "$restore"
      check 'settings restored to the snapshot' 200 "$CODE"
    else
      say '  [FAIL] the settings snapshot was unreadable, so staging keeps what this run wrote'
      FAILED=$((FAILED + 1))
    fi
  elif [[ "$KEEP_SETTINGS" == 1 ]]; then
    say '  KEEP_SETTINGS=1: generation_enabled and the approved domain stay as written'
  fi

  if [[ "$SCRUB" == 1 && -n "$ARTICLE_ID" ]]; then
    d1 "DELETE FROM content_article_revisions WHERE article_id='$(sqlq "$ARTICLE_ID")'" >/dev/null
    d1 "DELETE FROM content_reviews WHERE article_id='$(sqlq "$ARTICLE_ID")'" >/dev/null
    d1 "DELETE FROM content_media WHERE article_id='$(sqlq "$ARTICLE_ID")'" >/dev/null
    d1 "DELETE FROM content_publication_jobs WHERE article_id='$(sqlq "$ARTICLE_ID")'" >/dev/null
  fi
  if [[ "$SCRUB" == 1 ]]; then
    [[ -n "$ARTICLE_ID" ]] && d1 "DELETE FROM blog_posts WHERE id=(SELECT blog_post_id FROM content_articles WHERE id='$(sqlq "$ARTICLE_ID")')" >/dev/null
    [[ -n "$ARTICLE_ID" ]] && d1 "DELETE FROM content_articles WHERE id='$(sqlq "$ARTICLE_ID")'" >/dev/null
    [[ -n "$JOB_ID" ]] && d1 "DELETE FROM content_generation_jobs WHERE id='$(sqlq "$JOB_ID")'" >/dev/null
    [[ -n "$TOPIC_ID" ]] && d1 "DELETE FROM content_research_sources WHERE topic_id='$(sqlq "$TOPIC_ID")'" >/dev/null
    [[ -n "$TOPIC_ID" ]] && d1 "DELETE FROM content_topics WHERE id='$(sqlq "$TOPIC_ID")'" >/dev/null
    say '  SCRUB=1: topic, job, article, revision and blog_posts rows deleted'
  else
    say '  content rows kept for review (topic/draft survive this run; SCRUB=1 deletes them)'
  fi

  if [[ "$CREATED_USER" == 1 && "$KEEP_QA_USER" != 1 ]]; then
    req POST /auth/logout '' >/dev/null
    d1 "DELETE FROM auth_sessions WHERE user_id='$(sqlq "$QA_USER_ID")'" >/dev/null
    d1 "DELETE FROM user_credentials WHERE user_id='$(sqlq "$QA_USER_ID")'" >/dev/null
    d1 "DELETE FROM admin_user_roles WHERE user_id='$(sqlq "$QA_USER_ID")'" >/dev/null
    d1 "DELETE FROM users WHERE id='$(sqlq "$QA_USER_ID")'" >/dev/null
    left="$(d1val "SELECT COUNT(*) FROM users WHERE email='$(sqlq "$ADMIN_EMAIL")'")"
    check 'the QA identity is gone' 0 "$left"
  elif [[ "$CREATED_USER" == 1 ]]; then
    say '  KEEP_QA_USER=1: the disposable admin remains in D1 — remove it with scripts/purge-qa-identities.sh'
  fi

  fi

  if [[ -n "$SIM_PID" ]]; then
    kill -TERM -- "-$SIM_PID" >/dev/null 2>&1 || kill -TERM "$SIM_PID" >/dev/null 2>&1
    for _ in 1 2 3 4 5; do kill -0 "$SIM_PID" >/dev/null 2>&1 || break; sleep 1; done
    kill_tree "$SIM_PID"
    # `npx wrangler dev` forks a wrapper that outlives a group kill, and workerd gets a
    # session of its own from setsid, so neither the port nor the persist path is left
    # in its argv to match on. Anything still rooted in worker/ after the tree is dead
    # belongs to this sim, because this script is the only thing that runs wrangler here.
    pkill -KILL -f "persist-to ${WORK}" >/dev/null 2>&1
    for orphan in $(pgrep -f 'workerd serve' 2>/dev/null); do
      [[ "$(readlink "/proc/$orphan/cwd" 2>/dev/null)" == "$WORKER_DIR" ]] && kill -KILL "$orphan" >/dev/null 2>&1
    done
    for orphan in $(pgrep -f "wrangler dev --local --port ${PORT}" 2>/dev/null); do
      kill -KILL "$orphan" >/dev/null 2>&1
    done
    left="$(ss -ltn 2>/dev/null | grep -c ":${PORT}\b")"
    [[ "$left" == 0 ]] || say '  [FAIL] something is still listening on the sim port'
    [[ "${QA_KEEP_LOG:-0}" == 1 && -s "$SIM_LOG" ]] && { say '--- sim log ---'; tail -15 "$SIM_LOG"; }
  fi
  if [[ "$STOPPED_RUNNER" == 1 ]]; then
    systemctl start restnest-content-runner.service >/dev/null 2>&1 \
      && say '  the installed runner is polling again' \
      || say '  [FAIL] restnest-content-runner.service was stopped and could not be restarted — start it by hand'
  fi
  rm -rf "$WORK"; rm -f "$JAR" "$SNAPSHOT"
  if [[ $rc -ne 0 && $FAILED -eq 0 ]]; then FAILED=$((FAILED + 1)); observe 'exit code' "$rc"; fi
  printf '\nRESULT %s\n' "$([[ $FAILED -eq 0 ]] && printf 'PASS (0 failures)' || printf 'FAIL (%s)' "$FAILED")"
  exit $((FAILED > 0 ? 1 : 0))
}
trap cleanup EXIT INT TERM

# ============================================================================
head2 "target $TARGET · database $DATABASE · base $BASE"
say "  qa admin      $ADMIN_EMAIL (password generated here, not printed)"
say "  started       $STARTED_AT"
[[ "$DRY_RUN" == 1 ]] && say '  DRY_RUN=1 — every step prints, nothing is written'

if [[ "$TARGET" == staging && "$DRY_RUN" != 1 && -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  # This box has no stored wrangler login — measured: a remote `wrangler d1 execute`
  # from a non-interactive shell answers "it's necessary to set a CLOUDFLARE_API_TOKEN".
  # So staging needs the token here, and a piped ssh session cannot type it: run the
  # script under `ssh -t` (or export the token) for the staging target.
  if [[ -t 0 ]]; then
    read -rsp 'Cloudflare API token (D1 execute on restnest-staging, input hidden): ' CLOUDFLARE_API_TOKEN
    echo
    export CLOUDFLARE_API_TOKEN
  else
    refuse 'no CLOUDFLARE_API_TOKEN in the environment and no terminal to type it into — run: ssh -t restnest bash /root/restnest-main/scripts/qa-first-draft.sh'
  fi
fi

if [[ "${DEPLOY:-0}" == 1 && "$TARGET" == staging && "$DRY_RUN" != 1 ]]; then
  # A queue that runs the old bundle proves nothing about the code in this repo.
  # The token above is exported, so deploy-worker.sh publishes without asking
  # twice, and its own probes decide whether the new bundle actually took.
  head2 'deploy the Worker (DEPLOY=1)'
  if ( cd "$REPO" && bash scripts/deploy-worker.sh ) 2>&1 | sed 's/^/  deploy| /'; then
    say '  [ok  ] the deployed bundle passed its own probes'
  else
    refuse 'deploy-worker.sh failed — a draft from the old bundle would not test this code'
  fi
fi

if [[ "$TARGET" == sim ]]; then
  head2 'sim: copy the local state and apply the content migration to the copy'
  [[ -d "$WORKER_DIR/.wrangler/state" ]] || refuse 'no worker/.wrangler/state to copy; run one `wrangler d1 execute --local` first'
  cp -a "$WORKER_DIR/.wrangler/state" "$STATE_DIR" || refuse 'could not copy the local sim state'
  # Both content files: 0009 is the index change that lets a topic whose job
  # already ended be queued again, and a sim without it cannot show that.
  for migration in 0008_content_automation.sql 0009_content_job_requeue.sql; do
    ( cd "$WORKER_DIR" && npx wrangler d1 execute "$DATABASE" --local --persist-to "$STATE_DIR" \
        --file="migrations/$migration" ) >/dev/null 2>&1 \
      || refuse "the copied database refused migration $migration"
  done
  check 'content tables in the copy' 9 "$(d1val "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name LIKE 'content_%'")"
  # Two runners cannot race for one queued job: if the installed service is alive it
  # would claim the sim's job and post a draft built from the sim's prompt. Stopping
  # it is recorded rather than trapped, because cleanup owns the EXIT trap.
  if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet restnest-content-runner.service 2>/dev/null; then
    say '  the installed runner is active; stopping it for the sim run and restarting it afterwards'
    systemctl stop restnest-content-runner.service && STOPPED_RUNNER=1
  fi
  ( cd "$WORKER_DIR" && setsid npx wrangler dev --local --port "$PORT" --ip 127.0.0.1 \
      --persist-to "$STATE_DIR" --var "HUDS_RUNNER_TOKEN:$RUNNER_TOKEN" >"$SIM_LOG" 2>&1 ) &
  SIM_PID=$!
  for _ in $(seq 1 90); do
    [[ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' "$BASE/health")" == 200 ]] && break
    sleep 1
  done
  check 'sim health' 200 "$(curl -s -m 5 -o /dev/null -w '%{http_code}' "$BASE/health")"
  # Anything queued in the developer copy would win the claim ahead of this topic.
  d1 "UPDATE content_generation_jobs SET status='failed', last_error='released by qa-first-draft', updated_at='${NOW:-$STARTED_AT}' WHERE status IN ('queued','running');" >/dev/null
fi

# --- 1. is the queue reachable and authenticated at all? ---------------------
head2 'preflight: the queue routes answer'
if [[ "$DRY_RUN" == 1 ]]; then
  say '  [dry ] POST /admin/content/jobs/claim with a throwaway bearer, expecting 401'
else
  anon POST /admin/content/jobs/claim 'definitely-not-the-token' '{}'
  if [[ "$CODE" == 503 ]]; then
    refuse 'the Worker has no HUDS_RUNNER_TOKEN secret (503 runner_not_configured); set it with npx wrangler secret put HUDS_RUNNER_TOKEN'
  elif [[ "$CODE" != 401 ]]; then
    refuse "the claim route answered $CODE instead of 401; the runner contract is not what this script assumes"
  else
    check 'a wrong runner bearer is rejected' 401 "$CODE"
  fi
fi

# --- 2. a disposable admin ---------------------------------------------------
head2 'create the disposable QA admin'
NOW="$(date -u +%Y-%m-%dT%H:%M:%S).000Z"
QA_USER_ID="$(node -e 'console.log(require("crypto").randomUUID())')"
if [[ "$DRY_RUN" == 1 ]]; then
  say '  [dry ] INSERT users / user_credentials / admin_user_roles (super_admin)'
  CREATED_USER=0
else
  HASH="$( cd "$WORKER_DIR" && ADMIN_PASS="$ADMIN_PASS" node --input-type=module -e '
import { hashPassword } from "./src/auth-utils.mjs";
process.stdout.write(await hashPassword(process.env.ADMIN_PASS));
')" || refuse 'worker/src/auth-utils.mjs could not hash the password'
  [[ "${#HASH}" -gt 40 ]] || refuse "hashPassword produced nothing usable (${#HASH} characters)"
  say "  password hash: ${HASH%%\$*}\$… (format only)"
  d1 "INSERT OR REPLACE INTO users (id, email, role, created_at, updated_at) VALUES ('$QA_USER_ID','$(sqlq "$ADMIN_EMAIL")','user','$NOW','$NOW');" >/dev/null \
    || FAILED=$((FAILED + 1))
  d1 "INSERT OR REPLACE INTO user_credentials (user_id, password_hash, password_updated_at, created_at, updated_at) VALUES ('$QA_USER_ID','$(sqlq "$HASH")','$NOW','$NOW','$NOW');" >/dev/null \
    || FAILED=$((FAILED + 1))
  d1 "INSERT OR REPLACE INTO admin_user_roles (user_id, email, role, updated_at) VALUES ('$QA_USER_ID','$(sqlq "$ADMIN_EMAIL")','super_admin','$NOW');" >/dev/null \
    || FAILED=$((FAILED + 1))
  CREATED_USER=1
  check 'the row landed in D1' 1 "$(d1val "SELECT COUNT(*) FROM users WHERE id='$QA_USER_ID'")"
fi

head2 'log in for a session cookie'
if [[ "$DRY_RUN" == 1 ]]; then
  say '  [dry ] POST /auth/login then GET /auth/me'
else
  req POST /auth/login "{\"email\":\"$(sqlq "$ADMIN_EMAIL")\",\"password\":\"$(sqlq "$ADMIN_PASS")\"}"
  check 'login' 200 "$CODE"
  check 'a session cookie was minted' 1 "$(grep -c restnest_session "$JAR")"
  req GET /auth/me ''
  check 'GET /auth/me accepts it' 200 "$CODE"
fi

# --- 3. snapshot, then write, the settings ----------------------------------
head2 'content settings: snapshot, then one approved domain'
if [[ "$DRY_RUN" == 1 ]]; then
  say "  [dry ] PUT approved_source_domains=[$APPROVED_DOMAIN] generation_enabled=true preferred_word_count=$WORD_COUNT"
else
  req GET /admin/content/settings ''
  check 'settings readable' 200 "$CODE"
  if printf '%s' "$BODY" | python3 -c 'import json, sys
json.dump(json.load(sys.stdin)["settings"], open(sys.argv[1], "w"))' "$SNAPSHOT" 2>/dev/null; then
    SETTINGS_READ=1
    python3 -c 'import json, sys
d = json.load(open(sys.argv[1]))
for key in ("generation_enabled", "approved_source_domains", "preferred_word_count", "weekly_target"):
    print("  was: %-24s %s" % (key, d.get(key)))' "$SNAPSHOT"
  else
    say '  [FAIL] the settings response carried no settings object to snapshot'
    FAILED=$((FAILED + 1))
  fi
  req PUT /admin/content/settings "$(python3 -c 'import json,sys
print(json.dumps({"approved_source_domains": [sys.argv[1]], "generation_enabled": True,
                  "preferred_word_count": int(sys.argv[2]), "weekly_target": 1}))' "$APPROVED_DOMAIN" "$WORD_COUNT")"
  check 'settings write accepted' 200 "$CODE"
  check 'generation_enabled is now true' True "$(printf '%s' "$BODY" | pick 'd["settings"]["generation_enabled"]')"
  check 'the domain is stored canonical' "['$APPROVED_DOMAIN']" "$(printf '%s' "$BODY" | pick 'd["settings"]["approved_source_domains"]')"
  check 'ADR-004 still holds' True "$(printf '%s' "$BODY" | pick 'd["settings"]["approval_required"]')"
fi

# --- 4. the topic, with sources this script has just verified live ----------
head2 'verify the research sources answer, then file the topic'
verified_source() { # <url> -> 0 when the page really loads
  local code
  code="$(curl -s -o /dev/null -m 25 -L -w '%{http_code}' "$1")"
  [[ "$code" == 2* || "$code" == 3* ]] && { say "  [ok  ] $code $1"; return 0; }
  say "  [FAIL] $code $1"
  return 1
}
if [[ "$DRY_RUN" == 1 ]]; then
  say "  [dry ] curl -L each source URL, then POST /admin/content/topics"
else
  SOURCES_OK=1
  verified_source "$SOURCE_1_URL" || SOURCES_OK=0
  verified_source "$SOURCE_2_URL" || SOURCES_OK=0
  [[ "$SOURCES_OK" == 1 ]] || refuse 'a source URL did not answer; a "verified" stamp would have been a lie'

  TOPIC_JSON="$(python3 - "$TOPIC_TITLE" "$TOPIC_DESCRIPTION" "$TOPIC_KEYWORD" "$TOPIC_SUPPORTING" \
      "$TOPIC_INTENT" "$TOPIC_DESTINATION" "$WORD_COUNT" "$SOURCE_1_URL" "$SOURCE_1_TITLE" "$SOURCE_1_CLAIM" \
      "$SOURCE_2_URL" "$SOURCE_2_TITLE" "$SOURCE_2_CLAIM" <<'PY'
import json, sys
t, d, k, s, intent, dest, words, u1, ti1, c1, u2, ti2, c2 = sys.argv[1:14]
print(json.dumps({
    "title": t,
    "description": d.replace("WORDCOUNT", words),
    "targetKeyword": k,
    "supportingKeywords": [x.strip() for x in s.split(",") if x.strip()],
    "searchIntent": intent,
    "destination": dest,
    "sources": [
        {"url": u1, "title": ti1, "publisher": "Province of British Columbia", "claimSummary": c1},
        {"url": u2, "title": ti2, "publisher": "Province of British Columbia", "claimSummary": c2},
    ],
}))
PY
)"
  req POST /admin/content/topics "$TOPIC_JSON"
  check 'topic created' 201 "$CODE"
  TOPIC_ID="$(printf '%s' "$BODY" | pick 'd["topicId"]')"
  [[ "$TOPIC_ID" =~ ^[0-9a-f-]{36}$ ]] || refuse "no usable topicId in the response"
  check 'nothing was held back' '[]' "$(printf '%s' "$BODY" | pick 'd["warnings"]')"
  check 'both sources stored as verified' 2 \
    "$(d1val "SELECT COUNT(*) FROM content_research_sources WHERE topic_id='$TOPIC_ID' AND verification_status='verified'")"
  observe 'topicId' "$TOPIC_ID"
fi

# --- 5. queue it -------------------------------------------------------------
head2 'queue the generation job'
if [[ "$DRY_RUN" == 1 ]]; then
  say '  [dry ] POST /admin/content/generate {"topicId": …}, expecting 202 + jobId'
else
  req POST /admin/content/generate "{\"topicId\":\"$TOPIC_ID\"}"
  check 'generate accepted' 202 "$CODE"
  JOB_ID="$(printf '%s' "$BODY" | pick 'd["jobId"]')"
  [[ "$JOB_ID" =~ ^[0-9a-f-]{36}$ ]] || refuse "no usable jobId in the response"
  observe 'jobId' "$JOB_ID"
  check 'the topic moved IDEA -> PLANNED' PLANNED \
    "$(d1val "SELECT status FROM content_topics WHERE id='$TOPIC_ID'")"
  # The job has to be *live* — queued, or already claimed. On the box with the
  # runner installed the second reading regularly wins: the unit polls every 20 s
  # and this D1 read happens a statement later, so the job can already be `running`
  # here. That is the outcome the wait below is working towards, so failing it would
  # turn a healthy queue into a red run — which is exactly what happened on the
  # first staging draft. Anything else means the row never entered the queue.
  JOB_NOW="$(d1val "SELECT status FROM content_generation_jobs WHERE id='$JOB_ID'")"
  case "$JOB_NOW" in queued|running) JOB_LIVE=1 ;; *) JOB_LIVE=0 ;; esac
  check 'the job is live in the queue' 1 "$JOB_LIVE"
  [[ "$JOB_NOW" == running ]] && say "            it is already $JOB_NOW: the runner claimed it before this read"
  # The runner takes the oldest queued job, so anything already in the queue on this
  # database is served before ours and eats into WAIT_SECONDS. Say so rather than
  # letting a slow wait look like a broken runner.
  req GET '/admin/content/jobs?limit=50' ''
  AHEAD="$(printf '%s' "$BODY" | pick 'len([j for j in d["jobs"] if j["id"]!="'"$JOB_ID"'" and j["status"] in ("queued","running")])')"
  if [[ "$AHEAD" == 0 ]]; then
    check 'nothing is queued ahead of it' 0 "$AHEAD"
  else
    observe 'other jobs ahead of it' "$AHEAD — the runner works oldest first, so allow for them"
  fi
fi

# --- 6. the draft ------------------------------------------------------------
if [[ "$TARGET" == sim && "$DRY_RUN" != 1 ]]; then
  head2 'run the runner against the sim (this makes the model call)'
  # Up to three passes, because a draft whose JSON does not parse goes back to the
  # queue for another attempt -- measured 2026-12-04: the same brief returned valid
  # JSON on one sample and prose-wrapped output on the next, and the second one was
  # re-queued with last_error="provider output was not valid JSON". The installed
  # service gets those retries from its own 20 s poll; here the script has to ask.
  for pass in 1 2 3; do
    PASS_STATUS="$(d1val "SELECT status FROM content_generation_jobs WHERE id='$JOB_ID'")"
    [[ "$PASS_STATUS" == success || "$PASS_STATUS" == failed ]] && break
    say "  pass $pass: the job is ${PASS_STATUS:-unknown}"
    # RUNNER_HERMES_KEY is required by readConfig in http mode, and the proxy attaches
    # the account's own credential regardless of the value, so a placeholder is honest
    # here and keeps a real key out of this process.
    ( cd "$REPO" && RUNNER_API_ORIGIN="$BASE" RUNNER_TOKEN="$RUNNER_TOKEN" RUNNER_MODE=http \
        RUNNER_HERMES_KEY="${RUNNER_HERMES_KEY:-sim-placeholder}" \
        RUNNER_HERMES_URL="${RUNNER_HERMES_URL:-http://127.0.0.1:8645/v1/chat/completions}" \
        RUNNER_HERMES_MODEL="${RUNNER_HERMES_MODEL:-upstage/solar-mini-4-5:free}" \
        RUNNER_WORK_DIR="$WORK/runner" node "$RUNNER_SCRIPT" --once ) 2>&1 | sed 's/^/  runner| /'
  done
elif [[ "$DRY_RUN" != 1 ]]; then
  head2 "wait for the installed runner (poll ${POLL_SECONDS}s, up to ${WAIT_SECONDS}s)"
  deadline=$(( $(date +%s) + WAIT_SECONDS ))
  while :; do
    JOB_STATUS="$(d1val "SELECT status FROM content_generation_jobs WHERE id='$JOB_ID'")"
    ATTEMPTS="$(d1val "SELECT attempt_count FROM content_generation_jobs WHERE id='$JOB_ID'")"
    printf '  %s job=%s attempts=%s\n' "$(date -u +%T)" "${JOB_STATUS:-?}" "${ATTEMPTS:-?}"
    [[ "$JOB_STATUS" == success || "$JOB_STATUS" == failed ]] && break
    [[ $(date +%s) -ge $deadline ]] && { say "  [FAIL] the job is still ${JOB_STATUS:-unknown} after ${WAIT_SECONDS}s"; FAILED=$((FAILED + 1)); break; }
    sleep "$POLL_SECONDS"
  done
fi

if [[ "$DRY_RUN" != 1 ]]; then
  head2 'what the queue now says'
  req GET '/admin/content/jobs?limit=5' ''
  check 'the panel can read the queue' 200 "$CODE"
  JOB_STATUS="$(printf '%s' "$BODY" | pick '([j for j in d["jobs"] if j["id"]=="'"$JOB_ID"'"] + [{"status":"gone"}])[0]["status"]')"
  check 'the job finished' 'success' "$JOB_STATUS"
  say "  job:    status=$JOB_STATUS attempts=$(printf '%s' "$BODY" | pick '([j for j in d["jobs"] if j["id"]=="'"$JOB_ID"'"]+[{}])[0].get("attempt_count")') model=$(printf '%s' "$BODY" | pick '([j for j in d["jobs"] if j["id"]=="'"$JOB_ID"'"]+[{}])[0].get("model")') provider=$(printf '%s' "$BODY" | pick '([j for j in d["jobs"] if j["id"]=="'"$JOB_ID"'"]+[{}])[0].get("provider")')"
  say "  cost:   tokens=$(printf '%s' "$BODY" | pick '([j for j in d["jobs"] if j["id"]=="'"$JOB_ID"'"]+[{}])[0].get("token_usage")') estimated=$(printf '%s' "$BODY" | pick '([j for j in d["jobs"] if j["id"]=="'"$JOB_ID"'"]+[{}])[0].get("estimated_cost")')"
  LAST_ERROR="$(printf '%s' "$BODY" | pick '([j for j in d["jobs"] if j["id"]=="'"$JOB_ID"'"]+[{}])[0].get("last_error")')"
  if [[ "$LAST_ERROR" != "None" && -n "$LAST_ERROR" ]]; then
    say "  last_error: $LAST_ERROR"
    case "$LAST_ERROR" in
      *'not valid JSON'*)
        say '            the model answered, but not as the strict JSON the contract asks for;'
        say '            the job returned to the queue for another attempt rather than storing prose.' ;;
      *'no content'*)
        say '            the model answered with an empty message; a larger token budget is the usual fix.' ;;
    esac
  fi

  head2 'the draft itself'
  ARTICLE_ID="$(d1val "SELECT id FROM content_articles WHERE generated_by_job_id='$JOB_ID' ORDER BY created_at DESC LIMIT 1")"
  [[ -n "$ARTICLE_ID" ]] || { say '  [FAIL] no article row was written for this job'; FAILED=$((FAILED + 1)); }
  if [[ -n "$ARTICLE_ID" ]]; then
    req GET "/admin/content/articles/$ARTICLE_ID" ''
    check 'article readable through the panel route' 200 "$CODE"
    say "  title:  $(printf '%s' "$BODY" | pick 'd["article"]["title"]')"
    say "  slug:   $(printf '%s' "$BODY" | pick 'd["article"]["slug"]')"
    say "  words:  $(printf '%s' "$BODY" | pick 'len(d["article"]["body"].split())')"
    say "  excerpt: $(printf '%s' "$BODY" | pick 'd["article"]["excerpt"][:110]')"
    say "  checks: $(printf '%s' "$BODY" | pick '[(c["name"], c["passed"]) for c in d["article"]["validation_report"]["checks"]]')"
    say "  warn:   $(printf '%s' "$BODY" | pick 'd["article"]["validation_report"]["warnings"]')"
    ARTICLE_STATUS="$(printf '%s' "$BODY" | pick 'd["article"]["status"]')"
    case "$ARTICLE_STATUS" in
      READY_FOR_REVIEW)
        check 'the draft awaits a human' 'READY_FOR_REVIEW' "$ARTICLE_STATUS" ;;
      FAILED_VALIDATION)
        # The queue, the model call and the write-back all worked; the prose did not
        # clear the checks. Reporting that as a script failure would hide the win.
        say '  [note] the draft landed as FAILED_VALIDATION, not READY_FOR_REVIEW:'
        say "         $(printf '%s' "$BODY" | pick '[c["detail"] for c in d["article"]["validation_report"]["checks"] if not c["passed"]]')"
        ;;
      *) check 'the draft awaits a human' 'READY_FOR_REVIEW' "$ARTICLE_STATUS" ;;
    esac
    check 'a revision was recorded' 1 \
      "$(printf '%s' "$BODY" | pick 'len(d["article"]["content_article_revisions"])')"
    check 'its sources travelled with it' 2 \
      "$(printf '%s' "$BODY" | pick 'len(d["article"]["content_research_sources"])')"

    # ADR-004, asserted against storage rather than against the response: nothing
    # in the automation path may publish.
    head2 'ADR-004 invariants'
    check 'blog_posts row is a Draft' 'Draft' \
      "$(d1val "SELECT status FROM blog_posts WHERE id=(SELECT blog_post_id FROM content_articles WHERE id='$ARTICLE_ID')")"
    check 'blog_posts published_at is NULL' '' \
      "$(d1val "SELECT COALESCE(publish_date,'') FROM blog_posts WHERE id=(SELECT blog_post_id FROM content_articles WHERE id='$ARTICLE_ID')")"
    check 'nothing approved the article' '' "$(d1val "SELECT COALESCE(approved_by,'') FROM content_articles WHERE id='$ARTICLE_ID'")"
    check 'the topic did not run past PLANNED' 'PLANNED' "$(d1val "SELECT status FROM content_topics WHERE id='$TOPIC_ID'")"
  fi

  # 0009's reason for existing: before it, a topic with one finished job answered
  # 500 enqueue_failed to every further Generate click, because the idempotency key
  # stayed reserved by a row that was never going to move again.
  head2 'the same topic can be queued a second time'
  INDEX_SQL="$(d1val "SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_content_jobs_idempotency'")"
  case "$INDEX_SQL" in
    *"'queued', 'running'"*) check 'the key is unique only while pending' 1 1 ;;
    *) check 'the key is unique only while pending' 1 "0 — $INDEX_SQL" ;;
  esac
  if [[ "$TARGET" == sim ]]; then
    req POST /admin/content/generate "{\"topicId\":\"$TOPIC_ID\"}"
    check 'a finished job does not answer 500' ok "$( [[ "$CODE" == 200 || "$CODE" == 202 ]] && echo ok || echo "$CODE" )"
    SECOND_JOB_ID="$(printf '%s' "$BODY" | pick 'd["jobId"]')"
    [[ -n "$SECOND_JOB_ID" ]] && d1 "DELETE FROM content_generation_jobs WHERE id='$(sqlq "$SECOND_JOB_ID")'" >/dev/null
  else
    # Deliberately not POSTed on staging: a second accepted queue entry is claimed
    # by the live runner inside one poll and spends a model call on a draft nobody
    # asked for. The index predicate above is the same fact, read from storage.
    say '  [note] the POST itself is left untested here: the installed runner would claim that job and spend a second draft'
  fi

  if [[ "$TARGET" == staging ]]; then
    head2 'the runner and the proxy'
    say "  units: restnest-content-runner=$(systemctl is-active restnest-content-runner.service 2>/dev/null) restnest-hermes-proxy=$(systemctl is-active restnest-hermes-proxy.service 2>/dev/null)"
    journalctl -u restnest-content-runner.service --since "$JOURNAL_SINCE" --no-pager -o short-iso 2>/dev/null \
      | tail -12 | sed 's/^/  journal| /'
    journalctl -u restnest-hermes-proxy.service --since "$JOURNAL_SINCE" --no-pager -o short-iso 2>/dev/null \
      | tail -3 | sed 's/^/  journal| /'
  fi
fi

if [[ "$DRY_RUN" == 1 ]]; then
  say ''
  say '  DRY_RUN: staging D1 and the queue were not touched.'
fi
say "  topic=$TOPIC_ID job=$JOB_ID article=${ARTICLE_ID:-none}"
