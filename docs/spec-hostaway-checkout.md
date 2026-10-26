---
title: 'RestNest checkout through Hostaway connected Stripe'
type: 'feature'
created: '2026-10-25'
status: 'in-progress'
baseline_commit: '161add5fed059c767ad19bbee97a87ca4090398e'
context: ['restnest-nextjs/AGENTS.md']
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Booking currently creates a Hostaway inquiry and redirects externally. Pricing is a nightly-rate estimate, not an authoritative payable quote.

**Approach:** Build on-site checkout in an isolated test environment. Hostaway remains authoritative for reservations, pricing, availability and payments through its connected Stripe account. Verify the account-specific collection contract before enabling payment operations.

## Boundaries & Constraints

**Always:** Disable checkout by default. Verify test account, listing and processor mode before external mutations. Calculate quotes server-side and bind attempts to published, bookable properties. Use Stripe-hosted browser fields; keep credentials and raw card data out of public application code. Persist attempts with unique operation keys. Authorize financial reads and reconcile from Hostaway.

**Ask First:** Enabling production collection, changing payment schedules or processor configuration, or replacing on-site checkout with an external payment page.

**Never:** Treat card setup as payment, manually mark an online charge paid, record it as an offline payment, blindly retry uncertain mutations, or deploy during this task. Rewards, property-password recovery and city filters are separate work.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Behavior | Error Handling |
|----------|---------------|-------------------|----------------|
| Valid booking | Eligible property and server quote | Supported test checkout | Require acceptance of changed quote |
| Missing test setup | Credentials or processor unverified | Keep checkout disabled | Retain inquiry flow |
| Availability conflict | Dates taken before submission | Reject before payment | Refresh calendar |
| Authentication | Provider requires 3D Secure | Supported browser verification | Preserve pending/cancelled state |
| Duplicate request | Repeated operation key | Resume same operation | Reject changed payload |
| Uncertain result | Timeout after mutation | Reconcile existing operation | Never charge again blindly |
| Decline/outage | Collection unsuccessful | Accurate failed/pending message | Preserve recoverable state |
| Unauthorized lookup | Altered ID or different session | No booking/payment disclosure | Return access error |

</frozen-after-approval>

## Code Map

Paths below are relative to `restnest-nextjs/`.

- `src/components/PropertyBookingForm.tsx` — dates, contact details and external redirect.
- `src/lib/hostaway-client.ts` — browser API wrapper; current price ignores listing and guest count.
- `src/app/api/hostaway/[...path]/route.ts` — calendar/inquiry proxy, not payment processing.
- `src/lib/guest-portal/hostaway.ts` — server OAuth and reservation reads.
- `src/lib/guest-portal/security.ts` — origin checks and rate limits.
- `src/app/api/guest/payments/route.ts` — read-only amount/balance summary.
- `src/app/booking/confirmation/page.tsx` — inquiry confirmation.

## Tasks & Acceptance

**Execution:**
- [ ] `docs/hostaway-checkout-contract.md` — verify quote, payment attachment, collection trigger, authentication and reconciliation against an isolated account. Record supported responses. If required capability is unavailable, report the limitation and stop that integration step; never invent an endpoint.
- [x] `.env.example` — documented disabled/mock configuration and loopback boundary; test/live modes remain unavailable pending external verification.
- [ ] `src/lib/checkout/hostaway.ts` — server adapter for authoritative quotes, supported test operations and normalized charges; reuse server OAuth.
- [x] `src/lib/checkout/store.ts` — durable local mock attempts, fictional references, transitions and idempotency implemented with locked atomic file persistence outside Git; production storage is untouched.
- [ ] `src/app/api/checkout/{quote,setup,confirm,status}/route.ts` — explicit validated operations, ownership checks, rate limits and no-store responses; no generic proxy.
- [ ] `src/components/CheckoutPayment.tsx` and `PropertyBookingForm.tsx` — gated Stripe browser fields, authoritative totals and recovery; preserve inquiries when disabled.
- [ ] `src/app/booking/confirmation/page.tsx` — display submitted/pending/paid/failed from authorized server state. Query parameters cannot prove success.
- [x] `src/app/api/guest/payments/route.ts` — authorized reservation-derived status/amounts and safe charge references; existing summary survives charge-read failures.
- [x] `src/lib/checkout/*.test.mjs` — mocked matrix coverage, including durable concurrency and timeout recovery. External tests have not run.

**Local implementation completed, external tasks above intentionally remain open:**
- Mock quote/setup/confirm/status APIs and on-site review UI are available only in explicitly enabled loopback development mode.
- Simulation labels, no card entry, no provider mutations, cookie ownership, quote expiration and persisted idempotency are implemented.
- Contract documentation records verified reads and unavailable test-account/collection/3DS prerequisites. Actual Stripe fields, on-site provider authentication and payable Hostaway reservations remain unimplemented.
- Local preview: `http://127.0.0.1:3010/booking/checkout`; this is not a client staging link.

**Acceptance Criteria:**
- Given checkout is disabled, when a visitor submits an inquiry, then existing behavior remains available.
- Given verified test configuration, when payment succeeds, then Hostaway contains the matching reservation, amount, currency, status and provider reference.
- Given a saved card without collection, when confirmation loads, then it never reports paid.
- Given changed availability or balances, when checkout revalidates, then Hostaway controls the outcome.
- Given only mocked tests passed, when readiness is reported, then external verification remains explicitly incomplete.

## Spec Change Log

## Design Notes

[Hostaway API](https://api.hostaway.com/documentation) documents listing-specific publishable keys, SetupIntents, payment-method attachment and charge reads. These do not establish that attachment triggers collection or that on-site charge authentication works for this account. Verify those capabilities first. See also [connected Stripe](https://support.hostaway.com/hc/en-us/articles/360002563234-Stripe-Connect-and-Use-Stripe-with-Hostaway).

Read-only account inspection succeeded using existing credentials. The listing-specific Stripe key inspected was live. The documented price calculator returned a complete CAD quote including cleaning and taxes. Auto-payment rules include 50% at reservation creation and the remainder 1080 hours before arrival; channel/listing assignment and behavior for short-notice bookings remain unverified. Existing Stripe charges and reservation payment status/balance are readable. No reservation, card, SetupIntent or charge was created during inspection. Production-prefixed credentials are not an isolated test environment. Implement a reviewable mock checkout first; real mutation adapters must fail closed until their test environment and exact collection/authentication contracts are verified. Do not claim the full external acceptance criteria passed based on mocks.

## Verification

- `node --test src/lib/checkout/*.test.mjs` — mocked matrix passes.
- `npx tsc --noEmit` — types pass.
- `npm run lint` — first correct the existing `next lint` incompatibility with Next.js 16.
- `npm run build` — compile using safe test configuration without production writes.
- Manually verify desktop/mobile, disabled mode, quote changes, repeated submit, decline, authentication and recovery. External sign-off requires comparing an actual test reservation/payment with Hostaway and connected Stripe records.
