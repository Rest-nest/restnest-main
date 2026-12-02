# Analytics implementation status

Status: **code complete, staging not verified** (2026-11-28).

## Implemented

- `supabase/migrations/20261128000001_first_party_analytics.sql`: `analytics_events`, `analytics_daily_aggregates`, `analytics_integrations`, `analytics_sync_jobs`, `analytics_attribution`, `analytics_consent`; indexes, RLS, admin/service policies, immediate and full aggregate refresh functions, seeded integration rows.
- `supabase/migrations/20261128000003_analytics_consent_retention.sql`: `deduplication_key`, unique deduplication index, `purge_analytics_events` and `purge_analytics_consent` operator functions.
- `restnest-nextjs/src/lib/analytics/validation.ts`: allow-listed event names, payload/timestamp/UUID validation, PII key and value stripping, consent parsing, consent-decision validation and a stable retry-deduplication hash.
- `restnest-nextjs/src/lib/analytics/consent.ts`: explicit consent storage, policy-version check and consent-change event. No event is sent before opt-in.
- `restnest-nextjs/src/components/AnalyticsConsentBanner.tsx`: visitor-facing Accept/Decline control that syncs the choice to `/api/analytics/consent`.
- `restnest-nextjs/src/components/AnalyticsScripts.tsx`: GA4 and Meta scripts load only after explicit consent; tracking ids come from env, with no hardcoded pixel id.
- `restnest-nextjs/src/lib/analytics/client.ts`: browser collector gated by env flag **and** current consent.
- `restnest-nextjs/src/app/api/analytics/events/route.ts`: public ingestion with origin allow-list, rate limit, consent requirement, opt-out (`202`), duplicate retry handling (`202`) and compatibility write to `page_views`.
- `restnest-nextjs/src/app/api/analytics/consent/route.ts`: public consent sync with validation, origin allow-list, rate limit and service-role upsert; no PII.
- `restnest-nextjs/src/lib/server/analytics-integrations.ts`: GA4 and GSC via Google service-account JWT, Meta Graph check; missing credentials return `skipped` with no metrics.
- `restnest-nextjs/src/app/api/admin/analytics/{overview,refresh,sync}/route.ts`: admin-only reads, aggregate refresh and provider sync; third-party metrics are labelled `third_party:<provider>:<metric>`.
- `restnest-nextjs/src/proxy.ts`: explicit CORS for `/api/admin/*`, Bearer-token header allowed, no credentials.
- Admin: `src/lib/automation-api.ts`, `src/hooks/useFirstPartyAnalytics.ts`, `src/components/admin/FirstPartyAnalyticsPanel.tsx` and a First-party tab in `AnalyticsManager.tsx`.

## Verified

- `npm test`: 45/45 pass (validation, consent policy, deduplication, sitemap and integration status plus the existing suite).
- `npm run build` (admin and Next.js) exit 0; Next.js uses placeholder Supabase env exactly as CI does.

## Not verified / open

- No analytics migration has been applied to any live Supabase project.
- Legal consent requirements, retention window and purge schedule are unconfirmed; the functions are inert until called.
- Event deduplication is code-verified but its column/index migration is not applied.
- Booking/revenue reconciliation, ad-spend import and attribution logic are not implemented.
- Third-party providers have no credentials; no live API call has been made.
