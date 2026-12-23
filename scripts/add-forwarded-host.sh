#!/usr/bin/env bash
# Add X-Forwarded-Host to the staging nginx proxy blocks.
#
# The Worker cannot tell which browser-facing host a request arrived on because
# nginx rewrites Host to the Worker hostname. Without it the session cookie has
# to be SameSite=None (RN-S1); with it the Worker can see that
# https://staging.restnest.ca is the same site and issue SameSite=Lax.
#
# Usage: bash scripts/add-forwarded-host.sh
set -euo pipefail

BACKUP_DIR="/root/nginx-backup-$(date +%Y%m%d%H%M%S)"
mkdir -p "$BACKUP_DIR"
cp -a /etc/nginx/sites-available/restnest "$BACKUP_DIR/"
cp -a /etc/nginx/sites-available/restnest-tls "$BACKUP_DIR/"
echo "backup: $BACKUP_DIR"

for f in /etc/nginx/sites-available/restnest /etc/nginx/sites-available/restnest-tls; do
  awk '
    { print }
    /proxy_set_header Host restnest-staging-api\.restnest\.workers\.dev;/ && !/X-Forwarded-Host/ {
      match($0, /^ */)
      print substr($0, 1, RLENGTH) "proxy_set_header X-Forwarded-Host $host;"
    }
  ' "$f" > "$f.new"
  # Insert once per proxy location; leave already-present lines alone.
  if grep -q 'X-Forwarded-Host' "$f"; then
    echo "skip (already set): $f"
    rm -f "$f.new"
    continue
  fi
  mv "$f.new" "$f"
  echo "updated: $f"
done

echo "==> nginx -t"
nginx -t

echo "==> reload"
systemctl reload nginx

echo "==> verify"
for path in / /health /api/properties /admin/rows/guests; do
  printf '  %-20s %s\n' "$path" "$(curl -s -o /dev/null -w '%{http_code}' "https://staging.restnest.ca$path")"
done
grep -c 'X-Forwarded-Host' /etc/nginx/sites-available/restnest /etc/nginx/sites-available/restnest-tls
echo "done"
