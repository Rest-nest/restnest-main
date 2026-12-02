# Known Issues and Open Questions

This document records items that require repository or provider verification. It must be updated during the audit.

**Last updated:** 2026-12-01

## Repository and application

- [x] Private source repository access and branch state confirmed (`RestNestHQ/restnest`, private, HEAD `8755f5f`, branches `main` and `staging`).
- [x] Destination repository contents and history confirmed (`Rest-nest/restnest-main`, HEAD `8bb1c5e` at setup, clean `main`).
- [x] Public app topology inventoried statically: Next.js 16 (18 pages, 16 API routes) and legacy Vite (20 routes, 17 overlapping). Runtime feature parity not yet tested.
- [x] Admin module inventory and build/lint commands confirmed (37 admin components; baseline table in `PROJECT_STATUS.md`).
- [x] Source repository is reference-only by design; no commits or pushes are made to it. All deliverables are committed to `Rest-nest/restnest-main`.
- [x] Full source imported into canonical (`f98d651`) including all local repairs; no `.env` files or secrets included.
- [x] CI workflow published and active on GitHub; post-fix run `46171646831` completed **success** with all four jobs green.
- [x] First CI run exposed an undeclared `lucide-react` import in the legacy app; declared at `^0.446.0` with lockfile update (`2b8b23e`).

## Build and tooling

- [x] Next.js `next lint` command was invalid in Next.js 16; replaced with an ESLint invocation in canonical commit `f98d651` (from local reference `d309765`).
- [x] Legacy Vite build failed on `PropertyGallery.tsx` JSX syntax errors and undefined helpers; repaired in canonical commit `f98d651`, build now exits 0.
- [x] Legacy `postbuild` IndexNow script pinged production search engines on every build; now gated behind `RESTNEST_INDEXNOW === 'true'`.
- [ ] 182 admin lint errors remain after scoping checks to each app; Next.js lint is clean with 0 errors and 0 warnings. Triage by fixing code/types first; adjust rules only where justified. No blanket suppression. The earlier 309 figure came from unscoped `eslint .` covering all three app trees.
- [ ] Next.js build still requires real Supabase environment values; placeholder-only verification is not runtime proof.

## Database

- [x] Migration count confirmed: 36 in `supabase/migrations/` plus 1 legacy.
- [x] Static inventory complete: 39 tables, 75 RLS policies, 16 triggers, 13 functions, 0 views, `uuid-ossp` and `pgcrypto` extensions, 22 `auth.uid()` references.
- [x] ADR-001 was retained as the evaluation record but is superseded by ADR-007 for target-database direction. **ADR-007 accepted for staging; production cutover gated.**
- [x] ADR-008 accepted for staging implementation. Phase 4 in progress: Worker auth, sessions, roles, read/write APIs for properties, experiences, blog posts, amenities and tenant content, guest OTP backend, media upload and migrations `0002`-`0004` implemented and applied locally and to staging D1.
- [x] Worker deployed to staging at `https://restnest-staging-api.hudsonargollo2.workers.dev` (version `e78d8ec4-35fd-4203-b517-280cf69f6406`); live health and property reads verified.
- [x] Rollback drill passed locally: export, mutate and restore succeeded; integrity `ok`; 0 foreign-key violations.
- [x] Production cutover plan drafted; no production action authorized.
- [ ] Realtime replacement is documented as polling/SSE using existing read APIs; client migration, functional parity, booking/accounting reconciliation and production cutover remain open.
- [x] Live Supabase schema and counts verified read-only through the MCP export; backup/PITR settings and connection limits remain unconfirmed.
- [x] Staging D1 database `restnest-staging` created and loaded: 38/38 row counts matched, 17,633 rows, foreign-key check clean, exported snapshot integrity check `ok`.
- [ ] D1 application integration is incomplete: Supabase Auth, Storage, Realtime, RLS, RPC, functions, triggers and `jsonb` behavior still need approved replacements.
- [ ] Storage object bytes were excluded from the export; 29 source references to the `stoarge` bucket remain intentional until an approved alias/migration exists.

## Integrations

- [ ] Verify Hostaway responsibilities and credentials availability (56 source references found).
- [ ] Verify OTP details, expiry, session behavior and rate limits (guest API routes and migrations found).
- [ ] Verify Maps, Twilio, Mailgun/Resend and Meta configuration.
- [ ] Confirm GA4 and Search Console property access.

## Analytics

- [ ] Analytics migrations are not applied to a live database; endpoint behaviour is verified only by unit tests and builds.
- [ ] Consent banner and API are implemented; purge functions exist but are not scheduled. Legal requirements and the retention window remain unconfirmed.
- [x] The hardcoded Meta Pixel ID was removed from both public sites; legacy tracking is disabled until it is replaced by the consent-gated Next.js implementation.
- [ ] Retry deduplication is implemented in code but its migration is not applied; booking-funnel and revenue reconciliation remain open.
- [ ] Define metric semantics with business stakeholders (ADR-003 establishes first-party as internal source of truth).
- [ ] Confirm consent requirements and retention.
- [ ] Define revenue and occupancy formulas against accounting and booking data.
- [ ] Confirm attribution model and any available ad spend sources.

## AI content

- [ ] Target languages, brand voice, approved sources and image licensing are placeholders; scheduled generation is disabled by default.
- [ ] No live AI credentials: drafts come from a labelled deterministic mock and cannot be published without human approval.
- [ ] Automatic topic discovery and reviewer notifications are not implemented.
- [ ] Select AI provider/model and approved research sources.
- [ ] Define brand voice and editorial templates from existing content.
- [ ] Define target languages and word-count defaults.
- [ ] Define image sourcing/generation provider and licensing rules.
- [ ] Configure reviewer roles and notification channels (ADR-004 forbids automatic approval/publication).

## Production release

- [ ] Production DNS/cutover and deployment remain approval-gated (ADR-005).
- [ ] D1 production cutover requires a separate explicit approval after functional parity and reconciliation (ADR-007).
- [ ] Existing `restnest.ca` production and Supabase database remain untouched until explicit approval.
