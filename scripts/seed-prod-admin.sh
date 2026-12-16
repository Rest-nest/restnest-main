#!/usr/bin/env bash
# Seed the first admin user of the PRODUCTION content Worker, whose login
# opens the Content Automation panel. Run on the VPS, from the repo root:
#
#   bash scripts/seed-prod-admin.sh
#
# The email is typed normally; the password is typed twice, hidden, and never
# echoed. The password hash is computed on the box (PBKDF2-SHA256, the exact
# format worker/src/auth-utils.mjs verifies) and goes to the prod D1 via
# wrangler -- it never passes through chat or logs. Nothing is inserted if the
# email already exists.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKER_DIR="$REPO_ROOT/worker"
DATABASE="restnest-prod-content"

if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  read -rsp 'Cloudflare API token (D1 execute, input hidden): ' CLOUDFLARE_API_TOKEN
  echo
fi
export CLOUDFLARE_API_TOKEN

IFS= read -r -p 'Admin email (this is the panel login): ' ADMIN_EMAIL
ADMIN_EMAIL="${ADMIN_EMAIL//[$'\t\r\n']/}"
[[ -n "$ADMIN_EMAIL" ]] || { echo 'email is required' >&2; exit 1; }

read -rs -p 'Password (hidden): ' PW1; echo
read -rs -p 'Password again (hidden): ' PW2; echo
[[ "$PW1" == "$PW2" ]] || { echo 'passwords do not match' >&2; exit 1; }
[[ "${#PW1}" -ge 10 ]] || { echo 'password must be at least 10 characters' >&2; exit 1; }
PW="$PW1"; PW1=""; PW2=""

cd "$WORKER_DIR"

echo "==> database $DATABASE"
EXISTING=$(npx wrangler d1 execute "$DATABASE" --remote -c wrangler.prod.toml --command \
  "SELECT count(*) AS n FROM users WHERE lower(email) = lower('${ADMIN_EMAIL//\'/\'\'}')" 2>/dev/null \
  | python3 -c 'import json,sys
s=sys.stdin.read()
try:
    payload=json.loads(s[s.find("["):])
    print(payload[0].get("results",[{}])[0].get("n","?"))
except Exception:
    print("?")' || true)
if [[ "$EXISTING" != "0" ]]; then
  echo "  [FAIL] email already present ($EXISTING row(s)) -- nothing inserted" >&2
  exit 1
fi

HASH_AND_ID=$(python3 - "$PW" <<'PYEOF'
import base64, hashlib, os, sys, uuid
pw = sys.argv[1]
salt = os.urandom(16)
key = hashlib.pbkdf2_hmac('sha256', pw.encode('utf-8'), salt, 100000, dklen=32)
stored = 'pbkdf2-sha256$100000$%s$%s' % (
    base64.b64encode(salt).decode(), base64.b64encode(key).decode())
print(stored)
print(uuid.uuid4())
PYEOF
)
PW=""
STORED_HASH="$(printf '%s\n' "$HASH_AND_ID" | sed -n 1p)"
USER_ID="$(printf '%s\n' "$HASH_AND_ID" | sed -n 2p)"
NOW="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
EMAIL_SQL="${ADMIN_EMAIL//\'/\'\'}"

npx wrangler d1 execute "$DATABASE" --remote -c wrangler.prod.toml --command \
  "INSERT INTO users (id, role, email, is_super_admin, created_at, updated_at) VALUES ('$USER_ID', 'super_admin', '$EMAIL_SQL', 1, '$NOW', '$NOW');" \
  >/dev/null
npx wrangler d1 execute "$DATABASE" --remote -c wrangler.prod.toml --command \
  "INSERT INTO user_credentials (user_id, password_hash, password_updated_at) VALUES ('$USER_ID', '$STORED_HASH', '$NOW');" \
  >/dev/null
npx wrangler d1 execute "$DATABASE" --remote -c wrangler.prod.toml --command \
  "INSERT INTO admin_user_roles (user_id, email, role, updated_at) VALUES ('$USER_ID', '$EMAIL_SQL', 'super_admin', '$NOW');" \
  >/dev/null
STORED_HASH=""

echo '==> verify by counts (values are never printed)'
COUNT=$(npx wrangler d1 execute "$DATABASE" --remote -c wrangler.prod.toml --command \
  "SELECT (SELECT count(*) FROM users WHERE id = '$USER_ID') || '|' || (SELECT count(*) FROM user_credentials WHERE user_id = '$USER_ID') || '|' || (SELECT count(*) FROM admin_user_roles WHERE user_id = '$USER_ID') AS counts" 2>/dev/null \
  | python3 -c 'import json,sys
s=sys.stdin.read()
try:
    payload=json.loads(s[s.find("["):])
    print(payload[0].get("results",[{}])[0].get("counts","?"))
except Exception:
    print("?")' || true)
if [[ "$COUNT" == "1|1|1" ]]; then
  echo "  [ok  ] users|credentials|roles rows: $COUNT"
  echo 'done -- the panel login is ready once the Content Automation port lands'
else
  echo "  [FAIL] expected 1|1|1, got $COUNT" >&2
  exit 1
fi
