# RestNest — v0.2.2 Release Notes

**Date:** 2026-11-28
**Tag:** `v0.2.2`
**Scope:** Phase 2 code-complete handoff — analytics foundation and human-approved content automation.
**Repository:** `Rest-nest/restnest-main`, branch `main`.

## What changed in v0.2.2

- Published properties, experiences and blog posts are included in the sitemap with safe slug/date handling, deduplication and per-source Supabase failure isolation.
- `NEXT_PUBLIC_SITE_URL` now drives sitemap, robots and canonical/Open Graph metadata, with `https://restnest.ca` as the fallback; a staging-origin build was verified to emit only staging URLs.
- Added four sitemap unit tests: **45/45 tests pass**. Next.js lint stays at 0 errors and builds exit 0.

## What changed in v0.2.1

- `PropertyGallery.tsx` now uses a stable handler ref for keyboard and bedroom-image events, avoiding fresh closure dependencies.
- Chunk-visibility `Set` refs are captured at effect start so cleanup uses stable local bindings.
- Next.js lint is now clean: **0 errors, 0 warnings**. Tests and builds remain green.

## Summary

This release packages the verified code foundation for first-party analytics and the AI content engine. It includes consent-gated collection, third-party adapters that never fabricate metrics, a mandatory-human-approval publication flow, admin surfaces, CI checks, privacy hardening and lint fixes.

This is a **source release**, not a production deployment. No live database migration has been applied, no provider credentials have been used, and no staging or production journey has been exercised.

## Included in this release

### Analytics foundation

- Migrations for `analytics_events`, daily aggregates, integrations, sync jobs, attribution, consent and a deduplication key with operator-callable retention purge functions.
- First-party browser collector gated by both an explicit environment flag and current visitor consent.
- Consent banner and consent API; GA4 and Meta scripts load only after explicit opt-in.
- Public event endpoint with schema validation, PII stripping, allowed-origin checks, per-visitor rate limits, consent enforcement and duplicate-retry handling.
- GA4, Google Search Console and Meta adapters that report `not_configured` without credentials and store third-party values under provider-labelled dimensions.
- Admin analytics overview, aggregate refresh and provider sync APIs with Supabase Bearer-token authorization and explicit-origin CORS.

### Human-approved content engine

- Migrations for topics, generation jobs, articles, revisions, research sources, links, reviews, publication jobs, media and settings.
- Provider abstraction with a deterministic, clearly labelled mock fallback; no live AI call without credentials.
- Approved-source filtering and a tested state machine that forbids automation from approving or publishing a draft.
- Admin APIs and Content Studio UI: topics, generation, review queue, editor, settings and publication.
- Publishing requires `approved_by` and `approved_at`, writes a publication job and revalidates `/blog` plus the article route.
- Generation remains disabled by default; approval cannot be disabled in settings.

### Platform and quality

- CI workflow with blocking builds/tests and advisory lint; secret-hygiene checks reject tracked `.env` files and common secret patterns.
- Next.js `proxy.ts` for explicit `/api/admin/*` CORS; `VITE_AUTOMATION_API_ORIGIN` prevents staging from silently targeting production.
- Hardcoded Meta Pixel ID removed from both public sites; Next.js uses env-driven public IDs and legacy tracking is disabled pending consolidation.
- Conditional-hook violations fixed in the booking form and property tabs; internal navigation uses `next/link`; dead state and `any` typings removed from admin components.

## Verified evidence

- `npm test`: **45/45 pass**.
- Admin, legacy and Next.js `npm run build`: **exit 0**.
- Next.js lint: **0 errors, 0 warnings**.
- CI run `46183001840` for the v0.2.1 commit: **4/4 success**.
- CI run `46189079653` for the v0.2.2 commit: **4/4 success**.
- Admin lint: **182 advisory errors, 18 warnings** (down from 193 errors; tracked in `KNOWN_ISSUES.md`).
- CI runs:
  - `46175631562` — analytics/content implementation, **4/4 success**.
  - `46177469466` — consent hardening, **4/4 success**.
  - `46177800706` — legacy pixel removal, **4/4 success**.
  - `46178916417` — lint fixes, **4/4 success**.
  - `46179049322` — release documentation baseline, **4/4 success**.
- No tracked `.env` files, no common secret patterns in changed files, no macOS `._*` metadata files.
- `checklist.html` previewed with no console errors or broken images; clubemkt — Hudson Argollo attribution and current test/CI evidence present.

## Explicitly not included

- No live Supabase migration has been applied.
- No staging deployment or end-to-end staging verification.
- No GA4, GSC, Meta or LLM credentials; all such integrations report `not_configured` and drafts are labelled mocks.
- No legal retention window or consent policy sign-off; purge functions are defined but not scheduled.
- No final editorial inputs: target languages, brand voice, approved sources or image licensing.
- ADR-001 (database strategy) and ADR-002 (site consolidation) remain pending client approval.
- No production deployment or DNS/hosting change; production remains untouched and approval-gated.

## Staging handoff requirements

1. Apply migrations `20261128000001_first_party_analytics.sql`, `20261128000002_content_automation.sql` and `20261128000003_analytics_consent_retention.sql` to the staging Supabase project.
2. Configure staging-only env values: explicit analytics/admin revalidate origins, `VITE_AUTOMATION_API_ORIGIN`, feature flags, public tracking IDs and server-only credentials.
3. Smoke-test consent Accept/Decline, event ingestion, duplicate retry, admin Bearer-token auth/CORS, draft generation, human approval, publication and cache revalidation.
4. Keep `generation_enabled=false` until editorial review is complete.

## Safety notes

- Collection is off by default and requires an explicit opt-in.
- Third-party metrics are never merged into first-party totals.
- Automation cannot approve or publish content.
- Service-role credentials remain server-only.
- No force-push or history rewrite was used; the private source repository was not modified.
