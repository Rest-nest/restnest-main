#!/usr/bin/env bash
# RN-S5 census: what does /media/* actually serve on staging, per stored object?
#
# Read-only over the public HTTP surface. No credentials, no writes, no D1 access
# (this box has no stored wrangler login, so --remote queries are not available).
# The point is measurement rather than inference: the served Content-Type *is* the
# stored R2 metadata, because the pre-fix handler reflects it verbatim.
#
# usage: ./rn-s5-media-census.sh <label>      # writes /root/scratch/rn-s5/census-<label>.{tsv,summary}
set -uo pipefail

LABEL="${1:-before}"
API="${API:-https://restnest-staging-api.restnest.workers.dev}"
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
  local head code ctype cdisp
  head=$(curl -sS -o /dev/null -D - --max-time 30 -I "$url" 2>/dev/null)
  code=$(printf '%s' "$head" | awk 'NR==1{print $2}')
  ctype=$(printf '%s' "$head" | tr -d '\r' | awk 'tolower($1)=="content-type:"{print tolower($2)}')
  cdisp=$(printf '%s' "$head" | tr -d '\r' | awk 'tolower($1)=="content-disposition:"{found=1} END{print (found?"yes":"no")}')
  printf '%s\t%s\t%s\t%s\t%s\n' "${code:-ERR}" "${ctype:-none}" "${cdisp:-no}" "${url##*.}" "$url"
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
  echo "-- extension x Content-Type --"
  awk -F'\t' '{print $4"\t"$2}' "$OUT" | sort | uniq -c | sort -rn
  echo
  echo "-- HTTP status --"
  cut -f1 "$OUT" | sort | uniq -c
  echo
  echo "-- script-capable types served inline (the RN-S5 exposure) --"
  awk -F'\t' '$2 ~ /html|svg|javascript|ecmascript|xhtml/ {print $2"\t"$5}' "$OUT" | sort | head -20 | sed 's/^/   /'
  N=$(awk -F'\t' '$2 ~ /html|svg|javascript|ecmascript|xhtml/' "$OUT" | wc -l)
  echo "   count: $N"
} | tee "$SUM"
