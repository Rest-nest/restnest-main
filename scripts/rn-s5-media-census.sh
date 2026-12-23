#!/usr/bin/env bash
# RN-S5 census: what does /media/* actually serve on staging, per stored object?
#
# Read-only over the public HTTP surface. No credentials, no writes, no D1 access
# (this box has no stored wrangler login, so --remote queries are not available).
# The point is measurement rather than inference: before the fix the served Content-Type
# *was* the stored R2 metadata, reflected verbatim; after it, `mediaResponseMeta()`
# decides, and the sandbox CSP it sends is the column that distinguishes the two bundles.
# Run it twice — `before` and `after` a deploy — and diff the summaries.
#
# The file has grown one column per rule it has to distinguish: 6 = the CSP marker
# (added 2026-12-07, and its absence meant the pre-fix bundle was answering), 7 = the
# foreign-Origin CORS grant. Append, never insert: older TSVs in the census directory
# are read by position (`cut -f`, awk `$2/$4/$6`) and would silently mis-parse.
#
# usage: ./rn-s5-media-census.sh <label>      # writes /root/scratch/rn-s5/census-<label>.{tsv,summary}
set -uo pipefail

LABEL="${1:-before}"
# Read, not pinned: `API` has to be the origin media URLs are actually served from, and
# step 9 moves that off the Worker hostname. A census still pointed at the old host would
# keep reporting the same numbers while every URL in D1 answered somewhere else.
# See scripts/media-config.sh.
SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPTS_DIR/media-config.sh"
API="${API:-$MEDIA_ORIGIN}"
FOREIGN="${FOREIGN_ORIGIN:-https://attacker.example}"
export FOREIGN
DIR="${CENSUS_DIR:-${TMPDIR:-/tmp}/rn-s5-census}"
OUT="$DIR/census-$LABEL.tsv"
SUM="$DIR/census-$LABEL.summary"

mkdir -p "$DIR"
URLS="$DIR/urls-$LABEL.txt"

: > "$URLS"
for path in \
  '/api/properties?include=images&limit=500' \
  '/api/experiences?include=images&limit=200' \
  '/api/blog-posts?limit=200' \
  '/api/tenant-content' \
  '/api/seo-settings' \
  '/api/locations' \
  '/api/amenities'
do
  curl -sS --max-time 60 "$API$path" \
    | grep -oE 'https://[a-zA-Z0-9._-]+/media/[^"\\ )]+' >> "$URLS" || true
done

sort -u "$URLS" -o "$URLS"
TOTAL=$(wc -l < "$URLS")
echo "media URLs referenced by the public API: $TOTAL"

probe() {
  local url="$1"
  local head code ctype cdisp csp cors acao
  head=$(curl -sS -o /dev/null -D - --max-time 30 -I "$url" 2>/dev/null)
  code=$(printf '%s' "$head" | awk 'NR==1{print $2}')
  ctype=$(printf '%s' "$head" | tr -d '\r' | awk 'tolower($1)=="content-type:"{print tolower($2)}')
  cdisp=$(printf '%s' "$head" | tr -d '\r' | awk 'tolower($1)=="content-disposition:"{found=1} END{print (found?"yes":"no")}')
  csp=$(printf '%s' "$head" | tr -d '\r' | awk 'tolower($1)=="content-security-policy:"{found=1} END{print (found?"yes":"no")}')
  # Second request, with an Origin. A browser subresource sends none, so the column
  # above cannot answer the CORS question: it takes a request that asks. HEAD is enough —
  # the handler builds the header set before it branches on method (worker/src/index.ts:778).
  cors=$(curl -sS -o /dev/null -D - --max-time 30 -I -H "Origin: $FOREIGN" "$url" 2>/dev/null \
    | tr -d '\r' | awk 'tolower($1)=="access-control-allow-origin:"{print tolower($2)}')
  case "$cors" in
    '') acao=none ;;
    '*') acao=wildcard ;;
    http*) acao=echo ;;
    *) acao="other:$cors" ;;
  esac
  [[ "$code" ]] || acao=err
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "${code:-ERR}" "${ctype:-none}" "${cdisp:-no}" "${csp:-no}" "${url##*.}" "$url" "$acao"
}
export -f probe

: > "$OUT"
head -n "${SAMPLE:-100000}" "$URLS" | xargs -P 8 -I{} bash -c 'probe "$@"' _ {} >> "$OUT"

{
  echo "=== RN-S5 media census ($LABEL) at $(date -u +%FT%TZ) ==="
  echo "endpoint: $API"
  echo "probed:   $(wc -l < "$OUT") of $TOTAL URLs"
  echo
  echo "-- served Content-Type (what a browser is told the bytes are) --"
  cut -f2 "$OUT" | sort | uniq -c | sort -rn
  echo
  echo "-- Content-Disposition present --"
  cut -f3 "$OUT" | sort | uniq -c
  echo
  echo "-- Content-Security-Policy present (the post-fix marker) --"
  cut -f4 "$OUT" | sort | uniq -c
  echo
  echo "-- extension x Content-Type --"
  awk -F'\t' '{print $5"\t"$2}' "$OUT" | sort | uniq -c | sort -rn
  echo
  echo "-- HTTP status --"
  cut -f1 "$OUT" | sort | uniq -c
  echo
  echo "-- script-capable types served inline (the RN-S5 exposure) --"
  awk -F'\t' '$2 ~ /html|svg|javascript|ecmascript|xhtml/ {print $2"\t"$6}' "$OUT" | sort | head -20 | sed 's/^/   /'
  N=$(awk -F'\t' '$2 ~ /html|svg|javascript|ecmascript|xhtml/' "$OUT" | wc -l)
  echo "   count: $N"
  echo
  # The inverse check is the one that notices a revert: an image served without the
  # sandbox CSP is the pre-fix bundle answering, and 0 PDFs means 0 legitimate absences.
  echo "-- inline media types served WITHOUT the sandbox CSP --"
  M=$(awk -F'\t' '$2 ~ /^image\/|^(video\/mp4|video\/webm)$/ && $4=="no"' "$OUT" | wc -l)
  echo "   count: $M"
  awk -F'\t' '$2 ~ /^image\/|^(video\/mp4|video\/webm)$/ && $4=="no" {print $2}' "$OUT" | sort | uniq -c | sort -rn | sed 's/^/   /'
  echo
  # The CORS half, measured over the whole bucket instead of a 12-object sample.
  # `none` is the only good answer for a foreign Origin: `echo` would mean attacker.example
  # is in ALLOWED_ORIGINS, `wildcard` is the pre-`8736a9a` bundle still answering, and `err`
  # is a request that got no response at all.
  echo "-- foreign Origin ($FOREIGN) granted Access-Control-Allow-Origin --"
  cut -f7 "$OUT" | sort | uniq -c | sort -rn
  W=$(awk -F'\t' '$7=="wildcard"' "$OUT" | wc -l)
  if [[ "$W" == 0 ]]; then
    echo '   RESULT: 0 objects readable by every origin from a script'
  else
    echo "   RESULT: $W object(s) still answer ACAO:* — stale bundle or a route this change missed"
    awk -F'\t' '$7=="wildcard" {print "     "$6}' "$OUT" | head -10
  fi
} | tee "$SUM"
