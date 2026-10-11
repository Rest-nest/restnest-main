# Guest portal setup and readiness

All changes are prepared locally. No production deployment or database migration has been performed. Keep the guide, door-code, history and payment flags disabled until staging verification is complete.

The 5 October screenshot review and exact remaining gaps are documented in `../GUEST_PORTAL_REFERENCE_REVIEW.md`. Guest services and support are prepared behind their server/public flags. Their additional migration is `20261005000000_guest_services_support.sql`; admin database operations require `VITE_ENABLE_GUEST_PORTAL_OPERATIONS=true` and explicit staff membership. The initial admin operations view is a fictional local preview. Requests are saved for the verified current booking and rate limited; service availability is checked on the server. Requests do not create a paid service booking.

| Requirement | Local preparation | Remaining verification |
| --- | --- | --- |
| Single link, email + reservation number, email code | Implemented | Hostaway account and Mailgun delivery with a test booking |
| Booking information | Server integration and strict response allowlists | Real booking fields and property mapping |
| Journey rewards | RestNest Journey claim/view link in guest portal | Journey partner access for an embedded wallet or automatic point issuance |
| Property guides and shared area content | Admin editor, schema and guest endpoint | Apply migration to isolated staging and review real content |
| Door code and stay expiry | Server rules, UTC/local hour conversion, browser clearing at expiry | Verify actual Hostaway overrides, listing timezone and code source |
| Payments | Booking-scoped total and balance view | Actual checkout and reconciliation require connected payment provider details |
| Booking history | Paginated verified-email history, available after checkout | Verify current, past and cancelled bookings in staging |
| Multiple invoices and owner allocation | Shared receipt, separate owner amounts, total validation and atomic grouped insert | Staging database/storage and ledger trigger checks |
| How was it paid | Additive nullable field, admin editor and exports | Apply column migration to staging before enabling flag |

The public references confirm a [RestNest Journey claim page](https://www.journey.com/traveler/invite/restnest) and [Hostaway hosted payment links](https://support.hostaway.com/hc/en-us/articles/34706842781467-How-to-Use-Payment-Links-in-Hostaway-s-Guest-Portal). The public Hostaway API documentation does not establish a payment-link generation endpoint, so the code deliberately does not invent one. Checkout remains unfinished until the client's provider/integration is confirmed.

The guest entry point is `/guest`. Use that single URL in the Hostaway automated message. Guests enter the email address and reservation number on their Hostaway booking, receive a six-digit email code, and get a 12-hour HTTP-only session scoped to that reservation. The code expires after 10 minutes and has five attempts. No door code, payment instrument or raw Hostaway response is returned to the browser.

For an isolated local sign-in test without confirming or paying for a Hostaway inquiry, `GUEST_PORTAL_LOCAL_TEST_INQUIRY_ID` may name one inquiry. It works only in development with `GUEST_PORTAL_ORIGIN=http://localhost:3000` and `GUEST_SUPABASE_URL=http://127.0.0.1:54321`. The real Hostaway email and reservation number must still match, the email code must still be delivered and verified, and stay expiry still applies. This does not change the Hostaway reservation status or validate the confirmed-booking workflow. Remove the variable after testing; production and nonlocal databases always reject inquiries.

## Before deployment

1. Apply `../supabase/migrations/20261004000000_guest_portal_auth.sql` to the same Supabase database used by the app. Keep the three guest auth tables private; they have no `anon` or `authenticated` policies.
2. Set the server-only environment variables in `.env.example` on the Next.js server. Set `GUEST_PORTAL_ORIGIN` to the exact public origin serving `/guest` (for example `https://restnest.ca`). Generate `GUEST_PORTAL_OTP_SECRET` as a unique random value of at least 32 characters. Do not place service keys, Hostaway credentials, Mailgun keys, or this secret in `NEXT_PUBLIC_` or `VITE_` variables.
3. Configure a Mailgun sending domain and verified sender. The portal sends codes through Mailgun's HTTP API. The existing public `send-email` Edge Function is not used for authentication.
4. Add the static `/guest` link and the `HOSTAWAY_RESERVATION_ID` dynamic field to the Hostaway automated message so guests know which number to enter. Test with a non-production reservation whose Hostaway record contains the guest's reachable email. Hostaway does not provide a guest email for every booking channel. Those reservations need an approved contact collection or fallback process before they can use this login method.
5. Verify the deployment routes `/api/hostaway/auth` (410), `/api/hostaway/v1/reservations/123` (404), and `/api/guest/stay` without a session (401). Check that a mismatched email/number receives the same request-code response as a matched pair, and that only the verified reservation is returned.

**Security launch blocker:** the older `restnest-react` frontend and root admin currently read `VITE_HOSTAWAY_CLIENT_SECRET` in browser code. If either build has been deployed with a real Hostaway secret, it must be moved to a server-side integration and the exposed credential rotated before the guest portal is launched. The Next.js Hostaway token endpoint is disabled by this increment, but that does not remove credentials already embedded in other deployed bundles. The deployment proxy also needs to set a trustworthy client IP header for rate limiting.

## Scope

The booking summary is the first increment. A guest guide editor and guest read endpoint are prepared behind `VITE_ENABLE_GUEST_GUIDES`, `GUEST_PORTAL_GUIDES_ENABLED`, and `NEXT_PUBLIC_GUEST_GUIDES_ENABLED`. Apply `../supabase/migrations/20261004001000_guest_guides.sql` to staging and review guide content before enabling them. Configure `GUEST_GUIDE_SUPABASE_URL` and `GUEST_GUIDE_SUPABASE_SERVICE_ROLE_KEY` for the admin property/content database; this server-only connection is separate from the isolated guest OTP database. The demo guide uses fictional local data without database access. The guest auth tables deliberately do not reuse Supabase `authenticated` roles: the current admin `guests` and `bookings` policies allow broad access to authenticated users.

The payments screen and read endpoint are prepared behind `GUEST_PORTAL_PAYMENTS_ENABLED` and `NEXT_PUBLIC_GUEST_PAYMENTS_ENABLED`. They display total and remaining balance from Hostaway's `includePayments=1` reservation response. **No charge can be made yet.** The client must confirm the connected payment provider and how a successful payment is reconciled with Hostaway before a payment action is enabled. Do not expose `guestPortalUrl` directly: it is a separate bearer-style guest portal link that could bypass this portal's access window.

The booking history screen and read endpoint are prepared behind `GUEST_PORTAL_HISTORY_ENABLED` and `NEXT_PUBLIC_GUEST_HISTORY_ENABLED`. Once enabled, guests can verify using a past reservation and see booking summaries for the verified email after checkout. The stay, guide, door access, and payment endpoints still deny access after the local checkout hour. This is the agreed split between account history and stay-specific access.

Rewards use the existing Journey program. The portal links to RestNest's Journey invite and does not invent a second points balance or redemption rate. Journey's authenticated wallet is owned by Journey; obtaining a verified embedded balance or awarding points requires the client's Journey partner integration details. Until then, guests claim and view points in Journey.

The guest booking lookup denies stay-specific access at checkout in `America/Vancouver`. Hostaway documents reservation time values as UTC and listing check-in/out hours as local. Reservation UTC hours are mapped onto the local stay calendar date; listing hours are used only when the override is missing. Invalid timing denies access. Verify that interpretation against a real reservation before enabling door codes, including an evening arrival whose UTC hour falls on the next day. The guest browser clears guide and door-code state at the earlier of checkout or session expiry. The server independently rechecks every stay-specific request. Bookings with unspecified dates are denied. Door codes remain disabled until `GUEST_PORTAL_DOOR_CODES_ENABLED` and `NEXT_PUBLIC_GUEST_DOOR_CODES_ENABLED` are enabled after staging tests.

Local verification includes both production builds, targeted guest ESLint checks, identity/access-window tests and unauthenticated route checks. Browser automation could not connect in this environment, so responsive visual review remains part of staging acceptance. TopTracker, Aseel's order confirmation and client account access must be handled by Waseem/Aseel; this work does not imply an invitation was accepted or hours were recorded.

The existing accounting invoice screen already supports multiple invoices in one upload, with a separate owner and amount for each item. A dedicated **How was it paid?** field is staged behind `VITE_ENABLE_INVOICE_PAYMENT_METHOD=true`; apply `../supabase/migrations/20261004002000_invoice_payment_method.sql` in staging before enabling it. The migration adds a nullable column and does not rewrite existing invoices.

Expired challenge and session rows can be deleted periodically once an operations job is available. Their expiry is checked on every use, so cleanup is storage maintenance rather than an access control dependency.
# Resend verification email

For the Resend delivery adapter, set `GUEST_PORTAL_EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and `GUEST_PORTAL_FROM_EMAIL` in the server environment. The sender must use a verified Resend domain. Restart the local Next server after environment changes. The adapter sends the existing booking verification code; it does not bypass reservation matching, rate limits or session checks. Missing settings and provider failures fail closed. Mailgun remains the default for compatibility.

Local automated email checks use a mocked provider and never send customer emails. Real delivery and the complete verified booking flow still require an isolated database and configured sender.


## Editable access policy

The defaults remain address/guide access from booking verification, door code 24 hours before check-in, and expiry at checkout. Apply `supabase/migrations/20261005001000_guest_portal_settings.sql` only to isolated staging after `admin_user_roles` exists. Explicit admin/super_admin membership is required. Enable `VITE_ENABLE_GUEST_PORTAL_SETTINGS=true` in the admin and `GUEST_PORTAL_SETTINGS_ENABLED=true` in the guest server after migration verification. Restart both local servers after environment changes.

The admin updates only the singleton policy's timing columns. Database checks bound the values, a trigger records old/new values and staff identity, and the UI rejects a stale update using `updated_at`. The guest server reads the policy for every authorization check without a policy cache; lookup failure denies access. Timed address hiding also suppresses arrival instructions that might reveal the address. Existing account-history rules are unchanged. Existing guest sessions still obey their original session expiry and may require a fresh sign-in after an extension.

The local preview saves only component state and does not change server rules. Connections show Not checked; a live provider health check is not implemented by this settings form. No migration was executed against a database during implementation.

## Home and guide editor

Admin Guests > Guest portal > Homes now loads the full property collection when enabled, with guide-specific home name, city, descriptive area, capacity, shared local guide area assignment, check-in/out display times, Wi-Fi, parking and up to 20 titled plain-text sections. Local selections are stored once per shared area; editing one updates that area's shared content. Save home changes before editing selections. The legacy shared content manager remains available.

Apply `20261006000000_guest_home_guide_details.sql` only to isolated staging after the original guide migration and explicit `admin_user_roles` staff setup. It adds columns to guide records and replaces permissive authenticated guide policies with admin/super_admin checks. It does not rewrite property content. Verify staff access before applying it. Enable `VITE_ENABLE_GUEST_HOME_DETAILS=true` in the admin and `GUEST_PORTAL_HOME_DETAILS_ENABLED=true` in Next after database verification; existing guide flags must also be enabled. No live environment or database was changed during development.

New title/city/capacity values belong to the guest guide and do not rename the public marketing property. The entered times are guest-facing instructions, while security gates continue to use Hostaway's verified booking/listing timing. Extended guest responses include plain-text sections, parking and display times, but suppress parking and arrival instructions until the address window opens. Sections may not contain door codes or other sensitive access credentials; use the booking-scoped door-code flow.

The Homes preview contains five fictional homes and sample guide details based on the reference screenshots. Preview edits are in-memory and do not connect to the guest preview or persist across reloads. The real admin and guest API connect through the same guide and area tables. Real database round-trip acceptance remains pending the staging migration and content setup.

Admin Guests > Guest portal > Guests lists booked guests, groups real RestNest bookings by guest ID, and opens a guest profile with their stays. Open booking launches the existing booking editor. The rewards shortcut opens the Journey workspace; a live balance or staff adjustment tool still requires Journey partner access. The additional directory records in local preview are fictional and remain in memory.

The Rewards admin workspace includes the reference navigation, overview, guest search, award inspection, movements, support and integration sections. The Rules tab includes the reference Programme settings fields (earning and redemption rates, caps, award timing, launch date, commission, eligible channels, special bookings, and tax treatment), plus the legal launch checklist. In browser preview, validated rules save locally with a versioned settings history and do not recalculate past awards or balances. Transactions can export preview movements and balances to CSV. Preview adjustments, holds and award replay affect only fictional local records; replay is idempotent for already awarded events. Real mode shows the RestNest guest directory and missing-points support requests, while live balances, rules, refunds and point-changing actions await Journey partner access. Refunds, offers and integration currently present status information rather than the reference prototype's full interactive workflows. The sample conversion rate and draft terms are not applied to real guests.
