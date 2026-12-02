# D1 functional parity evidence

**Status:** Build-time, API and booking/accounting reconciliation evidence recorded; browser E2E remains open  
**Date:** 2026-12-02

## Verified

- Next.js build with `RESTNEST_API_ORIGIN=https://restnest-staging-api.hudsonargollo2.workers.dev` and placeholder Supabase values completed successfully.
- `generateStaticParams` for `/properties/[slug]` completed against the staging Worker.
- Sitemap generation completed against the staging Worker.
- Next.js unit tests passed: 36/36.
- Worker tests passed: 8/8.
- Worker typecheck and bundle dry-run passed.
- Staging Worker health and property reads verified.
- Staging D1 row counts, foreign keys and integrity verified.
- Authenticated admin reads verified against the deployed Worker: bookings, invoices and reconciliation.
- Booking/accounting reconciliation verified: owner invoices 8,912.35 = ledger expenses 8,912.35, 0 ledger drift, 0 referential violations. See `docs/database/D1_RECONCILIATION.md`.
- Owner-ledger sync replacement verified live: create, update, business-type switch and delete all produced the expected ledger state.

## Not verified

- Browser E2E journeys.
- Admin UI hooks wired to the new Worker endpoints.
- Guest OTP delivery with real Hostaway and email credentials.
- Booking writes and Hostaway-authoritative availability reconciliation.
- Realtime replacement latency.
- Rollback timing for the deployed Worker and R2.
EOF