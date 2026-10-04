# Guest portal: first increment

The guest entry point is `/guest`. Use that single URL in the Hostaway automated message. Guests enter the email address and reservation number on their Hostaway booking, receive a six-digit email code, and get a 12-hour HTTP-only session scoped to that reservation. The code expires after 10 minutes and has five attempts. No door code, payment instrument or raw Hostaway response is returned to the browser.

## Before deployment

1. Apply `../supabase/migrations/20261004000000_guest_portal_auth.sql` to the same Supabase database used by the app. Keep the three guest auth tables private; they have no `anon` or `authenticated` policies.
2. Set the server-only environment variables in `.env.example` on the Next.js server. Set `GUEST_PORTAL_ORIGIN` to the exact public origin serving `/guest` (for example `https://restnest.ca`). Generate `GUEST_PORTAL_OTP_SECRET` as a unique random value of at least 32 characters. Do not place service keys, Hostaway credentials, Mailgun keys, or this secret in `NEXT_PUBLIC_` or `VITE_` variables.
3. Configure a Mailgun sending domain and verified sender. The portal sends codes through Mailgun's HTTP API. The existing public `send-email` Edge Function is not used for authentication.
4. Add the static `/guest` link and the `HOSTAWAY_RESERVATION_ID` dynamic field to the Hostaway automated message so guests know which number to enter. Test with a non-production reservation whose Hostaway record contains the guest's reachable email. Hostaway does not provide a guest email for every booking channel. Those reservations need an approved contact collection or fallback process before they can use this login method.
5. Verify the deployment routes `/api/hostaway/auth` (410), `/api/hostaway/v1/reservations/123` (404), and `/api/guest/stay` without a session (401). Check that a mismatched email/number receives the same request-code response as a matched pair, and that only the verified reservation is returned.

**Security launch blocker:** the older `restnest-react` frontend and root admin currently read `VITE_HOSTAWAY_CLIENT_SECRET` in browser code. If either build has been deployed with a real Hostaway secret, it must be moved to a server-side integration and the exposed credential rotated before the guest portal is launched. The Next.js Hostaway token endpoint is disabled by this increment, but that does not remove credentials already embedded in other deployed bundles. The deployment proxy also needs to set a trustworthy client IP header for rate limiting.

## Scope

The booking summary is the first increment. A guest guide editor and guest read endpoint are now prepared behind `VITE_ENABLE_GUEST_GUIDES`, `GUEST_PORTAL_GUIDES_ENABLED`, and `NEXT_PUBLIC_GUEST_GUIDES_ENABLED`. Apply `../supabase/migrations/20261004001000_guest_guides.sql` to staging and review guide content before enabling them. The demo guide uses fictional local data without database access. Points, door codes, payments and history remain separate increments. The guest auth tables deliberately do not reuse Supabase `authenticated` roles: the current admin `guests` and `bookings` policies allow broad access to authenticated users.

The guest booking lookup now denies access when the departure date has passed its local checkout hour in `America/Vancouver`. If Hostaway omits the reservation `checkOutTime`, the server reads the listing's checkout hour. If neither is available, access is denied. Bookings with unspecified dates are denied. The door-code endpoint reads Hostaway's reservation code and remains disabled until `GUEST_PORTAL_DOOR_CODES_ENABLED` and `NEXT_PUBLIC_GUEST_DOOR_CODES_ENABLED` are deliberately enabled after staging tests. The server releases a code only within 24 hours of local check-in.

The existing accounting invoice screen already supports multiple invoices in one upload, with a separate owner and amount for each item. A dedicated **How was it paid?** field is staged behind `VITE_ENABLE_INVOICE_PAYMENT_METHOD=true`; apply `../supabase/migrations/20261004002000_invoice_payment_method.sql` in staging before enabling it. The migration adds a nullable column and does not rewrite existing invoices.

Expired challenge and session rows can be deleted periodically once an operations job is available. Their expiry is checked on every use, so cleanup is storage maintenance rather than an access control dependency.
