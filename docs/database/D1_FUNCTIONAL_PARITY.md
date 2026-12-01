# D1 functional parity evidence

**Status:** Build-time and API parity evidence recorded; browser E2E and reconciliation remain open  
**Date:** 2026-12-01

## Verified

- Next.js build with `RESTNEST_API_ORIGIN=https://restnest-staging-api.hudsonargollo2.workers.dev` and placeholder Supabase values completed successfully.
- `generateStaticParams` for `/properties/[slug]` completed against the staging Worker.
- Sitemap generation completed against the staging Worker.
- Next.js unit tests passed: 36/36.
- Worker tests passed: 8/8.
- Worker typecheck and bundle dry-run passed.
- Staging Worker health and property reads verified.
- Staging D1 row counts, foreign keys and integrity verified.

## Not verified

- Browser E2E journeys.
- Authenticated admin journeys against the deployed Worker.
- Guest OTP delivery with real Hostaway and email credentials.
- Booking and accounting reconciliation.
- Realtime replacement latency.
- Rollback timing for the deployed Worker and R2.
EOF