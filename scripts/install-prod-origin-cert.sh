#!/usr/bin/env bash
# Install a Cloudflare Origin CA certificate for production (cutover plan phase 3).
#
# Usage: install-prod-origin-cert.sh [cert.pem] [key.pem]
# Defaults: /root/prod-origin-cert.pem /root/prod-origin-key.pem
#
# Validates expiry, coverage of restnest.ca + www.restnest.ca + admin.restnest.ca,
# and that the key matches the cert; installs to /etc/ssl/prod/origin.{crt,key}
# (644/600); shreds the input files. nginx is NOT reloaded here: the production
# vhosts are not enabled yet, and activate-prod.sh runs nginx -t before and
# after enabling them.
set -euo pipefail

CERT="${1:-/root/prod-origin-cert.pem}"
KEY="${2:-/root/prod-origin-key.pem}"
DEST_DIR=/etc/ssl/prod

[[ -r "$CERT" ]] || { echo "cert not readable: $CERT" >&2; exit 1; }
[[ -r "$KEY"  ]] || { echo "key not readable: $KEY" >&2;  exit 1; }

echo "==> validating certificate"
openssl x509 -in "$CERT" -noout -checkend 0 >/dev/null || { echo "certificate is expired" >&2; exit 1; }
san="$(openssl x509 -in "$CERT" -noout -ext subjectAltName)"
for name in restnest.ca www.restnest.ca admin.restnest.ca; do
  if echo "$san" | grep -Fq "DNS:$name"; then
    continue
  fi
  if [[ "$name" == *.restnest.ca ]] && echo "$san" | grep -Fq 'DNS:*.restnest.ca'; then
    continue  # the wildcard covers any single-label subdomain
  fi
  echo "certificate does not cover $name" >&2; exit 1
done

cert_hash="$(openssl x509 -in "$CERT" -noout -pubkey | openssl sha256)"
key_hash="$(openssl pkey -in "$KEY" -pubout 2>/dev/null | openssl sha256)"
[[ "$cert_hash" == "$key_hash" ]] || { echo "certificate and key do not match" >&2; exit 1; }

echo "==> installing"
install -d -m 755 "$DEST_DIR"
install -m 644 "$CERT" "$DEST_DIR/origin.crt"
install -m 600 "$KEY"  "$DEST_DIR/origin.key"

echo "==> shredding input files"
shred -u "$CERT" "$KEY" 2>/dev/null || rm -f "$CERT" "$KEY"

echo "Origin certificate installed for restnest.ca / www / admin."
echo "Next: fill the four env values, then run bash scripts/activate-prod.sh"
