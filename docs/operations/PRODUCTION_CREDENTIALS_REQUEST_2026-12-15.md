# Production credentials request — the six values the VPS cannot derive

Date: 2026-12-15. Audience: the owner, and Waseem who administers the Plesk box. Status: the cutover plan is approved (G0), the VPS production tree is built and smoke-passed, and its environment is complete except the six values below. Everything else is already filled: the public half was recovered from the live site's own bundles, every feature flag is set to the value the live site demonstrably runs, the email provider is confirmed from live DNS, and the regenerable secrets were generated on the VPS itself. This sheet is forwardable as-is.

## The six values

1. **`SUPABASE_SERVICE_ROLE_KEY`**
   Unlocks: checkout and the guest portal store — the D-019 email change is already executed (2026-12-15, SQL editor), so this key no longer carries that task.
   Where it lives: Supabase dashboard → the restnest.ca project → Project Settings → API → service_role → Reveal.
   Do not regenerate while the Plesk site runs — regenerating revokes the live site instantly. Reveal only.

2. **`HOSTAWAY_CLIENT_ID` and `HOSTAWAY_CLIENT_SECRET`** (two values)
   Unlocks: every listing, booking and inquiry — the site's data backbone. Without them the VPS copy renders no properties.
   Where they live: the Hostaway dashboard → API credentials (the OAuth app the site uses).
   Do not rotate while live, same reason.

3. **`RESEND_API_KEY`**
   Unlocks: the guest portal OTP and booking emails.
   Where it lives: the Resend dashboard → API Keys. The provider is confirmed: live DNS carries the Resend DKIM record for restnest.ca, and the repo's own example env says resend. Mailgun is not used.
   Do not rotate while live.

4. **`GUEST_REWARDS_SYNC_SECRET` and `GUEST_HOSTAWAY_SYNC_SECRET`** (two values)
   Unlocks: the scheduled rewards reconciliation and the Hostaway sync endpoints — the routes verify the incoming request against these stored values, so the caller is external.
   Where they live: only the Plesk box's environment. One copy of the box env answers both.
   Alternative that avoids reading the box: the VPS generates fresh values and the caller — the Hostaway webhook config or the scheduler that posts to those routes — is updated to match. Either path works; say which.

## Optional 30-second confirmations (answers only, no credentials)

- The current email of the main admin account, so D-019 targets the right row. **Answered and executed 2026-12-15: `aseel@softylus.com` → `info@restnest.ca` (SQL editor); the prior holder, a second `super_admin`, moved to `info-old@restnest.ca`. Nothing deleted.**
- Whether the admin "Guest Portal operations" panel shows real bookings today (shipped off/demo; one flag flips it on later).
- Whether admin invoices carry a payment-method field (same: shipped off, one flag).

## How the values move — never through chat

Option A, preferred: the owner fills one file on the VPS — only the Next file has empty lines that matter.

```
ssh -t restnest
nano /root/restnest-prod/restnest-nextjs/.env.production
```

Paste each of the six values onto its existing empty line, save, close. The admin file (`/root/restnest-prod/.env.production`) needs nothing: its four empty keys are disabled by design. The agent then verifies key-name counts only and never reads the values.

Option B: one env dump from the Plesk box, applied to the same file by whoever has the box. Same verification.

## What we will not do

- We never receive or print secret values in chat, logs or commit history.
- We never regenerate or rotate the vendor keys while the Plesk site runs — the flip must land on working credentials.
- We never touch the Plesk box ourselves: no shell access exists, and that box needs its administrator.
- We never fire test bookings, OTP requests, inquiries or webhooks at production data before the DNS flip.

After these six values, the only remaining owner items are the Cloudflare origin certificate (phase 3) and the scoped DNS token plus GO (phase 6). Nothing else blocks the activation.
