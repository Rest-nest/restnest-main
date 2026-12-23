#!/usr/bin/env bash
# Install a Cloudflare Origin CA certificate for staging.restnest.ca.
#
# Usage: install-origin-cert.sh [cert.pem] [key.pem]
# Defaults: /root/origin-cert.pem /root/origin-key.pem
#
# Validates that the key matches the cert and covers staging.restnest.ca, installs
# them to /etc/ssl/staging/origin.{crt,key}, points nginx at them, reloads and
# verifies the public URL. Input files are shredded afterwards.
set -euo pipefail

DOMAIN="${STAGING_DOMAIN:-staging.restnest.ca}"
CERT="${1:-/root/origin-cert.pem}"
KEY="${2:-/root/origin-key.pem}"
CONF=/etc/nginx/sites-available/restnest-tls
DEST_DIR=/etc/ssl/staging

[[ -r "$CERT" ]] || { echo "cert not readable: $CERT" >&2; exit 1; }
[[ -r "$KEY"  ]] || { echo "key not readable: $KEY" >&2;  exit 1; }

echo "==> validating certificate"
openssl x509 -in "$CERT" -noout -checkend 0 >/dev/null || { echo "certificate is expired" >&2; exit 1; }
openssl x509 -in "$CERT" -noout -ext subjectAltName | grep -q "DNS:$DOMAIN" \
  || { echo "certificate does not cover $DOMAIN" >&2; exit 1; }

cert_hash="$(openssl x509 -in "$CERT" -noout -pubkey | openssl sha256)"
key_hash="$(openssl pkey -in "$KEY" -pubout 2>/dev/null | openssl sha256)"
[[ "$cert_hash" == "$key_hash" ]] || { echo "certificate and key do not match" >&2; exit 1; }

echo "==> installing"
install -d -m 755 "$DEST_DIR"
install -m 644 "$CERT" "$DEST_DIR/origin.crt"
install -m 600 "$KEY"  "$DEST_DIR/origin.key"

echo "==> pointing nginx at the cert"
sed -i -E "s#^(\s*ssl_certificate\s+).*#\1${DEST_DIR}/origin.crt;#;
           s#^(\s*ssl_certificate_key\s+).*#\1${DEST_DIR}/origin.key;#" "$CONF"

nginx -t
systemctl reload nginx

echo "==> shredding input files"
shred -u "$CERT" "$KEY" 2>/dev/null || rm -f "$CERT" "$KEY"

echo "==> verifying"
curl -fsS -o /dev/null -w "GET https://$DOMAIN/ -> %{http_code}\n" "https://$DOMAIN/"
curl -fsS "https://$DOMAIN/api/properties" | head -c 120; echo
echo "Origin certificate installed."
