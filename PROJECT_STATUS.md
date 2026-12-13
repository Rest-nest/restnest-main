# RestNest Project Status

**Last updated:** 2026-12-12  
**Status:** D1 target accepted for staging; staging D1 created, data-level parity verified and the staging Worker live on `staging.restnest.ca`; production untouched. See "Migration, security and the content queue, 2026-12-02 → 2026-12-12" below for what happened after the 12-01 snapshot.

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

- [x] `Rest-nest/restnest-main` is publicly readable; `HEAD` = `ce11d1a455032bd66a16ce219277753387e52dea`. Cloned to `/root/restnest-main`; initial tree was clean with only a one-line README.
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

**Annotation, 2026-12-11: rows 2 and 3 of the table above were true on 2026-11-28 and false from 2026-12-02.** The merges `d2812ae` and `ea4d9a0` resolved both files back to the pre-repair handover snapshot `9918387`, and simplified history hides it — `git log -- <path>` shows a single commit and `git log -S` finds nothing, so the repairs looked like they had never been made. A third repair made *after* the import — `bdb010f`'s `lucide-react@^0.446.0` declaration, added because the first CI run caught `TS2307` — was reverted by the same merges, which is why the legacy job has been red since. All three are restored verbatim from their verified commits (`dccf9c5`, `389dec7`, `eb1002f`); row 1 survived. The verification column is also weaker than it reads: `npm run build` inside `restnest-react/` on the VPS exits 0 even with the dependency undeclared, because the root admin app's `node_modules` satisfies the import by upward resolution. The honest verification is an isolated copy — `git archive` into a clean directory, built in a `node:22` container — which is what reproduced CI's single `TS2307` and what proves the fix. Details in `CHANGELOG.md` for 2026-12-11 and `KNOWN_ISSUES.md` under "Build and tooling".

## Canonical source import and CI (Phase 2, commit `4d41e47` + `accda39`)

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
- [x] Scoped the admin lint script to `eslint src --ext .ts,.tsx` (commit `154d495`). Before the source import, root `eslint .` reported 370 problems because it covered all three app trees; the admin-only figure is **211 problems (193 errors, 18 warnings) across 53 files**. Dominant rules: `no-explicit-any` 113, `no-unused-vars` 72, `exhaustive-deps` 13, `react-refresh` 5. Next.js lint is **33 problems (29 errors, 4 warnings)** across 4 files.
- [x] First CI run `46171349028` completed: admin, Next.js and secret-hygiene jobs passed; the legacy job failed with `TS2307: Cannot find module 'lucide-react'` in `src/components/PropertyCard.tsx`. The import was undeclared in `restnest-react/package.json` and had resolved locally from the root admin `node_modules`. Fixed in commit `bdb010f` by declaring `lucide-react@^0.446.0` and updating the lockfile. Second run `46171646831` completed **success** with all four jobs green (admin, legacy, Next.js, secret hygiene).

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
- [x] CI run `46175631562` for commit `d25a08e` completed **success** with all four jobs green (admin, legacy, Next.js, secret hygiene).
- [x] CI run `46177469466` for commit `1c53969` completed **success** with all four jobs green (consent hardening).
- [x] CI run `46177800706` for commit `dfbd2c5` completed **success** with all four jobs green (legacy pixel removal).
- [x] CI run `46178916417` for commit `1301dd9` completed **success** with all four jobs green (lint fixes).
- [x] CI run `46183001840` for commit `49c5ed5` completed **success** with all four jobs green (gallery lint cleanup).
- [x] CI run `46189079653` for commit `eac479b` completed **success** with all four jobs green (sitemap hardening).
- [ ] No Supabase migration has been applied to a live database; Supabase runtime credentials remain unavailable; editorial inputs are placeholders; legal consent requirements and retention schedule are unconfirmed.

## D1 staging implementation (2026-12-01, approved phase)

- [x] Cloudflare account and permissions verified read-only with Wrangler; before this phase, 22 D1 databases existed and none were RestNest databases.
- [x] Staging-only D1 database `restnest-staging` created in region `ENAM`. No production database or DNS record was changed.
- [x] Production Supabase export completed read-only through the configured MCP endpoint: 10 schemas, 37 public tables, 17,628 public rows, 5 auth users (safe columns only), 2 storage buckets (metadata only), 9 extensions, 19 functions, 14 triggers, 71 RLS policies and 44 public foreign keys. Password hashes, tokens and storage file bytes were excluded.
- [x] Added `worker/` scaffold: env-driven D1 adapter, bounded read API, public table allow-list, SQLite DDL generator, unit tests, staging Wrangler config and CI job.
- [x] Generated `worker/migrations/0001_initial.sql` from the export: schema only, 38 tables including the first-party `users` table; 0 `INSERT` statements committed.
- [x] Row-data seed SQL was generated only in a local `700`/`600` temporary export directory; it is not in source control.
- [x] Generator unit tests: 5/5 pass. Worker typecheck passed. `wrangler deploy --dry-run` succeeded; no Worker was deployed.
- [x] Commit `9ad74ef` pushed to canonical `main`; CI run `46608585535` completed **success** with 5/5 jobs, including the new D1 Worker job.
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

## Migration, security and the content queue, 2026-12-02 → 2026-12-12

Back-filled on 2026-12-11 from the repository's own records (`CHANGELOG.md`, `KNOWN_ISSUES.md`, `docs/security/`, `docs/database/`) and from the staging Worker's published versions; extended on 2026-12-12 with the staging nginx work of the last two days. This summarises what those records say; it is not a fresh re-verification of eleven days of work. Commits and Worker versions are quoted as recorded, and **every SHA recorded before 2026-12-05 is stale** because history was rewritten that day.

**Staging is live.** The public site and the admin panel are served from the D1/Worker/R2 stack on the VPS at `staging.restnest.ca` (preview on `:8443`), media from the R2-backed `media-staging.restnest.ca`, and the content runner is a systemd unit polling the Worker's queue. Re-checked on 2026-12-11: the Worker's own origin `restnest-staging-api.restnest.workers.dev/health` → 200 `{"ok":true,"service":"restnest-staging-api","environment":"staging"}`, `restnest-content-runner.service` → `active`, one `tick_failed` in the preceding three hours. **An earlier note in this file recorded that check as `GET /health` → 200 on `staging.restnest.ca`, which was wrong in a way worth keeping visible:** that path was answered by nginx's SPA fallback (`index.html`, 200, `text/html`) because the staging blocks proxy `/auth/`, `/admin/` and `/api/` only, so the 200 proved nginx was serving files and nothing about the Worker. It is fixed as of 2026-12-11 — see the "Staging host config" row below and `scripts/add-health-location.sh`.

**Production `restnest.ca` DNS, data and mail were not modified.** Two production-mail defects were found and deliberately left for an owner decision: two apex SPF rows (SPF `permerror` per RFC 7208 §4.1, which makes the record inert) and three `_dmarc` policies, with a third mail path (`send`/`rsend` → `*.forge.rmta.net`) able to forge the domain.

**The `*.restnest.ca` wildcard pointing at `65.108.145.78` was deleted on 2026-12-08.** It was one record, not four: `api`, `media` and `cdn` had never been rows, the wildcard simply counted three times. The zone went 37 → 36 records and the phantom names now return NXDOMAIN. Evidence in `docs/security/MEDIA_COOKIELESS_ORIGIN_PLAN.md` §14.

**Security review RN-S1…RN-S33 ran across the week.** The changes that moved live staging behaviour, with the Worker versions recorded for them: media content-type allowlisting on write and read (`c84e79c8`); the `/media` CORS narrowing from wildcard to allowlist echo (`e83122d9`), with a census of 1,649/1,649 objects refusing a foreign origin; the tightened `ALLOWED_ORIGINS` allowlist (`615d284`/`0e79519`, live as `8480ac74`), where `.dev.vars` replaced `[vars]` and an `ALLOWED_ORIGIN` alias had been a live grant path; and the cookieless media origin (`ee08f59` + `36b3f9a`, deployed as `8480ac74-fec2-4356-9c21-83c5b3d3168b`, then `92dd4742` once `MEDIA_HOST` was set and the gate re-measured live on 2026-12-09). A leaked 12 MB D1 state directory was purged from git history, the two VPS backups holding it were deleted, and the exposed staging sessions were invalidated with a password reset. GitHub still holds unreachable objects (#54).

**The content queue wedged and was fixed.** Three lost claims wedged the head of an unfiltered `ORDER BY created_at ASC LIMIT 1` queue forever and starved every healthy job behind it silently. An attempt is now counted when a result is *reported* rather than when a job is *claimed*, and the claim handler retires a `queued` row that can never be claimed inside a bounded `CONTENT_CLAIM_PICKS = 5` loop (`65ae5f8`, live 2026-12-11 as Worker `514a59cb-9423-4325-aefc-9212b4261451`). A separate 2026-12-07 freeze was the account-wide D1 write quota rather than application code: the stale-job reap was an unconditional UPDATE on a ~20 s poll (~4,100 writes/day) and is now gated by `hasStaleJobQuery`.

**The runner's poll stall has an address family.** Over 1,000 transport-log lines, all 20 stalls started on an IPv6 Cloudflare edge (11/248 = 4.4%, 9/241 = 3.7%) while 0 of 510 IPv4 attempts stalled and every IPv4 attempt answered 200. Keepalive is not the win it appeared to be: a successful connect costs p50 0.016 s against a healthy `request_time` p50 of 0.437 s. Three fixes are supported by the data. **One is in: `proxy_connect_timeout` went 5s → 2s on 2026-12-12**, applied through a rewritten `scripts/instrument-staging-transport.sh` that is now converge-capable (a second `REHEARSAL=1` diff is 0 hunks), together with the `access_log /var/log/nginx/access.log combined;` line that puts `/admin/` back into `access.log` — a location-level `access_log` *replaces* the inherited one, which had silently moved 2,395 requests/session out of that file at the 2026-12-11 reload. Pre-change baseline recorded so the effect stays a measurement: **34 client `499`s in 4,457 polls = 0.76%, 1.30/hour**; 29 lines at 2 s prove nothing about that rate and no improvement is claimed. What they do show is the mechanism firing: a 15:51:09 claim logged `response_time=2.002, 2.002, 0.419 upstream_status=504, 504, 200` across two IPv6 edges then IPv4, finishing `status=200` in 4.423 s where the same fault at 5 s cost ~10.4 s and became an abort. Raising `RUNNER_CLAIM_TIMEOUT_MS` was decided against (four attempts now fit inside 10 s, and it lives only in the 0600 `EnvironmentFile`); forcing IPv4 for the upstream is the root fix and is still open, needing its own rehearsal. `content-engine:dev` remains missing from `package.json` and deliberately not guessed at.

**CI was red for a week and is now five of five green** — run `48851763814` at `eb1002f`, `completed` / `success`, every job green and no step `skipped`. Two independent causes. The admin job ran `npm test`, `npm run content-engine:typecheck` and `npm run content-engine:test` while the root `package.json` defined none of them, so the step died on `Missing script: "test"` and the engine steps were `skipped` behind it; all three are restored and verified against the tree (29 helper tests, engine typecheck rc 0, 9 engine tests). The legacy job was red on `PropertyGallery.tsx` JSX syntax errors and on an undeclared `lucide-react`; both were lost in the 2026-12-02 merges `d2812ae`/`ea4d9a0` and restored verbatim at `389dec7` and `eb1002f`. **The trap that cost the week: building a sub-app inside the monorepo working tree is not a faithful CI proxy** — the root admin app's `node_modules` satisfies an undeclared import by upward resolution, so `npm run build` in `restnest-react/` exited 0 while CI exited 2. Sub-app builds are now verified from an isolated `git archive` in a `node:22` container.

**Three build-time side effects were found in the legacy app; one is fixed, two are recorded.** `postbuild` runs `scripts/ping-search-engines.mjs`, which POSTs eight production `restnest.ca` URLs to Bing, Yandex and IndexNow.org unless `RESTNEST_INDEXNOW=true` — the gate was lost in the same merges and restored at `dccf9c5`, and CI was protected only by `tsc -b` failing, since npm runs `postbuild` solely when `build` succeeds. `vite.config.ts` and `scripts/generate-sitemap-routes.mjs` embed a Supabase anon JWT and default to `https://supabase.restnest.ca`, and `getDynamicRoutes()` runs at config-load time on every build, so each build contacts production Supabase; a local build returned 35 properties / 75 experiences / 37 blog posts (160 routes), while CI's own response needs log access to confirm. It is read-only and its failure is swallowed by a `try`/`catch` that only logs, so an unreachable project shrinks the sitemap silently. Both are owner decisions, not fixes made here.

**The public `/management` page was rebuilt on the client's owner-review prototype (2026-12-12, landed as `34c7a6a`, CI `49004429003` green, live on the `:8443` staging preview; production not deployed).** `restnest-nextjs/src/app/management/ManagementPageClient.tsx` (+1082/−451) now follows the prototype's structure — split hero, property-types section, three service pillars, three *sample* owner artefacts (booking calendar, owner statement with trust ledger, care report), a four-step process list, an owner FAQ, and a dark lead section whose four-panel form captures a real lead through `POST /api/inquiries` (subject `property-management`) with the optional questionnaire as a linked second row. It is styled with the site's existing tokens only: no new CSS variable, no Tailwind config change. Two deliberate departures from the prototype, and one finding: no revenue figure is shown anywhere the client has not supplied one, the sample artefacts keep their "Sample" labels and illustrative-figures disclaimer; and **the served `<title>`/description still come from the D1 `seo_settings` row for `/management`, not from `page.tsx`**, so the code fallback is inert except for `og_image_url`, which is empty and therefore now points at a file that does not exist on the apex host yet. Verified on a loopback `next start` over an SSH tunnel with headless Chrome at 1440/1024/768/390/320 — lint, `tsc --noEmit` and `npm run build` all rc=0, 0 horizontal overflow, 0 broken images, 0 console errors, the whole panel flow walked with `fetch` stubbed so no staging rows were written. `./scripts/deploy-preview.sh` exited 0 and `https://staging.restnest.ca:8443/management` now serves the new page (200, 100,046 bytes, both new webp assets `200 image/webp` at source size). See the 2026-12-12 `/management` entry in `CHANGELOG.md`.

**#100, the D1 `seo_settings` row for `/management`, is written and verified on staging (2026-12-12 20:52:01Z; script `0d65bc0` + `7738207` + `50f7b47`, CI `49010799267` / `49011064452` / `49011331886` / `49025538494` green).** `scripts/update-management-seo.sh` (new, 248 lines) reads the row, dumps it to `/root/backups/management-seo-before-<stamp>.json`, refuses unless exactly one row matches `page_path='/management'`, emits an UPDATE and its inverse from the row as read, compares the eight content fields it wrote after applying (`updated_at` is printed, not asserted), and polls the preview for the new `<title>` for up to 3 minutes (60 s page ISR + 60 s SEO fetch). The operator ran it with a typed token: one row matched out of the table's 47 (`9e6f6991-d759-409b-b398-dc368f283047`), 8 `[ok  ]` / 0 `[FAIL]`, served `<title>` correct on probe 2, and the rollback file on disk is a full nine-column inverse down to `og_image_url = NULL` and the original `+00:00` timestamp. Read back independently through the public Worker API, loopback `:3001`, and `https://staging.restnest.ca:8443/management` from another machine (200, 99,912 bytes) — title, description, keywords, `og:title`, `og:description`, `robots: index, follow`, and `og:image` `https://restnest.ca/restnest-pool-twilight.webp`, which still 404s on the apex until #101. The live row corrected three inferences from the old `<head>`: `og_image_url` was NULL, `canonical_url` was already `https://restnest.ca/management` (so the UPDATE correctly left it alone), and `updated_at` carries `+00:00` — the last of which `50f7b47` fixes for future runs, so the stored `updated_at` lacks its offset until the script is re-run once. A correction also came out of building it: the Worker exposes no public SEO write route, but `seo_settings` is in `ADMIN_TABLES`, so the admin SPA's SEO panel can edit this row through `PATCH /admin/rows/seo_settings/<id>`. Production was not written and did not change: at 20:59:45Z `restnest.ca/management` still served the old title from a build-time prerender (`x-nextjs-cache: HIT`, `s-maxage=31536000`), and which store that deployment builds against is still unrecorded here — see the 2026-12-12 `#100` entry in `CHANGELOG.md`.

**A staging error sweep was run end to end (2026-12-12) and the answer is mostly not ours: 790 of 950 4xx/5xx rows are scanner traffic.** `scripts/staging-error-inventory.sh` is new and read-only — seven sections over `access.log`, the transport log, `error.log`, both service journals, and live asset probes, with the noise/candidate call made in one tagged pass so the two lists cannot disagree. Of the ~160 rows that are this application's, one defect explains most of them: **nginx reaches its own Worker over IPv6, and that path intermittently black-holes** — today's `error.log` splits 85 IPv6 / 22 IPv4 upstream references across 95 connect timeouts, 6 SSL timeouts, 5 premature closes and 1 "no live upstreams", and the transport log's 44 stalled lines are 37 IPv6 against 4 IPv4 with 39 of them on `POST /admin/content/jobs/claim`. `scripts/force-ipv4-worker-upstream.sh` fixes it (`resolver … ipv6=off` plus the upstream name in a variable) and is **dry-run by default**: the rehearsal rewrote 5+5 `proxy_pass` lines, passed `nginx -t`, and restored without reloading, with the live files verified unchanged afterwards. The operator approved it and `APPLY=1` ran at 23:43:55 +01:00 (rc=0, backup `/root/backups/ipv4-upstream-20261212T224353Z`): **0 IPv6 upstreams across the post-reload transport window, 0 new `error.log` lines, and the query string, SNI and all three `/health` listeners verified from `nginx -T` rather than the file.** Measured the same night, though, the stall has two legs and only one is nginx's: of 111 runner slow/abort events, **55 were nginx waiting on the Worker, 32 were nginx answering fast while the runner still waited, and 24 never produced a claim line at all** — so 56 of 111 sat in front of the box — and 35 of 49 aborts finished a brand-new request in under 1.5 s at the moment the in-flight one hit its 10 s ceiling, which points at a pooled socket rather than a path. The open test is a ≥24 h sample against **1.0/hour** (the IPv4-only share before the change), not against the old 1.30/hour. Three fixes did land on staging in this pass: the public site's `/favicon.ico` and `/apple-touch-icon.png` (both were 404, and `layout.tsx` declared an SVG as the apple-touch-icon), the six-day-stale admin bundle (0 `supabase.restnest.ca` strings now), and a real `favicon.ico` for the admin origin (it was answering the implicit request with the SPA shell at `200 text/html`). Two corrections worth carrying: the first icon pair was generated from `favicon.svg`, served `200 image/png`, and was **visually blank** because that SVG paints through `fill="url(#pattern0)"` — only reading the image back catches it; and the runner's `transport="… via=…"` field is a DNS answer list (`runner-core.mjs:463` ← `run-drafts.mjs:126-127`), not the address it attempted, so it cannot be used to blame the runner's egress family. **A defect for staging came out of the verification that followed (first seen 2026-12-13 00:11 CET): every public D1 read on the Worker answered `500 {"error":"query_failed"}` for at least 2 h 14 m, then recovered with nothing done.** The scope was `properties` (any `limit`, any `include`, and even a nonexistent slug, which must reach the 404 before any relation query), `experiences`, `blog-posts`, `locations`, `amenities`, `seo-settings` — while the same request direct to `…workers.dev` gave the identical 500 from two colos, `/health` stayed `ok:true`, the runner's `jobs/claim` kept answering 200, and `/api/tenant-content/home` still returned `200 {"rows":[]}` (that route has no `try`, so its 200 proves `env.DB` is bound and answering). The last 200 for `/api/properties` is 23:46:00, the first 500 00:11:08, the last 500 00:21:34 and the next request — 02:36:10 — is 200 with real rows, with no deploy, no config change and no D1 statement from this box in between, so it is a **self-clearing limit event rather than a transport fault or schema drift**, and nothing on the box could see it: `error.log` never moved, because nginx served every one of those 500s normally in 0.2–0.4 s, and Next kept serving cached HTML for `/properties` and `/management` so the pages looked alive. Production `restnest.ca` measured 200 / 186,883 B throughout and does not use this Worker. Open follow-ups, recorded not urgent: section **7b** of the inventory now reproduces the whole scope on both hosts in one run, the Worker should stop flattening a quota failure into the same `query_failed` body as a missing table (`adapter.ts:17` → `public-rows.mjs:124`, in-repo and sim-testable), and the account's D1 plan limits — the number that would have made this predictable — are recorded nowhere here. See the 2026-12-12 sweep entry and the 2026-12-13 entry in `CHANGELOG.md` and the new "Staging error surface" section in `KNOWN_ISSUES.md`.

## Not yet verified

- [x] Live database provider, schema, object inventory and production row counts verified read-only through the Supabase MCP export.
- [ ] Backup/PITR settings and connection limits for Supabase remain unconfirmed.
- [ ] Hostaway integration behavior and credentials.
- [ ] Guest OTP implementation details, expiry, session rules and rate limits.
- [ ] Existing admin roles and permission model.
- [x] Cloudflare account identity and D1 resources verified read-only; staging D1 created and loaded.
- [ ] Current production hosting and DNS configuration. #100 sharpened the part that matters: which API origin the production build reads at build time. `restnest.ca/management` serves a build-time prerender (`x-nextjs-cache: HIT`, `s-maxage=31536000`) and this repo's default `RESTNEST_API_ORIGIN` is the staging Worker, so until that is measured an SEO row edit on any store has no proven effect on production.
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
| CI and staging | CI 5/5 green; staging live | Run **`48988445171`** (`fb784f8`, the `/admin/` timeout + combined-log change) is `completed`/`success`: 5 jobs, 46 steps, every step `success` (`{'success': 46}`), nothing skipped — as are `48864012309` (`b7b14fa`, the `/media` location), `48858859798` (`b59ddd5`, the `/health` location) and `48853044635` (`2ae40ed`). Worker `/health` 200 `application/json` on `restnest-staging-api.restnest.workers.dev`, `/media/` byte-identical across three origins, and the runner `active` on 2026-12-11, re-checked 2026-12-12 | Sub-app builds must be verified from an isolated copy, never the monorepo tree. The anonymous GitHub API is rate-limited per IP: the first read of this run returned a 278-byte `API rate limit exceeded` body that parsed as `total_count: None`, which looks like "no runs" rather than "asked too much" — re-query before concluding anything about CI |
| Staging host config (nginx) | `location = /health` and `location ^~ /media/` added 2026-12-11; `location /admin/` proxy tuned and its `combined` log restored 2026-12-12 | `scripts/add-health-location.sh` and `scripts/add-media-location.sh` gave both blocks that serve the host (`:80` `default_server`, `:443` Origin CA) an exact `location = /health` and a prefix `location ^~ /media/`, both proxying the Worker. Each verified on three listeners — public `https`, origin `:443` and origin `:80`, the latter two pinned with `--resolve` because the zone 301s plain HTTP at the edge — plus negative controls. `/health` answers the Worker JSON and `/healthz`, `/health/x`, `/health/` are still the SPA. `/media` proved **md5 equality across the media host, the Worker origin and the browser host** for two real keys (a `.jpg` and a `.JPG`), and again from both origin listeners; a missing object answers the Worker's `404 not_found`; `/mediafoo` is still the SPA, so the prefix did not become `/media`. Backups `/root/nginx-backup-20261211202528/`, `/root/nginx-backup-20261211204625/` and `/root/nginx-backup-commentfix-20261211205349/`; live diffs **+16/-0** (health) and **+19/-0** (media) per file. On 2026-12-12 the same `location /admin/` had `proxy_connect_timeout` cut **5s → 2s** and an explicit `access_log /var/log/nginx/access.log combined;` added, because a location-level `access_log` *replaces* the inherited one and `/admin/` had left `access.log` entirely at the 2026-12-11 instrumentation (2,395 anchored requests before the reload, **0 after**); `scripts/instrument-staging-transport.sh` was rewritten to converge that block idempotently, a second `REHEARSAL=1` diff is **0 hunks**, `nginx -T` reads the 2s back as *loaded*, backups `/root/nginx-backup-20261212154717/` → `/root/nginx-backup-20261212154913/` (+2/-1, 3,956 → 4,011 B), and the cumulative figure against the pre-health backup is **+37/-1 (63 → 99 lines)** — the "+35" written here on 2026-12-11 was a `grep '^+[^+]'` that could not count added blank lines | Bare `/media` is now a 301 to `/media/` and then the Worker's 404, where it used to be the SPA shell at 200 — an improvement, and the same 301 nginx already gave `/admin`, `/api`, `/auth` and `/assets`. Media fetched through the admin host is **edge-cached by Cloudflare** (`cf-cache-status: HIT`) and a browser subrequest there carries the admin session cookie, which `handleMediaObject` ignores; the cookieless-media property therefore no longer holds for that path, though access control is unchanged. Rows still store absolute media URLs, so nothing routes this way today. The 2s timeout is live and its **mechanism** is observed — a 15:51:09 claim logged two dead IPv6 connects of `2.002` each then an IPv4 `200`, `status=200 request_time=4.423`, where the same fault at 5 s ran past the runner's 10 s ceiling — but it is **unproven as a rate**: the baseline (34 `499`s / 4,457 polls / 1.30 per hour) was recorded at the switch, the post-change window is 29 polls with 0 `499`s, and that needs days of sampling, not a ten-minute window |
| Public website | Ready for parity audit | Next.js 16 and legacy Vite apps imported into canonical; builds verified | Feature-parity matrix; pre-existing lint errors |
| Source tooling repairs | Three lost in merges, three restored | All three were at `4d41e47`; the 12-02 merges `d2812ae`/`ea4d9a0` reverted the IndexNow gate and the gallery fix and also removed `bdb010f`'s `lucide-react` declaration. Restored verbatim at `dccf9c5`, `389dec7`, `eb1002f`; the Next.js lint repair survived | The legacy tree's future is still an owner decision (RN-S15 / RN-S25 / RN-S33); the Supabase URL default in its build config is untouched |
| Admin application | Builds; automation UI added | Vite React admin with First-party tab and Content Studio; build exit 0 | 182 admin lint errors (scoped) |
| Core integrations | Not started | Hostaway/Twilio/Mailgun/Resend references found | Credentials and runtime verification |
| Analytics | Code complete, staging pending | Consent-gated collector, migrations, adapters and admin panel; 45/45 tests pass | No live DB or provider credentials; retention policy unconfirmed |
| AI Content Engine | Code complete, staging pending | Content migrations, provider abstraction, approval state machine, admin review queue | Editorial inputs are placeholders; generation disabled |
| Testing and hardening | Partial | 37 Next.js node:test cases pass; builds pass | No E2E, authorization or accessibility review yet |
| Production readiness | Approval-gated | Production must remain untouched | Explicit user approval |

## Reporting rule

Never convert "not verified" into "complete" without direct evidence. Record commands, test results, deployment IDs, migration validation and relevant commits.
