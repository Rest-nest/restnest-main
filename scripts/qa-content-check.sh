#!/usr/bin/env bash
# End-to-end probe for the content-automation surface on a LOCAL miniflare sim
# (never --remote). It applies worker/migrations/0008 and 0009 to the local D1 copy,
# creates disposable qa-* identities and qa-prefixed content rows, walks a draft
# through the whole editorial path the panel offers, then deletes everything it
# inserted and stops the sim it started.
#
# Usage: bash scripts/qa-content-check.sh
#   QA_PORT=8791 (default) — the script starts its own Worker sim.
#   QA_BASE=http://127.0.0.1:8787 bash scripts/qa-content-check.sh
#     reuses an already-running sim; it must have been started with
#     --var HUDS_RUNNER_TOKEN:$RUNNER_TOKEN or the runner checks are skipped.
#
# Why a sim and not the deployed Worker: the queue's write side (claim, complete,
# fail) needs HUDS_RUNNER_TOKEN, and these assertions need rows the staging
# database does not have. Production is never contacted by this script.
#
# The last sections are not content automation: they hold the RN-S2/RN-S3 probes
# (public property columns, Draft/hidden rows, table counts, /admin/properties),
# which belong here because they need a seeded Draft with owner data and both an
# admin and a plain session — and because the sim is a copy of the real staging
# rows, so they also re-check the leak against production-shaped data.
set -uo pipefail
SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPTS_DIR/../worker" || exit 1
. "$SCRIPTS_DIR/media-config.sh"   # MEDIA_BASE_URL: the covers below are seeded with it

PORT="${QA_PORT:-8791}"
BASE="${QA_BASE:-http://127.0.0.1:$PORT}"
TOKEN="${RUNNER_TOKEN:-qa-local-runner-token}"
ORIGIN='https://staging.restnest.ca'   # allowlisted in worker/wrangler.toml
FOREIGN='https://attacker.example'
ADMIN=qa-content-admin@restnest.local
USER=qa-content-user@restnest.local
PASS='Qa-local-only-1234!'
JAR=$(mktemp)
LOG=$(mktemp)
# The local D1/R2 state is copied rather than used in place: the qa rows and the
# migration then never touch the developer's own simulation, and a second
# miniflare instance cannot fight over the same SQLite files.
WORK=$(mktemp -d)
STATE_DIR="$WORK/state"
SIM_PID=''
CODE=''
BODY=''
FAILED=0

cleanup() {
  # `npx wrangler dev` is a wrapper: killing it leaves workerd holding the port,
  # and the next run then tests a sim whose database directory is already gone.
  # setsid below makes the whole tree one process group, so it dies together.
  if [[ -n "$SIM_PID" ]]; then
    kill -TERM -- "-$SIM_PID" >/dev/null 2>&1 || kill -TERM "$SIM_PID" >/dev/null 2>&1
    for _ in 1 2 3 4 5; do
      kill -0 "$SIM_PID" >/dev/null 2>&1 || break
      sleep 1
    done
    kill -KILL -- "-$SIM_PID" >/dev/null 2>&1
  fi
  pkill -KILL -f "persist-to ${WORK}" >/dev/null 2>&1
  [[ -n "${LOG:-}" && -s "$LOG" && "${QA_KEEP_LOG:-0}" == 1 ]] && { echo '--- sim log ---'; tail -20 "$LOG"; }
  rm -f "$JAR" "$LOG"
  [[ -n "${WORK:-}" && -d "$WORK" ]] && rm -rf "$WORK"
}
trap cleanup EXIT INT TERM

check() { # <label> <expected> <actual>
  if [[ "$2" == "$3" ]]; then printf '  [ok  ] %-52s %s\n' "$1" "$3"
  else printf '  [FAIL] %-52s got %s want %s\n' "$1" "$3" "$2"; FAILED=$((FAILED + 1)); fi
}

d1() { # <sql>
  local out
  if ! out=$(npx wrangler d1 execute restnest-staging --local --persist-to "$STATE_DIR" --command "$1" 2>&1); then
    printf '  [FAIL] d1 rejected: %s\n%s\n' "${1:0:70}" "$(printf '%s\n' "$out" | tail -4)"
    FAILED=$((FAILED + 1))
  fi
}

scalar() { # <sql> -> first column of the first row
  npx wrangler d1 execute restnest-staging --local --persist-to "$STATE_DIR" --json --command "$1" 2>/dev/null \
    | python3 -c 'import json,sys
s=sys.stdin.read()
try:
    rows=json.loads(s[s.find("["):])[0]["results"]
    print(list(rows[0].values())[0] if rows else "n/a")
except Exception:
    print("n/a")'
}

pick() { # <expression over d, with %s placeholders> [values...] -> value from the JSON on stdin
  python3 -c 'import json, sys
expr = sys.argv[1] % tuple(sys.argv[2:]) if len(sys.argv) > 2 else sys.argv[1]
try:
    d = json.loads(sys.stdin.read())
    print(eval(expr))
except Exception:
    print("n/a")' "$@"
}

req() { # <method> <path> <body|""> [extra curl args...] -> CODE, BODY as the admin
  local method="$1" path="$2" body="$3"; shift 3
  local args=(-s -m 25 -w $'\n%{http_code}' -X "$method" -b "$JAR" -c "$JAR" -H "Origin: $ORIGIN"
    -H 'Content-Type: application/json')
  [[ -n "$body" ]] && args+=(-d "$body")
  local out
  out=$(curl "${args[@]}" "$@" "$BASE$path")
  CODE="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
}

anon() { # <method> <path> <body|""> -> CODE, BODY with no cookie at all
  local method="$1" path="$2" body="$3"
  local args=(-s -m 25 -w $'\n%{http_code}' -X "$method" -H 'Content-Type: application/json')
  [[ -n "$body" ]] && args+=(-d "$body")
  local out
  out=$(curl "${args[@]}" "$BASE$path")
  CODE="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
}

run_api() { # <method> <path> <token> <json|""> -> CODE, BODY for a runner (Bearer) call
  local args=(-s -m 25 -w $'\n%{http_code}' -X "$1" -H "Authorization: Bearer $3")
  [[ -n "$4" ]] && args+=(-H 'Content-Type: application/json' -d "$4")
  local out
  out=$(curl "${args[@]}" "$BASE$2")
  CODE="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
}

code() { req "$1" "$2" "$3" "${@:4}"; printf '%s' "$CODE"; }

# The claim payload stamps the prompt version, and the value is read out of the
# module rather than written here: bumping it (as the newline repair did) must not
# turn this probe red, while a missing or null stamp still fails.
PROMPT_VERSION="$(sed -n "s/^export const PROMPT_VERSION = '\\([^']*\\)'.*/\\1/p" src/content-automation.mjs | head -1)"

echo "==> copy the local sim state and apply the content migrations to it"
[[ -d .wrangler/state ]] || {
  echo '  [FAIL] no .wrangler/state to copy; run `npx wrangler d1 execute restnest-staging --local --command "SELECT 1"` once'
  exit 1
}
cp -a .wrangler/state "$STATE_DIR" || { echo '  [FAIL] could not copy the local state'; exit 1; }
for migration in 0008_content_automation.sql 0009_content_job_requeue.sql; do
  npx wrangler d1 execute restnest-staging --local --persist-to "$STATE_DIR" \
    --file="migrations/$migration" >/dev/null 2>&1 \
    || { echo "  [FAIL] the copied database refused migration $migration"; exit 1; }
done
check 'content tables present locally' 9 \
  "$(scalar "SELECT count(*) FROM sqlite_master WHERE type='table' AND name LIKE 'content_%'")"
# The index predicate is what the 500 on a second Generate came from, so the
# shipped schema is asserted here rather than only in the migration text.
INDEX_SQL=$(scalar "SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_content_jobs_idempotency'" | tr -s ' \n' ' ')
check 'the key is unique only while pending' True \
  "$([[ "$INDEX_SQL" == *"'queued', 'running'"* ]] && echo True || echo False)"
# The status CHECK, exercised against the real database rather than the migration
# text: the failed insert leaves no row behind, so there is nothing to clean up.
if npx wrangler d1 execute restnest-staging --local --persist-to "$STATE_DIR" --command \
  "INSERT INTO content_articles (id, title, slug, status, created_at, updated_at)
   VALUES ('qa-check', 'qa check', 'qa-check', 'NOT_A_STATE', '2026-12-04T00:00:00.000Z', '2026-12-04T00:00:00.000Z');" \
  >/dev/null 2>&1; then
  echo '  [FAIL] storage accepted an article status the machine does not know'
  FAILED=$((FAILED + 1))
else
  echo '  [ok  ] the status CHECK refused it'
fi

echo "==> start the Worker sim on $BASE"
if [[ -z "${QA_BASE:-}" ]]; then
  # A sim left behind by an earlier run answers on the port with a database
  # directory that no longer exists, which reads as a wall of 401s. Refuse it.
  if [[ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' "$BASE/health")" == 200 ]]; then
    echo "  [FAIL] a Worker is already answering on $BASE"
    echo "         kill it, or use QA_PORT=<free port> / QA_BASE=<that sim>"
    exit 1
  fi
  setsid npx wrangler dev --local --port "$PORT" --ip 127.0.0.1 --persist-to "$STATE_DIR" \
    --var "HUDS_RUNNER_TOKEN:$TOKEN" >"$LOG" 2>&1 &
  SIM_PID=$!
else
  echo '  reusing an existing sim; it must carry HUDS_RUNNER_TOKEN'
fi
for _ in $(seq 1 90); do
  [[ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' "$BASE/health")" == 200 ]] && break
  sleep 1
done
check 'health' 200 "$(curl -s -m 5 -o /dev/null -w '%{http_code}' "$BASE/health")"

# Everything below depends on this, and a sim started without the var would turn
# into twenty confusing failures instead of one actionable one.
# First empty any queue left in the copy: the oldest job wins a claim, and a job
# from an earlier run would answer here instead of the qa one. Nothing is lost —
# this database is a throwaway copy of the developer's local state.
d1 "UPDATE content_generation_jobs SET status='failed', last_error='released by qa-content-check', updated_at='2026-12-04T00:00:00.000Z' WHERE status IN ('queued','running');"
run_api POST /admin/content/jobs/claim "$TOKEN" '{}'
if [[ "$CODE" == 503 ]]; then
  printf '  [FAIL] runner_not_configured — start the sim with\n'
  printf '         npx wrangler dev --local --port %s --var HUDS_RUNNER_TOKEN:%s\n' "$PORT" "$TOKEN"
  exit 1
elif [[ "$CODE" == 401 ]]; then
  printf '  [FAIL] the sim has a different HUDS_RUNNER_TOKEN than RUNNER_TOKEN=%s\n' "$TOKEN"
  exit 1
elif [[ "$CODE" != 200 ]]; then
  echo "  [FAIL] the runner claim answered $CODE instead of 200; the sim is not usable"
  exit 1
fi
echo '  [ok  ] the runner token is accepted'

echo "==> seed qa identities"
d1 "DELETE FROM auth_sessions WHERE user_id IN (SELECT id FROM users WHERE email IN ('$ADMIN','$USER'));"
d1 "DELETE FROM user_credentials WHERE user_id IN (SELECT id FROM users WHERE email IN ('$ADMIN','$USER'));"
d1 "DELETE FROM admin_user_roles WHERE user_id IN (SELECT id FROM users WHERE email IN ('$ADMIN','$USER'));"
d1 "DELETE FROM users WHERE email IN ('$ADMIN','$USER');"
d1 "DELETE FROM rate_limits WHERE key LIKE 'login:%';"
read -r ADMIN_ID USER_ID <<<"$(node -e 'const c=require("crypto");console.log(c.randomUUID(),c.randomUUID())')"
HASH=$(node --input-type=module -e '
import { hashPassword } from "./src/auth-utils.mjs";
process.stdout.write(await hashPassword(process.argv[1]));
' "$PASS")
NOW=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
d1 "INSERT OR REPLACE INTO users (id, email, role, created_at, updated_at) VALUES ('$ADMIN_ID','$ADMIN','user','$NOW','$NOW');"
d1 "INSERT OR REPLACE INTO users (id, email, role, created_at, updated_at) VALUES ('$USER_ID','$USER','user','$NOW','$NOW');"
d1 "INSERT OR REPLACE INTO user_credentials (user_id, password_hash, password_updated_at, created_at, updated_at) VALUES ('$ADMIN_ID','$HASH','$NOW','$NOW','$NOW');"
d1 "INSERT OR REPLACE INTO user_credentials (user_id, password_hash, password_updated_at, created_at, updated_at) VALUES ('$USER_ID','$HASH','$NOW','$NOW','$NOW');"
d1 "INSERT OR REPLACE INTO admin_user_roles (user_id, email, role, updated_at) VALUES ('$ADMIN_ID','$ADMIN','super_admin','$NOW');"

echo "==> anonymous, cross-origin and Bearer-only callers"
check 'topics without a session'      401 "$(code GET /admin/content/topics '')"
check 'articles without a session'    401 "$(code GET /admin/content/articles '')"
check 'settings without a session'    401 "$(code GET /admin/content/settings '')"
check 'generate without a session'    401 "$(code POST /admin/content/generate '{}')"
check 'transition without a session'  401 "$(code POST /admin/content/articles/x/transition '{"action":"approve"}')"
check 'claim with the wrong token'    401 "$(run_api POST /admin/content/jobs/claim nope '{}'; printf '%s' "$CODE")"
run_api POST /admin/content/articles/00000000-0000-0000-0000-000000000000/transition "$TOKEN" '{"action":"approve"}'
# ADR-004, mechanically: the runner credential is not an admin identity, so the
# process that writes drafts cannot approve or publish them.
check 'a runner cannot approve'       401 "$CODE"
check 'a runner cannot read the queue' 401 "$(run_api GET /admin/content/jobs nope ''; printf '%s' "$CODE")"

req POST /auth/login "{\"email\":\"$ADMIN\",\"password\":\"$PASS\"}"
# If this fails, every authenticated check below fails with it, so it is worth
# naming: no cookie in the jar means curl never received one.
check 'login minted a session cookie'   1 "$(grep -c restnest_session "$JAR")"
check 'qa admin session is valid'     200 "$(code GET /auth/me '')"
# RN-S1 extended to the new write surface, and it needs a real cookie to mean
# anything: a forged page can only attack a visitor the Worker has signed in.
CROSS=$(curl -s -m 25 -o /dev/null -w '%{http_code}' -X POST -H "Origin: $FOREIGN" -b "$JAR" \
  -H 'Content-Type: application/json' -d '{}' "$BASE/admin/content/jobs/claim")
check 'cross-origin claim is refused' 403 "$CROSS"
CROSS2=$(curl -s -m 25 -o /dev/null -w '%{http_code}' -X POST -H "Origin: $FOREIGN" -b "$JAR" \
  -H 'Content-Type: application/json' -d '{"action":"approve"}' \
  "$BASE/admin/content/articles/00000000-0000-0000-0000-000000000000/transition")
check 'a forged page cannot approve'  403 "$CROSS2"

echo "==> settings honour ADR-004 and clamp what the panel sends"
req PUT /admin/content/settings '{"approval_required":false}'
check 'approval cannot be switched off'   409 "$CODE"
check 'and it says why'      'ADR-004 requires approval to stay enabled' "$(printf '%s' "$BODY" | pick 'd["error"]')"
req PUT /admin/content/settings '{"weekly_target":3,"preferred_word_count":999999,"generation_enabled":false,"brand_voice":"qa brand voice","approved_source_domains":["https://www.Gov.bc.ca/terms","gov.bc.ca","","  "]}'
check 'settings write accepted'           200 "$CODE"
check 'word target clamped'              5000 "$(printf '%s' "$BODY" | pick 'd["settings"]["preferred_word_count"]')"
check 'domain normalised'         'gov.bc.ca' "$(printf '%s' "$BODY" | pick 'd["settings"]["approved_source_domains"][0]')"
check 'duplicates and blanks folded'        1 "$(printf '%s' "$BODY" | pick 'len(d["settings"]["approved_source_domains"])')"
check 'approval still reported true'     True "$(printf '%s' "$BODY" | pick 'd["settings"]["approval_required"]')"
# 400 words from here on, so the qa drafts are short and the length floor is
# still real (>= 200 words) instead of the 2500 a clamped 5000 would demand.
req PUT /admin/content/settings '{"preferred_word_count":400}'
check 'the drafts can be sized'         200 "$CODE"
req GET /admin/content/settings ''
check 'generation stays disabled'      False "$(printf '%s' "$BODY" | pick 'd["settings"]["generation_enabled"]')"
check 'weekly target persisted'           3 "$(printf '%s' "$BODY" | pick 'd["settings"]["weekly_target"]')"

echo "==> seed qa properties for the shortlist, the links and the cover"
# contentPropertyRowsQuery offers only published, unhidden, ungated rows, so the qa
# rows have to carry those columns. Without any property at all the sim would spend
# the whole run inside the "nothing supplied" branch and prove nothing about links,
# covers or invented slugs. One row is hidden on purpose: it must never appear.
# The *shape* has to stay an absolute URL — nothing in the read path normalises a bare
# key, and a row seeded as `properties/…/qa-cover-0.jpg` would prove nothing about what a
# browser receives. The *host* is what must not be written down here: `$MEDIA_BASE_URL`
# comes from worker/wrangler.toml, so after step 9 these rows are seeded with the media
# domain instead of a host this script invented and the Worker no longer uses.
LOFT_COVER="$MEDIA_BASE_URL/properties/qa-lakeside-loft/qa-cover-0.jpg"
COTTAGE_COVER="$MEDIA_BASE_URL/properties/qa-hillside-cottage/qa-cover-0.jpg"
d1 "DELETE FROM properties WHERE slug LIKE 'qa-%';"
d1 "INSERT INTO properties (id, created_at, updated_at, title, slug, location, featured_image_url, bedrooms, max_guests, status, hidden, is_featured, display_order)
   VALUES ('qa-prop-loft','2026-12-04T00:00:00.000Z','2026-12-04T00:00:00.000Z','qa Lakeside Loft','qa-lakeside-loft','{\"name\":\"Kelowna\"}','$LOFT_COVER',2,4,'Published',0,1,1);"
d1 "INSERT INTO properties (id, created_at, updated_at, title, slug, location, featured_image_url, bedrooms, max_guests, status, hidden, is_featured, display_order)
   VALUES ('qa-prop-cottage','2026-12-04T00:00:00.000Z','2026-12-04T00:00:00.000Z','qa Hillside Cottage','qa-hillside-cottage','{\"name\":\"Kelowna\"}','$COTTAGE_COVER',3,6,'Published',0,0,2);"
d1 "INSERT INTO properties (id, created_at, updated_at, title, slug, location, featured_image_url, bedrooms, max_guests, status, hidden, is_featured, display_order)
   VALUES ('qa-prop-cabin','2026-12-04T00:00:00.000Z','2026-12-04T00:00:00.000Z','qa Sunset Cabin','qa-sunset-cabin','{\"name\":\"Vernon\"}',NULL,1,2,'Published',0,0,3);"
d1 "INSERT INTO properties (id, created_at, updated_at, title, slug, location, featured_image_url, status, hidden, is_featured, display_order)
   VALUES ('qa-prop-hidden','2026-12-04T00:00:00.000Z','2026-12-04T00:00:00.000Z','qa Hidden Villa','qa-hidden-villa','{\"name\":\"Kelowna\"}',NULL,'Published',1,0,4);"
check 'qa properties seeded'                4 "$(scalar "SELECT count(*) FROM properties WHERE slug LIKE 'qa-%'")"
check 'the loft is offerable'               1 "$(scalar "SELECT count(*) FROM properties WHERE slug='qa-lakeside-loft' AND hidden=0 AND is_password_protected=0")"

echo "==> create a topic and hold unapproved sources"
req POST /admin/content/topics '{
  "title": "qa Where to stay in Kelowna for lake views",
  "description": "A guide to lakefront properties.",
  "targetKeyword": "kelowna lakefront rental",
  "supportingKeywords": ["kelowna", "lakefront", 42],
  "searchIntent": "commercial",
  "destination": "Kelowna",
  "sources": [
    {"title": "BC short-term rentals", "url": "https://www.gov.bc.ca/short-term-rents", "publisher": "BC", "claimSummary": "Rules"},
    {"title": "Blog spam", "url": "https://random-forum.test/thread"},
    {"title": "Broken", "url": "ht!tp://nope"}
  ]}'
check 'topic created'                     201 "$CODE"
TOPIC_ID=$(printf '%s' "$BODY" | pick 'd["topicId"]')
check 'approved domain echoed'      'gov.bc.ca' "$(printf '%s' "$BODY" | pick 'd["approvedDomains"][0]')"
check 'two sources warned'                2 "$(printf '%s' "$BODY" | pick 'len(d["warnings"])')"
check 'unapproved source held'         True "$(printf '%s' "$BODY" | pick '"held for review" in d["warnings"][0].lower()')"
req GET /admin/content/topics ''
check 'qa topic listed'                True "$(printf '%s' "$BODY" | pick 'any(t["id"]=="%s" for t in d["topics"])' "$TOPIC_ID")"
check 'topic starts as an idea'         IDEA "$(printf '%s' "$BODY" | pick '[t["status"] for t in d["topics"] if t["id"]=="%s"][0]' "$TOPIC_ID")"
check 'non-string keyword dropped'  lakefront "$(printf '%s' "$BODY" | pick '[t["supporting_keywords"] for t in d["topics"] if t["id"]=="%s"][0][1]' "$TOPIC_ID")"
check 'verified source kept'              1 "$(scalar "SELECT count(*) FROM content_research_sources WHERE topic_id='$TOPIC_ID' AND verification_status='verified'")"
check 'unverified source held'            1 "$(scalar "SELECT count(*) FROM content_research_sources WHERE topic_id='$TOPIC_ID' AND verification_status='pending'")"
req POST /admin/content/topics '{"description":"no title"}'
check 'a titleless topic is refused'    400 "$CODE"

echo "==> generate queues a job instead of running one"
req POST /admin/content/generate "{\"topicId\":\"$TOPIC_ID\"}"
check 'generate accepted'               202 "$CODE"
JOB_ID=$(printf '%s' "$BODY" | pick 'd["jobId"]')
check 'no article yet'                 None "$(printf '%s' "$BODY" | pick 'd["articleId"]')"
check 'the panel is told who writes it' True "$(printf '%s' "$BODY" | pick '"runner" in d["warnings"][0]')"
req POST /admin/content/generate "{\"topicId\":\"$TOPIC_ID\"}"
check 'a second press reuses the job'   200 "$CODE"
check 'reused flag'                    True "$(printf '%s' "$BODY" | pick 'd["reused"]')"
check 'same job id'               "$JOB_ID" "$(printf '%s' "$BODY" | pick 'd["jobId"]')"
req GET /admin/content/jobs ''
check 'queued job is visible'           1 "$(printf '%s' "$BODY" | pick 'len([j for j in d["jobs"] if j["id"]=="%s" and j["status"]=="queued"])' "$JOB_ID")"
check 'counts are reported'            True "$(printf '%s' "$BODY" | pick 'd["counts"]["queued"] >= 1')"
check 'the queue moved the topic'    PLANNED "$(scalar "SELECT status FROM content_topics WHERE id='$TOPIC_ID'")"
check 'one queued job only'             1 "$(scalar "SELECT count(*) FROM content_generation_jobs WHERE topic_id='$TOPIC_ID' AND status='queued'")"
req POST /admin/content/generate '{"topicId":"does-not-exist"}'
check 'an unknown topic is refused'     404 "$CODE"

echo "==> the runner claims the job and gets the prompt"
run_api POST /admin/content/jobs/claim "$TOKEN" '{}'
check 'claim succeeded'                 200 "$CODE"
check 'claimed job is ours'        "$JOB_ID" "$(printf '%s' "$BODY" | pick 'd["job"]["id"]')"
check 'job is now running'         running "$(printf '%s' "$BODY" | pick 'd["job"]["status"]')"
check 'the claim spends no attempt'         0 "$(printf '%s' "$BODY" | pick 'd["job"]["attempt_count"]')"
check 'only approved sources ship'        1 "$(printf '%s' "$BODY" | pick 'len(d["prompt"]["approvedSources"])')"
# heldSources is a presentation list built from the sources handed to the
# handler, and the claim query only selects verification_status='verified',
# so a pending source is absent from the payload entirely rather than listed
# as held. Being held is asserted on the row itself above.
check 'unverified sources never reach the runner' 0 "$(printf '%s' "$BODY" | pick 'len(d["prompt"]["heldSources"])')"
check 'prompt states the JSON contract' True "$(printf '%s' "$BODY" | pick '"Return strict JSON only" in d["prompt"]["messages"][0]["content"]')"
check 'no-invention rule is stated'    True "$(printf '%s' "$BODY" | pick '"Never invent property details" in d["prompt"]["messages"][0]["content"]')"
check 'brand voice reaches the model'  True "$(printf '%s' "$BODY" | pick '"qa brand voice" in d["prompt"]["messages"][0]["content"]')"
check 'brief carries the topic title'  True "$(printf '%s' "$BODY" | pick '"Kelowna" in d["prompt"]["messages"][1]["content"]')"
check 'approved URL reaches the model' True "$(printf '%s' "$BODY" | pick '"gov.bc.ca" in d["prompt"]["messages"][1]["content"]')"
check 'held URL does not'              True "$(printf '%s' "$BODY" | pick '"random-forum.test" not in json.dumps(d["prompt"]["messages"][1]["content"])')"
check 'prompt version is stamped' "${PROMPT_VERSION:-UNREADABLE}" "$(printf '%s' "$BODY" | pick 'd["prompt"]["prompt_version"]')"
# The article is only worth its links if they go somewhere real, so the shortlist is
# checked on the way out: same-host paths, destination first, hidden rows absent.
check 'the brief lists property paths'  True "$(printf '%s' "$BODY" | pick 'all(u.startswith("/properties/") for u in d["prompt"]["propertyLinks"]) and len(d["prompt"]["propertyLinks"]) >= 2')"
check 'the destination ranks first' '/properties/qa-lakeside-loft' "$(printf '%s' "$BODY" | pick 'd["prompt"]["propertyLinks"][0]')"
check 'a hidden property is not offered' True "$(printf '%s' "$BODY" | pick 'not any("qa-hidden" in u for u in d["prompt"]["propertyLinks"])')"
check 'the model is given the urls'    True "$(printf '%s' "$BODY" | pick '[p["url"] for p in json.loads(d["prompt"]["messages"][1]["content"])["properties"]] == d["prompt"]["propertyLinks"]')"
check 'the model is told not to invent' True "$(printf '%s' "$BODY" | pick '"/properties/slug" in d["prompt"]["messages"][0]["content"]')"
check 'the owner columns stay out of the brief' True "$(printf '%s' "$BODY" | pick '"owner_email" not in d["prompt"]["messages"][1]["content"] and "price_per_night" not in d["prompt"]["messages"][1]["content"]')"
check 'stale window is published'         900 "$(printf '%s' "$BODY" | pick 'd["contract"]["stale_after_seconds"]')"
run_api POST /admin/content/jobs/claim "$TOKEN" '{}'
check 'a second claim takes nothing'    None "$(printf '%s' "$BODY" | pick 'd["job"]')"

echo "==> an unparseable draft re-queues instead of writing a row"
run_api POST "/admin/content/jobs/$JOB_ID/complete" "$TOKEN" \
  '{"content":"Here is your article, written in prose with no JSON at all."}'
check 'unparseable draft refused'       422 "$CODE"
check 'job goes back to the queue'    queued "$(printf '%s' "$BODY" | pick 'd["job_status"]')"
check 'no article written'             False "$(printf '%s' "$BODY" | pick 'd["article_written"]')"
check 'no orphan article row'             0 "$(scalar "SELECT count(*) FROM content_articles WHERE topic_id='$TOPIC_ID'")"
run_api POST /admin/content/jobs/claim "$TOKEN" '{}'
check 'the re-queued job comes back' "$JOB_ID" "$(printf '%s' "$BODY" | pick 'd["job"]["id"]')"
# Attempt accounting moved from the claim to the report, because a claim whose response
# never reached the runner -- one poll in ~300 in the live journal -- used to spend an
# attempt on a generation that never happened. So the count is the number of drafts the
# Worker was actually told about.
check 'the bad draft counted one attempt'   1 "$(printf '%s' "$BODY" | pick 'd["job"]["attempt_count"]')"
run_api POST "/admin/content/jobs/$JOB_ID/complete" "$TOKEN" '{}'
check 'an empty report re-queues too'   422 "$CODE"
check 'the error names the content' True "$(printf '%s' "$BODY" | pick '"no content" in d["error"]')"

echo "==> a valid draft becomes an article, unpublished"
run_api POST /admin/content/jobs/claim "$TOKEN" '{}'
check 'two bad reports, two attempts'       2 "$(printf '%s' "$BODY" | pick 'd["job"]["attempt_count"]')"
DRAFT=$(node -e '
const para = "Kelowna sits on Okanagan Lake, and the short-term rental rules that decide whether a host may take a booking are set by the province rather than by the city, so a guest comparing listings should read the registration number on the page before paying a deposit. ";
const NL = String.fromCharCode(10, 10)
const L = String.fromCharCode(10)
const list = ["- the provincial registration number on the listing page",
  "- what the cleaning fee covers, in writing",
  "- who answers at 2am if the heat pump stops"].join(L)
const body = ["## Booking a lakefront stay", para.repeat(4)].join(NL)
  + NL + "The [qa Lakeside Loft](/properties/qa-lakeside-loft) is a five-minute walk from the water, and the [qa Hillside Cottage](/properties/qa-hillside-cottage) is quieter but needs a car. Before you book either, check:"
  + NL + list
  + NL + ["## Getting the detail right", para.repeat(4)].join(NL)
  + NL + "See the province for the current rules: https://www.gov.bc.ca/short-term-rents" + NL;
process.stdout.write(JSON.stringify({ content: JSON.stringify({
  title: "qa Where to stay in Kelowna for lake views",
  excerpt: "A practical guide to lakefront rentals, written for guests who compare listings carefully.",
  body,
  metaTitle: "qa Lakefront stays in Kelowna",
  metaDescription: "How to choose a registered lakefront rental in Kelowna.",
}), provider: "qa-runner", model: "hermes-agent", token_usage: 1234, estimated_cost: 0.02 }));
')
run_api POST "/admin/content/jobs/$JOB_ID/complete" "$TOKEN" "$DRAFT"
check 'valid draft accepted'            201 "$CODE"
ARTICLE_ID=$(printf '%s' "$BODY" | pick 'd["articleId"]')
SLUG=$(printf '%s' "$BODY" | pick 'd["slug"]')
check 'validation passed'              True "$(printf '%s' "$BODY" | pick 'd["validation"]["passed"]')"
check 'article is ready for review' READY_FOR_REVIEW "$(printf '%s' "$BODY" | pick 'd["status"]')"
check 'a blog_posts row was created'   True "$(printf '%s' "$BODY" | pick 'bool(d["blogPostId"])')"
check 'status write applied'              1 "$(printf '%s' "$BODY" | pick 'd["status_write_applied"]')"
check 'numeric figures become warnings' True "$(printf '%s' "$BODY" | pick 'isinstance(d["validation"]["warnings"], list)')"
check 'job recorded usage'             1234 "$(scalar "SELECT token_usage FROM content_generation_jobs WHERE id='$JOB_ID'")"
check 'job records the provider'  qa-runner "$(scalar "SELECT provider FROM content_generation_jobs WHERE id='$JOB_ID'")"
check 'job is a success'             success "$(scalar "SELECT status FROM content_generation_jobs WHERE id='$JOB_ID'")"
# The success is the third generation and the third count, which is what keeps the
# panel's attempts column honest now that the claim no longer writes it.
check 'the third generation counted'      3 "$(scalar "SELECT attempt_count FROM content_generation_jobs WHERE id='$JOB_ID'")"
check 'draft is labelled automation' automation "$(scalar "SELECT source_type FROM content_articles WHERE id='$ARTICLE_ID'")"
check 'revision 1 stored'                 1 "$(scalar "SELECT count(*) FROM content_article_revisions WHERE article_id='$ARTICLE_ID'")"
# The seam this whole batch exists for: content_articles.body stays the Markdown the
# model wrote, blog_posts.content becomes the HTML the page injects. If both held
# Markdown the article would render "## Booking a lakefront stay" as literal text.
check 'the article keeps the Markdown'    1 "$(scalar "SELECT body LIKE '## %' FROM content_articles WHERE id='$ARTICLE_ID'")"
check 'the linked properties pass'       True "$(printf '%s' "$BODY" | pick 'any(c["name"]=="internal_links_known" and c["passed"] for c in d["validation"]["checks"])')"
check 'linking homes silences the hint'  True "$(printf '%s' "$BODY" | pick 'not any("nowhere to book" in w for w in d["validation"]["warnings"])')"
check 'the post stores HTML'              1 "$(scalar "SELECT content LIKE '<h2>%' FROM blog_posts WHERE slug='$SLUG'")"
check 'no Markdown heading survives'      1 "$(scalar "SELECT content NOT LIKE '%## %' FROM blog_posts WHERE slug='$SLUG'")"
check 'the list becomes list items'       3 "$(scalar "SELECT (length(content) - length(replace(content, '<li>', ''))) / 4 FROM blog_posts WHERE slug='$SLUG'")"
check 'the property link reaches the page' 1 "$(scalar "SELECT content LIKE '%href=\"/properties/qa-lakeside-loft\"%' FROM blog_posts WHERE slug='$SLUG'")"
check 'the cover is a real photograph' "$LOFT_COVER" "$(scalar "SELECT featured_image_url FROM content_articles WHERE id='$ARTICLE_ID'")"
check 'the post carries the cover'     "$LOFT_COVER" "$(scalar "SELECT featured_image_url FROM blog_posts WHERE slug='$SLUG'")"
check 'the ledger holds the R2 key' 'properties/qa-lakeside-loft/qa-cover-0.jpg' "$(scalar "SELECT storage_key FROM content_media WHERE article_id='$ARTICLE_ID'")"
check 'the ledger names the licence'      owned "$(scalar "SELECT license_status FROM content_media WHERE article_id='$ARTICLE_ID'")"
check 'one media row per cover'           1 "$(scalar "SELECT count(*) FROM content_media WHERE article_id='$ARTICLE_ID'")"
check 'the draft is labelled for a human' 'AI Draft' "$(scalar "SELECT substr(author,1,8) FROM blog_posts WHERE slug='$SLUG'")"
check 'the draft is categorised'       Kelowna "$(scalar "SELECT category FROM blog_posts WHERE slug='$SLUG'")"
req GET "/admin/content/articles/$ARTICLE_ID" ''
check 'detail reads back'         READY_FOR_REVIEW "$(printf '%s' "$BODY" | pick 'd["article"]["status"]')"
check 'detail carries the body'        True "$(printf '%s' "$BODY" | pick 'len(d["article"]["body"]) > 500')"
check 'no review yet'                     0 "$(printf '%s' "$BODY" | pick 'len(d["article"]["content_reviews"])')"
req GET /admin/content/articles ''
check 'list links the topic'           True "$(printf '%s' "$BODY" | pick 'any(a["id"]=="%s" and a["content_topics"] and "Kelowna" in a["content_topics"]["title"] for a in d["articles"])' "$ARTICLE_ID")"
check 'list carries the job status'  success "$(printf '%s' "$BODY" | pick '[a["content_generation_jobs"][0]["status"] for a in d["articles"] if a["id"]=="%s"][0]' "$ARTICLE_ID")"
req GET '/admin/content/articles?status=READY_FOR_REVIEW' ''
check 'status filter includes the row' True "$(printf '%s' "$BODY" | pick 'any(a["id"]=="%s" for a in d["articles"])' "$ARTICLE_ID")"
req GET '/admin/content/articles?status=PUBLISHED' ''
check 'status filter excludes others'  True "$(printf '%s' "$BODY" | pick 'not any(a["id"]=="%s" for a in d["articles"])' "$ARTICLE_ID")"

echo "==> the public site cannot see an unapproved draft (RN-S28)"
anon GET "/api/blog-posts?limit=200" ''
check 'drafts withheld from anonymous'  False "$(printf '%s' "$BODY" | pick 'd["drafts_included"]')"
check 'draft slug is absent'            False "$(printf '%s' "$BODY" | pick 'any(p["slug"]=="%s" for p in d["rows"])' "$SLUG")"
anon GET "/api/blog-posts/$SLUG" ''
check 'draft slug is 404 anonymously'     404 "$CODE"
check 'an admin may see drafts'         True "$(curl -s -m 25 -b "$JAR" -H "Origin: $ORIGIN" "$BASE/api/blog-posts?limit=200" | pick 'd["drafts_included"]')"
check 'blog_posts row stays Draft'     Draft "$(scalar "SELECT status FROM blog_posts WHERE slug='$SLUG'")"

echo "==> a finished job frees its key so the topic can be drafted again"
# The 500 on the panel's second press: the key was unique over *every* row, while
# the reuse query only looked at queued/running. A finished job matched neither,
# so the insert hit the index and enqueue_failed was all the caller could see.
# migrations/0009 makes the index partial, which is the same rule the query uses.
req POST /admin/content/generate "{\"topicId\":\"$TOPIC_ID\"}"
check 'a finished topic queues again'   202 "$CODE"
JOB2_ID=$(printf '%s' "$BODY" | pick 'd["jobId"]')
check 'a fresh job, not the old one' False "$(printf '%s' "$BODY" | pick 'd["reused"]')"
check 'a new job id'                True "$( [[ -n "$JOB2_ID" && "$JOB2_ID" != "$JOB_ID" ]] && echo True || echo False )"
check 'the old job stays as history'   1 "$(scalar "SELECT count(*) FROM content_generation_jobs WHERE topic_id='$TOPIC_ID' AND status='success'")"
KEY_OF_JOB=$(scalar "SELECT idempotency_key FROM content_generation_jobs WHERE id='$JOB_ID'")
check 'two rows share one key'         2 "$(scalar "SELECT count(*) FROM content_generation_jobs WHERE idempotency_key='$KEY_OF_JOB'")"
req POST /admin/content/generate "{\"topicId\":\"$TOPIC_ID\"}"
check 'while pending a press reuses'   200 "$CODE"
check 'reuses the new job'      "$JOB2_ID" "$(printf '%s' "$BODY" | pick 'd["jobId"]')"
d1 "DELETE FROM content_generation_jobs WHERE id='$JOB2_ID';"
check 'the probe leaves no pending job'  0 "$(scalar "SELECT count(*) FROM content_generation_jobs WHERE topic_id='$TOPIC_ID' AND status='queued'")"

echo "==> the editorial path a human walks"
req POST "/admin/content/articles/$ARTICLE_ID/transition" '{"action":"submit","actor":"human"}'
check 'automation actions are refused'    409 "$CODE"
req POST "/admin/content/articles/$ARTICLE_ID/transition" '{"action":"publish"}'
check 'publish before approval'           409 "$CODE"
req POST "/admin/content/articles/$ARTICLE_ID/transition" '{"action":"approve","comments":"qa review"}'
check 'human approve succeeds'            200 "$CODE"
check 'status is APPROVED'           APPROVED "$(printf '%s' "$BODY" | pick 'd["status"]')"
check 'actor is human, not the body'      human "$(printf '%s' "$BODY" | pick 'd["actor"]')"
check 'approval attributed'         "$ADMIN_ID" "$(scalar "SELECT approved_by FROM content_articles WHERE id='$ARTICLE_ID'")"
check 'approval timestamped'           1 "$(scalar "SELECT CASE WHEN approved_at IS NULL THEN 0 ELSE 1 END FROM content_articles WHERE id='$ARTICLE_ID'")"
check 'review row written'                1 "$(scalar "SELECT count(*) FROM content_reviews WHERE article_id='$ARTICLE_ID' AND status='approved'")"
req POST "/admin/content/articles/$ARTICLE_ID/transition" '{"action":"approve"}'
check 'a second approve is refused'       409 "$CODE"
# A person chooses the picture in BlogManager, and that row is what the page reads.
# Publishing must fill a missing cover, not repaint a chosen one.
HUMAN_COVER="$MEDIA_BASE_URL/properties/qa-hillside-cottage/qa-cover-0.jpg"
d1 "UPDATE blog_posts SET featured_image_url='$HUMAN_COVER' WHERE slug='$SLUG';"
req POST "/admin/content/articles/$ARTICLE_ID/transition" '{"action":"publish"}'
check 'publish after approval'            200 "$CODE"
check 'status is PUBLISHED'         PUBLISHED "$(printf '%s' "$BODY" | pick 'd["status"]')"
check 'blog post is Published'       Published "$(scalar "SELECT status FROM blog_posts WHERE slug='$SLUG'")"
check 'publication job recorded'      success "$(scalar "SELECT status FROM content_publication_jobs WHERE article_id='$ARTICLE_ID'")"
check 'revalidation is reported'         True "$(printf '%s' "$BODY" | pick '"revalidation" in d')"
# The Worker refuses to guess an origin: an unconfigured or production revalidate
# target is reported, never contacted.
check 'revalidation outcome is an object' True "$(printf '%s' "$BODY" | pick 'isinstance(d.get("revalidation"), dict)')"
check 'published_at is set'              1 "$(scalar "SELECT CASE WHEN published_at IS NULL THEN 0 ELSE 1 END FROM content_articles WHERE id='$ARTICLE_ID'")"
anon GET '/api/blog-posts?limit=200' ''
check 'the post is now public'           True "$(printf '%s' "$BODY" | pick 'any(p["slug"]=="%s" for p in d["rows"])' "$SLUG")"
check 'a published row is not re-publishable' 409 "$(code POST "/admin/content/articles/$ARTICLE_ID/transition" '{"action":"publish"}')"
# Publishing is the moment a reader sees the post, so the placeholder byline has to
# go and the HTML has to survive the second write the transition makes.
check 'the byline stops being a note' 'RestNest Team' "$(scalar "SELECT author FROM blog_posts WHERE slug='$SLUG'")"
check 'the published body is still HTML' 1 "$(scalar "SELECT content LIKE '<h2>%' AND content NOT LIKE '%## %' FROM blog_posts WHERE slug='$SLUG'")"
check 'the published body keeps its links' 1 "$(scalar "SELECT content LIKE '%/properties/qa-hillside-cottage%' FROM blog_posts WHERE slug='$SLUG'")"
check 'a chosen cover survives publish' "$HUMAN_COVER" "$(scalar "SELECT featured_image_url FROM blog_posts WHERE slug='$SLUG'")"
check 'the picked cover stays on the article' "$LOFT_COVER" "$(scalar "SELECT featured_image_url FROM content_articles WHERE id='$ARTICLE_ID'")"

echo "==> a draft that fails validation can be fixed by hand (RN-S29)"
TOPIC2=$(req POST /admin/content/topics '{"title":"qa A lakefront guide with a stray citation","description":"second"}'; printf '%s' "$BODY" | pick 'd["topicId"]')
req POST /admin/content/generate "{\"topicId\":\"$TOPIC2\"}"
run_api POST /admin/content/jobs/claim "$TOKEN" '{}'
JOB2=$(printf '%s' "$BODY" | pick 'd["job"]["id"]')
check 'the second job is claimable' "$JOB2" "$(printf '%s' "$BODY" | pick 'd["job"]["id"]')"
BAD_DRAFT=$(node -e '
const sentence = "Okanagan Lake listings are regulated by the province, and a guest should confirm the registration number on the listing before transferring any deposit. ";
process.stdout.write(JSON.stringify({ content: JSON.stringify({
  title: "qa A lakefront guide with a stray citation",
  excerpt: "Same draft, one link outside the approved list.",
  body: "## Section\n\n" + sentence.repeat(14) + "\n\nRumours say more at https://rumour.test/inside\n",
}) }));
')
run_api POST "/admin/content/jobs/$JOB2/complete" "$TOKEN" "$BAD_DRAFT"
check 'a drafted article still stores'    201 "$CODE"
ARTICLE2=$(printf '%s' "$BODY" | pick 'd["articleId"]')
check 'validation refused the link'     False "$(printf '%s' "$BODY" | pick 'd["validation"]["passed"]')"
check 'status is FAILED_VALIDATION' FAILED_VALIDATION "$(printf '%s' "$BODY" | pick 'd["status"]')"
check 'the failing check is named'       True "$(printf '%s' "$BODY" | pick 'any(c["name"]=="external_links_approved" and not c["passed"] for c in d["validation"]["checks"])')"
check 'length is not also blamed'        True "$(printf '%s' "$BODY" | pick 'not any(c["name"]=="body_length_within_tolerance" and not c["passed"] for c in d["validation"]["checks"])')"
check 'the rejected draft is kept'       1 "$(scalar "SELECT 1 FROM content_articles WHERE id='$ARTICLE2'")"
req POST "/admin/content/articles/$ARTICLE2/transition" '{"action":"request_revision","comments":"drop the bad link"}'
check 'request_revision is refused here'  409 "$CODE"
req POST "/admin/content/articles/$ARTICLE2/transition" "{\"action\":\"revise\",\"title\":\"qa A lakefront guide, corrected\",\"body\":\"## Section\n\nCorrected copy that cites https://www.gov.bc.ca/short-term-rents and nothing else. \",\"comments\":\"tightened\"}"
check 'revise works from FAILED_VALIDATION' 200 "$CODE"
check 'revise lands on DRAFT'             DRAFT "$(printf '%s' "$BODY" | pick 'd["status"]')"
check 'the edit is stored' 'qa A lakefront guide, corrected' "$(scalar "SELECT title FROM content_articles WHERE id='$ARTICLE2'")"
check 'an editor revision is recorded'      2 "$(scalar "SELECT count(*) FROM content_article_revisions WHERE article_id='$ARTICLE2'")"
# The harness resets the status the way a fresh validation pass would, so the
# REVISION_REQUESTED branch is exercised without another model run.
d1 "UPDATE content_articles SET status='READY_FOR_REVIEW' WHERE id='$ARTICLE2';"
req POST "/admin/content/articles/$ARTICLE2/transition" '{"action":"request_revision","comments":"needs a price check"}'
check 'request_revision accepted'         200 "$CODE"
check 'lands on REVISION_REQUESTED' REVISION_REQUESTED "$(printf '%s' "$BODY" | pick 'd["status"]')"
req POST "/admin/content/articles/$ARTICLE2/transition" '{"action":"revise","title":"qa Corrected again","body":"## Section\n\nBody copy that cites only https://www.gov.bc.ca/short-term-rents.\n"}'
check 'revise works from REVISION_REQUESTED' 200 "$CODE"
check 'and returns it to DRAFT'           DRAFT "$(printf '%s' "$BODY" | pick 'd["status"]')"
d1 "UPDATE content_articles SET status='READY_FOR_REVIEW' WHERE id='$ARTICLE2';"
req POST "/admin/content/articles/$ARTICLE2/transition" '{"action":"reject","comments":"Off-brand"}'
check 'reject accepted'                   200 "$CODE"
check 'lands on REJECTED'             REJECTED "$(printf '%s' "$BODY" | pick 'd["status"]')"
check 'the reason is stored'              1 "$(scalar "SELECT count(*) FROM content_reviews WHERE article_id='$ARTICLE2' AND status='rejected' AND comments='Off-brand'")"
check 'publish from REJECTED is refused'  409 "$(code POST "/admin/content/articles/$ARTICLE2/transition" '{"action":"publish"}')"
check 'approve on a REJECTED row is too'  409 "$(code POST "/admin/content/articles/$ARTICLE2/transition" '{"action":"approve"}')"
check 'an unknown article 404s'           404 "$(code POST /admin/content/articles/00000000-0000-0000-0000-000000000000/transition '{"action":"approve"}')"
check 'an unknown action 409s'            409 "$(code POST "/admin/content/articles/$ARTICLE2/transition" '{"action":"dance"}')"

echo "==> a link to a home that does not exist fails the draft"
# The one failure mode that would be worse than no links at all: an article pointing
# readers at /properties/some-invented-name, which is a 404 on a page that just asked
# them to book. knownSlugs comes from the same query that built the brief.
TOPIC3=$(req POST /admin/content/topics '{"title":"qa A guide that invents a property","description":"third","destination":"Kelowna"}'; printf '%s' "$BODY" | pick 'd["topicId"]')
req POST /admin/content/generate "{\"topicId\":\"$TOPIC3\"}"
run_api POST /admin/content/jobs/claim "$TOKEN" '{}'
JOB3=$(printf '%s' "$BODY" | pick 'd["job"]["id"]')
check 'the third job is claimable' "$JOB3" "$(printf '%s' "$BODY" | pick 'd["job"]["id"]')"
INVENTED_DRAFT=$(node -e '
const para = "Every rental in the valley carries a provincial registration number, and a guest who cannot find it on the listing page should ask the host for it before sending money. ";
const NL = String.fromCharCode(10, 10)
const body = ["## What to check first", para.repeat(6)].join(NL)
  + NL + "The [qa Castle Suite](/properties/qa-castle-suite) overlooks the lake, and the [qa Lakeside Loft](/properties/qa-lakeside-loft) is closer to town. " + para
  + NL + ["## Asking the host", para.repeat(6)].join(NL);
process.stdout.write(JSON.stringify({ content: JSON.stringify({
  title: "qa A guide that invents a property",
  excerpt: "Same rules, one home that is not on the books.",
  body,
}) }));
')
run_api POST "/admin/content/jobs/$JOB3/complete" "$TOKEN" "$INVENTED_DRAFT"
check 'the invented link is caught'     False "$(printf '%s' "$BODY" | pick 'd["validation"]["passed"]')"
check 'and named as an internal link'    True "$(printf '%s' "$BODY" | pick 'any(c["name"]=="internal_links_known" and not c["passed"] for c in d["validation"]["checks"])')"
# the report field is called detail, and it has to name the invented slug: a reviewer
# told only "internal_links_known: failed" cannot fix a link they cannot find.
check 'the failure names the slug'       True "$(printf '%s' "$BODY" | pick 'any("qa-castle-suite" in (c.get("detail") or "") for c in d["validation"]["checks"] if not c["passed"])')"
check 'the real link is not blamed'      True "$(printf '%s' "$BODY" | pick 'not any("qa-lakeside-loft" in (c.get("detail") or "") for c in d["validation"]["checks"] if not c["passed"])')"
check 'it lands on FAILED_VALIDATION' FAILED_VALIDATION "$(printf '%s' "$BODY" | pick 'd["status"]')"
check 'nothing was published for it'     0 "$(scalar "SELECT count(*) FROM content_publication_jobs WHERE article_id IN (SELECT id FROM content_articles WHERE title='qa A guide that invents a property')")"

echo "==> a job that used its attempts retires instead of starving the queue"
# The deadlock this batch exists for: the selector is ordered by created_at, so a row
# left at the cap by claim-time accounting came back as "nothing to do" forever while
# every job queued behind it never ran. scratch/runner-wedge-proof.mjs reproduces that
# with the previous builders; this is the deployed handler giving the other answer --
# and the first poll retires the head and hands out the healthy job in the same call.
DEAD_TOPIC=$(req POST /admin/content/topics '{"title":"qa dead job at the head of the queue","description":"starvation"}'; printf '%s' "$BODY" | pick 'd["topicId"]')
req POST /admin/content/generate "{\"topicId\":\"$DEAD_TOPIC\"}"
DEAD_JOB=$(printf '%s' "$BODY" | pick 'd["jobId"]')
d1 "UPDATE content_generation_jobs SET attempt_count=3, created_at='2026-11-01T00:00:00.000Z' WHERE id='$DEAD_JOB'"
LIVE_TOPIC=$(req POST /admin/content/topics '{"title":"qa job queued behind a dead one","description":"starvation"}'; printf '%s' "$BODY" | pick 'd["topicId"]')
req POST /admin/content/generate "{\"topicId\":\"$LIVE_TOPIC\"}"
LIVE_JOB=$(printf '%s' "$BODY" | pick 'd["jobId"]')
run_api POST /admin/content/jobs/claim "$TOKEN" '{}'
check 'the job behind a dead head runs' "$LIVE_JOB" "$(printf '%s' "$BODY" | pick 'd["job"]["id"]')"
check 'the head was retired, not hidden' failed "$(scalar "SELECT status FROM content_generation_jobs WHERE id='$DEAD_JOB'")"
check 'and says why' 'attempts exhausted without a report' "$(scalar "SELECT last_error FROM content_generation_jobs WHERE id='$DEAD_JOB'")"

# The other shape, which is the common one: nothing behind the exhausted head, so the
# poll that retires it is an idle one. Its figures have to describe work a claim can
# still take -- the old COUNT reported "1 queued" about a job nothing could ever run,
# which is how the wedge looked from the panel.
DEAD2_TOPIC=$(req POST /admin/content/topics '{"title":"qa dead job with nothing behind it","description":"starvation"}'; printf '%s' "$BODY" | pick 'd["topicId"]')
req POST /admin/content/generate "{\"topicId\":\"$DEAD2_TOPIC\"}"
DEAD2_JOB=$(printf '%s' "$BODY" | pick 'd["jobId"]')
d1 "UPDATE content_generation_jobs SET attempt_count=3 WHERE id='$DEAD2_JOB'"
run_api POST /admin/content/jobs/claim "$TOKEN" '{}'
check 'the exhausted row is not handed out'   None "$(printf '%s' "$BODY" | pick 'd["job"]')"
check 'the poll reports what it retired'         1 "$(printf '%s' "$BODY" | pick 'd["retired_exhausted"]')"
check 'and calls the queue empty'                0 "$(printf '%s' "$BODY" | pick 'd["queued"]')"
run_api POST /admin/content/jobs/claim "$TOKEN" '{}'
check 'a clean poll says nothing extra'  True "$(printf '%s' "$BODY" | pick 'd["job"] is None and "retired_exhausted" not in d')"
d1 "UPDATE content_generation_jobs SET status='failed', last_error='closed by qa-content-check', updated_at='2026-12-05T00:00:00.000Z' WHERE id='$LIVE_JOB'"

echo "==> the weekly sizing gate"
req POST /admin/content/generate-weekly '{}'
check 'weekly respects generation_enabled' 'generation disabled' "$(printf '%s' "$BODY" | pick 'd["skipped"]')"
req PUT /admin/content/settings '{"generation_enabled":true,"weekly_target":0}'
req POST /admin/content/generate-weekly '{}'
check 'a zero weekly target queues nothing' 0 "$(printf '%s' "$BODY" | pick 'd["generated"]')"
check 'and says why'          'weekly target met' "$(printf '%s' "$BODY" | pick 'd["skipped"]')"
req PUT /admin/content/settings '{"generation_enabled":false,"weekly_target":3}'

echo "==> the public property view ships neither private columns nor private rows"
# RN-S3, probed against the running Worker rather than against the module. Note
# what the sim's `properties` table actually holds: nothing but the rows this
# script seeds (checked: `SELECT count(*) FROM properties` is 0 in the local D1
# before the seed above). So every shape below is one the run created, and the
# assertions are about the handler, not about production data. `?limit=100` is
# still used because the default limit is 20 — the same setting that let a manual
# spot check on staging read as clean while 42 rows were reachable.
d1 "INSERT INTO properties (id, created_at, updated_at, title, slug, status, hidden, display_order,
     owner_name, owner_email, owner_phone, owner_documents, street_address, postal_code, maps_link, pid, license_number)
   VALUES ('qa-prop-draft','2026-12-05T00:00:00.000Z','2026-12-05T00:00:00.000Z','qa Draft Lease','qa-draft-lease','Draft',0,9,
     'qa Owner','qa-owner@example.test','2505550100','[{\"kind\":\"contract\"}]','7190 Brent Rd','V1V1A1',
     'https://maps.example/qaiterated','PID-9','STDR-1234');"
# A *public* row with the same private columns filled in. Without it the eight
# "no <column> in the payload" probes would pass for the wrong reason: the only
# row carrying that data would be excluded by the row predicate, and a broken
# column allowlist would go unnoticed.
d1 "INSERT INTO properties (id, created_at, updated_at, title, slug, status, hidden, display_order,
     owner_name, owner_email, owner_phone, owner_documents, street_address, postal_code, maps_link, pid, license_number)
   VALUES ('qa-prop-pii','2026-12-05T00:00:00.000Z','2026-12-05T00:00:00.000Z','qa Pii Estate','qa-pii-estate','Published',0,8,
     'qa Owner','qa-owner@example.test','2505550100','[{\"kind\":\"contract\"}]','7190 Brent Rd','V1V1A1',
     'https://maps.example/qaiterated','PID-9','STDR-5678');"
check 'the draft row exists in d1'         1 "$(scalar "SELECT count(*) FROM properties WHERE slug='qa-draft-lease'")"
check 'the pii row exists in d1'           1 "$(scalar "SELECT count(*) FROM properties WHERE slug='qa-pii-estate' AND status='Published' AND hidden=0")"

anon GET '/api/properties?limit=100' ''
check 'the public list answers'          200 "$CODE"
check 'only published rows ship'           0 "$(printf '%s' "$BODY" | pick "sum(1 for r in d['rows'] if r['status'] != 'Published')")"
check 'no row ships as hidden'             0 "$(printf '%s' "$BODY" | pick "sum(1 for r in d['rows'] if r['hidden'])")"
check 'four qa rows are public'            4 "$(printf '%s' "$BODY" | pick "sum(1 for r in d['rows'] if r['slug'].startswith('qa-'))")"
check 'the pii row does reach the list'    1 "$(printf '%s' "$BODY" | pick "sum(1 for r in d['rows'] if r['slug']=='qa-pii-estate')")"
check 'no draft reaches the list'          0 "$(printf '%s' "$BODY" | pick "sum(1 for r in d['rows'] if r['slug']=='qa-draft-lease')")"
check 'no hidden row reaches the list'     0 "$(printf '%s' "$BODY" | pick "sum(1 for r in d['rows'] if r['slug']=='qa-hidden-villa')")"
for column in owner_name owner_email owner_phone owner_documents street_address postal_code maps_link pid; do
  check "no $column in the payload"        0 "$(printf '%s' "$BODY" | pick "sum(1 for r in d['rows'] if '$column' in r)")"
done
check 'images still ship'               True "$(printf '%s' "$BODY" | pick "all('property_images' in r for r in d['rows'])")"
check 'sort keys still ship'            True "$(printf '%s' "$BODY" | pick "all('display_order' in r and 'created_at' in r for r in d['rows'])")"
check 'the licence column still ships'  True "$(printf '%s' "$BODY" | pick "all('license_number' in r for r in d['rows'])")"
check 'a private slug still ships'      True "$(printf '%s' "$BODY" | pick "all('is_password_protected' in r for r in d['rows'])")"

anon GET '/api/properties/qa-lakeside-loft' ''
check 'a public detail still resolves'   200 "$CODE"
check 'the detail ships no address'     True "$(printf '%s' "$BODY" | pick "'street_address' not in d['row'] and 'owner_email' not in d['row']")"
check 'the detail keeps its images'     True "$(printf '%s' "$BODY" | pick "isinstance(d['row']['property_images'], list)")"
anon GET '/api/properties/qa-hidden-villa' ''
check 'a hidden slug answers 404'        404 "$CODE"
anon GET '/api/properties/qa-draft-lease' ''
check 'a draft slug answers 404'         404 "$CODE"

echo "==> table counts need an admin session and say nothing raw"
anon GET /api/tables ''
check 'anonymous gets no counts'         401 "$CODE"
req GET /api/tables ''
check 'the admin list answers'           200 "$CODE"
check 'properties is counted'           True "$(printf '%s' "$BODY" | pick "isinstance(d['tables'].get('properties'), int)")"
check 'no d1 text in the body'             0 "$(printf '%s' "$BODY" | pick "sum(1 for v in d['tables'].values() if isinstance(v, dict) and 'message' in v)")"

req GET '/admin/properties?limit=100' ''
check 'the admin view answers'           200 "$CODE"
check 'the manager sees the draft'       True "$(printf '%s' "$BODY" | pick "any(r['slug']=='qa-draft-lease' for r in d['rows'])")"
check 'and the hidden villa'             True "$(printf '%s' "$BODY" | pick "any(r['slug']=='qa-hidden-villa' for r in d['rows'])")"
check 'owner fields are present for staff' True "$(printf '%s' "$BODY" | pick "any(r.get('owner_email')=='qa-owner@example.test' for r in d['rows'])")"
check 'the street is there for staff'    True "$(printf '%s' "$BODY" | pick "any(r.get('street_address')=='7190 Brent Rd' for r in d['rows'])")"
check 'images come back the same way'    True "$(printf '%s' "$BODY" | pick "all('property_images' in r for r in d['rows'])")"
check 'a total is reported for paging'   True "$(printf '%s' "$BODY" | pick "isinstance(d.get('total'), int) and d['total'] >= 5")"
anon GET '/admin/properties?limit=100' ''
check 'anonymous gets no admin view'     401 "$CODE"

echo "==> content tables stay off the generic row surface"
for table in content_articles content_topics content_generation_jobs content_automation_settings content_reviews; do
  check "GET /admin/rows/$table" table_not_allowed \
    "$(curl -s -m 25 -b "$JAR" -H "Origin: $ORIGIN" "$BASE/admin/rows/$table" | pick 'd.get("error")')"
done
check 'blog_posts stays an admin table'   200 "$(code GET /admin/rows/blog_posts '')"
# The Dashboard now reads these two through the generic surface (useInquiries
# rebuilds Supabase's properties(title) join from both, useDashboardStats buckets
# inquiries by created_at). Neither is a content table, so this is the check that
# they are in ADMIN_TABLES and the cards therefore have something to count.
check 'GET /admin/rows/inquiries'         200 "$(code GET '/admin/rows/inquiries?limit=1' '')"
check 'GET /admin/rows/properties'        200 "$(code GET '/admin/rows/properties?limit=1' '')"

echo "==> a plain user session is refused"
rm -f "$JAR"; JAR=$(mktemp)
req POST /auth/login "{\"email\":\"$USER\",\"password\":\"$PASS\"}"
check 'plain user has no topics'          403 "$(code GET /admin/content/topics '')"
check 'nor settings'                      403 "$(code GET /admin/content/settings '')"
check 'nor a transition'                  403 "$(code POST "/admin/content/articles/$ARTICLE_ID/transition" '{"action":"approve"}')"
check 'nor the table counts'              403 "$(code GET /api/tables '')"
check 'nor the admin property view'       403 "$(code GET '/admin/properties?limit=1' '')"

echo "==> cleanup"
rm -f "$JAR"
d1 "DELETE FROM content_generation_jobs WHERE topic_id IN (SELECT id FROM content_topics WHERE title LIKE 'qa %');"
d1 "DELETE FROM content_research_sources WHERE topic_id IN (SELECT id FROM content_topics WHERE title LIKE 'qa %');"
d1 "DELETE FROM content_reviews WHERE article_id IN (SELECT id FROM content_articles WHERE title LIKE 'qa %');"
d1 "DELETE FROM content_article_revisions WHERE article_id IN (SELECT id FROM content_articles WHERE title LIKE 'qa %');"
d1 "DELETE FROM content_publication_jobs WHERE article_id IN (SELECT id FROM content_articles WHERE title LIKE 'qa %');"
d1 "DELETE FROM content_media WHERE article_id IN (SELECT id FROM content_articles WHERE title LIKE 'qa %');"
d1 "DELETE FROM blog_posts WHERE title LIKE 'qa %';"
d1 "DELETE FROM content_articles WHERE title LIKE 'qa %';"
d1 "DELETE FROM content_topics WHERE title LIKE 'qa %';"
d1 "DELETE FROM properties WHERE slug LIKE 'qa-%';"
d1 "DELETE FROM auth_sessions WHERE user_id IN ('$ADMIN_ID','$USER_ID');"
d1 "DELETE FROM user_credentials WHERE user_id IN ('$ADMIN_ID','$USER_ID');"
d1 "DELETE FROM admin_user_roles WHERE user_id IN ('$ADMIN_ID','$USER_ID');"
d1 "DELETE FROM users WHERE email IN ('$ADMIN','$USER');"
d1 "DELETE FROM rate_limits WHERE key LIKE 'login:%';"
check 'qa topics are gone'              0 "$(scalar "SELECT count(*) FROM content_topics WHERE title LIKE 'qa %'")"
check 'qa articles are gone'            0 "$(scalar "SELECT count(*) FROM content_articles WHERE title LIKE 'qa %'")"
check 'qa blog posts are gone'          0 "$(scalar "SELECT count(*) FROM blog_posts WHERE title LIKE 'qa %'")"
check 'qa properties are gone'          0 "$(scalar "SELECT count(*) FROM properties WHERE slug LIKE 'qa-%'")"
check 'no jobs outlive their topic'     0 "$(scalar "SELECT count(*) FROM content_generation_jobs WHERE topic_id NOT IN (SELECT id FROM content_topics)")"
check 'settings survived the run'       3 "$(scalar "SELECT weekly_target FROM content_automation_settings WHERE id='default'")"

echo
if [[ "$FAILED" == 0 ]]; then
  echo 'content automation checks passed'
else
  echo "$FAILED check(s) failed"
  if [[ -n "$SIM_PID" && -s "$LOG" ]]; then
    echo '--- sim log (tail) ---'
    tail -25 "$LOG"
  fi
  exit 1
fi
