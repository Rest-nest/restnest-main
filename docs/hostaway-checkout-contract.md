# Hostaway checkout: verified reads and local simulation

The accepted architecture keeps checkout in RestNest and collection in Hostaway through its connected Stripe account. RestNest must not charge Stripe directly or manufacture offline charges to imitate online payment.

## Current implementation

An explicitly enabled local preview implements quote review, setup, simulated success/decline, simulated bank authentication, availability/price conflicts, timeout reconciliation, persistence, ownership and idempotent confirmation. Every page and result is marked as a simulation. It creates no Hostaway reservation, card, SetupIntent or charge and collects no card information.

External collection is unavailable. Setting `CHECKOUT_MODE=test` or `live` cannot activate it. Production always disables mock checkout. The existing public inquiry path is preserved.

### Local review

In the ignored `restnest-nextjs/.env.local`, set only:

```dotenv
CHECKOUT_MODE=mock
CHECKOUT_ORIGIN=http://127.0.0.1:3010
```

Run development bound to loopback only (`--hostname 127.0.0.1 --port 3010`), then visit `http://127.0.0.1:3010/booking/checkout`. Binding to `0.0.0.0`, exposing the port or placing it behind a public proxy is unsupported. Host and Origin checks are application checks, not a substitute for loopback network binding: arbitrary remote HTTP clients can set those headers. The default property is a fictional fixture. A `?property=<public-property-uuid>` preview binds to an existing Published, nonhidden, Hostaway-connected property and uses its nightly price only for fictional totals. The test tax rate and cleaning fee are illustrative, not legal rates or bookable prices.

The page never calls the existing inquiry endpoint. The existing property form exposes a separate local simulation link when the server allows mock mode. A selected success means only a simulated full payment; it does not reproduce the account's installment schedule.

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
6. Add durable production-grade storage and transactional controls before any shared staging/live rollout. The local file store is not a distributed deployment database.
7. Implement official Stripe fields only once the account context and authentication contract are verified; test actual success, decline, authentication, partial payment and balance synchronization across all systems.

Official references: [Hostaway API](https://api.hostaway.com/documentation), [automated payments](https://support.hostaway.com/hc/en-us/articles/360036454133-Automating-Guest-Payments-General-Rules), [Stripe setup authentication](https://docs.stripe.com/js/setup_intents/confirm_setup).

## Security implications and local storage

All mock APIs require explicit development configuration and exact loopback origin/host. Mutations require matching Origin, sessions use an HttpOnly SameSite cookie, and persisted ownership stores a token hash. The owner cookie is refreshed for 24 hours on every successful authorized response. Quotes ignore browser-supplied totals. A confirmation key is unique within an owner, and repeated requests reuse the original attempt/reference. A quote permits starting confirmation for 15 minutes; submitted attempts, verification, idempotent replays and results remain recoverable for 24 hours from creation. No contact details, raw cards or provider secrets are stored by the simulation.

Quotes require an existing owner session; they never create or replace an owner cookie. The browser initializes through `/api/checkout/session` and serializes initialization across tabs with Web Locks. Without Web Locks, initialization is serialized within one tab only; opening multiple first-use tabs concurrently is an explicit unsupported local-preview limitation. Service-level concurrent idempotency is tested; universal cookie-bootstrap idempotency for arbitrary HTTP clients is not claimed.

Transient server/network errors preserve the browser's attempt reference and submitted confirmation payload. The page offers status recovery before another attempt, and replays keep the same operation key/outcome. Only missing reference/session (404/401) clears the reference automatically; expiry requires explicit start-new. Browser storage failures do not convert API success into an apparent failure, but reload recovery requires browser storage to be available. Expired unsubmitted quotes must be replaced; a delayed submitted result must not be mistaken for a new checkout. Rejected service operations consume separately committed rate-limit accounting.

Records are stored outside Git in the OS temporary directory `restnest-checkout-mock-v1/store.json`. An exclusive directory lock serializes processes and atomic replacement persists updates. A process crash while holding the lock fails closed with HTTP 503; it does not automatically break stale locks. For recovery, stop all local RestNest processes and remove only the `store.lock` directory inside that exact mock directory, then restart. Removing the whole mock directory also resets fictional records and must be done only after stopping the app. This is local test data, not actual reservation/payment storage.

There are no external write adapters hidden behind these controls. The Hostaway module exposes calculator/charge reads and an explicitly failing collection function. Fake `SIM-` references never reach Hostaway.

## Verification

Run `npm run test:checkout`, `npx tsc --noEmit`, `npm run lint` and `npm run build` from `restnest-nextjs`. Existing unrelated lint findings must be recorded separately. Local/mock tests cannot satisfy the external reservation/payment acceptance criteria. Final verification after the focused recovery fixes: 40 combined checkout/Guest Portal tests passed, targeted ESLint passed, and the production build including TypeScript and 194 generated routes/pages passed. Local HTTP session/recovery and browser verification/reload checks passed. Full lint reports 29 existing errors and four warnings outside the new checkout code. Production configuration returned `mock: false` and rejected quote requests; a streamed not-found page may carry HTTP 200, so HTTP status alone is not a readiness signal.
