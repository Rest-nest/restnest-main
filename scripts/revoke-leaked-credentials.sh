#!/usr/bin/env bash
# RN-S4, second half: the git history is one thing, the credentials inside the
# snapshot it held are another. worker/.wrangler/state/v3/d1/**.sqlite was a whole
# copy of the staging database — 4 auth_sessions rows, 1 user_credentials password
# hash, and a few hundred real email addresses — and it reached origin/main. Deleting
# it from history does not expire a single session.
#
#   bash scripts/revoke-leaked-credentials.sh              # staging, prompts for the token
#   TARGET=sim bash scripts/revoke-leaked-credentials.sh    # rehearse on a throwaway copy
#   REVOKE_ALL=1 bash scripts/revoke-leaked-credentials.sh  # every session, not just the leaked ones
#
# What it reads: the snapshot files themselves, and nothing else. No .env, no cookie
# jar, no stored secret outside that database copy.
# What it prints: counts, and the address of the one account whose password has to
# change. Never a token hash, never a password hash, never the other accounts.
# What it writes: DELETE on auth_sessions (and rate_limits when REVOKE_ALL asks for a
# clean slate). The password itself is rotated by scripts/set-user-password.sh, which
# this script hands over to rather than duplicating.
#
# Matching is by hash equality, so a session that was minted after the snapshot and
# never entered it is left alone unless REVOKE_ALL=1 says otherwise.

set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKER_DIR="$REPO/worker"

TARGET="${TARGET:-staging}"
DATABASE="${STAGING_D1:-restnest-staging}"
REVOKE_ALL="${REVOKE_ALL:-0}"
DRY_RUN="${DRY_RUN:-0}"
SNAPSHOT_DIR="${SNAPSHOT_DIR:-$WORKER_DIR/.wrangler/state/v3/d1}"

WORK="$(mktemp -d)"
STATE_DIR="$WORK/state"
trap 'rm -rf "$WORK"' EXIT

FAILED=0
say() { printf '%s\n' "$*"; }
head2() { printf '\n==> %s\n' "$*"; }
check() { # <label> <expected> <actual>
  if [[ "$2" == "$3" ]]; then printf '  [ok  ] %-52s %s\n' "$1" "$3"
  else printf '  [FAIL] %-52s got %s want %s\n' "$1" "$3" "$2"; FAILED=$((FAILED + 1)); fi
}
observe() { printf '  [    ] %-52s %s\n' "$1" "$2"; }
refuse() { printf 'refusing: %s\n' "$*" >&2; exit 2; }

# --- refusals first -----------------------------------------------------------
case "$TARGET" in sim|staging) : ;; *) refuse "TARGET must be sim or staging, got $TARGET" ;; esac
low="${DATABASE,,}"
[[ "$low" == *prod* || "$low" == *"restnest-ca"* ]] && refuse "D1 database $DATABASE looks like production"
[[ -d "$WORKER_DIR" && -f "$WORKER_DIR/wrangler.toml" ]] || refuse "no worker/wrangler.toml under $REPO; run this from a checkout"
[[ -d "$SNAPSHOT_DIR" ]] || refuse "no snapshot directory at $SNAPSHOT_DIR — the leaked state is already gone from this host, so there is nothing to match against"

if [[ "$TARGET" == sim ]]; then
  D1_ARGS=(--local --persist-to "$STATE_DIR")
else
  D1_ARGS=(--remote)
  # Staging D1 is read through wrangler, and wrangler needs a token this script must
  # never look for on disk. Without it wrangler fails and every count comes back empty,
  # which reads as "nothing was live" unless the reads are treated as load-bearing.
  if [[ "$DRY_RUN" != 1 && -z "${CLOUDFLARE_API_TOKEN:-}" ]]; then
    read -rsp "Cloudflare API token (D1 execute on $DATABASE, input hidden): " CLOUDFLARE_API_TOKEN
    printf '\n'
  fi
  [[ -n "${CLOUDFLARE_API_TOKEN:-}" || "$DRY_RUN" == 1 ]] || refuse 'no token, so no read of auth_sessions is possible'
  [[ -n "${CLOUDFLARE_API_TOKEN:-}" ]] && export CLOUDFLARE_API_TOKEN
fi

# A read that does not answer is not a zero. Refuse rather than report a clean target.
# Statement, not a substitution: `refuse` has to exit this shell, not a subshell.
need_number() { # <label> <value>
  [[ "$2" =~ ^[0-9]+$ ]] && return 0
  [[ "$DRY_RUN" == 1 && "$2" == dry ]] && return 0
  refuse "$1 did not answer a number (got '${2:-empty}'): wrangler could not read $DATABASE — nothing has been revoked"
}

d1() { # <sql> — one statement, output discarded unless it fails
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

# --- 1. what the snapshot actually carries ------------------------------------
head2 'read the leaked snapshot (counts only; nothing here is printed)'
[[ "$TARGET" == sim ]] && { cp -a "$WORKER_DIR/.wrangler/state" "$STATE_DIR" || refuse 'could not copy the local sim state'; say "  target: a copy of worker/.wrangler/state, not $DATABASE"; }

REPORT="$WORK/leaked.tsv"
node -e '
const { DatabaseSync } = require("node:sqlite");
const fs = require("fs"), path = require("path");
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : [/\.sqlite$/i.test(e.name) ? path.join(dir, e.name) : null]).filter(Boolean);
const out = [];
for (const file of walk(process.argv[1])) {
  if (/(^|\/)metadata\.sqlite$/.test(file)) continue;      // miniflare bookkeeping, not a database
  let db; try { db = new DatabaseSync(file, { readOnly: true }); } catch { continue; }
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type=\x27table\x27").all().map((r) => r.name));
  if (tables.has("auth_sessions"))
    for (const r of db.prepare("SELECT token_hash FROM auth_sessions WHERE token_hash IS NOT NULL").all())
      out.push(["session", r.token_hash, "", file]);
  if (tables.has("user_credentials"))
    for (const r of db.prepare("SELECT user_id, password_hash FROM user_credentials").all())
      out.push(["credential", r.user_id, r.password_hash, file]);
  db.close();
}
for (const row of out) console.log(row.join("\t"));
' "$SNAPSHOT_DIR" > "$REPORT" 2>/dev/null || refuse 'the snapshot could not be read; is node new enough for node:sqlite?'

SESSIONS=(); CRED_USERS=(); CRED_HASHES=(); SOURCE_FILE=''
while IFS=$'\t' read -r kind a b file; do
  case "$kind" in
    session) [[ "$a" =~ ^[0-9a-f]{64}$ ]] && { SESSIONS+=("$a"); SOURCE_FILE="${SOURCE_FILE:-$file}"; } ;;
    credential) CRED_USERS+=("$a"); CRED_HASHES+=("$b"); SOURCE_FILE="${SOURCE_FILE:-$file}" ;;
  esac
done < "$REPORT"

# Deduplicate: several snapshot files in one directory tree can hold the same rows.
mapfile -t SESSIONS < <(printf '%s\n' "${SESSIONS[@]:-}" | sed '/^$/d' | sort -u)
mapfile -t CRED_USERS < <(printf '%s\n' "${CRED_USERS[@]:-}" | sed '/^$/d' | sort -u)
mapfile -t CRED_HASHES < <(printf '%s\n' "${CRED_HASHES[@]:-}" | sed '/^$/d' | sort -u)

check 'the snapshot was readable' 1 "$([[ -s "$REPORT" || ${#SESSIONS[@]} -gt 0 ]] && echo 1 || echo 0)"
observe 'session token hashes in it' "${#SESSIONS[@]}"
observe 'password hashes in it' "${#CRED_HASHES[@]}"
[[ ${#SESSIONS[@]} -eq 0 && ${#CRED_HASHES[@]} -eq 0 ]] && refuse 'the snapshot holds no sessions and no credentials; nothing to revoke'

sql_list() { local out=""; for v in "$@"; do out+="'$v',"; done; printf '%s' "${out%,}"; }  # quoted IN list

# --- sim: make the copy really be the leaked snapshot -------------------------
# The local state directory holds whichever database the last sim run created, not
# necessarily the one that was committed. Overwriting every candidate in a throwaway
# copy means the delete path below is exercised against the rows that actually left
# this machine inside git, instead of passing vacuously against an empty one.
if [[ "$TARGET" == sim && -n "$SOURCE_FILE" ]]; then
  head2 'sim: replace the copied databases with the committed snapshot'
  DB_DIR="$STATE_DIR/v3/d1/miniflare-D1DatabaseObject"
  replaced=0
  for candidate in "$DB_DIR"/*.sqlite; do
    [[ -f "$candidate" && "$(basename "$candidate")" != metadata.sqlite ]] || continue
    rm -f "$candidate-wal" "$candidate-shm"
    cp "$SOURCE_FILE" "$candidate" && replaced=$((replaced + 1))
  done
  check 'a sim database now holds the leaked rows' 1 "$([[ $replaced -gt 0 ]] && echo 1 || echo 0)"
fi

# --- 2. the sessions ----------------------------------------------------------
head2 "auth_sessions on $TARGET"
BEFORE=$(d1val "SELECT COUNT(*) FROM auth_sessions")
need_number 'sessions on the target before' "$BEFORE"
observe 'sessions on the target before' "$BEFORE"

if [[ ${#SESSIONS[@]} -gt 0 ]]; then
  LIST="$(sql_list "${SESSIONS[@]}")"
  MATCH=$(d1val "SELECT COUNT(*) FROM auth_sessions WHERE token_hash IN ($LIST)")
  need_number 'the leaked-session count' "$MATCH"
  observe 'of those, live on the target' "$MATCH"
  if [[ "$MATCH" == 0 ]]; then
    say '  none of the leaked hashes are current sessions: they expired, were rotated, or never reached this database'
  else
    OUT=$(d1 "DELETE FROM auth_sessions WHERE token_hash IN ($LIST)")
    printf '%s' "$OUT" | grep -qiE 'not authorized|Command failed|error' && say "  the delete answered: $(printf '%s' "$OUT" | tail -1)"
    GONE=$(d1val "SELECT COUNT(*) FROM auth_sessions WHERE token_hash IN ($LIST)")
    need_number 'the re-read after the delete' "$GONE"
    check 'the leaked sessions are gone' 0 "$GONE"
  fi
fi

if [[ "$REVOKE_ALL" == 1 ]]; then
  head2 'REVOKE_ALL: every session goes, so a token copied from the snapshot cannot be hiding behind a rotation'
  d1 "DELETE FROM auth_sessions" >/dev/null
  LEFT=$(d1val "SELECT COUNT(*) FROM auth_sessions")
  need_number 'the session count after REVOKE_ALL' "$LEFT"
  check 'no session survives on the target' 0 "$LEFT"
  if [[ "$TARGET" == staging ]]; then
    d1 "DELETE FROM rate_limits" >/dev/null
    say '  rate_limits cleared too, so a locked account is not left locked'
  fi
fi

# --- 3. the password ----------------------------------------------------------
head2 'the account whose password hash is in the snapshot'
EXPOSED_EMAIL=''
LIVE=0
if [[ ${#CRED_HASHES[@]} -gt 0 ]]; then
  for h in "${CRED_HASHES[@]}"; do
    [[ "$h" == *[[:space:]]* ]] && continue          # never interpolate anything but the expected shape
    case "$h" in pbkdf2-sha256\$*) : ;; *) continue ;; esac
    c=$(d1val "SELECT COUNT(*) FROM user_credentials WHERE password_hash='$h'")
    need_number 'the credential count' "$c"
    LIVE=$((LIVE + c))
  done
  observe 'accounts still holding that exact hash' "$LIVE"
  if [[ "$LIVE" == 0 ]]; then
    say '  the leaked hash is not a live credential; the password has moved on since the snapshot'
  else
    for u in "${CRED_USERS[@]}"; do
      [[ "$u" =~ ^[0-9a-fA-F-]{8,}$ ]] || continue
      e=$(d1val "SELECT email FROM users WHERE id='$u'")
      [[ -n "$e" ]] && EXPOSED_EMAIL="$e"
    done
    check 'the account can be named' 1 "$([[ -n "$EXPOSED_EMAIL" ]] && echo 1 || echo 0)"
  fi
fi

# --- 4. hand over -------------------------------------------------------------
head2 'next'
if [[ -n "$EXPOSED_EMAIL" ]]; then
  say "  rotate it now:  bash scripts/set-user-password.sh '$EXPOSED_EMAIL'"
elif [[ "$LIVE" != 0 ]]; then
  say '  a leaked hash is live but its row did not name an account: run scripts/set-user-password.sh'
  say '  against every admin address you use, starting with your own'
else
  say '  no leaked credential is live on this target'
fi
say "  the snapshot carried ${#CRED_HASHES[@]} password hash(es) and ${#SESSIONS[@]} session hash(es)"
say '  then, from the box: git log --full-history -- worker/.wrangler   (must print nothing)'

printf '\n'
if (( FAILED )); then printf 'RESULT FAIL (%s)\n' "$FAILED"; exit 1; fi
printf 'RESULT PASS\n'
