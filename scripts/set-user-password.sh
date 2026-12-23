#!/usr/bin/env bash
# Set (or reset) a staging admin password for a Worker/D1 user.
# Prompts for the new password; never takes it from the command line.
# Usage: bash scripts/set-user-password.sh <email>
set -euo pipefail

EMAIL="${1:-}"
if [ -z "$EMAIL" ]; then
  echo "usage: $0 <email>" >&2
  exit 2
fi

DB="restnest-staging"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../worker"

# Escape single quotes for the SQL string literal.
EMAIL_SQL="${EMAIL//\'/\'\'}"

USER_ID=$(npx wrangler d1 execute "$DB" --remote --json \
  --command "SELECT id FROM users WHERE lower(email)=lower('$EMAIL_SQL') LIMIT 1" 2>/dev/null \
  | python3 -c 'import sys,json
s=sys.stdin.read(); i=s.find("[")
d=json.loads(s[i:]) if i>=0 else []
r=d[0]["results"] if d else []
print(r[0]["id"] if r else "")')

if [ -z "$USER_ID" ]; then
  echo "No user found for $EMAIL" >&2
  exit 1
fi
echo "User: $EMAIL  ($USER_ID)"

read -rsp "New password: " PW1; echo
read -rsp "Confirm password: " PW2; echo
if [ "$PW1" != "$PW2" ]; then
  echo "Passwords do not match" >&2
  exit 1
fi
if [ "${#PW1}" -lt 8 ]; then
  echo "Password must be at least 8 characters" >&2
  exit 1
fi

# Produce a hash in the Worker's format: pbkdf2-sha256$<iter>$<b64 salt>$<b64 key>
HASH=$(PASSWORD="$PW1" node -e '
const crypto = require("crypto").webcrypto;
const enc = new TextEncoder();
const iter = 100000;
(async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(process.env.PASSWORD), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, key, 256);
  const b64 = (u8) => Buffer.from(u8).toString("base64");
  process.stdout.write(`pbkdf2-sha256$${iter}$${b64(salt)}$${b64(new Uint8Array(bits))}`);
})();
')

NOW="strftime('%Y-%m-%dT%H:%M:%fZ','now')"
SQL="INSERT INTO user_credentials (user_id, password_hash, password_updated_at)
VALUES ('$USER_ID', '$HASH', $NOW)
ON CONFLICT(user_id) DO UPDATE SET
  password_hash = excluded.password_hash,
  password_updated_at = excluded.password_updated_at,
  failed_attempts = 0,
  locked_until = NULL,
  updated_at = $NOW"

npx wrangler d1 execute "$DB" --remote --command "$SQL" >/dev/null 2>&1 \
  && echo "Password updated." \
  || { echo "Failed to write password (D1 write quota / connectivity)." >&2; exit 1; }

# Verify the stored hash against the entered password (read-only, same algorithm as the Worker).
STORED=$(npx wrangler d1 execute "$DB" --remote --json \
  --command "SELECT password_hash FROM user_credentials WHERE user_id='$USER_ID'" 2>/dev/null \
  | python3 -c 'import sys,json
s=sys.stdin.read(); i=s.find("[")
d=json.loads(s[i:]) if i>=0 else []
r=d[0]["results"] if d else []
print(r[0]["password_hash"] if r else "")')

PASSWORD="$PW1" STORED="$STORED" node -e '
const crypto = require("crypto").webcrypto;
const enc = new TextEncoder();
const [algo, iter, saltB64, hashB64] = String(process.env.STORED).split("$");
(async () => {
  if (algo !== "pbkdf2-sha256") { console.log("verify: FAILED (bad stored format)"); process.exit(1); }
  const salt = new Uint8Array(Buffer.from(saltB64, "base64"));
  const expected = Buffer.from(hashB64, "base64");
  const key = await crypto.subtle.importKey("raw", enc.encode(process.env.PASSWORD), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: Number(iter), hash: "SHA-256" }, key, expected.length * 8);
  const ok = Buffer.from(new Uint8Array(bits)).equals(expected);
  console.log("verify:", ok ? "OK" : "FAILED");
  process.exit(ok ? 0 : 1);
})();
'
