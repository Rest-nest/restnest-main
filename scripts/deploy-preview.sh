#!/usr/bin/env bash
# Rebuild and publish the public site preview (Supabase-backed) on the VPS.
# Served by nginx on :8443 -> https://staging.restnest.ca:8443 (Cloudflare-proxied).
set -euo pipefail

APP_DIR=/root/restnest-main/restnest-nextjs
SERVICE=restnest-preview

cd "$APP_DIR"

if [[ ! -f .env.production.local ]]; then
  echo "missing .env.production.local (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY)" >&2
  exit 1
fi

echo "==> npm ci"
npm ci --no-audit --no-fund

echo "==> next build"
npm run build

echo "==> assemble standalone"
cp -r .next/static .next/standalone/.next/static
cp -r public/. .next/standalone/public/

echo "==> restart $SERVICE"
systemctl restart "$SERVICE"
sleep 2
systemctl is-active "$SERVICE"

echo "==> verify"
curl -fsS -o /dev/null -w "local %{http_code}\n" http://127.0.0.1:3001/
curl -fsS -o /dev/null -w "public %{http_code}\n" https://staging.restnest.ca:8443/
