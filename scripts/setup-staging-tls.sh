#!/usr/bin/env bash
# Provision TLS for the staging admin host once DNS points at this VPS.
# Safe to re-run: certbot keeps a valid cert, nginx block is only written once.
set -euo pipefail

DOMAIN="${STAGING_DOMAIN:-staging.restnest.ca}"
EXPECTED_IP="${STAGING_IP:-77.216.136.111}"
WEBROOT=/var/www/restnest-admin
EMAIL="${ACME_EMAIL:-info@restnest.ca}"

resolved="$(dig +short A "$DOMAIN" @1.1.1.1 | tail -n1 || true)"
if [[ "$resolved" != "$EXPECTED_IP" ]]; then
  echo "DNS for $DOMAIN resolves to '${resolved:-<none>}', expected $EXPECTED_IP." >&2
  echo "Update the record in Cloudflare first, then re-run this script." >&2
  exit 1
fi

if ! command -v certbot >/dev/null 2>&1; then
  echo "==> installing certbot"
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq certbot
fi

echo "==> requesting certificate for $DOMAIN"
certbot certonly --webroot -w "$WEBROOT" -d "$DOMAIN" \
  --non-interactive --agree-tos --email "$EMAIL" --keep-until-expiring

if [[ ! -f /etc/nginx/sites-available/restnest-tls ]]; then
  echo "==> writing TLS server block"
  cat >/etc/nginx/sites-available/restnest-tls <<'NGINX'
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;

    server_name staging.restnest.ca;

    ssl_certificate     /etc/letsencrypt/live/staging.restnest.ca/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/staging.restnest.ca/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    root /var/www/restnest-admin;
    index index.html;

    add_header X-Robots-Tag "noindex, nofollow" always;

    location /assets/ {
        access_log off;
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

    location /auth/ {
        proxy_pass https://restnest-staging-api.restnest.workers.dev;
        proxy_http_version 1.1;
        proxy_set_header Host restnest-staging-api.restnest.workers.dev;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_ssl_server_name on;
    }
    location /admin/ {
        proxy_pass https://restnest-staging-api.restnest.workers.dev;
        proxy_http_version 1.1;
        proxy_set_header Host restnest-staging-api.restnest.workers.dev;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_ssl_server_name on;
    }
    location /api/ {
        proxy_pass https://restnest-staging-api.restnest.workers.dev;
        proxy_http_version 1.1;
        proxy_set_header Host restnest-staging-api.restnest.workers.dev;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_ssl_server_name on;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
NGINX
  ln -s /etc/nginx/sites-available/restnest-tls /etc/nginx/sites-enabled/restnest-tls
fi

echo "==> reloading nginx"
nginx -t
systemctl reload nginx

echo "==> verifying"
curl -fsS -o /dev/null -w "GET https://$DOMAIN/ -> %{http_code}\n" "https://$DOMAIN/"
curl -fsS "https://$DOMAIN/api/counts" >/dev/null && echo "API proxy OK" || echo "API check failed"
