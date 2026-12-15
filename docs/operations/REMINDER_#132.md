# #132 — five items left, all yours. Everything else is staged.

The production instance is built and smoke-passed on the VPS, the activation script is rehearsed, and the live parity baseline was captured today. Two of six secrets are already in. Remaining:

**Fill on the VPS (values never pass through chat):**

```
ssh -t restnest
nano /root/restnest-prod/restnest-nextjs/.env.production
```

Paste each value onto its existing empty line, save, close. Tell me when done — I verify key-name counts only (expect 48 keys / 11 empty) and never read the values.

1. `SUPABASE_SERVICE_ROLE_KEY` — Supabase dashboard → restnest.ca project → Project Settings → API → service_role → Reveal. Reveal only — regenerating revokes the live site instantly.
2. `HOSTAWAY_CLIENT_ID` and `HOSTAWAY_CLIENT_SECRET` — Hostaway dashboard → API credentials. Do not rotate while live.
3. `RESEND_API_KEY` — Resend dashboard → API Keys. Do not rotate while live.

**Answer only (no credentials):**

4. The current email of the main admin account, so the D-019 email change targets the right row.
5. Optional 30-second checks: does the admin "Guest Portal operations" panel show real bookings today, and do admin invoices carry a payment-method field? (Both shipped off/demo — one flag flips them on later.)

After these: upload the Cloudflare origin cert, then activation is two commands — `install-prod-origin-cert.sh` then `activate-prod.sh`. That's the last gate before the flip.
