# Analytics implementation status

Status: **code complete, staging not verified** (2026-11-28).

## Implemented

- `supabase/migrations/20261128000001_first_party_analytics.sql`: `analytics_events`, `analytics_daily_aggregates`, `analytics_integrations`, `analytics_sync_jobs`, `analytics_attribution`, `analytics_consent`; indexes, RLS, admin/service policies, immediate and full aggregate refresh functions, seeded integration rows.
- `restnest-nextjs/src/lib/analytics/validation.ts`: allow-listed event names, payload/timestamp/UUID validation, PII key and value stripping, consent parsing.
- `restnest-nextjs/src/lib/analytics/client.ts`: browser collector gated by `NEXT_PUBLIC_FIRST_PARTY_ANALYTICS_ENABLED=true`; visitor/session ids and consent read locally.
- `restnest-nextjs/src/app/api/analytics/events/route.ts`: public ingestion with origin allow-list, rate limit, opt-out (`202`) and compatibility write to `page_views`.
- `restnest-nextjs/src/lib/server/analytics-integrations.ts`: GA4 and GSC via Google service-account JWT, Meta Graph check; missing credentials return `skipped` with no metrics.
- `restnest-nextjs/src/app/api/admin/analytics/{overview,refresh,sync}/route.ts`: admin-only reads, aggregate refresh and provider sync; third-party metrics are labelled `third_party:<provider>:<metric>`.
- `restnest-nextjs/src/proxy.ts`: explicit CORS for `/api/admin/*`, Bearer-token header allowed, no credentials.
- Admin: `src/lib/automation-api.ts`, `src/hooks/useFirstPartyAnalytics.ts`, `src/components/admin/FirstPartyAnalyticsPanel.tsx` and a First-party tab in `AnalyticsManager.tsx`.

## Verified

- `npm test`: 37/37 pass (5 validation, 1 integration-status, plus existing suite).
- `npm run build` (admin and Next.js) exit 0; Next.js uses placeholder Supabase env exactly as CI does.

## Not verified / open

- Migrations are not applied to any live Supabase project.
- No consent UI or retention policy; collection is off by default and opt-out is accepted by the API.
- Event deduplication, booking/revenue reconciliation, ad-spend import and attribution logic are not implemented.
- Third-party providers have no credentials; no live API call has been made.
