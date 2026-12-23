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

**5. Answered 2026-12-15:** the main admin account is `aseel@softylus.com`, and the owner wants it changed to `info@restnest.ca` (D-019 GO given). That row is the target; an email change keeps `user_id`, so `admin_user_roles` survives. **Executed 2026-12-15** in the Supabase SQL editor: the address was held by a second `super_admin` row, so it was renamed to `info-old@restnest.ca` first, then `aseel@softylus.com` → `info@restnest.ca` — one transaction, nothing deleted, both roles intact (`admin_user_roles` keys on `user_id`). Verify by logging in with `info@restnest.ca` and the same password. The optional 30-second checks (Guest Portal bookings today, invoice payment-method field) remain open.

After these: upload the Cloudflare origin cert, then activation is two commands — `install-prod-origin-cert.sh` then `activate-prod.sh`. That's the last gate before the flip.
