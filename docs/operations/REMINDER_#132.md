# #132 — Option B chosen: one env dump from the Plesk box

The production instance is staged and smoke-passed on the VPS, the activation script is rehearsed, and the live parity baseline was captured today. Two of six secrets are already in (the two sync secrets). Option B closes the rest in one step.

**1. On the Plesk box** (Waseem): dump the production app environment — the same environment the live Passenger app runs with (Plesk → restnest.ca site → custom environment variables).

**2. From that dump, take ONLY these six lines** and paste each onto its existing empty line in the VPS Next env:

```
ssh -t restnest
nano /root/restnest-prod/restnest-nextjs/.env.production
```

- `SUPABASE_SERVICE_ROLE_KEY`
- `HOSTAWAY_CLIENT_ID`
- `HOSTAWAY_CLIENT_SECRET`
- `RESEND_API_KEY`
- `GUEST_REWARDS_SYNC_SECRET` (already present — the dump's copy just overwrites it identically)
- `GUEST_HOSTAWAY_SYNC_SECRET` (same)

Do not paste the whole dump — only the six named lines. Values never pass through chat.

**3. Verification** (after you say done): key-name counts only — expect 48 keys / 11 empty and all six named keys filled. The values are never read.

**4. Fallback** for any value the dump doesn't show, read it from the dashboard instead: Supabase → restnest.ca project → Project Settings → API → service_role → Reveal (reveal only); Hostaway → API credentials; Resend → API Keys. Do not regenerate or rotate anything while the Plesk site runs.

**5. Answer only (no credentials):** the current email of the main admin account, so the D-019 email change targets the right row. Optional 30-second checks: does the admin "Guest Portal operations" panel show real bookings today, and do admin invoices carry a payment-method field? (Both shipped off/demo — one flag flips them on later.)

After these: upload the Cloudflare origin cert, then activation is two commands — `install-prod-origin-cert.sh` then `activate-prod.sh`. That's the last gate before the flip.
