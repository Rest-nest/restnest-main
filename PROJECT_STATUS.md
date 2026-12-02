# RestNest Project Status

**Last updated:** 2026-12-01  
**Status:** D1 target accepted for staging; staging D1 created and data-level parity verified; production untouched.

## Confirmed product decisions

- [x] Canonical destination repository: `Rest-nest/restnest-main`.
- [x] Private source repository: `RestNestHQ/restnest`.
- [x] Canonical branch: `main`.
- [x] Canonical commit/push audit recorded in `COMMIT_LOG.md`.
- [x] Staging domain: `https://restnestnew.clubemkt.digital`.
- [x] Production domain: `https://restnest.ca`.
- [x] Automatic deployment to staging.
- [x] Production and DNS/cutover require explicit approval.
- [x] Database architecture must be investigated and documented before selection.
- [x] Analytics integrations: GA4, Google Search Console, Meta Pixel and first-party tracking.
- [x] AI publishing mode: approval required.
- [x] AI content target: five article drafts per week.
- [x] Cloudflare D1 is the target transactional database (ADR-007 supersedes ADR-001 for target direction).
- [x] Staging-only D1 database created and parity-checked; production cutover remains separately approval-gated.

## Verified during 2026-11-28 setup

- [x] `Rest-nest/restnest-main` is publicly readable; `HEAD` = `8bb1c5e9740386fb644b7b6e2ff67fe0079e185c`. Cloned to `/root/restnest-main`; initial tree was clean with only a one-line README.
- [x] Copied the specification package from `/root/PRD-DOCS` into the repository root. Original README preserved as `README.original.md`.
- [x] Added the three specs referenced by `README.md` but missing from the package: `docs/database/DATABASE_AND_MIGRATION.md`, `docs/infrastructure/INFRASTRUCTURE_AND_DEPLOYMENT.md`, `docs/security/SECURITY_AND_PRIVACY.md`. Drafts only, not verified implementations.
- [x] GitHub CLI installed on the server and authenticated as `hudsonargollo` (scopes: `gist`, `read:org`, `repo`, `workflow`). Git operations configured for HTTPS.
- [x] Private source repo `RestNestHQ/restnest` is accessible and PRIVATE; `HEAD` = `8755f5ff87641d537597f3af756e490d27735012`; branches `main` and `staging`. Cloned to `/root/restnest-app`.
- [x] Source repo has 560 tracked files. Root package is Vite + React + TypeScript (`react` 18.3, `vite` 5.4) with `@supabase/supabase-js`, `pg`, Radix UI, Tailwind, Recharts, Zod. Scripts: `dev`, `build` (`tsc -b && vite build`), `lint`, `preview`.
- [x] Source contains three application areas: `src/` (134 files, admin components), `restnest-nextjs/` (118 files, Next.js 16.2.1 public app), `restnest-react/` (70 files, legacy Vite public app).
- [x] Database: 36 SQL migrations in `supabase/migrations/`, plus 1 legacy migration under `restnest-react/supabase/`. PRD lead of "~37" is approximately confirmed.
- [x] Integration references found: Hostaway (56 files), Twilio (10), Mailgun (10), Resend (6), Maps (23), OTP (29), Supabase (152) — file counts only, behavior not yet verified.
- [x] Toolchain installed on server: Node.js v22.23.5, npm 10.9.9, gh 2.45.0, git 2.43.0, Docker.

## Detailed source audit (Phase 1, 2026-11-28)

Migration object inventory — commands run against `supabase/migrations/*.sql` at source HEAD `8755f5f`:

- [x] 39 `CREATE TABLE` statements. Tables cover properties, property images/amenities, blog posts, experiences and experience images, inquiries, guests, owners, owner properties, bookings, accounting (bookings, expenses, houses, invoices, owners, payouts), CRM/guest interests, analytics (`page_views`, `daily_page_stats`), and guest-portal auth/session tables (`guest_login_challenges`, `guest_login_rate_limits`, `guest_login_sessions`, `guest_portal_settings` + audit, `guest_property_guides`, `guest_service_offers`, `guest_support_requests`, `property_access_attempts`, `property_access_passwords`, `property_access_sessions`, `admin_user_roles`, `subscribers`).
- [x] 75 `CREATE POLICY` statements and 22 `auth.uid()` references — RLS is an active authorization layer.
- [x] 16 triggers and 13 functions/procedures, including `admin_create_user`, `admin_update_user`, `admin_delete_user`, `list_admin_users`, `is_full_admin`, `sync_ledger_expense_from_invoice`, `update_daily_stats`, `update_updated_at_column`, `audit_guest_portal_settings`, `allow_guest_login_attempt`, `allow_property_access_attempt`, `consume_guest_login_challenge`, `set_property_password`, `verify_property_password`. No views found.
- [x] PostgreSQL extensions: `uuid-ossp` and `pgcrypto` (also installed into the `extensions` schema).
- [x] 29 references to the storage bucket `stoarge` across source files — treated as intentional; no blind rename.
- [x] 221 `console.log|error|warn` calls across the three `src` trees — log gating pending.

Route and integration inventory:

- [x] Next.js app: 18 page routes and 16 API routes (guest portal, Hostaway auth/proxy, inquiries, revalidation, SMS).
- [x] Legacy Vite app: 20 declared routes, 17 overlapping with Next.js.
- [x] Admin app: 37 component files covering dashboard, properties, amenities, experiences, blog, bookings, guests, owners, accounting, analytics, activity, users and guest-portal settings.
- [x] Hostaway references in 56 files including `src/services/hostawayService.ts` and Next.js guest/property API routes. OTP/rate-limit references in guest API routes and migrations. Analytics references in `src/lib/analytics.ts` and both apps.

ADRs drafted from this evidence in `docs/adr/`:

- [x] ADR-001 — Retain Supabase/PostgreSQL; Hyperdrive only as optional connectivity; no D1 replacement. **Superseded by ADR-007 for target direction; retained as evaluation record.**
- [x] ADR-002 — Consolidate public site on Next.js after parity; keep Vite admin app for now. **Proposed — approval required.**
- [x] ADR-003 — First-party analytics is internal source of truth; third-party metrics labeled separately. **Accepted.**
- [x] ADR-004 — AI drafts require human approval; no self-publishing. **Accepted.**
- [x] ADR-005 — Staging automation allowed; production always approval-gated. **Accepted.**
- [x] ADR-006 — Admin-owned blog engine; public Next.js keeps read-side rendering and generic revalidation. **Accepted.**
- [x] ADR-007 — Cloudflare D1 target database; staging implementation approved. **Accepted for staging; production cutover approval-gated.**
- [x] ADR-008 — D1 application rewrite architecture. **Proposed — requires explicit approval.**

## Baseline build and lint results (2026-11-28, no code changes)

| Command | Exit | Result |
|---|---|---|
| `npm ci` (root app) | 0 | 469 packages installed from lockfile |
| `npm run lint` (root app) | 1 | 370 problems: 309 errors, 61 warnings across 112 files |
| `npm run build` (root app) | 0 | Build succeeded; warning: chunk >500 kB (`index-BIJY3yxt.js` 513.18 kB / 151.87 kB gzip) |
| `npm ci` (Next.js app) | 0 | 448 packages installed |
| `npm run lint` (Next.js app) | 1 | `next lint` is invalid in Next.js 16 — script needs replacing |
| `npm run build` (Next.js app, no env) | 1 | Fails collecting page data: `supabaseUrl is required` |
| `npm run build` (Next.js app, placeholder Supabase env) | 0 | 37 static pages generated; env values were placeholders, not real credentials |
| `npm ci` (legacy Vite app) | 0 | 810 packages installed |
| `npm run build` (legacy Vite app) | 2 | TypeScript syntax errors in `src/components/PropertyGallery.tsx` lines 272-274 |

Root-app baseline lint dominant rules (unscoped `eslint .`, before source import): `no-explicit-any` (171), `no-unused-vars` (94), `react-refresh/only-export-components` (38), `react-hooks/rules-of-hooks` (28), `react-hooks/exhaustive-deps` (23). This was later found to include the sub-app trees; see the scoped figures in the CI section. Full logs: `/tmp/restnest-lint.log`, `/tmp/restnest-build.log`, `/tmp/next-lint.log`, `/tmp/next-build.log`, `/tmp/react-build.log`.

## Post-baseline repairs (2026-11-28, source HEAD `8755f5f`)

Local reference commit `d309765` in `/root/restnest-app` (`main` ahead of `origin/main` by 1). The private source repository is reference-only: it is not a commit target. All deliverable commits are made to `Rest-nest/restnest-main`.

| Change | File | Verification |
|---|---|---|
| Replaced removed `next lint` command with working ESLint invocation | `restnest-nextjs/package.json` | `CI=1 npm run lint` now executes ESLint and reports 29 errors / 4 warnings instead of an invalid-command exit |
| Repaired broken JSX in the legacy gallery (removed stray `SwiperSlide`/`Swiper` close tags, restored missing `div` wrappers, replaced undefined `openImageView` and `getCardImageUrl` helpers) | `restnest-react/src/components/PropertyGallery.tsx` | `npm run build` exit `0` (`tsc -b && vite build` + postbuild) |
| Gated IndexNow pings behind `RESTNEST_INDEXNOW === 'true'` so builds no longer notify production search engines | `restnest-react/scripts/ping-search-engines.mjs` | `node --check` passes; running the script without the flag prints a skip message |

Logs: `/tmp/react-build-final.log`, `/tmp/next-lint-final.log`. Note: the Next.js lint command now runs but still reports pre-existing errors; they are not suppressed or claimed fixed.

## Canonical source import and CI (Phase 2, commit `f98d651` + `b0add50`)

- [x] All 560 tracked source files imported into `Rest-nest/restnest-main` from source commit `d309765`, including the three repairs. Canonical `README.md` preserved; source README saved as `README.source.md`. No `.env` files or secrets included.
- [x] Verified the imported tree in its canonical location:

| Command | Exit | Result |
|---|---|---|
| `npm ci` (root admin app) | 0 | Dependencies installed from canonical lockfile |
| `npm run build` (root admin app) | 0 | Build passes; 513 kB chunk warning remains |
| `npm ci` (legacy Vite app) | 0 | Dependencies installed |
| `npm run build` (legacy Vite app) | 0 | Build passes; IndexNow notification skipped by default |
| `npm ci` (Next.js app) | 0 | Dependencies installed |
| `npm test` (Next.js app) | 0 | 22 tests, 22 pass, 0 fail |
| `npm run build` (Next.js app, placeholder env) | 0 | Build passes; placeholders are not runtime credentials |

- [x] Added `.github/workflows/ci.yml`: blocking install/build for all three apps, blocking Next.js tests, advisory lint while debt is triaged, and secret hygiene checks (reject tracked `.env`, scan common secret patterns). CI never pings search engines.
- [x] Added `"test": "node --test src/lib/guest-portal/*.test.mjs"` to the Next.js package.
- [x] Granted `workflow` scope and published CI: GitHub reports the workflow as **active** at `.github/workflows/ci.yml`. Post-fix run `46171646831` completed **success** with all four jobs green; a later docs-only commit also stayed green (`46172049917`). Token scopes now `gist`, `read:org`, `repo`, `workflow`.
- [x] Scoped the admin lint script to `eslint src --ext .ts,.tsx` (commit `220f004`). Before the source import, root `eslint .` reported 370 problems because it covered all three app trees; the admin-only figure is **211 problems (193 errors, 18 warnings) across 53 files**. Dominant rules: `no-explicit-any` 113, `no-unused-vars` 72, `exhaustive-deps` 13, `react-refresh` 5. Next.js lint is **33 problems (29 errors, 4 warnings)** across 4 files.
- [x] First CI run `46171349028` completed: admin, Next.js and secret-hygiene jobs passed; the legacy job failed with `TS2307: Cannot find module 'lucide-react'` in `src/components/PropertyCard.tsx`. The import was undeclared in `restnest-react/package.json` and had resolved locally from the root admin `node_modules`. Fixed in commit `2b8b23e` by declaring `lucide-react@^0.446.0` and updating the lockfile. Second run `46171646831` completed **success** with all four jobs green (admin, legacy, Next.js, secret hygiene).

## Analytics and blog automation implementation (2026-11-28, code verified locally)

- [x] Added `supabase/migrations/20261128000001_first_party_analytics.sql` and `20261128000002_content_automation.sql`: event store, aggregates, integrations, sync jobs, attribution, consent, topics, jobs, articles, revisions, research sources, links, reviews, publication jobs, media and settings, with RLS/admin policies.
- [x] Added a validated first-party event endpoint with PII stripping, explicit consent requirement, origin allow-list, per-visitor rate limiting and retry deduplication; no third-party dependency.
- [x] Added a consent banner and consent API. GA4 and Meta scripts load only after explicit consent; the hardcoded Meta Pixel ID was removed from both public sites (env-driven in Next.js, disabled in the legacy app pending consolidation).
- [x] Added `20261128000003_analytics_consent_retention.sql` with a deduplication key and operator-callable purge functions for raw events and consent records.
- [x] Added GA4, GSC and Meta adapters that report `skipped/not_configured` with no credentials; provider-labelled aggregates are never merged into first-party totals.
- [x] Added a content provider abstraction with a labelled deterministic mock fallback, approved-source filtering and opt-in OpenAI-compatible provider.
- [x] Added a tested state machine: automation cannot approve a draft or publish without human approval; approval cannot be disabled in settings.
- [x] Added admin APIs (topics, generate, weekly generate, articles, article detail, transitions, settings, analytics overview/refresh/sync) with Bearer-token admin authorization and explicit-origin CORS.
- [x] Added admin UI: Analytics → First-party tab and a Content Studio section with review queue, editor, topics and settings. `VITE_AUTOMATION_API_ORIGIN` must be set explicitly so staging never targets production by accident.
- [x] Verification: `npm test` 45/45 pass; admin build exit 0; Next.js build exit 0 with placeholder Supabase env (15 API routes compiled).
- [x] Hardened sitemap generation: published properties, experiences and blog posts use safe slug/date handling and deduplication; `NEXT_PUBLIC_SITE_URL` drives sitemap, robots and metadata with a production fallback.
- [x] CI run `46175631562` for commit `4edb9a7` completed **success** with all four jobs green (admin, legacy, Next.js, secret hygiene).
- [x] CI run `46177469466` for commit `42f9512` completed **success** with all four jobs green (consent hardening).
- [x] CI run `46177800706` for commit `40a0924` completed **success** with all four jobs green (legacy pixel removal).
- [x] CI run `46178916417` for commit `90af816` completed **success** with all four jobs green (lint fixes).
- [x] CI run `46183001840` for commit `955bf6c` completed **success** with all four jobs green (gallery lint cleanup).
- [x] CI run `46189079653` for commit `e3cdb11` completed **success** with all four jobs green (sitemap hardening).
- [ ] No Supabase migration has been applied to a live database; Supabase runtime credentials remain unavailable; editorial inputs are placeholders; legal consent requirements and retention schedule are unconfirmed.

## D1 staging implementation (2026-12-01, approved phase)

- [x] Cloudflare account and permissions verified read-only with Wrangler; before this phase, 22 D1 databases existed and none were RestNest databases.
- [x] Staging-only D1 database `restnest-staging` created in region `ENAM`. No production database or DNS record was changed.
- [x] Production Supabase export completed read-only through the configured MCP endpoint: 10 schemas, 37 public tables, 17,628 public rows, 5 auth users (safe columns only), 2 storage buckets (metadata only), 9 extensions, 19 functions, 14 triggers, 71 RLS policies and 44 public foreign keys. Password hashes, tokens and storage file bytes were excluded.
- [x] Added `worker/` scaffold: env-driven D1 adapter, bounded read API, public table allow-list, SQLite DDL generator, unit tests, staging Wrangler config and CI job.
- [x] Generated `worker/migrations/0001_initial.sql` from the export: schema only, 38 tables including the first-party `users` table; 0 `INSERT` statements committed.
- [x] Row-data seed SQL was generated only in a local `700`/`600` temporary export directory; it is not in source control.
- [x] Generator unit tests: 5/5 pass. Worker typecheck passed. `wrangler deploy --dry-run` succeeded; no Worker was deployed.
- [x] Commit `58c81db` pushed to canonical `main`; CI run `46608585535` completed **success** with 5/5 jobs, including the new D1 Worker job.
- [x] Dry run: local D1 schema load executed 156 commands; local seed load executed 17,633 inserts.
- [x] Remote staging load: schema executed 156 queries; seed executed 17,633 queries.
- [x] Parity: 38/38 table row counts matched the export; total 17,633 rows loaded.
- [x] Remote `PRAGMA foreign_key_check` returned no violations. Remote `PRAGMA integrity_check` was rejected by the D1 API, so a read-only staging export was checked locally with SQLite and returned `ok`.
- [x] Documented the decision in `docs/adr/ADR-007.md` and the procedure/evidence in `docs/database/D1_STAGING.md`. ADR-001 is retained as the superseded evaluation record.
- [x] ADR-008 accepted for staging implementation. Phase 1 started: Worker auth, sessions, roles and read APIs implemented; migration `0002_auth_and_sessions.sql` applied locally and to staging D1.
- [x] Phase 2 started: admin authorization, property create/update, property-password management, property-access verification, media upload/list and migration `0003_media_objects.sql` implemented. R2 bucket `restnest-staging-media` created.
- [x] Phase 3 started: guest OTP request/verify backend, Hostaway lookup, email delivery gating, migration `0004_guest_portal_auth.sql`, and property-access validation implemented.
- [x] Phase 4 started: remaining admin write APIs for experiences, blog posts, amenities and tenant content implemented and verified locally.
- [x] Worker deployed to staging: `https://restnest-staging-api.hudsonargollo2.workers.dev`, current version `7992989d-231f-4252-8c5e-d004dd99d02e`. Live health, property reads, admin reads/writes, changes and CORS preflight verified.
- [x] Parity verification recorded in `docs/database/D1_PARITY_VERIFICATION.md`: counts, foreign keys, integrity, critical null checks and owner-invoice/expense reconciliation passed.
- [x] Functional parity evidence recorded in `docs/database/D1_FUNCTIONAL_PARITY.md`: Next.js build with `RESTNEST_API_ORIGIN` set to the staging Worker succeeded; 36/36 Next.js tests, 17/17 Worker tests and 2/2 admin helper tests passed.
- [x] Booking and accounting reconciliation recorded in `docs/database/D1_RECONCILIATION.md`: owner invoices 8,912.35 = ledger expenses 8,912.35, 0 ledger drift, 0 referential violations.
- [x] Owner-ledger sync (PostgreSQL trigger replacement) implemented and verified live on staging for create, update, type switch and delete.
- [x] Admin bookings, invoice list/create/update/delete and expanded reconciliation endpoints added to the staging Worker.
- [x] Storage migration endpoint and reconciliation endpoint added to the staging Worker; Supabase credentials are still required to run migration.
- [x] Rollback drill recorded in `docs/database/D1_ROLLBACK_TEST.md`: export, mutate and restore succeeded; integrity `ok`; 0 foreign-key violations.
- [x] Production cutover plan drafted in `docs/database/D1_PRODUCTION_CUTOVER_PLAN.md` (plan only; approval-gated).
- [x] Worker tests expanded to 17 (schema generator 5, auth 3, changes 5, ledger 4); admin helper tests 2; typecheck and dry-run pass.
- [x] Admin hooks migrated to Worker endpoints with a dual-mode auth adapter: properties, bookings, guests, owners, amenities, experiences, blog posts, inquiries, guest interests, activities, SEO settings, counts, dashboard stats, property ordering and the accounting store.
- [x] Realtime replacement implemented as cursor polling (`GET /admin/changes` + `startAdminPolling`) with visibility skipping and exponential backoff. Admin components still calling Supabase directly are listed in `docs/database/D1_ADMIN_API.md`.
- [x] CORS allowlist and cross-origin session cookie (`SameSite=None; Secure`) verified on staging; preflight returns `204` for allowed origins only.
- [ ] Application integration is not complete: photo managers, users/RPC, guest-portal settings and analytics still call Supabase directly.
- [ ] No browser E2E journeys, Hostaway/booking reconciliation, realtime latency measurement, DNS change or production deployment have been performed.

## Not yet verified

- [x] Live database provider, schema, object inventory and production row counts verified read-only through the Supabase MCP export.
- [ ] Backup/PITR settings and connection limits for Supabase remain unconfirmed.
- [ ] Hostaway integration behavior and credentials.
- [ ] Guest OTP implementation details, expiry, session rules and rate limits.
- [ ] Existing admin roles and permission model.
- [x] Cloudflare account identity and D1 resources verified read-only; staging D1 created and loaded.
- [ ] Current production hosting and DNS configuration.
- [ ] Existing GA4, GSC and Meta account configuration (adapters are coded but untested against live accounts).
- [ ] Analytics and content migrations against a real Supabase database.
- [ ] Legal retention window and consent policy; purge functions are not scheduled and no Supabase migration has been applied.
- [ ] Current email/SMS provider configuration.
- [ ] Storage object bytes (bucket metadata exported only; objects not enumerated or migrated).
- [ ] Real environment configuration; Next.js build was verified only with placeholder values.
- [ ] ADR-002 client approval before public-site consolidation. ADR-001 was superseded by ADR-007, which is accepted for staging only.
- [ ] Configure staging deployment to `restnestnew.clubemkt.digital` (Cloudflare access required).
- [ ] D1 auth, storage, realtime, authorization and function/trigger replacements.

## Implementation tracking

| Workstream | Status | Evidence / link | Blockers |
|---|---|---|---|
| Repository audit | Done (static) | Both repos cloned; source HEAD `8755f5f`; baseline + Phase 1 inventory above | Live/runtime verification |
| Specification package | Done (placement) | PRD-DOCS copied to repo root; three missing draft specs added | None |
| Architecture ADR | ADR-007 accepted for staging | `docs/adr/ADR-001..007.md`, linked from `DECISIONS.md` | ADR-002 approval; separate production cutover approval |
| Database evaluation | Live inventory done | Read-only Supabase export: 37 public tables, 17,628 rows, 71 policies, 19 functions, 14 triggers; ADR-001/ADR-007 | Backup/PITR verification; storage bytes |
| D1 staging migration | Data-level parity verified | `worker/`, `docs/database/D1_STAGING.md`; 38/38 counts, 17,633 rows, FK check clean | Auth, storage, realtime, RLS replacement; functional parity |
| D1 application rewrite | Phase 4 in progress | Admin auth adapter, generic row API, counts, bookings/accounting, cursor polling, accounting store migration and 17 Worker tests; core admin hooks migrated | Remaining admin components (photo/users/analytics), browser E2E, cutover |
| D1 cutover readiness | Plan, rollback drill, parity and reconciliation evidence | `docs/database/D1_PARITY_VERIFICATION.md`, `D1_ROLLBACK_TEST.md`, `D1_RECONCILIATION.md`, `D1_ADMIN_API.md`, `D1_PRODUCTION_CUTOVER_PLAN.md` | Browser E2E, remaining client migration, explicit production approval |
| CI and staging | CI green, staging pending | `.github/workflows/ci.yml` active; run `46171646831` success (4/4 jobs); first run caught and fixed undeclared dependency | Cloudflare access, real secrets |
| Public website | Ready for parity audit | Next.js 16 and legacy Vite apps imported into canonical; builds verified | Feature-parity matrix; pre-existing lint errors |
| Source tooling repairs | Imported | Canonical commit `f98d651` contains all three repairs | None |
| Admin application | Builds; automation UI added | Vite React admin with First-party tab and Content Studio; build exit 0 | 182 admin lint errors (scoped) |
| Core integrations | Not started | Hostaway/Twilio/Mailgun/Resend references found | Credentials and runtime verification |
| Analytics | Code complete, staging pending | Consent-gated collector, migrations, adapters and admin panel; 45/45 tests pass | No live DB or provider credentials; retention policy unconfirmed |
| AI Content Engine | Code complete, staging pending | Content migrations, provider abstraction, approval state machine, admin review queue | Editorial inputs are placeholders; generation disabled |
| Testing and hardening | Partial | 37 Next.js node:test cases pass; builds pass | No E2E, authorization or accessibility review yet |
| Production readiness | Approval-gated | Production must remain untouched | Explicit user approval |

## Reporting rule

Never convert "not verified" into "complete" without direct evidence. Record commands, test results, deployment IDs, migration validation and relevant commits.
