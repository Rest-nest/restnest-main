# D1 functional parity evidence

**Status:** Build-time, API, admin-adapter, polling and booking/accounting reconciliation evidence recorded; browser E2E remains open  
**Date:** 2026-12-02

## Verified

- Next.js build with `RESTNEST_API_ORIGIN=https://restnest-staging-api.hudsonargollo2.workers.dev` and placeholder Supabase values completed successfully.
- `generateStaticParams` for `/properties/[slug]` completed against the staging Worker.
- Sitemap generation completed against the staging Worker.
- Next.js unit tests passed: 36/36.
- Worker tests passed: 17/17; admin helper tests 2/2.
- Worker typecheck and bundle dry-run passed.
- Admin production build passed with `VITE_RESTNEST_API_ORIGIN` set and no Supabase variables.
- Staging Worker health and property reads verified.
- Staging D1 row counts, foreign keys and integrity verified.
- Authenticated admin reads verified against the deployed Worker: bookings, invoices and reconciliation.
- Booking/accounting reconciliation verified: owner invoices 8,912.35 = ledger expenses 8,912.35, 0 ledger drift, 0 referential violations. See `docs/database/D1_RECONCILIATION.md`.
- Owner-ledger sync replacement verified live: create, update, business-type switch and delete all produced the expected ledger state.
- Admin hooks migrated to Worker endpoints with an auth adapter and dual Supabase fallback. See `docs/database/D1_ADMIN_API.md`.
- Admin counts, table reads, row create/update/delete, cursor changes and CORS preflight verified live against Worker version `7992989d-231f-4252-8c5e-d004dd99d02e`.
- Change polling primitive implemented with visibility skipping and exponential backoff; 2/2 helper tests pass.

## Not verified

- Browser E2E journeys.
- Admin components that still call Supabase directly (photo managers, accounting store, users/RPC, guest-portal settings, analytics).
- Guest OTP delivery with real Hostaway and email credentials.
- Booking writes and Hostaway-authoritative availability reconciliation.
- Realtime replacement latency under a real admin workload.
- Cursor coverage for tables without `updated_at`.
- Rollback timing for the deployed Worker and R2.
EOF