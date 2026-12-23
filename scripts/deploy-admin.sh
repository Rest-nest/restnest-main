#!/usr/bin/env bash
# Build the Vite admin SPA and publish it for nginx (restnest staging).
# Usage: bash scripts/deploy-admin.sh
# Served at http://<vps-ip>/ from /var/www/restnest-admin.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PUBLISH_DIR="${PUBLISH_DIR:-/var/www/restnest-admin}"

cd "$REPO_DIR"
echo "==> install deps"
npm ci
echo "==> typecheck + build"
npm run build
echo "==> publish to $PUBLISH_DIR"
mkdir -p "$PUBLISH_DIR"
rsync -a --delete "$REPO_DIR/dist/" "$PUBLISH_DIR/"
chown -R www-data:www-data "$PUBLISH_DIR"
echo "==> verify"
curl -fsS -o /dev/null -w "index: %{http_code}\n" http://127.0.0.1/
curl -fsS -o /dev/null -w "api:   %{http_code}\n" http://127.0.0.1/api/properties
echo "done"
