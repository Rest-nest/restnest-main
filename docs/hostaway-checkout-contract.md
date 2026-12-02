# Hostaway checkout: staging flow and live boundary

The accepted architecture keeps checkout in RestNest and collection in Hostaway through its connected Stripe account. RestNest must not charge Stripe directly or manufacture offline charges to imitate online payment.

## Current implementation

An explicitly enabled staging flow connects the public property form, RestNest checkout, staging Admin Dashboard, and Guest Portal. Starting checkout creates a tentative/pending staging booking. A successful simulated payment updates the same booking to confirmed/paid and links its `RN-STG-*` reference to the verified Guest Portal account. Decline, authentication, timeout, availability and price-change states remain available for review. It creates no Hostaway reservation, card, SetupIntent or Stripe charge and collects no card information.

External collection is unavailable. Setting `CHECKOUT_MODE=test`, `mock`, or `live` cannot activate it. Only the explicit staging mode can create staging database records, and live RestNest hostnames are rejected.

### Staging configuration

```dotenv
CHECKOUT_MODE=staging
CHECKOUT_STAGING_WRITE_ENABLED=true
CHECKOUT_ORIGIN=https://your-staging-host.example
GUEST_PORTAL_STAGING_BOOKINGS=true
HOSTAWAY_RESERVATION_WRITES_ENABLED=false
GUEST_GUIDE_SUPABASE_URL=https://your-staging-supabase.example
GUEST_GUIDE_SUPABASE_SERVICE_ROLE_KEY=server-only-staging-key
GUEST_SUPABASE_URL=https://your-staging-supabase.example
SUPABASE_SERVICE_ROLE_KEY=server-only-staging-key
```

Apply `20261027000000_staging_checkout_flow.sql` to the staging Supabase database used by the Admin Dashboard. The public site and dashboard properties are matched by public property UUID, then Hostaway listing ID, then exact title. The booking stores a title snapshot so the dashboard shows the public listing name even when staging property labels differ.

Hostaway credentials may remain configured for read-only calendar, reservation, charge, and CRM synchronization. `HOSTAWAY_RESERVATION_WRITES_ENABLED` must remain `false` (or unset) on staging; the reservation proxy rejects every create request unless that switch is explicitly `true`. The Guest Portal sync secret authorizes synchronization into the staging database and does not authorize a Hostaway reservation write.

For local review, `scripts/start-guest-portal-local.ps1` sets the staging flags and points Guest Portal and dashboard projection writes to local Supabase. The property form routes directly to checkout and passes guest details through same-tab session storage. A successful test payment is a simulated full payment and does not reproduce the live account's installment schedule.

## Read-only account evidence, 25 October 2026

These findings were supplied from the preceding authorized read-only inspection; the implementation run performed no remote payment operations.

- `POST /v1/listings/{listingId}/calendar/priceDetails` with `startingDate`, `endingDate`, `numberOfGuests` and `version: 2` computes a quote without booking or charging. The inspected quote for 1–4 November 2026 and two guests was CAD 2,692.32: accommodation 1,152, cleaning 1,200 and taxes 340.32. This is historical inspection evidence, not a current advertised rate.
- `GET /v1/stripe/publishableKey/{listingId}` returned a live key for the inspected listing. No isolated test setup is currently confirmed available.
- `GET /v1/guestPayments/autoPayment` exposed 50% at reservation creation and remaining balance 1,080 hours before arrival. Channel/listing assignments and short-notice booking behavior were not confirmed.
- `GET /v1/reservations/{id}?includePayments=1` returned `paymentStatus: Paid`, `remainingBalance: 0`, `totalPrice: 1430.32`, while `isPaid` was null. A related parent charge was paid while a child transaction was awaiting and `capturedAmount` was zero. Do not sum child transactions or rely on `isPaid`/`capturedAmount` alone to establish collection.
- `GET /v1/guestPayments/charges?reservationId={id}` supplies charge state and provider references. Guest reads remain restricted to the verified reservation owner. If charges cannot be read, the existing reservation summary remains available with `transactionsAvailable: false`.

## External prerequisites that remain incomplete

1. Obtain a verified isolated Hostaway account/listing and a supported test-mode Stripe connection. Never use the inspected live connection as a payment sandbox.
2. Confirm account-specific applicability of the auto-payment rules to direct reservations (`channelId: 2000`), timing, deposits, cancellations and short-notice bookings.
3. Verify how a Stripe-hosted browser SetupIntent/payment method is attached to a reservation and what supported action starts collection. Creating/saving a card must not be treated as payment.
4. Verify charge-level 3D Secure behavior. Stripe can authenticate setup, but this does not establish on-site authentication for every later Hostaway charge. If Hostaway requires an external payment link, report the mismatch with the accepted on-site experience before changing it.
5. Verify reservation creation, charge recovery, provider timeouts and reconciliation in isolation. Identify supported idempotency or recovery lookup before retrying any external mutation.
6. Replace the staging file lock and database projection pair with a transactional provider-backed state machine before live rollout. Staging recovery is stored in `staging_checkout_attempts`, but its architecture is intentionally isolated from a live payment processor.
7. Implement official Stripe fields only once the account context and authentication contract are verified; test actual success, decline, authentication, partial payment and balance synchronization across all systems.

Official references: [Hostaway API](https://api.hostaway.com/documentation), [automated payments](https://support.hostaway.com/hc/en-us/articles/360036454133-Automating-Guest-Payments-General-Rules), [Stripe setup authentication](https://docs.stripe.com/js/setup_intents/confirm_setup).

## Security boundary

All checkout APIs require explicit staging configuration and an exact origin/host. The live `restnest.ca`, `www.restnest.ca`, and `admin.restnest.ca` hostnames are rejected. Mutations require matching Origin, sessions use an HttpOnly SameSite cookie, and persisted ownership stores a token hash. Quotes ignore browser-supplied totals. A confirmation key is unique within an owner, and repeated requests reuse the original attempt/reference. No raw cards or provider secrets are accepted or stored.

Quotes require an existing owner session; they never create or replace an owner cookie. The browser initializes through `/api/checkout/session` and serializes initialization across tabs with Web Locks. Without Web Locks, initialization is serialized within one tab only; opening multiple first-use tabs concurrently is an explicit unsupported local-preview limitation. Service-level concurrent idempotency is tested; universal cookie-bootstrap idempotency for arbitrary HTTP clients is not claimed.

Transient server/network errors preserve the browser's attempt reference and submitted confirmation payload. The page offers status recovery before another attempt, and replays keep the same operation key/outcome. Only missing reference/session (404/401) clears the reference automatically; expiry requires explicit start-new. Browser storage failures do not convert API success into an apparent failure, but reload recovery requires browser storage to be available. Expired unsubmitted quotes must be replaced; a delayed submitted result must not be mistaken for a new checkout. Rejected service operations consume separately committed rate-limit accounting.

Checkout state is projected into the service-role-only `staging_checkout_attempts` table. The staging guest and booking records are visible in the Admin Dashboard through the existing realtime booking queries. The OS temporary store remains a process-level serialization cache, while a missing local cache entry can be recovered from the staging table.

There are no external write adapters hidden behind these controls. The Hostaway module exposes calculator/charge reads and an explicitly failing collection function. `RN-STG-*` references never reach Hostaway.

## Verification

Run `npm run test:checkout`, `npx tsc --noEmit`, `npm run lint` and `npm run build` from `restnest-nextjs`. Existing unrelated lint findings must be recorded separately. Local/mock tests cannot satisfy the external reservation/payment acceptance criteria. Final verification after the focused recovery fixes: 40 combined checkout/Guest Portal tests passed, targeted ESLint passed, and the production build including TypeScript and 194 generated routes/pages passed. Local HTTP session/recovery and browser verification/reload checks passed. Full lint reports 29 existing errors and four warnings outside the new checkout code. Production configuration returned `mock: false` and rejected quote requests; a streamed not-found page may carry HTTP 200, so HTTP status alone is not a readiness signal.
