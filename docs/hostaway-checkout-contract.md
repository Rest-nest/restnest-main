# Hostaway checkout: staging flow and live boundary

The live checkout supports two collection modes. The original flow collects through Hostaway. Option A collects through RestNest's Stripe account and records the captured payment in Hostaway. The direct collection setting selects Option A.

## Option A production setup

1. Apply `supabase/migrations/20261203000000_restnest_direct_card_payments.sql` to the guest portal database after the Hostaway handoff migrations.
2. Grant the site's live restricted Stripe key write access to Payment Intents and Customer Sessions and the existing Customers and Payment Methods access. Confirm that the site's publishable key belongs to this same Stripe account.
3. In Stripe Live Workbench, configure `https://restnest.ca/api/checkout/stripe/direct-webhook` for `payment_intent.succeeded`, `payment_intent.canceled`, `refund.created`, and `refund.updated`. Save its signing secret as `STRIPE_DIRECT_WEBHOOK_SECRET` in the site's environment. The staging webhook remains separate.
4. Verify that the Hostaway Direct listings released to Option A have no Hostaway online auto-charge rule that will collect money on bookings charged by RestNest. Review channel and listing assignments in Hostaway. Existing reservations with an open Hostaway charge retain their Hostaway payment path.
5. Set `RESTNEST_DIRECT_CARD_ENABLED=true` alongside the existing production checkout settings. Restart the site and verify a one-payment stay, a deposit and portal balance payment, a declined card, and a full or partial refund on a controlled reservation. Compare the Stripe transaction and Hostaway ledger for every operation.

The first purchase uses the existing server-side Hostaway quote and price components. Stripe authorizes the card and RestNest verifies the latest price before capture. A durable attempt links the captured payment to a Hostaway Direct inquiry, records the external receipt, and confirms the inquiry. For split payments, the outstanding balance and due date are available in the Guest Portal. The guest pays the balance from **Finalize payment**. Option A does not schedule automatic Stripe capture of the second installment. Existing direct reservations with awaiting, paused, failed, or unrecognized Hostaway charges use Hostaway or staff reconciliation before RestNest collects.

Issue refunds from the original Stripe payment. The signed Stripe event records each successful refund against its corresponding external Hostaway receipt. A guest portal invoice and the Admin Dashboard read Hostaway's resulting balance and status through the existing integration.

Apply `supabase/migrations/20261203010000_guest_booking_invitations.sql` before deploying the guest invitation email. With `GUEST_PORTAL_EMAIL_PROVIDER=resend`, the existing Resend credentials and OTP sender also deliver one invitation per confirmed direct card booking or staff-confirmed e-transfer. The email uses the guest's booking email and the Hostaway reservation number for first sign-in. It is queued only for these checkout confirmations and does not backfill existing reservations. The scheduled Hostaway sync retries pending invitations for up to 23 hours. Review older unsent entries instead of replaying a request outside Resend's idempotency window.

If payment was captured and the booking or receipt did not settle, inspect `restnest_direct_card_payments` by Stripe PaymentIntent or checkout ID. Stripe events and the guest's status check can resume reconciliation. Search Hostaway for a reservation with source `rn-card-<checkout-id>`, or for a charge titled `RestNest Stripe <checkout-id>`. A started Hostaway write with no verifiable result requires staff review before any new write. If availability prevented a booking and no reservation exists, refund the original Stripe payment. The reservations team must reconcile any successful Stripe refund whose Hostaway receipt is unresolved. Leave the webhook enabled during rollback so outstanding payments and refunds can reconcile.

References: [Stripe manual capture](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method), [Hostaway external charges](https://api.hostaway.com/documentation#create-offline-charge), [Hostaway external refunds](https://api.hostaway.com/documentation#refund-offline-charge).

## Current implementation

An explicitly enabled staging flow connects the public property form, RestNest checkout, staging Admin Dashboard, and Guest Portal. Starting checkout creates a tentative/pending staging booking. A successful simulated payment updates the same booking to confirmed/paid and links its `RN-STG-*` reference to the verified Guest Portal account. Decline, authentication, timeout, availability and price-change states remain available for review. It creates no Hostaway reservation, card, SetupIntent or Stripe charge and collects no card information.

Staging also supports Stripe Sandbox when explicitly configured. It updates staging records without creating a Hostaway reservation. The staging checkout rejects production RestNest hostnames. Live checkout uses the separate Hostaway mode described below.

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

The production review endpoint `POST /properties/<slug>/checkout-quote` resolves the listing server-side, checks the existing property access cookie when required, verifies CAD with Hostaway and calculates the expected deposit and balance from the current quote. Review is enabled by `CHECKOUT_MODE=hostaway`, `HOSTAWAY_CHECKOUT_REVIEW_ENABLED=true`, and an exact production `CHECKOUT_ORIGIN`.

The same route now handles card setup, submission and status. The property form selects this flow only when the on-site flag is on. Stripe Elements verifies the card against a SetupIntent. RestNest rechecks the price and schedule before claiming the attempt in the database, creates a Hostaway direct inquiry using the original price components, and associates the verified Stripe PaymentMethod. To show the initial payment as confirmed, RestNest checks Hostaway's reservation balance and charge timeline. It expects one full charge for the short stay or a paid deposit and the correctly scheduled balance for the split. A successful SetupIntent never counts as payment. The checkout does not use the legacy inquiry proxy or issue a Stripe charge directly.

Before release, apply `20261202000000_hostaway_checkout_handoffs.sql` and then `20261202010000_hostaway_checkout_payment_state.sql` to the server-side guest portal database. The on-site flag also requires `HOSTAWAY_RESERVATION_WRITES_ENABLED=true`, a dedicated 64-character hex `HOSTAWAY_CHECKOUT_IDEMPOTENCY_SECRET`, and the merchant's live `STRIPE_PUBLISHABLE_KEY` and `STRIPE_SECRET_KEY`. The listing must have an active Stripe Live connection in Hostaway. The Connect publishable key returned by Hostaway can differ from the merchant's publishable key. Stripe.js uses the merchant's publishable key for the SetupIntent created with the merchant's secret key. Verify that attaching the PaymentMethod through Hostaway promotes or otherwise activates the inquiry, starts the first payment and supports charge-level 3DS. Hostaway controls reservation confirmation and the charge schedule. Confirm the charge timeline for both sides of the 45-day boundary before inviting guests to use this flow.

If an attempt reaches Hostaway but its result is uncertain, RestNest does not automatically retry the create or attachment. Look up the attempt in `hostaway_checkout_handoffs`. A create uses the Hostaway source `restnest-<attempt_id>`; use it to locate the provider record before deciding how to resolve the attempt.

### Add-ons and e-transfer on production

Optional add-ons are selected in the on-site review. RestNest reprices selected quantities through Hostaway and sends the provider's price components when it creates the inquiry.

Apply `20261202020000_hostaway_checkout_etransfer.sql` and then `20261202030000_hostaway_checkout_reward_credits.sql` after the previous two handoff migrations and before deploying this version. To show e-transfer, set `HOSTAWAY_ETRANSFER_ENABLED=true` and set `HOSTAWAY_ETRANSFER_EMAIL` to the verified recipient in the site's environment. It also needs the on-site checkout settings and Hostaway reservation-write switch. Stripe keys are only needed for the separate card option.

The transfer option creates a direct inquiry identified by the Hostaway source `rn-et-<attempt_id>`. The guest receives the reservation reference and transfer amounts and is asked to wait for confirmation of availability. Staff can still review the inquiry and confirm availability in Hostaway.

Apply `20261202040000_hostaway_transfer_staff_resolution.sql` before deploying the Admin and Guest sites for staff resolution. The **Confirm e-transfer** button records the expected first payment as an offline **Bank Transfer** after staff verify receipt in their bank, then confirms the inquiry in Hostaway. **Cancel transfer** is available on unpaid inquiries from the booking details. RestNest reads the resulting reservation and payment state, reconciles reward holds, and updates the dashboard. Staff continue to record any later balance in Hostaway.

Each admin resolution is claimed in Supabase before writing to Hostaway. If a response is ambiguous or the receipt is recorded but the inquiry cannot be confirmed, the form directs staff to Hostaway for review. Check the payment and reservation before making any further change. An existing claim prevents a second automated receipt.

Signed-in guests can apply points to live e-transfer when the verified email matches the booking. The checkout shows the resulting price and first payment. A database transaction claims the booking attempt and reserves the points together. The credit is added to Hostaway as a discount component. Confirm that Hostaway preserves the adjusted total and displays the discount on the reservation before release. Points are redeemed after the first matching transfer and booking confirmation, or released after a verified cancellation before receipt. Status refresh and the Hostaway sync job can both reconcile the same hold. If the provider response is ambiguous, staff must reconcile the booking before resolving the hold.

Saved cards are scoped to the verified Guest Portal account and the production Stripe account. A signed-in guest can reuse a card in the on-site payment form when the booking email matches. Removing a card hides it from future checkouts without detaching it from an existing payment schedule. Before release, verify that Hostaway accepts both a new Stripe PaymentMethod and one already attached to the RestNest customer's Stripe account.

`STRIPE_SECRET_KEY` accepts a restricted live key (`rk_live_`) or a standard live secret key (`sk_live_`). Both configured Stripe keys must belong to the merchant account connected to the property in Hostaway. For a restricted key, grant access for creating Setup Intents and Customer Sessions, managing Customers and Payment Methods, and creating setup-mode Checkout Sessions. Verify these permissions in the Stripe account before release. If Hostaway rejects the card or its response is uncertain, checkout shows the existing inquiry as needing review. Use its reservation number to reconcile the result in Hostaway before taking further action.

Release the public site and dashboard from the same commit once the production schema is ready. Keep `GUEST_PORTAL_STAGING_BOOKINGS` off and run the authorized Hostaway sync job against the production guest database. Run a controlled acceptance check covering guest sign-in, guide access, an add-on, a new card, a saved card, transfer with and without points, and cancellation before receipt. Verify that staff see the booking and that the guest status and points agree with Hostaway after each action.

The 2 December 2026 read-only recheck authenticated and fetched reservations successfully. Hostaway returned a live-mode Stripe publishable key for listing `259116` and two online card policy groups with 50% at booking and the remainder 45 days before arrival. The rule response did not expose listing or channel assignments. This establishes credential access and rule configuration only. No reservation, card, or charge was created.

To repeat the account checks from the repository root, run `node --env-file=<path-to-site-env> restnest-nextjs/scripts/check-hostaway.mjs 259116`. The script prints the detected Stripe mode and matching policy count without printing credentials or guest records.

Optionally pass IDs of existing direct reservations on the same listing after the listing ID. The script reads their payment timelines and reports whether RestNest's expected deposit and balance were observed. For the split case, use a reservation whose deposit was paid and whose balance is still scheduled. Include samples booked at 45 and 46 days before arrival. A match is evidence for that reservation only. The script does not create reservations or run charges.

A follow-up read of listing `259116` found nine eligible direct CAD reservations and no samples booked at exactly 45 or 46 days before arrival. The account's behavior at that boundary remains unverified.

Hostaway documents that automatic charges due within 24 hours of one another are merged and that this behavior cannot be disabled. That can move the second charge into the first for a reservation just outside the 45-day cutoff. Verify this boundary with the account or obtain an approved change to the payment policy before activating live checkout. The API documents attaching a Stripe PaymentMethod to a reservation, but that call alone does not establish when the first amount is collected or how the on-site flow handles charge-level 3DS. The hosted Guest Portal is a documented alternative if a redirect is approved.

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
