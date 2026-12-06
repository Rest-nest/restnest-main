#!/usr/bin/env bash
# secret-state-guard.sh — refuse runtime state, personal data and credentials before they are committed.
#
# WHY THIS EXISTS. RN-S4: a 12 MB miniflare/D1 state directory (`worker/.wrangler/**`) reached the
# public default branch and sat there for three days holding 307 email addresses, 209 phone numbers,
# one password hash and four session token hashes. The CI job that predates this script could not have
# caught it. That job greps for key-shaped strings (`sk-…`, `AIza…`, private keys) and for files named
# exactly `.env`. A binary SQLite file is not key-shaped, and `.wrangler/state/v3/cache/…` is not named
# `.env`. The leak was a *path and a data shape*, not a token. So this guard checks four things in one
# pass: the path, the size, the density of person-shaped data, and the known credential shapes.
#
# ONE SCRIPT, THREE ENTRY POINTS. The pre-commit hook runs `--staged`; CI runs `--all`; `--check-file`
# tests one file on disk before it is ever added. All three read the same rules, so a commit that
# passes locally cannot fail differently upstream and neither side can drift into a weaker check.
#
# NOTHING IS ECHOED. A credential finding prints the path, the rule id, the match count and the first
# matching line number — never the matched text. A guard that prints secrets into a CI log is a second
# leak, which is precisely how RN-S4 grew: the file sat in a public repository, readable by anyone.
#
# VACUOUS PASSES ARE FAILURES. `--all` with no files, an unreadable tracked file, or a missing tool
# exits 2 rather than 0. That is the same class of bug that made the first staging revocation run
# report a clean target without reading one (CHANGELOG 2026-12-05, `revoke-leaked-credentials.sh`),
# and this script reproduced it on its own first run: `MODE` held `--all` while every reader compared
# against `all`, so `--all` fell through to the index branch, `git show :path` returned nothing for
# tracked-but-unstaged files, and the guard announced "0 file(s), 0 finding(s)" as a clean result.
# The mode is now normalised once, in one place, and `--self-test` has a case per mode. The controls
# earned their place twice more on the same day: `config/deploy.env` scanned clean because the env rule
# only matched basenames *starting* with `.env`, and PEM-PRIVATE-KEY never fired at all because a
# pattern beginning with `-` is handed to grep as an option. Both looked like passing checks. Both are
# the reason the CI job now runs --self-test as a gate: a rule that silently stops firing is worse than
# a rule nobody wrote, because everyone is then reading a green tick.
#
# THRESHOLDS ARE MEASURED, NOT GUESSED (all 2026-12-06, on this tree):
#   email shapes, tracked text files       max 17              -> fail at 40
#   email shapes, tracked binaries         max 5 (one .png)
#   phone shapes, tracked binaries         max 84 (same .png); every other asset <= 1
#   the leaked D1 blob itself              emails 934, phones 70,311, 11,943,936 bytes
# The binary rule is therefore conjunctive. A generated photograph carries long digit runs by
# accident; a leaked customer table carries addresses *and* numbers. Requiring both is what separates
# an 84-run PNG from a 70,311-run database, and requiring either alone could not.
#
# Modes:  --staged | --all | --check-file <path> | --list-rules | --self-test
# Overrides: EMAIL_THRESHOLD, BINARY_EMAIL_THRESHOLD, PHONE_THRESHOLD, SIZE_WARN_BYTES, GUARD_BASELINE

EMAIL_THRESHOLD="${EMAIL_THRESHOLD:-40}"               # measured max on tracked text files today: 17
BINARY_EMAIL_THRESHOLD="${BINARY_EMAIL_THRESHOLD:-10}" # measured max on tracked binaries today: 5
PHONE_THRESHOLD="${PHONE_THRESHOLD:-50}"               # measured max on tracked binaries: 84, but with 5 emails
SIZE_WARN_BYTES="${SIZE_WARN_BYTES:-5242880}"          # measured max tracked file today: 3.2 MB of legitimate art
EMAIL_RE='[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
PHONE_RE='\+?[0-9][0-9 .()-]{9,}[0-9]'

# Paths that are never source. Matched against the repo-relative path.
STATE_PATH_RE='(^|/)\.wrangler/|(^|/)\.dev\.vars([.]lock)?$|(^|/)node_modules/|(^|/)(backups?|dumps?)/|\.sqlite(-[A-Za-z]+)?$|\.(bundle|dump|bak|zst|gz)$|(^|/)\.DS_Store$|(^|/)(.env\.local|secrets?[.]json|credentials?[.]json)$'
# Measured gap, found by --self-test on 2026-12-06: the first version matched only basenames *starting*
# with `.env`, so `config/deploy.env` scanned clean. RN-S14 is precisely the story of a rule that
# matched one spelling of a filename and nothing else, so this one takes `.env`, `.env.<name>` and
# `<name>.env`.
ENV_PATH_RE='(^|/)[A-Za-z0-9_.-]*\.env([.-][A-Za-z0-9_-]+)?$'
# `.env.example` is documentation and is allowed; `.env.production` is a real tracked problem (RN-S14)
# and is listed in KNOWN_TRACKED so it warns today instead of being quietly deleted from the rule.
ENV_ALLOWED_RE='(^|/)\.env\.example$'
# Held as a known-tracked exception so RN-S14 cannot be forgotten. When it is fixed, drop the entry —
# the guard then fails the day someone re-adds the file, which is the point.
KNOWN_TRACKED='.env.production'

# Credential shapes. ERE, one per line: "id|regex". ASSIGNED-SECRET is not in this list because it has
# to look at the *value*, and a regex cannot tell "this looks like a key" from "this looks like a
# sentence" — see value_is_credential_like.
CRED_RULES=(
  'PEM-PRIVATE-KEY|-----BEGIN [A-Z ]*PRIVATE KEY-----'
  'OPENAI-KEY|\bsk-[A-Za-z0-9]{20,}'
  'GOOGLE-KEY|\bAIza[0-9A-Za-z_-]{20,}\b'
  'AWS-ACCESS-KEYID|\bAKIA[0-9A-Z]{16}\b'
  'GITHUB-TOKEN|\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b'
  'CLOUDFLARE-TOKEN|\bcfat_[A-Za-z0-9_-]{16,}\b|\bcf_[A-Za-z0-9]{20,}\b'
  'SENDGRID-KEY|\bsgl_[A-Za-z0-9_.\-]{20,}'
  'SLACK-TOKEN|\bxox[baprs]-[A-Za-z0-9-]{10,}'
  'JWT-IN-SOURCE|\beyJ[A-Za-z0-9_-]{16,}\.eyJ[A-Za-z0-9_-]{16,}\.'
  'DSN-PASSWORD|[A-Za-z][A-Za-z0-9+.-]*://[^/[:space:]"'"'"':@]+:[^/[:space:]"'"'"'@]{6,}@'
)
# The assignment shape. Whether the value is a credential is decided per match, not here.
ASSIGNED_NAME='CLOUDFLARE_API_TOKEN|SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE_KEY|AWS_SECRET_ACCESS_KEY|REVALIDATE_SECRET|SESSION_SECRET|API_TOKEN|ACCESS_TOKEN'
ASSIGNED_RE="(${ASSIGNED_NAME})[[:space:]]*=[[:space:]]*[\"']?[A-Za-z0-9_/+=.-]{12,}"

# One pass over the file for the common case. Ten greps per file across ~840 tracked files is ~8,400
# processes in CI to reach a result that is almost always "nothing matched", so the shapes are joined
# into one alternation and the per-rule attribution loop runs only for a file that actually hits.
CRED_COMBINED=""
for _entry in "${CRED_RULES[@]}"; do
  CRED_COMBINED+="${CRED_COMBINED:+|}(${_entry#*|})"
done
unset _entry

MODE="${1:-}"
# Normalise the dash away once. When this block was first added the dispatch at the bottom still
# matched `--all`, so the rewritten mode fell through to `usage` — a loud failure, the only kind this
# script is allowed to fail with, and the reason the bug was found the same day it was written.
case "$MODE" in
  --all) MODE=all ;;
  --staged) MODE=staged ;;
  --check-file) MODE=file ;;
  --list-rules) MODE=list-rules ;;
  --self-test) MODE=self-test ;;
esac
# Where bytes come from. `staged` reads the INDEX, so "fixed on disk but dirty in the index" cannot
# pass; the other modes read the file itself.
case "$MODE" in
  staged) READ=index ;;
  *)      READ=disk ;;
esac
TARGET_FILE="${2:-}"
# Named, not `CI`: this script's own `CI` variable used to shadow the `CI=true` every runner sets, and
# the flag actually means "emit GitHub Actions workflow commands too". GITHUB_ACTIONS is what GitHub
# exports; the human-readable markers below are printed regardless, because the controls grep them.
ANNOTATE="${GITHUB_ACTIONS:-}"
FINDINGS=0
WARNINGS=0
MUTED=0
SCANNED=0
TODAY=$(date +%F)

rule_lines() {
  printf '%s\n' \
    'STATE-PATH       runtime state / database / archive path is never source' \
    'ENV-PATH         .env and .env.<name> are never source (.env.example excepted)' \
    'UNREADABLE       --all only: a tracked file the worktree cannot show us, so nothing was scanned' \
    'PII-DENSITY      text file holds >= $EMAIL_THRESHOLD address-shaped strings' \
    'PII-BINARY       non-text file holds >= $BINARY_EMAIL_THRESHOLD address shapes AND >= $PHONE_THRESHOLD phone-shaped runs' \
    'CREDENTIAL       a known credential shape (path, rule id, count, first line; value never printed)' \
    'BIG-FILE         advisory: larger than $SIZE_WARN_BYTES' \
    'BASELINE-STALE   --all only: a baseline entry that no longer matches any finding, so it mutes nothing'
  printf '  credential ids:\n'
  local entry
  for entry in "${CRED_RULES[@]}"; do
    printf '    %-18s %s\n' "${entry%%|*}" "${entry#*|}"
  done
  printf '    %-18s %s\n' 'ASSIGNED-SECRET' "$ASSIGNED_RE — plus value_is_credential_like()"
  printf '%s\n' '' \
    '  baseline file: scripts/secret-state-guard.baseline — TAB-separated rule, path, expiry date, reason.' \
    '  An entry downgrades one matching finding to a warning until its expiry date, after which the' \
    '  date itself is a failure. An entry that stops matching anything is also a failure. Muting is' \
    '  possible but never free, never silent, and never permanent.'
}

# ---------------------------------------------------------------------------
# Baseline: findings that have been reviewed and not yet fixed. Deliberately narrow — one rule, one
# path, one expiry date — so that a mute is a dated decision with a stated reason rather than an
# exclusion list that outlives the problem it was written for.
# ---------------------------------------------------------------------------
# Resolved against the script's own location rather than the working directory. A guard whose mute file
# silently fails to load gets *stricter* without telling anyone, which is the safe direction — but it
# also means CI and the hook could disagree about the same commit, and that disagreement is what makes
# people start passing --no-verify. So the default is derived, and the count is always printed.
SELF_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd || echo .)
BASE_FILE="${GUARD_BASELINE:-$SELF_DIR/secret-state-guard.baseline}"
BASELINE=()   # "rule<TAB>path<TAB>expires<TAB>reason"
BASE_USED=()  # parallel flags, 1 once an entry has muted something in this run

load_baseline() {
  local file="$1" line rule rest path exp reason
  [[ -n "$file" && -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" == \#* || -z "$line" ]] && continue
    rule="${line%%$'\t'*}"; rest="${line#*$'\t'}"
    path="${rest%%$'\t'*}"; rest="${rest#*$'\t'}"
    exp="${rest%%$'\t'*}";  reason="${rest#*$'\t'}"
    [[ -n "$rule" && -n "$path" && -n "$exp" ]] || continue
    BASELINE+=("${rule}"$'\t'"${path}"$'\t'"${exp}"$'\t'"${reason}")
    BASE_USED+=(0)
  done < "$file"
}

# A baseline rule covers a finding rule exactly or as an id prefix, so `CREDENTIAL` covers
# `CREDENTIAL:JWT-IN-SOURCE` — one line per reviewed file, not one per regex.
#
# Sets BASE_HIT (entry index) and BASE_REASON instead of printing, because the caller has to mark the
# entry used. The first version returned the reason by command substitution — `muted=$(baseline_match …)`
# — which ran the whole function in a subshell, threw away the flag, and then reported every live mute
# as BASELINE-STALE. A mute that marks itself unused is a mute that fails the build it was written for.
BASE_HIT=-1
BASE_REASON=""
baseline_match() { # $1=finding rule $2=path -> 0 if an entry covers it
  local want="$1" path="$2" i n=${#BASELINE[@]} e br rest bp bx bh
  BASE_HIT=-1; BASE_REASON=""
  (( n == 0 )) && return 1
  for (( i=0; i<n; i++ )); do
    e="${BASELINE[$i]}"
    br="${e%%$'\t'*}"; rest="${e#*$'\t'}"
    bp="${rest%%$'\t'*}"; rest="${rest#*$'\t'}"
    bx="${rest%%$'\t'*}"; bh="${rest#*$'\t'}"
    [[ "$bp" == "$path" ]] || continue
    case "$want" in
      "$br"|"$br":*)
        BASE_HIT=$i
        if [[ "$bx" < "$TODAY" ]]; then
          BASE_REASON="EXPIRED on $bx — $bh"
        else
          BASE_REASON="$bh (expires $bx)"
        fi
        return 0 ;;
    esac
  done
  return 1
}

# Annotate for GitHub Actions *in addition to* the human line, never instead of it. This was an `if CI
# then ::error else [FAIL]` switch, and it broke the first CI run of --self-test: the controls decide
# with `grep '\[FAIL\]'`, which matches nothing once the marker becomes `::error file=…`, so every
# "must refuse" fixture read as a pass and the job exited 1 while the guard itself was working. A
# detector whose output changes shape with the environment is the vacuous pass again, one level up.
report() { # $1=fail|warn $2=rule $3=path $4=detail
  local level="$1" rule="$2" path="$3" detail="$4"
  if [[ "$level" == fail ]]; then
    if baseline_match "$rule" "$path"; then
      BASE_USED[$BASE_HIT]=1
      if [[ "$BASE_REASON" == EXPIRED* ]]; then
        # An expired review is not a mute; it is a finding that says why it is still here.
        detail="${detail} — baseline ${BASE_REASON}"
      else
        WARNINGS=$((WARNINGS + 1)); MUTED=$((MUTED + 1))
        echo "  [warn] ${rule}: ${path} — ${detail} [baseline: ${BASE_REASON}]"
        [[ -n "$ANNOTATE" ]] && echo "::warning file=${path}::[${rule}] BASELINE: ${detail} — ${BASE_REASON}"
        return
      fi
    fi
    FINDINGS=$((FINDINGS + 1))
    echo "  [FAIL] ${rule}: ${path} — ${detail}"
    [[ -n "$ANNOTATE" ]] && echo "::error file=${path}::[${rule}] ${detail}"
  else
    WARNINGS=$((WARNINGS + 1))
    echo "  [warn] ${rule}: ${path} — ${detail}"
    [[ -n "$ANNOTATE" ]] && echo "::warning file=${path}::[${rule}] ${detail}"
  fi
}

content() { # $1=path -> bytes on stdout
  if [[ "$READ" == index ]]; then git show ":$1" 2>/dev/null
  else cat -- "$1" 2>/dev/null; fi
}

count_matches() { # $1=path $2=regex -> number of matches (not lines)
  { content "$1" | grep -aoE -e "$2" 2>/dev/null || true; } | wc -l | tr -d ' '
}

first_match_line() { # $1=path $2=regex -> first line number, or 0
  local n
  n=$( { content "$1" | grep -anE -e "$2" 2>/dev/null || true; } | head -1 | cut -d: -f1 )
  printf '%s' "${n:-0}"
}

file_size() { # $1=path -> bytes
  if [[ "$READ" == index ]]; then git cat-file -s ":$1" 2>/dev/null || echo 0
  else wc -c < "$1" 2>/dev/null | tr -d ' ' || echo 0; fi
}

is_binary() { # $1=path -> 0 if the bytes are not decodable text
  local size; size=$(file_size "$1")
  [[ "$size" =~ ^[0-9]+$ ]] || size=0
  (( size == 0 )) && return 1
  content "$1" | grep -Iq . 2>/dev/null && return 1 || return 0
}

# Is this assigned value a credential, or a sentence? The measured reason: `docs/hostaway-checkout-contract.md`
# writes SUPABASE_SERVICE_ROLE_KEY=<23 characters, mask aaaaaa-aaaa-aaaaaaa-aaa> twice — a reference to
# where the key lives, not the key — and a regex alone called that a leak. Real keys are JWT-shaped, long
# hex, or mixed-class base64-ish; references to them keep the character classes of prose.
value_is_credential_like() { # $1=value
  local v="$1"
  v="${v%\"}"; v="${v#\"}"; v="${v#\'}"
  (( ${#v} >= 16 )) || return 1
  [[ "$v" == eyJ* ]] && return 0
  [[ "$v" =~ ^[0-9a-fA-F]{32,}$ ]] && return 0
  [[ "$v" =~ [A-Z] && "$v" =~ [a-z] && "$v" =~ [0-9] ]] && return 0
  return 1
}

scan_file() {
  local path="$1"
  SCANNED=$((SCANNED + 1))

  # 1. path rules
  if printf '%s' "$path" | grep -qE -e "$STATE_PATH_RE"; then
    report fail STATE-PATH "$path" "runtime state / database / archive path; untrack it and keep it gitignored"
  fi
  if printf '%s' "$path" | grep -qE -e "$ENV_PATH_RE" && ! printf '%s' "$path" | grep -qE -e "$ENV_ALLOWED_RE"; then
    if [[ "$path" == "$KNOWN_TRACKED" ]]; then
      report warn ENV-PATH "$path" "already tracked with a benign key; tracked as RN-S14, fails when any other .env appears"
    else
      report fail ENV-PATH "$path" "env file must not be source; use .env.example for documentation"
    fi
  fi

  # 2. readable, then size (advisory: legitimate public imagery already reaches 3.2 MB)
  # `--all` reads checked-out files, so a tracked file missing from the worktree would be counted as
  # scanned while nothing was read — the vacuous pass this script exists to stop. It refuses instead.
  if [[ "$MODE" == all ]] && [[ ! -r "$path" ]]; then
    report fail UNREADABLE "$path" "tracked but not readable in the worktree: the guard could not scan it"
    return
  fi
  local size; size=$(file_size "$path")
  if [[ "$size" =~ ^[0-9]+$ ]] && (( size > SIZE_WARN_BYTES )); then
    report warn BIG-FILE "$path" "${size} bytes in source (warn threshold ${SIZE_WARN_BYTES}); a database or dump does not belong in git"
  fi

  # 3. personal-data density — the shape that actually leaked
  local emails phones binary=0
  emails=$(count_matches "$path" "$EMAIL_RE")
  if is_binary "$path"; then binary=1; fi
  if [[ "$emails" =~ ^[0-9]+$ ]] && (( emails >= EMAIL_THRESHOLD )) && (( binary == 0 )); then
    report fail PII-DENSITY "$path" "${emails} address-shaped strings in a text file (threshold ${EMAIL_THRESHOLD})"
  fi
  if (( binary == 1 )); then
    phones=$(count_matches "$path" "$PHONE_RE")
    if [[ "$emails" =~ ^[0-9]+$ ]] && [[ "$phones" =~ ^[0-9]+$ ]] \
       && (( emails >= BINARY_EMAIL_THRESHOLD && phones >= PHONE_THRESHOLD )); then
      report fail PII-BINARY "$path" "non-text file with ${emails} address shapes and ${phones} phone-shaped runs (thresholds ${BINARY_EMAIL_THRESHOLD}/${PHONE_THRESHOLD}); the leaked D1 blob measured 934/70,311"
    fi
  fi

  # 4. credential shapes — one combined pass, attributed per rule only when it hits
  local entry id re hits line cred_hits
  cred_hits=$(count_matches "$path" "$CRED_COMBINED")
  if [[ "$cred_hits" =~ ^[0-9]+$ ]] && (( cred_hits > 0 )); then
    for entry in "${CRED_RULES[@]}"; do
      id="${entry%%|*}"; re="${entry#*|}"
      hits=$(count_matches "$path" "$re")
      if [[ "$hits" =~ ^[0-9]+$ ]] && (( hits > 0 )); then
        line=$(first_match_line "$path" "$re")
        report fail CREDENTIAL:"$id" "$path" "${hits} match(es), first at line ${line}; value not printed"
      fi
    done
  fi

  # 5. assigned secrets, decided per value rather than per regex
  local assigned_hits assigned value n=0 first=0
  assigned_hits=$(count_matches "$path" "$ASSIGNED_RE")
  if [[ "$assigned_hits" =~ ^[0-9]+$ ]] && (( assigned_hits > 0 )); then
    while IFS= read -r assigned; do
      [[ -n "$assigned" ]] || continue
      value="${assigned#*=}"
      if value_is_credential_like "$value"; then
        (( n++ ))
        [[ "$first" == 0 ]] && first=$(first_match_line "$path" "$ASSIGNED_RE")
      fi
    done < <( { content "$path" | grep -aoE -e "$ASSIGNED_RE" || true; } )
    if (( n > 0 )); then
      report fail CREDENTIAL:ASSIGNED-SECRET "$path" "${n} assignment(s) of a secret name to a credential-shaped value, first at line ${first}; value not printed"
    fi
  fi
}

summarise() {
  echo "secret-state-guard[${MODE}]: ${SCANNED} file(s), ${FINDINGS} finding(s), ${WARNINGS} warning(s), ${MUTED} muted by baseline"
}

run_scan() {
  if ! command -v grep >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1; then
    echo "secret-state-guard: grep and git are both required"; exit 2
  fi
  git rev-parse --git-dir >/dev/null 2>&1 || { echo "secret-state-guard: not a git repository"; exit 2; }
  # Scan from the repository root. `--all` lists root-relative paths and opens them from the
  # filesystem, which only resolves at the root; a hook runs there, but CI can call the script from a
  # subdirectory — and a wrong working directory is exactly how a scan comes back quietly empty.
  local top
  top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "secret-state-guard: cannot resolve the repository root"; exit 2; }
  cd "$top" || exit 2

  local path
  while IFS= read -r -d '' path; do
    [[ -n "$path" ]] || continue
    scan_file "$path"
  done < <(
    if [[ "$MODE" == all ]]; then git ls-files --full-name -z
    else git diff --cached -z --name-only --diff-filter=ACMT
    fi
  )

  if [[ "$MODE" == all ]] && (( SCANNED == 0 )); then
    echo "secret-state-guard: --all scanned 0 files — that is not a pass, it is a broken invocation"
    exit 2
  fi

  # A baseline entry that matches nothing is a mute with no target left: it has to be removed, and it
  # has to say so. Checked in --all only, because a staged scan legitimately touches one file of many.
  local i n=${#BASELINE[@]} e rest bp
  if [[ "$MODE" == all ]] && (( n > 0 )); then
    for (( i=0; i<n; i++ )); do
      if [[ "${BASE_USED[$i]}" == 0 ]]; then
        e="${BASELINE[$i]}"; rest="${e#*$'\t'}"; bp="${rest%%$'\t'*}"
        report fail BASELINE-STALE "$bp" "entry for rule ${e%%$'\t'*} no longer matches any finding; delete the line"
      fi
    done
  fi

  summarise
  if (( FINDINGS > 0 )); then
    echo "refusing. fix the paths above (git rm --cached <path>), or run --list-rules to see what each rule means."
    return 1
  fi
  return 0
}

# ---------------------------------------------------------------------------
# Negative control. Every rule has to be shown to fire and the clean case shown to pass, in a
# throwaway clone: a guard nobody proved refuses says nothing about deployed behaviour. The two binary
# cases exist because of a measured false positive — an AI-generated PNG with 84 digit runs and 5
# address shapes — and the real blob it must not be confused with, at 934 address shapes and 70,311
# number runs.
# ---------------------------------------------------------------------------
self_test() {
  local tmp rc=0 out rc2
  tmp=$(mktemp -d "${TMPDIR:-/tmp}/secret-guard-selftest.XXXXXX") || { echo "mktemp failed"; exit 2; }
  local repo="$tmp/repo" here
  here=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

  # A control that fails in CI has to be readable without the job log. `[BAD]` is for whoever is
  # watching the run; `::error::` is what GitHub turns into an annotation, which is the only channel an
  # operator (or this repository's own history of the fix) can read back afterwards. The first CI run of
  # this suite failed with exit 1 and left nothing but 13 findings-as-annotations behind, because every
  # [BAD] echo was plain text. Both channels, always.
  mark_bad() { printf '  [BAD]  %s\n' "$1"; printf '::error::self-test control failed: %s\n' "$1"; rc=1; }

  # $1=label $2=want(fail|pass) $3=file $4=rule substring
  expect() {
    local label="$1" want="$2" f="$3" rule="$4" got
    git -C "$repo" add -A -- "$f" >/dev/null 2>&1
    out=$( cd "$repo" && "$here/scripts/secret-state-guard.sh" --staged 2>&1 )
    got="pass"
    printf '%s' "$out" | grep -q '\[FAIL\]' && got="fail"
    if [[ "$got" == "$want" ]] && { [[ "$want" == pass ]] || printf '%s' "$out" | grep -q "$rule"; }; then
      echo "  [ok]   ${label} -> ${got} (${rule})"
    else
      printf '%s\n' "$out" | sed 's/^/         /'
      mark_bad "${label} -> wanted ${want} ${rule}"
    fi
    git -C "$repo" reset -q >/dev/null 2>&1
    rm -rf "$repo/$f" 2>/dev/null
  }

  git init -q "$repo"
  git -C "$repo" config user.email t@t.invalid
  git -C "$repo" config user.name t
  echo "secret-state-guard --self-test (scratch: $tmp)"

  mkdir -p "$repo/worker/.wrangler/state/v3/d1/miniflare-D1DatabaseObject"
  printf 'fake miniflare db bytes' > "$repo/worker/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/deadbeef.sqlite"
  expect "database under a .wrangler state path" fail "worker/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/deadbeef.sqlite" "STATE-PATH"

  # Fixture credential shapes are built at write time from pieces, never written whole in this file.
  # The first version wrote them whole, and the guard refused its own source: CREDENTIAL:PEM-PRIVATE-KEY
  # at the key fixture line and CREDENTIAL:ASSIGNED-SECRET at the token fixture line — which meant the
  # script could not be committed through the hook it installs, and CI's --all would fail on the gate.
  # The alternative is a path exemption for this file, and that is the wrong fix: an exemption is a hole
  # anyone could hide a value inside, in the one file whose job is to notice values.
  mkdir -p "$repo/config"
  printf '%s%s="%s%s"\n' 'CLOUDFLARE_API' '_TOKEN' 'abc123DEF' '456ghi789JKL' > "$repo/config/deploy.env"
  expect ".env file" fail "config/deploy.env" "ENV-PATH"

  mkdir -p "$repo/leak"
  : > "$repo/leak/contacts.txt"
  for i in $(seq 1 "$((EMAIL_THRESHOLD + 5))"); do printf 'guest-%s@example.invalid\n' "$i" >> "$repo/leak/contacts.txt"; done
  expect "address list above the density threshold" fail "leak/contacts.txt" "PII-DENSITY"

  mkdir -p "$repo/keys"
  printf -- '%s %s\n%s\n%s\n' '-----BEGIN RSA PRIVATE' 'KEY-----' 'MIIBOgIBAAJfakefakefake' '-----END PRIVATE KEY-----' > "$repo/keys/id.pem"
  expect "private key material" fail "keys/id.pem" "CREDENTIAL"

  mkdir -p "$repo/src2"
  printf 'export const %s = "%s%s";\n' 'SESSION_SECRET' 'aB3dEf6hIj' 'KlMnOpQrSt99' > "$repo/src2/config.ts"
  expect "secret name assigned a credential-shaped value" fail "src2/config.ts" "CREDENTIAL:ASSIGNED-SECRET"

  mkdir -p "$repo/config2"
  printf 'DB_PASSWORD="hunter2howeverthisislong"\n' > "$repo/config2/staging.env"
  expect "env file named deploy-style (staging.env)" fail "config2/staging.env" "ENV-PATH"

  mkdir -p "$repo/leak2"
  : > "$repo/leak2/state.bin"
  for i in $(seq 1 20); do printf 'guest-%s@example.invalid ' "$i" >> "$repo/leak2/state.bin"; done
  for i in $(seq 1 200); do printf '+1 604 555 %04d ' "$i" >> "$repo/leak2/state.bin"; done
  printf '\000\001\002binary tail\n' >> "$repo/leak2/state.bin"
  expect "leak-shaped binary (addresses and numbers)" fail "leak2/state.bin" "PII-BINARY"

  mkdir -p "$repo/bin"
  : > "$repo/bin/image.bin"
  for i in $(seq 1 200); do printf '+1 604 555 %04d ' "$i" >> "$repo/bin/image.bin"; done
  for i in $(seq 1 5); do printf 'a%s@b.c' "$i" >> "$repo/bin/image.bin"; done
  printf '\000\001\002binary tail\n' >> "$repo/bin/image.bin"
  expect "image-shaped binary (numbers, almost no addresses)" pass "bin/image.bin" "0 finding"

  mkdir -p "$repo/docs"
  printf 'Apply SUPABASE_SERVICE_ROLE_KEY=project-ref-staging-secret to the staging database.\n' > "$repo/docs/contract.md"
  expect "prose reference to a key name, not a key" pass "docs/contract.md" "0 finding"

  mkdir -p "$repo/src"
  printf 'export const greeting = "hello"; // ops@restnest.ca appears once\n' > "$repo/src/ok.ts"
  expect "ordinary source file" pass "src/ok.ts" "0 finding"

  echo "  --- staged content comes from the index, not the worktree ---"
  mkdir -p "$repo/worker/.wrangler"
  printf 'x' > "$repo/worker/.wrangler/state.sqlite"
  git -C "$repo" add -A >/dev/null 2>&1
  printf 'cleaned up after staging\n' > "$repo/worker/.wrangler/state.sqlite"  # worktree now looks innocent
  out=$( cd "$repo" && "$here/scripts/secret-state-guard.sh" --staged 2>&1 )
  if printf '%s' "$out" | grep -q '\[FAIL\].*STATE-PATH'; then
    echo "  [ok]   dirty index with a clean worktree still refuses"
  else
    mark_bad "the guard read the worktree instead of the index"
  fi
  rm -rf "$repo/worker"; git -C "$repo" reset -q >/dev/null 2>&1

  echo "  --- a refusal still looks like a refusal on a GitHub Actions runner ---"
  mkdir -p "$repo/state"
  printf 'database bytes' > "$repo/state/x.sqlite"
  git -C "$repo" add -A -- state/x.sqlite >/dev/null 2>&1
  out=$( cd "$repo" && env GITHUB_ACTIONS=true "$here/scripts/secret-state-guard.sh" --staged 2>&1 ); rc2=$?
  if (( rc2 != 0 )) && printf '%s' "$out" | grep -q '\[FAIL\]' && printf '%s' "$out" | grep -q '::error file='; then
    echo "  [ok]   CI mode keeps the human marker and adds the annotation"
  else
    printf '%s\n' "$out" | sed 's/^/         /'
    mark_bad "with GITHUB_ACTIONS set the [FAIL] marker disappeared (rc=$rc2) — a control that greps it reads a refusal as a pass"
  fi
  git -C "$repo" reset -q >/dev/null 2>&1; rm -rf "$repo/state"

  echo "  --- --all refuses what --staged refuses ---"
  mkdir -p "$repo/worker/.wrangler/state/v3/d1"
  printf 'committed miniflare db' > "$repo/worker/.wrangler/state/v3/d1/cafebabe.sqlite"
  git -C "$repo" add -A >/dev/null 2>&1
  git -C "$repo" -c commit.gpgsign=false commit -qm leak >/dev/null 2>&1
  out=$( cd "$repo" && "$here/scripts/secret-state-guard.sh" --all 2>&1 ); rc2=$?
  if (( rc2 != 0 )) && printf '%s' "$out" | grep -q 'STATE-PATH' && ! printf '%s' "$out" | grep -q ' 0 file(s)'; then
    echo "  [ok]   --all on a committed leak refuses: $(printf '%s' "$out" | tail -1)"
  else
    printf '%s\n' "$out" | sed 's/^/         /'; mark_bad "--all did not refuse a committed leak (rc=$rc2)"
  fi

  echo "  --- --check-file needs no index ---"
  out=$( cd "$tmp" && "$here/scripts/secret-state-guard.sh" --check-file "$repo/worker/.wrangler/state/v3/d1/cafebabe.sqlite" 2>&1 ); rc2=$?
  if (( rc2 != 0 )) && printf '%s' "$out" | grep -q 'STATE-PATH'; then
    echo "  [ok]   --check-file refuses the same file"
  else
    printf '%s\n' "$out" | sed 's/^/         /'; mark_bad "--check-file did not refuse (rc=$rc2)"
  fi
  out=$( cd "$tmp" && "$here/scripts/secret-state-guard.sh" --check-file "$tmp/does-not-exist" 2>&1 ); rc2=$?
  if (( rc2 == 2 )); then
    echo "  [ok]   --check-file on a missing file exits 2, not 0"
  else
    mark_bad "--check-file accepted a file it could not read (rc=$rc2)"
  fi

  echo "  --- a baseline mutes once, then expires, then fails when stale ---"
  printf 'STATE-PATH\tworker/.wrangler/state/v3/d1/cafebabe.sqlite\t2999-01-01\treviewed, RN-S4 rehearsal\n' > "$tmp/base.tsv"
  out=$( cd "$repo" && GUARD_BASELINE="$tmp/base.tsv" "$here/scripts/secret-state-guard.sh" --all 2>&1 ); rc2=$?
  if (( rc2 == 0 )) && printf '%s' "$out" | grep -q 'baseline'; then
    echo "  [ok]   a live baseline downgrades the finding to a warning"
  else
    printf '%s\n' "$out" | sed 's/^/         /'; mark_bad "baseline did not mute (rc=$rc2)"
  fi
  printf 'STATE-PATH\tworker/.wrangler/state/v3/d1/cafebabe.sqlite\t2000-01-01\texpired on purpose\n' > "$tmp/base.tsv"
  out=$( cd "$repo" && GUARD_BASELINE="$tmp/base.tsv" "$here/scripts/secret-state-guard.sh" --all 2>&1 ); rc2=$?
  if (( rc2 != 0 )) && printf '%s' "$out" | grep -q 'EXPIRED'; then
    echo "  [ok]   an expired baseline fails again by itself"
  else
    printf '%s\n' "$out" | sed 's/^/         /'; mark_bad "expired baseline still muting (rc=$rc2)"
  fi
  printf 'STATE-PATH\tsome/other/file.sqlite\t2999-01-01\tno finding matches this\n' > "$tmp/base.tsv"
  out=$( cd "$repo" && GUARD_BASELINE="$tmp/base.tsv" "$here/scripts/secret-state-guard.sh" --all 2>&1 ); rc2=$?
  if (( rc2 != 0 )) && printf '%s' "$out" | grep -q 'BASELINE-STALE'; then
    echo "  [ok]   a baseline entry that mutes nothing is itself a failure"
  else
    printf '%s\n' "$out" | sed 's/^/         /'; mark_bad "a stale baseline went unnoticed (rc=$rc2)"
  fi

  echo "  --- the real tree must pass --all ---"
  if [[ -e "$here/.git" ]]; then
    out=$( cd "$here" && "$here/scripts/secret-state-guard.sh" --all 2>&1 ); rc2=$?
    if (( rc2 == 0 )) && printf '%s' "$out" | grep -q ' 0 finding'; then
      echo "  [ok]   --all on the repository: $(printf '%s' "$out" | tail -1)"
    else
      echo "  [BAD]  --all on the repository (rc=$rc2):"; printf '%s\n' "$out" | sed 's/^/         /'; rc=1
    fi
  else
    echo "  [skip] no repository at $here — the --all pass check did not run"
  fi

  if (( rc != 0 )); then
    # When a control fails, say what it failed on. CI logs are not readable without repo admin rights,
    # so the toolchain versions travel as annotations alongside the control names above, and the fixture
    # repository is left on disk instead of being cleaned up behind the evidence.
    printf '::error::self-test environment: %s | %s | %s | %s\n' \
      "$(grep --version 2>/dev/null | head -1)" "$(git --version 2>/dev/null)" \
      "$(bash --version 2>/dev/null | head -1)" "$(locale 2>/dev/null | head -1)"
    printf '::error::self-test scratch kept for inspection: %s\n' "$tmp"
    echo "self-test: FAIL (kept $tmp — it holds the fixture repository)"
    return 1
  fi
  rm -rf "$tmp"
  echo "self-test: PASS (0 failures)"
  return 0
}

case "$MODE" in
  staged) load_baseline "$BASE_FILE"; run_scan; exit $? ;;
  all)    load_baseline "$BASE_FILE"; run_scan; exit $? ;;
  file)
    [[ -n "$TARGET_FILE" ]] || { echo "usage: $0 --check-file <path>"; exit 2; }
    [[ -f "$TARGET_FILE" ]] || { echo "secret-state-guard: $TARGET_FILE is not a regular file, so nothing was scanned"; exit 2; }
    [[ -r "$TARGET_FILE" ]] || { echo "secret-state-guard: $TARGET_FILE is not readable, so nothing was scanned"; exit 2; }
    load_baseline "$BASE_FILE"
    scan_file "$TARGET_FILE"
    (( SCANNED == 1 )) || { echo "secret-state-guard: the file was not scanned"; exit 2; }
    summarise
    if (( FINDINGS > 0 )); then echo "refusing."; exit 1; fi
    exit 0 ;;
  list-rules) rule_lines; exit 0 ;;
  self-test) self_test; exit $? ;;
  *) echo "usage: $0 --staged | --all | --check-file <path> | --list-rules | --self-test"; exit 2 ;;
esac
