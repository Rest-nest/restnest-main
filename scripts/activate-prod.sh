#!/usr/bin/env bash
# Activate the staged production instance on the VPS (cutover plan phase 3,
# gate G3). Refuses before any change unless every precondition holds, then:
#   enable + start restnest-prod, symlink the two prod vhosts, nginx -t + reload,
#   and run the G3 internal smoke over the local TLS with Host headers.
# Never touches staging, DNS or Supabase. Every probe is a GET. No secrets are
# read or printed: the env is checked by key-name counts only.
#
# Usage: activate-prod.sh            # full activation + G3 smoke
#        activate-prod.sh check      # preflight only, never writes anything
set -u

MODE="${1:-activate}"

UNIT=restnest-prod
ENV_FILE=/root/restnest-prod/restnest-nextjs/.env.production
CERT=/etc/ssl/prod/origin.crt
KEY=/etc/ssl/prod/origin.key
STAGING_SET="restnest restnest-preview restnest-tls"
FAIL=0

ok()   { echo "[ok  ] $*"; }
fail() { echo "[FAIL] $*"; FAIL=$((FAIL + 1)); }

want() {
  if [[ "$2" == "$3" ]]; then ok "$1 (got $2)"; else fail "$1 (got $2, want $3)"; fi
}

echo "==> preflight (read-only; nothing changes if any check fails)"

[[ -f /etc/systemd/system/$UNIT.service ]] \
  && ok "unit file present" || fail "unit file missing: /etc/systemd/system/$UNIT.service"

[[ -f /root/restnest-prod/restnest-nextjs/.next/standalone/server.js ]] \
  && ok "standalone server.js present" || fail "standalone build missing"

for key in SUPABASE_SERVICE_ROLE_KEY HOSTAWAY_CLIENT_ID HOSTAWAY_CLIENT_SECRET RESEND_API_KEY; do
  n="$(grep -c "^${key}=..*" "$ENV_FILE")"
  [[ "$n" -eq 1 ]] && ok "env carries a filled $key" || fail "env key empty or missing: $key"
done

if [[ -r "$CERT" && -r "$KEY" ]]; then
  openssl x509 -in "$CERT" -noout -checkend 0 >/dev/null 2>&1 \
    && ok "certificate not expired" || fail "certificate is expired"
  for name in restnest.ca www.restnest.ca admin.restnest.ca; do
    openssl x509 -in "$CERT" -noout -ext subjectAltName 2>/dev/null | grep -q "DNS:$name" \
      && ok "cert covers $name" || fail "cert does not cover $name"
  done
  cert_hash="$(openssl x509 -in "$CERT" -noout -pubkey | openssl sha256)"
  key_hash="$(openssl pkey -in "$KEY" -pubout 2>/dev/null | openssl sha256)"
  [[ "$cert_hash" == "$key_hash" ]] && ok "cert and key match" || fail "cert/key mismatch"
else
  fail "origin cert/key missing under /etc/ssl/prod (owner generates the CF origin cert first)"
fi

current="$(ls /etc/nginx/sites-enabled/ | sort | tr '\n' ' ')"
[[ "$current" == "$STAGING_SET " ]] \
  && ok "sites-enabled is the untouched staging set" || fail "unexpected sites-enabled: $current"

systemctl is-active --quiet "$UNIT" \
  && fail "unit is already active" || ok "unit inactive"

ss -ltn | grep -q ":3002 " \
  && fail "port 3002 already listening" || ok "port 3002 free"

nginx -t >/dev/null 2>&1 \
  && ok "nginx -t clean before any change" || fail "nginx -t failed before any change"

if (( FAIL > 0 )); then
  echo
  echo "preflight refused: $FAIL check(s) failed, nothing was changed"
  exit 1
fi

if [[ "$MODE" == "check" ]]; then
  echo
  echo "preflight PASS - dry run only, nothing was changed"
  exit 0
fi

echo
echo "==> activation"

systemctl daemon-reload
want "daemon-reload" "$?" "0"
systemctl enable "$UNIT" >/dev/null 2>&1
want "unit enabled" "$?" "0"
systemctl start "$UNIT"
want "unit start" "$?" "0"

code="000"
for i in $(seq 1 30); do
  code="$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 2 http://127.0.0.1:3002/ 2>/dev/null)"
  [[ "$code" == "200" ]] && break
  sleep 2
done
want "unit answers on 127.0.0.1:3002" "$code" "200"

for vh in restnest-prod restnest-prod-admin; do
  if [[ -L /etc/nginx/sites-enabled/$vh ]]; then
    ok "vhost already enabled: $vh"
  else
    ln -s /etc/nginx/sites-available/$vh /etc/nginx/sites-enabled/$vh
    want "vhost enabled: $vh" "$?" "0"
  fi
done

if nginx -t >/dev/null 2>&1; then
  ok "nginx -t clean with the prod vhosts"
else
  fail "nginx -t failed after the vhosts were enabled"
  rm -f /etc/nginx/sites-enabled/restnest-prod /etc/nginx/sites-enabled/restnest-prod-admin
  systemctl stop "$UNIT"
  echo "reverted this run's own writes: vhost symlinks removed, unit stopped"
  exit 1
fi

systemctl reload nginx
want "nginx reload" "$?" "0"

echo
echo "==> G3 internal smoke (GETs only, Host headers over the local TLS)"

code="$(curl -sk -o /dev/null -w "%{http_code}" --connect-timeout 10 --resolve restnest.ca:443:127.0.0.1 https://restnest.ca/)"
want "https://restnest.ca/" "$code" "200"
body="$(curl -sk --connect-timeout 10 --resolve restnest.ca:443:127.0.0.1 https://restnest.ca/)"
echo "$body" | grep -qF "<title>Luxury Vacation Rentals in British Columbia | RestNest</title>" \
  && ok "home carries the production title" || fail "home title missing or wrong"

code="$(curl -sk -o /dev/null -w "%{http_code}" --connect-timeout 10 --resolve www.restnest.ca:443:127.0.0.1 https://www.restnest.ca/)"
want "https://www.restnest.ca/" "$code" "200"

body="$(curl -sk --connect-timeout 10 --resolve restnest.ca:443:127.0.0.1 https://restnest.ca/management)"
code="$(curl -sk -o /dev/null -w "%{http_code}" --connect-timeout 10 --resolve restnest.ca:443:127.0.0.1 https://restnest.ca/management)"
want "https://restnest.ca/management" "$code" "200"
echo "$body" | grep -qF "Local expertise for your vacation rental." \
  && ok "management carries the rebuilt heading" || fail "management heading missing or wrong"

code="$(curl -sk -o /dev/null -w "%{http_code}" --connect-timeout 10 --resolve admin.restnest.ca:443:127.0.0.1 https://admin.restnest.ca/)"
want "https://admin.restnest.ca/" "$code" "200"
body="$(curl -sk --connect-timeout 10 --resolve admin.restnest.ca:443:127.0.0.1 https://admin.restnest.ca/)"
echo "$body" | grep -qF "<title>RestNest Admin Dashboard</title>" \
  && ok "admin shell is the RestNest admin SPA" || fail "admin shell title missing or wrong"
noindex_check="$(curl -sk -D - --connect-timeout 10 --resolve admin.restnest.ca:443:127.0.0.1 https://admin.restnest.ca/)"
echo "$noindex_check" | grep -qiE "x-robots-tag: noindex|<meta[^>]*name=\"robots\"[^>]*content=\"noindex" \
  && ok "admin carries a noindex signal (header or meta)" || fail "admin noindex signal missing"

code="$(curl -sk -o /dev/null -w "%{http_code}" --connect-timeout 10 --resolve restnest.ca:443:127.0.0.1 https://restnest.ca/sitemap.xml)"
want "https://restnest.ca/sitemap.xml" "$code" "200"

echo "==> staging untouched"

code="$(curl -sk -o /dev/null -w "%{http_code}" --connect-timeout 10 --resolve staging.restnest.ca:443:127.0.0.1 https://staging.restnest.ca/)"
want "staging :443 still answers" "$code" "200"
code="$(curl -sk -o /dev/null -w "%{http_code}" --connect-timeout 10 --resolve staging.restnest.ca:8443:127.0.0.1 https://staging.restnest.ca:8443/)"
want "staging :8443 preview still answers" "$code" "200"
code="$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 5 http://127.0.0.1:3001/)"
want "staging preview unit on 3001 still answers" "$code" "200"

after="$(ls /etc/nginx/sites-enabled/ | sort | tr '\n' ' ')"
[[ "$after" == "restnest restnest-preview restnest-prod restnest-prod-admin restnest-tls " ]] \
  && ok "sites-enabled is the staging set plus exactly the two prod vhosts" \
  || fail "unexpected sites-enabled after activation: $after"

echo
if (( FAIL == 0 )); then
  echo "RESULT PASS (0 failures) - the production instance is live on the VPS"
  echo "DNS is untouched: traffic still routes to Plesk until the phase-6 GO."
else
  echo "RESULT FAIL ($FAIL failure(s))"
fi
