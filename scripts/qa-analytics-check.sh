#!/usr/bin/env bash
# End-to-end probe for GET /admin/analytics/overview, LOCAL miniflare only
# (never --remote). Creates disposable qa-* identities and qa-prefixed event
# rows, asserts the payload, then deletes everything it inserted.
#
# Run it with a simulation up:
#   cd worker && npx wrangler dev --local --port 8787 --ip 127.0.0.1 &
#   bash scripts/qa-analytics-check.sh
#
# The number assertions use a fixed 2020 window rather than "last 30 days": the
# local D1 state is a copy that may already hold real page views, and only an
# isolated historical window gives deterministic counts.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../worker" || exit 1
BASE=http://127.0.0.1:8787
ADMIN=qa-analytics-admin@restnest.local
USER=qa-analytics-user@restnest.local
PASS='Qa-local-only-1234!'
FROM=2020-03-01
TO=2020-03-10
JAR=$(mktemp)
FAILED=0

check() { # <label> <expected> <actual>
  if [[ "$2" == "$3" ]]; then printf '  [ok  ] %-46s %s\n' "$1" "$3"
  else printf '  [FAIL] %-46s got %s want %s\n' "$1" "$3" "$2"; FAILED=$((FAILED + 1)); fi
}

d1() { # <sql>
  local out
  if ! out=$(npx wrangler d1 execute restnest-staging --local --command "$1" 2>&1); then
    printf '  [FAIL] d1 rejected: %s\n%s\n' "${1:0:70}" "$(printf '%s\n' "$out" | tail -4)"
    FAILED=$((FAILED + 1))
  fi
}

scalar() { # <sql> -> value
  npx wrangler d1 execute restnest-staging --local --json --command "$1" 2>/dev/null \
    | python3 -c 'import json,sys
s=sys.stdin.read()
try: print(json.loads(s[s.find("["):])[0]["results"][0]["n"])
except Exception: print("n/a")'
}

echo "==> seed qa identities"
# A previous aborted run leaves rows behind that would skew the login probes.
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
[[ -n "$HASH" ]] || { echo '  [FAIL] could not hash the qa password'; exit 1; }
NOW=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)

d1 "INSERT OR REPLACE INTO users (id, email, role, created_at, updated_at) VALUES ('$ADMIN_ID','$ADMIN','user','$NOW','$NOW');"
d1 "INSERT OR REPLACE INTO users (id, email, role, created_at, updated_at) VALUES ('$USER_ID','$USER','user','$NOW','$NOW');"
d1 "INSERT OR REPLACE INTO user_credentials (user_id, password_hash, password_updated_at, created_at, updated_at) VALUES ('$ADMIN_ID','$HASH','$NOW','$NOW','$NOW');"
d1 "INSERT OR REPLACE INTO user_credentials (user_id, password_hash, password_updated_at, created_at, updated_at) VALUES ('$USER_ID','$HASH','$NOW','$NOW','$NOW');"
d1 "INSERT OR REPLACE INTO admin_user_roles (user_id, email, role, updated_at) VALUES ('$ADMIN_ID','$ADMIN','super_admin','$NOW');"

echo "==> seed event rows around the $FROM..$TO window"
d1 "DELETE FROM page_views WHERE id LIKE 'qa-%';"
d1 "DELETE FROM analytics_events WHERE id LIKE 'qa-%';"
# Two rows on one day (a tie that must break on the path), one empty and one NULL
# referrer, a "+00:00" suffix that a naive string compare would bucket wrongly,
# and two rows deliberately outside the window on each side.
d1 "INSERT INTO page_views (id, page_path, page_title, session_id, visitor_id, referrer, country, viewed_at) VALUES
  ('qa-1','/properties/lakehouse','Lakehouse','qas1','qav1','https://www.google.com/search?q=kelowna','CA','2020-03-05T10:00:00.000Z'),
  ('qa-2','/properties/lakehouse','Lakehouse','qas1','qav1','https://staging.restnest.ca/blog','ca','2020-03-05T11:00:00.000Z'),
  ('qa-3','/blog/wine','Wine','qas2','qav2','',NULL,'2020-03-06T09:00:00.000Z'),
  ('qa-4','/blog/wine','Wine','qas3','qav2',NULL,'US','2020-03-06T12:00:00+00:00'),
  ('qa-5','/long','Outside after','qas4','qav3','https://duckduckgo.com/?q=restnest','DE','2020-03-20T09:00:00.000Z'),
  ('qa-6','/old','Outside before','qas5','qav4',NULL,'MX','2020-02-28T23:59:59.000Z'),
  ('qa-7','/dropped','Beyond the clamp','qas6','qav5',NULL,'GB','2020-01-01T10:00:00.000Z');"
d1 "INSERT INTO analytics_events (id, created_at, event_name, occurred_at, visitor_id, session_id, deduplication_key) VALUES
  ('qae-1','$NOW','page_view','2020-03-05T10:00:00.000Z','qav1','qas1','qa-dedup-1'),
  ('qae-2','$NOW','inquiry_start','2020-03-05T10:05:00.000Z','qav1','qas1','qa-dedup-2'),
  ('qae-3','$NOW','page_view','2020-03-08T09:00:00.000Z','qav9','qas9','qa-dedup-3'),
  ('qae-4','$NOW','page_view','2020-04-20T09:00:00.000Z','qav8','qas8','qa-dedup-4');"
# The dedup index is what keeps the public tracker's retries out of the totals.
d1 "INSERT OR IGNORE INTO analytics_events (id, created_at, event_name, occurred_at, visitor_id, session_id, deduplication_key) VALUES
  ('qae-5','$NOW','page_view','2020-03-05T10:00:30.000Z','qav1','qas1','qa-dedup-1');"

echo "==> auth behaviour"
check 'overview without a session' 401 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/admin/analytics/overview")"
curl -s -m 20 -c "$JAR" -H 'Content-Type: application/json' -X POST \
  -d "{\"email\":\"$ADMIN\",\"password\":\"$PASS\"}" "$BASE/auth/login" > /dev/null
check 'qa admin session is valid' 200 "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$BASE/auth/me")"

echo "==> payload for $FROM..$TO"
curl -s -m 25 -b "$JAR" "$BASE/admin/analytics/overview?from=$FROM&to=$TO" \
  | FROM="$FROM" TO="$TO" python3 -c '
import json, os, sys
d = json.load(sys.stdin)
fp = d["firstParty"]
fails = 0

if fp["pageViews"] == 0:
    print("  [FAIL] no qa page views reached the endpoint, later checks skipped")
    sys.exit(1)

def check(label, want, got):
    global fails
    ok = str(want) == str(got)
    if not ok: fails += 1
    print("  [%s] %-46s %s%s" % ("ok  " if ok else "FAIL", label, got,
                                 "" if ok else " (want %s)" % want))

check("range", "%s..%s" % (os.environ["FROM"], os.environ["TO"]),
      "%s..%s" % (d["range"]["startDate"], d["range"]["endDate"]))
check("window_days", "10", d["meta"]["window_days"])
check("pageViews inside window", "4", fp["pageViews"])
check("uniqueVisitors (union, not sum)", "3", fp["uniqueVisitors"])
check("events inside window", "3", fp["events"])
check("deduped retry not double-counted", "3", fp["events"])
check("sessions", "3", fp["sessions"])
check("topPages length", "2", len(fp["topPages"]))
check("topPages tie-break on path", "/blog/wine", fp["topPages"][0]["key"])
check("topPages carry distinct visitors", "1", fp["topPages"][0]["visitors"])
check("topPages carries the title", "Wine", fp["topPages"][0]["title"])
check("countries fold case and rank", "CA:2/1,US:1/1",
      ",".join("%s:%s/%s" % (c["key"], c["value"], c["visitors"]) for c in d["countries"]))
check("country-less rows are not locations", "False", any(not c["key"] for c in d["countries"]))
check("window excludes /long", "False", any(p["key"] == "/long" for p in fp["topPages"]))
check("window excludes /old", "False", any(p["key"] == "/old" for p in fp["topPages"]))
check("topEvents ranked", "page_view", fp["topEvents"][0]["key"])
check("topEvents counts", "2", fp["topEvents"][0]["value"])
check("sources host-collapsed", "(internal),google.com",
      ",".join([s["key"] for s in fp["sources"]]))
check("self-referral is not a source", "False", "staging.restnest.ca" in [s["key"] for s in fp["sources"]])
check("daily buckets", "2", len(d["daily"]))
check("daily day 1", "2020-03-05:2/1",
      "%s:%s/%s" % (d["daily"][0]["date"], d["daily"][0]["views"], d["daily"][0]["visitors"]))
check("third-party metrics stay empty", "0", len(d["thirdParty"]["metrics"]))
check("integration derived from first party", "first_party", d["integrations"][0]["provider"])
check("integration status", "collecting", d["integrations"][0]["status"])
check("last event surfaced", "2020-03-06T12:00:00+00:00", d["integrations"][0]["last_success_at"])
check("query errors reported", "{}", json.dumps(d["meta"]["errors"]))
check("unavailable metrics listed", "True", "avg_duration_seconds" in d["meta"]["unavailable"])
sys.exit(1 if fails else 0)
' || FAILED=$((FAILED + 1))

echo "==> parameter handling"
q() { curl -s -m 25 -b "$JAR" "$BASE/admin/analytics/overview?$1"; }
pick() { python3 -c "import json,sys; print(json.load(sys.stdin)$1)"; }
count() { python3 -c "import json,sys; print(len(json.load(sys.stdin)$1))"; }

# A 366-day request is refused by clamping, not by erroring, and the clamp keeps
# the recent edge: qa-7 on 2020-01-01 must fall out of the window.
check 'multi-year span clamped to 365 days' 365 "$(q "from=2018-01-01&to=$(date -u +%Y-%m-%d)" | pick '["meta"]["window_days"]')"
check 'clamped window starts one day late' 2020-01-02 "$(q 'from=2020-01-01&to=2020-12-31' | pick '["range"]["startDate"]')"
check 'clamped window keeps recent rows' 6 "$(q 'from=2020-01-01&to=2020-12-31' | pick '["firstParty"]["pageViews"]')"
check 'clamped window keeps later events' 4 "$(q 'from=2020-01-01&to=2020-12-31' | pick '["firstParty"]["events"]')"
check 'wide window ranks four countries' 4 "$(q 'from=2020-01-01&to=2020-12-31' | count '["countries"]')"
check 'countryLimit is respected' 2 "$(q 'from=2020-01-01&to=2020-12-31&countryLimit=2' | count '["countries"]')"
check 'reversed from/to are swapped' "$FROM" "$(q "from=$TO&to=$FROM" | pick '["range"]["startDate"]')"
check 'clamped start drops the far day' False "$(q 'from=2020-01-01&to=2020-12-31' | python3 -c 'import json,sys; print(any(p["key"] == "/dropped" for p in json.load(sys.stdin)["firstParty"]["topPages"]))')"
check 'malformed days falls back to 30' 30 "$(q 'days=banana' | pick '["meta"]["window_days"]')"
check 'days is clamped to the maximum' 365 "$(q 'days=99999' | pick '["meta"]["window_days"]')"
check 'pageLimit is respected' 1 "$(q "from=$FROM&to=$TO&pageLimit=1" | count '["firstParty"]["topPages"]')"
check 'eventLimit is respected' 1 "$(q "from=$FROM&to=$TO&eventLimit=1" | count '["firstParty"]["topEvents"]')"
check 'empty window is zeroes, not nulls' 0 "$(q 'from=1999-01-01&to=1999-01-03' | pick '["firstParty"]["pageViews"]')"
check 'empty window still returns 200' 200 "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$BASE/admin/analytics/overview?from=1999-01-01&to=1999-01-03")"
# A write on the analytics path hits the CSRF gate (403) before routing, and is
# never routed (404) without a cookie; either way it must not be treated as a
# handler.
POST_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST -b "$JAR" -H 'Content-Type: application/json' -d '{}' "$BASE/admin/analytics/overview")
if [[ "$POST_CODE" == 403 || "$POST_CODE" == 404 ]]; then
  printf '  [ok  ] %-46s %s\n' 'POST is not a route' "$POST_CODE"
else
  printf '  [FAIL] %-46s got %s want 403|404\n' 'POST is not a route' "$POST_CODE"
  FAILED=$((FAILED + 1))
fi

check 'page_views stayed out of ADMIN_TABLES' 'table_not_allowed' \
  "$(curl -s -b "$JAR" "$BASE/admin/rows/page_views" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("error"))' 2>/dev/null)"
check 'daily_page_stats too' 'table_not_allowed' \
  "$(curl -s -b "$JAR" "$BASE/admin/rows/daily_page_stats" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("error"))' 2>/dev/null)"
# Confirms the endpoint is not reading a roll-up table that only exists on paper:
# `analytics_daily_aggregates` was never created in D1.
check 'no analytics roll-up table exists' 0 "$(scalar "SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name='analytics_daily_aggregates'")"

echo "==> non-admin session"
rm -f "$JAR"
curl -s -m 20 -c "$JAR" -H 'Content-Type: application/json' -X POST \
  -d "{\"email\":\"$USER\",\"password\":\"$PASS\"}" "$BASE/auth/login" > /dev/null
check 'plain user is refused' 403 "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$BASE/admin/analytics/overview?from=$FROM&to=$TO")"
# The role check runs before the table allowlist, so a non-admin sees "forbidden"
# rather than learning which tables exist.
check 'row reads need admin first' 'forbidden' \
  "$(curl -s -b "$JAR" "$BASE/admin/rows/page_views" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("error"))' 2>/dev/null)"

echo "==> cleanup"
rm -f "$JAR"
d1 "DELETE FROM auth_sessions WHERE user_id IN ('$ADMIN_ID','$USER_ID');"
d1 "DELETE FROM user_credentials WHERE user_id IN ('$ADMIN_ID','$USER_ID');"
d1 "DELETE FROM admin_user_roles WHERE user_id IN ('$ADMIN_ID','$USER_ID');"
d1 "DELETE FROM users WHERE id IN ('$ADMIN_ID','$USER_ID');"
d1 "DELETE FROM page_views WHERE id LIKE 'qa-%';"
d1 "DELETE FROM analytics_events WHERE id LIKE 'qa-%' OR deduplication_key LIKE 'qa-%';"
d1 "DELETE FROM rate_limits WHERE key LIKE 'login:%';"
printf '  %-20s %s\n' 'users left' "$(scalar "SELECT count(*) AS n FROM users WHERE id IN ('$ADMIN_ID','$USER_ID')")"
printf '  %-20s %s\n' 'credentials left' "$(scalar "SELECT count(*) AS n FROM user_credentials WHERE user_id IN ('$ADMIN_ID','$USER_ID')")"
printf '  %-20s %s\n' 'roles left' "$(scalar "SELECT count(*) AS n FROM admin_user_roles WHERE user_id IN ('$ADMIN_ID','$USER_ID')")"
printf '  %-20s %s\n' 'sessions left' "$(scalar "SELECT count(*) AS n FROM auth_sessions WHERE user_id IN ('$ADMIN_ID','$USER_ID')")"
printf '  %-20s %s\n' 'page_views left' "$(scalar "SELECT count(*) AS n FROM page_views WHERE id LIKE 'qa-%'")"
printf '  %-20s %s\n' 'events left' "$(scalar "SELECT count(*) AS n FROM analytics_events WHERE id LIKE 'qa-%'")"

echo
[[ "$FAILED" == 0 ]] && echo "all analytics probes passed" || echo "$FAILED probe(s) failed"
exit "$FAILED"
