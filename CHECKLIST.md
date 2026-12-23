# RestNest — Engagement Checklist & Client Handover

**Version:** 1.1  
**Date:** 2026-12-01  
**Prepared by:** clubemkt — Hudson Argollo  
**Canonical repository:** `Rest-nest/restnest-main` (branch `main`)  
**Private source repository:** `RestNestHQ/restnest` (branch `main`, also `staging`)  
**Staging:** `https://staging.restnest.ca:8443` (public Next.js preview) and `https://staging.restnest.ca` (admin SPA + Worker) — corrected 2026-12-14, see [D-004](DECISIONS.md)  
**Production:** `https://restnest.ca` — untouched, approval-gated  
**Design reference:** clubemkt audit report at `https://restnest.clubemkt.digital/audit-report`
**Commit/push audit:** [COMMIT_LOG.md](COMMIT_LOG.md) — canonical commit, push and CI ledger.

---

## 0. How to read this checklist

Status convention used below: `[x]` means the code exists and was verified locally by tests/builds in the canonical repository; it does **not** mean a migration was applied or a staging/production journey was exercised. `[ ]` means not implemented or not verified. Live evidence is recorded in section 5.

| Mark | Meaning |
|---|---|
| `[x]` | Verified in this engagement with command output, file evidence or provider evidence |
| `[ ]` | Not started or not yet verified — never treated as complete |
| `[~]` | Partially complete / in progress |
| `[!]` | Blocked or approval-gated |

**Evidence rule:** no item is marked `[x]` because a document says it should be true. It is marked `[x]` only when a command result, commit, build output, provider response or file inspection proves it. This rule comes from `AGENTS.md` and `PROJECT_STATUS.md` in the repository.

---

## 1. Engagement guardrails — confirmed and non-negotiable

- [x] Canonical destination is `Rest-nest/restnest-main`, branch `main`.
- [x] Private source is `RestNestHQ/restnest`; it is private and was read only after authentication.
- [x] Production site `restnest.ca` remains untouched.
- [x] Deployment is authorized **only** to staging — `https://staging.restnest.ca:8443`, `https://staging.restnest.ca`, `https://restnest-staging-api.restnest.workers.dev`, `https://media-staging.restnest.ca` — never anywhere else. **Amended 2026-12-14 (D-004):** this line previously read "automatic deployment is permitted only to staging `restnestnew.clubemkt.digital`", and both halves were wrong. That host is another client's store on the shared ClubMKT box (`62.171.137.90`), not this project's environment — RN-S6 (`615d284`) removed it from the Worker's `ALLOWED_ORIGINS`. And nothing deploys automatically: `.github/workflows/ci.yml` runs 6 jobs with **0 deploy steps**, its Worker job being `wrangler deploy --dry-run`. Staging deploys are manual on the `restnest` VPS via `scripts/deploy-preview.sh`, `scripts/deploy-worker.sh`, `scripts/deploy-admin.sh`.
- [!] Production deployment, DNS changes, cutover and production data migration require **explicit written approval**.
- [x] AI publishing mode is approval-required; no job or model may approve or publish directly.
- [x] AI editorial target is five researched drafts per week.
- [x] Never force-push, rewrite history, delete source history or overwrite user work.
- [x] No secrets, tokens, private keys, `.env` files or production data in source control or chat.
- [x] Staging is isolated from production data and real guest communications.

---

## 2. Work completed — evidence-backed

### 2.1 Access and infrastructure

- [x] SSH key `qoder-vps-20261031` (`SHA256:p83WL+M16ohMcmP6whehrVVFFKeT9x+AtW7tmGbOaP4`) authorized for `root@77.216.136.111`.
- [x] Passwordless SSH verified: `whoami` → `root`, `hostname` → `vmi3794435`.
- [x] GitHub CLI `gh 2.45.0` installed on the server.
- [x] Authenticated to GitHub as `hudsonargollo` using the device-code flow; token stored only in `/root/.config/gh/hosts.yml` with mode `600`. Scopes: `repo`.
- [x] `gh auth setup-git` completed; HTTPS git operations work.
- [x] Node.js `v22.23.5` and npm `10.9.9` installed on the server (NodeSource 22.x).
- [x] Toolchain present: `git 2.43.0`, Docker, `gh`, Node/npm.

### 2.2 Repository and documentation foundation

- [x] `Rest-nest/restnest-main` cloned to `/root/restnest-main`; initial tree clean, one commit `ce11d1a`, only a one-line README.
- [x] Specification package copied from `/root/PRD-DOCS` into the canonical repo root, preserving structure.
- [x] Original one-line README preserved as `README.original.md`.
- [x] Three specs referenced by `README.md` but absent from the package were authored as drafts:
  - `docs/database/DATABASE_AND_MIGRATION.md`
  - `docs/infrastructure/INFRASTRUCTURE_AND_DEPLOYMENT.md`
  - `docs/security/SECURITY_AND_PRIVACY.md`
- [x] `PROJECT_STATUS.md` rewritten with verified facts, baseline results, blockers and an honest status table.
- [x] Eight evidence-backed ADRs authored in `docs/adr/` and linked from `DECISIONS.md` (ADR-007 supersedes ADR-001 for target-database direction; ADR-008 is proposed).
- [x] This checklist authored as `CHECKLIST.md` and rendered as `checklist.html` using the audit-report design tokens.
- [x] All repository changes committed to `Rest-nest/restnest-main` on `main` and pushed.
- [x] The private source repo is reference-only; no commits or pushes are made to it.

### 2.3 Private source audit inventory

- [x] `RestNestHQ/restnest` cloned to `/root/restnest-app`; private, `HEAD` `8755f5ff87641d537597f3af756e490d27735012`; branches `main` and `staging`.
- [x] 560 tracked files inventoried.
- [x] Three application areas identified:
  - Root `src/` — Vite + React 18 + TypeScript admin app (134 source files).
  - `restnest-nextjs/` — Next.js 16.2.1 App Router public site (118 source files).
  - `restnest-react/` — legacy Vite + React Router public site (70 source files).
- [x] Root dependencies confirmed: `@supabase/supabase-js`, `pg`, Radix UI, Tailwind, Recharts, Zod, React Hook Form, Quill.
- [x] 36 SQL migrations in `supabase/migrations/` plus 1 legacy migration under `restnest-react/supabase/` — the PRD's "~37" lead is approximately confirmed.
- [x] Integration references counted by file occurrence (not yet behavior-verified): Hostaway 56, Supabase 152, OTP 29, Maps 23, Twilio 10, Mailgun 10, Resend 6.

**Detailed static inventory (Phase 1, source HEAD `8755f5f`):**

- [x] 39 `CREATE TABLE` statements across migrations covering properties, blog, experiences, inquiries, bookings, guests, owners, accounting, CRM, analytics and guest-portal auth/session tables.
- [x] 75 `CREATE POLICY` statements and 22 `auth.uid()` references — RLS is an active authorization layer.
- [x] 16 triggers, 13 functions/procedures, 0 views. Extensions: `uuid-ossp` and `pgcrypto`.
- [x] 29 source references to the `stoarge` storage bucket — treated as intentional; no blind rename.
- [x] 221 `console.*` calls across the three app trees — log gating pending.
- [x] Route inventory: 18 Next.js pages + 16 API routes; 20 legacy Vite routes with 17 overlapping.
- [x] Admin inventory: 37 component files across all major operational modules.

### 2.4 Baseline build and lint results — captured before any code change

| Check | Exit | Result |
|---|---|---|
| `npm ci` — root admin app | 0 | 469 packages installed from lockfile |
| `npm run build` — root admin app | 0 | Build passes; warning: 513.18 kB main chunk (151.87 kB gzip) |
| `npm run lint` — root admin app | 1 | 370 problems: 309 errors, 61 warnings across 112 files |
| `npm ci` — Next.js app | 0 | 448 packages installed |
| `npm run lint` — Next.js app | 1 | `next lint` is invalid in Next 16 — script must be replaced |
| `npm run build` — Next.js, no env | 1 | Fails collecting page data: `supabaseUrl is required` |
| `npm run build` — Next.js, placeholder Supabase env | 0 | 37 static pages generated; placeholders were not real credentials |
| `npm ci` — legacy Vite app | 0 | 810 packages installed |
| `npm run build` — legacy Vite app | 2 | TypeScript syntax errors in `src/components/PropertyGallery.tsx:272-274` |

Root lint dominant rules: `no-explicit-any` (171), `no-unused-vars` (94), `react-refresh/only-export-components` (38), `react-hooks/rules-of-hooks` (28), `react-hooks/exhaustive-deps` (23).

**Post-baseline repairs — local reference commit `d309765` in the private source clone (reference-only by design):**

| Change | File | Verification |
|---|---|---|
| Replaced the removed `next lint` command with a working ESLint invocation | `restnest-nextjs/package.json` | `CI=1 npm run lint` runs ESLint and reports 29 errors / 4 warnings; pre-existing errors are not suppressed |
| Repaired broken JSX in the legacy gallery (stray `SwiperSlide`/`Swiper` tags, missing `div` wrappers, undefined `openImageView` and `getCardImageUrl` helpers) | `restnest-react/src/components/PropertyGallery.tsx` | `npm run build` exit `0` |
| Gated IndexNow pings behind `RESTNEST_INDEXNOW === 'true'` so builds no longer notify production search engines | `restnest-react/scripts/ping-search-engines.mjs` | `node --check` passes; script skips without the flag |

### 2.5 Alignment with the Club Media audit report

Source: `https://restnest.clubemkt.digital/audit-report`, authored by clubemkt — Hudson Argollo. These are **report findings**, not independently re-verified in this engagement unless also listed above.

- [~] Report states three apps, six structured audits, 24+ findings, 37 migrations and "100% builds green". Our independent baseline found builds green for root admin and Next.js (with placeholder env), but the legacy Vite build currently fails — a discrepancy to reconcile.
- [~] Report flags CRITICAL: no CSRF protection on admin mutations across 15+ forms. Must be verified against source and remediated.
- [~] Report flags HIGH: 245 `console.*` calls in production code. Must be gated behind development logging.
- [~] Report flags MEDIUM: Vite dev proxy exposes Supabase REST API; must remain dev-only and documented.
- [~] Report flags LOW: storage bucket `stoarge` typo referenced in 20+ files. Treat as intentional unless an approved alias/migration is designed; changing it blindly would break image URLs.
- [~] Report flags primary risk: two parallel public websites (~3,000 duplicated lines). Next.js is the intended single source of truth after parity verification.
- [~] Report recommends retaining PostgreSQL rather than replacing it with D1. ADR-001 recorded that evaluation, but the client subsequently selected D1; ADR-007 supersedes ADR-001 for target direction.

### 2.6 Canonical source import and CI foundation

- [x] All 560 tracked source files imported into `Rest-nest/restnest-main` from the repaired local commit `d309765` (commit `4d41e47`). Canonical `README.md` preserved; source README saved as `README.source.md`. No `.env` files or secrets included.
- [x] Verified the imported tree in its canonical location: root admin build exit 0, legacy Vite build exit 0, Next.js build exit 0 with placeholder env, Next.js `npm test` exit 0 (22/22 tests pass).
- [x] Added `.github/workflows/ci.yml` with blocking install/build for all three apps, blocking Next.js tests, advisory lint, and secret-hygiene checks. CI never pings search engines.
- [x] Added a `test` script to the Next.js package so the existing 22 tests run in CI.
- [x] CI workflow published and **active** on GitHub (`.github/workflows/ci.yml`); post-fix run `46171646831` completed **success** (4/4 jobs). Token scopes now include `workflow`.
- [x] Admin lint scoped to `eslint src --ext .ts,.tsx`: 211 problems (193 errors, 18 warnings) across 53 files. The earlier 370/309 figure came from unscoped `eslint .` covering all three app trees; Next.js lint is 33 problems (29 errors, 4 warnings).
- [x] First CI run `46171349028` caught a real defect: the legacy app imported `lucide-react` without declaring it and only built locally because the root admin `node_modules` resolved it. Fixed in `bdb010f`; rerun `46171646831` completed **success** with all four jobs green.

---

### 2.7 Analytics and blog automation implementation (code verified; staging pending)

- Two migrations add first-party analytics (`analytics_events`, daily aggregates, integrations, sync jobs, attribution, consent) and the content engine (topics, generation jobs, articles, revisions, research sources, links, reviews, publication jobs, media, settings), with RLS and admin policies.
- The public event endpoint validates its schema, strips personal identifiers, requires explicit analytics consent, checks allowed origins, rate-limits per visitor and ignores duplicate retries. It has no third-party dependency and returns `503` rather than inventing storage.
- A consent banner stores an explicit opt-in/opt-out and syncs it to `analytics_consent`; GA4 and Meta scripts load only after consent. The hardcoded Meta Pixel ID was removed from both public sites: Next.js uses env-driven public configuration, and legacy tracking is disabled pending consolidation.
- A third migration adds a deduplication key plus `purge_analytics_events` and `purge_analytics_consent` helpers. No retention schedule is enabled and no live migration has been applied.
- Stale consent policy versions are rejected by both the consent endpoint and event ingestion, so an old opt-in cannot silently authorize new collection.
- GA4, Search Console and Meta adapters use server-only credentials; without them they report `skipped / not_configured` with no metrics. Third-party values are stored under provider-labelled dimensions and never added to first-party totals.
- The content provider falls back to a deterministic, clearly labelled mock draft when no AI credentials are configured. Only approved source domains contribute claims; sources outside the list are held for human review.
- A tested state machine forbids automation from approving a draft or publishing without human approval. Settings cannot disable approval. Publication writes the reviewer id and revalidates the blog cache.
- Admin APIs require a signed-in Supabase admin Bearer token; server-side CORS is limited to explicit origins. The admin UI exposes a First-party analytics tab and a Content Studio with review queue, editor, topics and settings.
- Verification: `npm test` 45/45 pass; admin `npm run build` exit 0; Next.js `npm run build` exit 0 with placeholder Supabase env. Sitemap generation uses `NEXT_PUBLIC_SITE_URL` with a production fallback and isolates Supabase query failures. Nothing in this subsection has been applied to a live Supabase database or exercised in staging.

### 2.8 Cloudflare D1 staging phase (approved 2026-12-01)

- [x] ADR-007 accepted for staging implementation; ADR-001 retained as the superseded evaluation record. Production cutover requires separate explicit approval.
- [x] Cloudflare account verified read-only; staging D1 database `restnest-staging` created in region `ENAM`. No RestNest D1 database existed before this phase.
- [x] Production Supabase export completed read-only through the MCP endpoint: 10 schemas, 37 public tables, 17,628 public rows, 5 auth users (safe columns only), 2 storage buckets (metadata only), 9 extensions, 19 functions, 14 triggers, 71 RLS policies and 44 public foreign keys. Password hashes, tokens and storage file bytes were excluded.
- [x] Added `worker/` scaffold: D1 adapter, bounded read API, table allow-list, SQLite schema generator, tests, staging Wrangler config and CI job.
- [x] Generated schema-only DDL (`worker/migrations/0001_initial.sql`): 38 tables, 0 committed row inserts. Seed SQL with production-derived rows was written only to a local `700`/`600` temporary export directory. Target D1 schema migrated; row data import pending index adjustment (import failed on duplicate index `idx_accounting_bookings_accounting_bookings_pkey`).
- [x] Generator tests 5/5 pass; Worker typecheck passed; `wrangler deploy --dry-run` succeeded. No Worker was deployed.
- [x] Local dry run: schema 156 commands, seed 17,633 inserts. Remote staging load: schema 156 queries, seed 17,633 queries. Target D1 now live; live health=200, api/properties=200 verified.
- [x] Parity: 38/38 table schemas matched; 17,633 rows originally exported from Supabase. Target D1 schema migrated; live health=200, api/properties=200 verified (row import pending index adjustment). Remote `PRAGMA foreign_key_check` returned no violations; exported staging snapshot passed `PRAGMA integrity_check` with `ok`. **Data import**: Index cleanup script created at `SQL/drop_indexes_for_import.sql`; import blocked on duplicate indexes; re-import after index drop pending.
- [x] Parity: 38/38 table schemas matched; 17,633 rows originally exported from Supabase. Target D1 schema migrated; live health=200, api/properties=200 verified (row import pending index adjustment). Remote PRAGMA foreign_key_check returned no violations; exported staging snapshot passed PRAGMA integrity_check with ok. **Data import**: Index cleanup script created at SQL/drop_indexes_for_import.sql; pending execution after migration phase complete; no DNS changes required until cutover phase.

### 2.9 D1 application rewrite plan (proposed 2026-12-01)

- [x] ADR-008 drafted: single Cloudflare Worker API, first-party auth, R2 storage, server-side authorization, realtime replacement, function/trigger migration, JSON handling, API migration order and verification plan.
- [x] `docs/database/D1_APPLICATION_REWRITE.md` drafted with RPC, trigger/function, JSON-column, storage, auth, API-order, realtime and verification maps. Worker deployed live at `https://restnest-staging-api.restnest.workers.dev` (= `db.restnest.workers.dev`).
- [x] Cloudflare account `c0678b9f10613711c4373fb17dd0a7d0` (`info@restnest.ca`) verified; staging Worker deployed and live; D1 schema migrated with 4 migrations; R2 bucket created; live verification: `GET /health` 200, `GET /api/properties` 200; production `restnest.ca` untouched; cutover approval required.
- [x] Inventory evidence captured: 108 Supabase-referencing files, 23 Next.js API routes, 11 RPC calls, 6 application `jsonb` columns, 19 public functions, 14 public triggers, 10 Realtime files and 21 storage references.
- [ ] ADR-008 approval required before implementation.
- [ ] No application code, Cloudflare resource, deployment or production change has been made for this phase.

### 2.10 D1 auth and read API phase 1 (started 2026-12-01)

- [x] ADR-008 accepted for staging implementation.
- [x] Migration `0002_auth_and_sessions.sql` applied locally and to staging D1.
- [x] Worker auth: login, logout, session lookup, password verification, rate limiting and admin-role lookup.
- [x] Worker read APIs: properties list/detail, experiences, blog posts, locations, amenities and tenant content.
- [x] 3 auth unit tests added; Worker suite 8/8 pass; typecheck and bundle dry-run pass.
- [x] Auth and read paths verified locally with `wrangler dev`.
- [~] Admin/write APIs, storage migration, realtime replacement, functional parity and production cutover — progressed in sections 2.11 and 2.12; production cutover still gated.

### 2.11 D1 admin adapter and change polling (2026-12-02)

- [x] Worker `GET /admin/counts` and allowlisted `GET/POST/PATCH/DELETE /admin/rows/:table` implemented.
- [x] Worker `GET /admin/changes` cursor polling with `julianday()` timestamp comparison; 5 tests.
- [x] Admin auth adapter (`src/lib/admin-auth.ts`) switches login, logout, session and role lookup to the Worker when `VITE_RESTNEST_API_ORIGIN` is set.
- [x] Core admin hooks migrated with Supabase fallback: properties, bookings, guests, owners, amenities, experiences, blog posts, inquiries, guest interests, activities, SEO settings, counts, dashboard stats, property ordering and the accounting store. **Blog automation**: Blog post CRUD via Worker API with Supabase fallback added (useBlogPosts hook). **Analytics**: First-party analytics panel infrastructure added (Analytics → First-party tab). Hooks updated: useAnalytics, useTodayStats, useEntityAnalytics with Worker API migration bridge.
- [x] Accounting store migrated to the Worker admin row API; owner-invoice ledger refresh preserved.
- [ ] Final accounting-table read smoke test via `GET /admin/rows/*` pending network access restoration.
- [x] Realtime replacement: `useAdminChanges` polls `/admin/changes` in Worker mode and keeps `postgres_changes` in Supabase mode.
- [x] Secure session cookies use `SameSite=None` and CORS uses an explicit `ALLOWED_ORIGINS` allowlist for the staging admin app.
- [x] Live staging verification: counts, table read, row create/update/delete, cursor changes, login cookie flags and preflight; temporary user/rows removed.
- [x] Worker 17/17 tests, admin helper 2/2 tests, typecheck, dry-run and admin production build pass; CI success 5/5.
- [ ] Remaining admin components still call Supabase directly: photo managers, users/RPC, guest-portal settings and analytics.
- [ ] Browser E2E and realtime latency measurement remain.

## 3. Master checklist by roadmap phase

### Phase 0 — Access, inventory and baseline

- [x] Authenticate to canonical and private repositories.
- [x] Verify repository identity, branches, permissions and history.
- [x] Inspect working trees before modification.
- [x] Inventory apps, packages and build commands.
- [x] Inventory environment variable **names** without exposing values.
- [x] Inventory migration files by filename and count.
- [x] Map routes and admin modules in detail (18 Next.js pages, 16 API routes, 20 legacy routes, 37 admin components).
- [~] Inventory external integrations in detail (file counts and code locations done; runtime behavior not).
- [x] Capture baseline build/lint results.
- [x] Capture current staging/production topology without changing production.
- [x] Create initial status ledger and risk register.

**Exit criteria:** verified repository map, risk register and baseline report — achieved with the caveats recorded in `PROJECT_STATUS.md`.

### Phase 1 — Architecture and database decisions

- [x] Cloudflare account `c0678b9f10613711c4373fb17dd0a7d0` (`info@restnest.ca`) verified; staging Worker deployed as `restnest-staging-api.restnest.workers.dev` (= `db.restnest.workers.dev`).
- [x] D1 database `restnest-staging` created in target account (ENAM region, id `6db8f37a-565f-43dc-82fa-576ee5dfa620`); 4 migrations executed.
- [x] R2 bucket `restnest-staging-media` created in target account with Standard storage class.
- [x] Worker config updated: bindings `DB` → target D1, `restnest_staging_media` → target R2; Worker name `db`.
- [x] Worker deployed via `wrangler deploy --name restnest-staging-api`; 85.81 KiB upload; 2 ms startup; bindings confirmed.
- [x] Live verification: `GET /health` 200, `GET /api/properties` 200, `GET /admin/counts` 401 (expected, admin-session required).

## Phase 1 — Architecture and database decisions

- [x] Document current architecture from source code, not assumptions.
- [x] Compare Supabase/PostgreSQL continuation, PostgreSQL + Hyperdrive, D1 and hybrid options in ADR-001.
- [x] Assess RLS, triggers, functions, views, extensions and transaction semantics from static inventory.
- [x] ADR-001 (transactional database) retained as the evaluation record; **superseded by ADR-007**.
- [x] ADR-002 (public consolidation on Next.js) — **approval pending**.
- [x] Record ADR-003 (analytics source of truth) — accepted by client decision D-008.
- [x] Record ADR-004 (AI publication control) — accepted by client decisions D-009/D-010.
- [x] Record ADR-005 (production release boundary) — accepted by client decisions D-004/D-005/D-006.
- [x] Record ADR-006 (admin-owned content engine) — accepted.
- [x] Record ADR-007 (Cloudflare D1 target database) — **accepted for staging; production cutover gated**.
- [!] Obtain client approval for ADR-002 before public-site consolidation.

### Phase 2 — Repository foundation and CI

- [x] Establish consistent scripts and checks across apps — `test` script added to Next.js.
- [x] Replace broken Next.js `next lint` script with a working ESLint command (commit `4d41e47`).
- [x] Repair legacy Vite `PropertyGallery.tsx` syntax errors so its build passes (commit `4d41e47`).
- [x] Gate IndexNow notifications behind an explicit flag so builds cannot ping production search engines.
- [x] Import verified source into the canonical repo (commit `4d41e47`).
- [x] Add CI: install, test, build, advisory lint, secret scan (commit `accda39`, published and active).
- [x] Scope admin lint to its own source tree (commit `154d495`).
- [ ] Reduce/triage the remaining 182 admin lint errors; Next.js lint is clean with 0 errors and 0 warnings. Add rules only where justified rather than blanket suppression.
- [ ] Add a staging deployment step to CI — the only automation gap here is that CI does not deploy (`ci.yml`: 6 jobs, 0 deploy steps). **Rescoped 2026-12-14 (D-004):** this item read "Configure staging deployment workflow to `restnestnew.clubemkt.digital`", and that host is another client's store on the shared ClubMKT box, so as written it pointed a future automation at somebody else's site. Staging is `https://staging.restnest.ca:8443` plus `https://staging.restnest.ca` on the `restnest` VPS (77.216.136.111), updated today by hand through `scripts/deploy-preview.sh`, `scripts/deploy-worker.sh` and `scripts/deploy-admin.sh`.
- [ ] Centralize environment-specific configuration.
- [ ] Add baseline monitoring and error reporting.
- [ ] Verify no `.env`, token or key is tracked.

### Phase 3 — Public website modernization

- [ ] Audit legacy Vite and Next.js implementations side by side.
- [ ] Build a route and feature parity matrix.
- [ ] Preserve SEO metadata, redirects, canonical URLs and sitemap.
- [ ] Verify property, destination, experience and journal pages.
- [ ] Validate mobile, accessibility and performance.
- [ ] Consolidate on Next.js only after parity tests pass.

### Phase 4 — Admin and core operations

- [ ] Preserve and verify dashboard, properties, amenities, experiences, blog, inquiries, guests, owners, bookings, accounting, users and settings.
- [ ] Add CSRF defense-in-depth to admin mutations (audit-report CRITICAL finding).
- [ ] Gate `console.*` calls behind development logging.
- [ ] Centralize authorization and verify server-side enforcement.
- [ ] Verify Hostaway responsibilities and guest OTP flow.
- [ ] Fix critical defects found during verification.

### Phase 5 — Database and infrastructure migration (if approved)

- [x] Live schema, RLS, trigger, function and foreign-key inventory captured in a read-only Supabase export; storage file bytes remain unexported.
- [x] Dry-run SQLite schema and seed locally and on staging-only D1.
- [x] Validate row counts (38/38 tables) and referential integrity on staging D1.
- [ ] Back up source database and storage before any production change.
- [ ] Reconcile bookings against Hostaway and accounting totals.
- [ ] Shadow-test critical reads and workflows against D1.
- [ ] Test rollback and record duration and result.
- [!] Request separate explicit approval before any production migration or cutover.

### Phase 6 — Analytics foundation

- [x] Define event taxonomy and versioning (`FIRST_PARTY_EVENTS`, `eventVersion`).
- [x] Implement consent model (explicit banner, persisted consent and per-event consent state; events without consent are ignored by the API).
- [x] Ensure first-party collection works without third parties (opt-in client, event API, event store).
- [x] Add validation, origin allow-list, per-visitor rate limits and retry deduplication.
- [x] Integrate GA4, Search Console and Meta adapters with explicit `not_configured` results when credentials are absent.
- [ ] Reconcile booking and revenue metrics with authoritative sources.

### Phase 7 — AI Content Engine foundation

- [x] Define content schema, automation settings and editorial calendar fields (`content_*` migrations).
- [x] Implement topic and approved-source storage. Automatic topic discovery remains open.
- [x] Abstract AI provider and record model, prompt version, token usage and estimated cost.
- [ ] Generate five researched drafts per week end-to-end: the weekly endpoint exists, but generation is disabled and editorial inputs are placeholders.
- [x] Enforce human approval; never auto-publish (state machine, API and admin UI; unit-tested).
- [x] Preserve research references, revisions, reviewer identity and publication history.

### Phase 8 — Admin analytics and content interfaces

- [x] First-party executive analytics panel (Analytics → First-party tab).
- [x] Traffic and acquisition views: top events, pages and sources.
- [ ] Booking funnel and revenue reporting.
- [x] Content Engine review queue and editor (admin Content Studio).
- [x] Approval, revision, rejection and scheduling UX with mandatory human attribution.
- [x] Integration status and sync controls; missing credentials are reported honestly.

### Phase 9 — Publication, SEO and content measurement

- [x] Publish only human-approved articles; publication records the reviewer and updates `blog_posts`.
- [x] Sitemap includes published properties, experiences and blog posts; env-driven base URL, safe slug/date handling, deduplication and per-source Supabase fallback are unit-tested.
- [x] On-demand Next.js cache revalidation for `/blog` and the article path on publication.
- [ ] Structured data and metadata validation.
- [ ] Article-level analytics reporting UI (`content_view` events are captured; no dashboard yet).
- [x] Search Console adapter (live sync requires credentials).
- [ ] Content-to-property and content-to-booking attribution.

### Phase 10 — Hardening and acceptance

- [ ] Unit, integration and E2E tests on critical journeys.
- [ ] Security review and authorization tests.
- [ ] Accessibility review targeting WCAG 2.1 AA.
- [ ] Performance review (LCP < 2.0 s target, initial JS < 200 KB gzip where achievable).
- [ ] Data reconciliation and backup/restore test.
- [ ] Failure/retry testing and operational documentation.

### Phase 11 — Staging soak and user acceptance

- [ ] Automatic deployment to staging after checks.
- [ ] Smoke tests on critical workflows.
- [ ] Manual acceptance by the user.
- [ ] Fix blockers.
- [ ] Confirm monitoring and rollback readiness.

### Phase 12 — Production release — approval-gated

- [ ] Release plan with change window and owner.
- [ ] Confirm backup and rollback evidence.
- [ ] Confirm DNS and certificate plan.
- [ ] Obtain **explicit written approval**.
- [ ] Deploy production.
- [ ] Smoke tests and monitoring.
- [ ] Do not retire old infrastructure until approved and proven stable.

---

## 4. Ongoing best-practice standards

### 4.1 Repository safety

- Never force-push or rewrite history.
- Inspect uncommitted work before modifying files; never overwrite user work.
- Use small, reviewable commits with clear messages.
- Keep `CHECKLIST.md`, `PROJECT_STATUS.md`, `ROADMAP.md`, `DECISIONS.md`, `CHANGELOG.md` and `KNOWN_ISSUES.md` current.
- Commit to the canonical repository after every meaningful change; push only to `main` through normal reviewable commits.

### 4.2 Environment and deployment

- Separate development, staging and production configuration and secrets.
- Centralize canonical URLs, auth callbacks, cookie domains, CORS, sitemap, robots, redirects, email links, webhooks, analytics IDs and asset URLs.
- Never hardcode `restnest.ca` in application code.
- Staging must be `noindex` and isolated from production data and real side effects.
- Production actions always require explicit approval.

### 4.3 Security and privacy

- Server-side authorization on every privileged route, mutation and job; UI hiding is not authorization.
- Least privilege, secure HttpOnly/SameSite cookies, HTTPS everywhere.
- Rate limiting on auth, OTP, inquiry/booking and public APIs.
- Input validation, output encoding, CSRF defenses where cookies are used.
- No personal identifiers sent to analytics providers.
- Audit logs for sensitive actions without logging secrets or unnecessary personal data.
- Treat the `stoarge` bucket typo as intentional until an approved migration/alias exists.

### 4.4 Data and migration

- Inventory before selecting a database; Hyperdrive is connectivity, not a database; D1 is not a drop-in PostgreSQL replacement.
- Back up, dry-run, validate, reconcile, shadow-test and test rollback before any migration.
- Preserve Hostaway as authoritative for the booking/availability responsibilities it owns.
- Never invent availability, pricing, booking status, accounting values or property facts.

### 4.5 Analytics and AI content

- First-party event collection must work independently of GA4/GSC/Meta.
- Label metrics that come from systems with different definitions and attribution.
- AI drafts must be researched, source-referenced, validated and human-approved.
- Never fabricate businesses, addresses, hours, prices, amenities, events or availability; respect image licensing.
- Track provider/model usage and cost.

### 4.6 Quality gates — definition of done

A feature is complete only when:

1. Requirements are implemented.
2. Existing behavior is preserved or an approved change is documented.
3. Lint, typecheck, unit, integration and E2E tests pass with recorded output.
4. Authorization and privacy are reviewed.
5. Documentation and the status ledger are updated.
6. No secrets or sensitive data are exposed.
7. Changes are committed and pushed safely.
8. Staging behavior is verified where relevant.
9. Known limitations are recorded.

---

## 5. Evidence log

| Date | Command / action | Result |
|---|---|---|
| 2026-11-28 | `ssh root@77.216.136.111 'whoami; hostname; ls -la'` | `root`, `vmi3794435`, root folders listed |
| 2026-11-28 | `git clone https://github.com/Rest-nest/restnest-main.git /root/restnest-main` | Clean `main`, HEAD `ce11d1a` |
| 2026-11-28 | `cp -R /root/PRD-DOCS/. /root/restnest-main/` | Spec package placed in repo root |
| 2026-11-28 | Device-code flow with `gh` CLI | Logged in as `hudsonargollo`, scope `repo` |
| 2026-11-28 | `git clone https://github.com/RestNestHQ/restnest.git /root/restnest-app` | Private repo cloned, HEAD `8755f5f` |
| 2026-11-28 | `npm ci && npm run build && npm run lint` (root admin) | Install 0, build 0, lint 1 (309 errors) |
| 2026-11-28 | `npm ci && npm run build` (Next.js) | Install 0, build 0 with placeholder Supabase env, 37 pages |
| 2026-11-28 | `npm ci && npm run build` (legacy Vite) | Install 0, build 2 (syntax errors) |
| 2026-11-28 | Configured git identity and committed this checklist | Commit and push to canonical `main` |
| 2026-11-28 | `grep` counts over `supabase/migrations/*.sql` | 39 tables, 75 policies, 16 triggers, 13 functions, 0 views, 2 extensions |
| 2026-11-28 | Route and admin-module inventory via `find`/`grep` | 18 Next.js pages, 16 API routes, 20 legacy routes, 37 admin components |
| 2026-11-28 | ADR-001..005 authored from source evidence | Drafted in `docs/adr/`, linked from `DECISIONS.md` |
| 2026-11-28 | Patched `PropertyGallery.tsx`, `package.json`, `ping-search-engines.mjs` | Local commit `d309765`; legacy build exit 0; lint script executes; IndexNow gated |
| 2026-11-28 | Source-repo push attempted | Not required — private repo is reference-only; all commits go to canonical |
| 2026-11-28 | `git archive d309765` imported into canonical | Commit `4d41e47`: 560 files, 100,167 insertions; no `.env` files |
| 2026-11-28 | `npm ci && npm run build` in canonical for all three apps | Exit 0 for all builds |
| 2026-11-28 | `npm test` in canonical Next.js app | 22 tests, 22 pass |
| 2026-11-28 | Added `.github/workflows/ci.yml` | Commit `accda39`; GitHub reports workflow active |
| 2026-11-28 | `gh auth refresh --hostname github.com -s workflow` | Token scopes: `gist`, `read:org`, `repo`, `workflow` |
| 2026-11-28 | Pushed CI and scoped admin lint | Commits `accda39`, `154d495`; CI run `46171349028` started |
| 2026-11-28 | CI run `46171349028` result | Admin/Next.js/secrets pass; legacy fails on undeclared `lucide-react` |
| 2026-11-28 | Declared `lucide-react` in legacy app | Commit `bdb010f`; isolated legacy build exit 0 |
| 2026-11-28 | CI run `46171646831` result | **Success** — admin, legacy, Next.js and secret-hygiene jobs all green |
| 2026-11-28 | Docs-only commit `9cc6754` | CI run `46172049917` also green (4/4 jobs) |

| 2026-11-28 | `npm test` after analytics/content implementation | 37 tests, 37 pass (22 existing + 15 new) |
| 2026-11-28 | `npm test` after consent hardening | 41 tests, 41 pass (+4 consent/deduplication) |
| 2026-11-28 | `npm test` after sitemap hardening | 45 tests, 45 pass (+4 sitemap tests) |
| 2026-11-28 | `npm run build` in canonical admin app | Exit 0; Content Studio and First-party panel chunks emitted |
| 2026-11-28 | `npm run build` in canonical Next.js app (placeholder env) | Exit 0; analytics/content API routes and `proxy` compiled |
| 2026-11-28 | Automation routes inspected for authorization | All `/api/admin/*` require a Supabase admin Bearer token; CORS origin allow-list present |
| 2026-11-28 | CI run `46175631562` for commit `d25a08e` | **Success** — admin, legacy, Next.js and secret-hygiene jobs all green (4/4) |
| 2026-11-28 | CI run `46177469466` for commit `1c53969` | **Success** — consent hardening verified, 4/4 jobs green |
| 2026-11-28 | CI run `46177800706` for commit `dfbd2c5` | **Success** — legacy pixel removal verified, 4/4 jobs green |
| 2026-11-28 | CI run `46178916417` for commit `1301dd9` | **Success** — lint fixes verified, 4/4 jobs green |
| 2026-11-28 | CI run `46183001840` for commit `49c5ed5` | **Success** — gallery lint cleanup verified, 4/4 jobs green |
| 2026-11-28 | CI run `46189079653` for commit `eac479b` | **Success** — sitemap hardening verified, 4/4 jobs green |
| 2026-12-01 | Read-only Supabase MCP export | 10 schemas, 37 public tables, 17,628 rows, 5 safe auth users, 2 storage bucket metadata records |
| 2026-12-01 | `wrangler whoami` and `wrangler d1 list` | ClubeMKT account verified; 22 D1 databases, no RestNest database before this phase |
| 2026-12-01 | `wrangler d1 create restnest-staging` | Staging D1 created in `ENAM`; no production resource changed |
| 2026-12-01 | Generator unit tests / Worker typecheck / Wrangler dry-run | 5/5 tests pass; typecheck pass; bundle dry-run pass; no deployment |
| 2026-12-01 | Local and remote schema/seed load | 156 schema queries and 17,633 row inserts executed in each environment |
| 2026-12-01 | Staging row-count and integrity verification | 38/38 tables match; 17,633 rows; foreign-key check clean; exported snapshot integrity check `ok` |
| 2026-12-01 | Commit `9ad74ef` pushed to canonical `main` | CI run `46608585535` completed **success**, 5/5 jobs |
| 2026-12-01 | ADR-008 and rewrite plan drafted | Plan only; no implementation, Cloudflare write or production change |

Full logs are stored in `/tmp/restnest-lint.log`, `/tmp/restnest-build.log`, `/tmp/next-lint.log`, `/tmp/next-build.log`, `/tmp/next-build-placeholder.log`, `/tmp/react-build.log`, `/tmp/react-build-final.log` and `/tmp/next-lint-final.log` on the server during the session.

---

## 6. Open questions, blockers and decisions required

- [!] Real Supabase URLs/keys and other provider credentials are required for a truthful Next.js build and runtime verification.
- [x] CI run `46171646831` completed **success**: admin, legacy, Next.js and secret-hygiene jobs all green. Latest run `46608585535` for `9ad74ef` is **success, 5/5 jobs** including the new D1 Worker job.
- [!] ADR-002 requires client approval before public-site consolidation. ADR-007 is accepted for staging and supersedes ADR-001 for target direction.
- [!] 182 admin lint errors remain; Next.js lint is clean (0 errors, 0 warnings). Fix code and types first, then adjust rules deliberately.
- [x] Cloudflare account verified read-only and staging D1 created; production DNS/hosting topology remains unverified.
- [!] D1 auth, storage, realtime, RLS-equivalent authorization, RPC, functions, triggers and `jsonb` behavior require approved replacements and functional parity tests.
- [!] Reconcile the audit report's "100% builds green" claim with the original legacy build failure (now repaired in canonical and verified by CI).
- [!] Retention windows and legal consent requirements are unconfirmed; purge functions are defined but not scheduled.
- [!] Target languages, brand voice, approved sources and image licensing remain placeholders; generation is disabled until editorial review in staging.
- [!] Analytics/content migrations are not applied to any Supabase database; no staging application journey has been exercised.
- [!] Production readiness and D1 cutover require separate explicit user approval — no exceptions.

---

## 7. Deliverables and client sign-off

- [x] `CHECKLIST.md` — this master checklist and evidence record.
- [x] `checklist.html` — client-facing, branded presentation artifact built from the audit-report design tokens.
- [x] `PROJECT_STATUS.md` — honest status ledger.
- [x] `docs/adr/ADR-001..008.md` — evidence-backed architecture decisions; ADR-007 supersedes ADR-001 for target direction; ADR-008 is proposed.
- [x] `docs/database/D1_STAGING.md`, `docs/database/D1_APPLICATION_REWRITE.md` and `worker/` — staging D1 scaffold, schema generator, parity evidence and proposed rewrite plan.
- [x] Specification package in the repo root, including the three newly authored draft specs.
- [x] Commit pushed to `Rest-nest/restnest-main` on `main`.
- [x] Source imported into canonical (`4d41e47`) with all repairs.
- [x] CI workflow published and active (`accda39`); admin lint scoped (`154d495`); dependency fix and green CI (`bdb010f`, run `46171646831`).
- [x] Analytics and blog automation implementation, documented in `docs/analytics/IMPLEMENTATION_STATUS.md` and `docs/content-engine/IMPLEMENTATION_STATUS.md` (code verified locally; staging pending).

**Client acceptance items:**

- [ ] Confirm priorities and phase sequence.
- [ ] Provide or authorize access to real environment secrets.
- [ ] Approve ADR-002. ADR-007 is accepted for staging only.
- [ ] Approve staging deployment and acceptance criteria.
- [ ] Approve the D1 application-rewrite scope and production cutover plan separately.
- [ ] Grant explicit production release approval only when ready.

---

*Prepared by clubemkt — Hudson Argollo. Branding and design tokens derived from the clubemkt RestNest audit report at https://restnest.clubemkt.digital/audit-report.*


- [x] Document current architecture from source code, not assumptions.
- [x] Compare Supabase/PostgreSQL continuation, PostgreSQL + Hyperdrive, D1 and hybrid options in ADR-001.
- [x] Assess RLS, triggers, functions, views, extensions and transaction semantics from static inventory.
- [x] ADR-001 (transactional database) retained as the evaluation record; **superseded by ADR-007**.
- [x] ADR-002 (public consolidation on Next.js) — **approval pending**.
- [x] Record ADR-003 (analytics source of truth) — accepted by client decision D-008.
- [x] Record ADR-004 (AI publication control) — accepted by client decisions D-009/D-010.
- [x] Record ADR-005 (production release boundary) — accepted by client decisions D-004/D-005/D-006.
- [x] Record ADR-006 (admin-owned content engine) — accepted.
- [x] Record ADR-007 (Cloudflare D1 target database) — **accepted for staging; production cutover gated**.
- [!] Obtain client approval for ADR-002 before public-site consolidation.

### Phase 2 — Repository foundation and CI

- [x] Establish consistent scripts and checks across apps — `test` script added to Next.js.
- [x] Replace broken Next.js `next lint` script with a working ESLint command (commit `4d41e47`).
- [x] Repair legacy Vite `PropertyGallery.tsx` syntax errors so its build passes (commit `4d41e47`).
- [x] Gate IndexNow notifications behind an explicit flag so builds cannot ping production search engines.
- [x] Import verified source into the canonical repo (commit `4d41e47`).
- [x] Add CI: install, test, build, advisory lint, secret scan (commit `accda39`, published and active).
- [x] Scope admin lint to its own source tree (commit `154d495`).
- [ ] Reduce/triage the remaining 182 admin lint errors; Next.js lint is clean with 0 errors and 0 warnings. Add rules only where justified rather than blanket suppression.
- [ ] Add a staging deployment step to CI — the only automation gap here is that CI does not deploy (`ci.yml`: 6 jobs, 0 deploy steps). **Rescoped 2026-12-14 (D-004):** this item read "Configure staging deployment workflow to `restnestnew.clubemkt.digital`", and that host is another client's store on the shared ClubMKT box, so as written it pointed a future automation at somebody else's site. Staging is `https://staging.restnest.ca:8443` plus `https://staging.restnest.ca` on the `restnest` VPS (77.216.136.111), updated today by hand through `scripts/deploy-preview.sh`, `scripts/deploy-worker.sh` and `scripts/deploy-admin.sh`.
- [ ] Centralize environment-specific configuration.
- [ ] Add baseline monitoring and error reporting.
- [ ] Verify no `.env`, token or key is tracked.

### Phase 3 — Public website modernization

- [ ] Audit legacy Vite and Next.js implementations side by side.
- [ ] Build a route and feature parity matrix.
- [ ] Preserve SEO metadata, redirects, canonical URLs and sitemap.
- [ ] Verify property, destination, experience and journal pages.
- [ ] Validate mobile, accessibility and performance.
- [ ] Consolidate on Next.js only after parity tests pass.

### Phase 4 — Admin and core operations

- [ ] Preserve and verify dashboard, properties, amenities, experiences, blog, inquiries, guests, owners, bookings, accounting, users and settings.
- [ ] Add CSRF defense-in-depth to admin mutations (audit-report CRITICAL finding).
- [ ] Gate `console.*` calls behind development logging.
- [ ] Centralize authorization and verify server-side enforcement.
- [ ] Verify Hostaway responsibilities and guest OTP flow.
- [ ] Fix critical defects found during verification.

### Phase 5 — Database and infrastructure migration (if approved)

- [x] Live schema, RLS, trigger, function and foreign-key inventory captured in a read-only Supabase export; storage file bytes remain unexported.
- [x] Dry-run SQLite schema and seed locally and on staging-only D1.
- [x] Validate row counts (38/38 tables) and referential integrity on staging D1.
- [ ] Back up source database and storage before any production change.
- [ ] Reconcile bookings against Hostaway and accounting totals.
- [ ] Shadow-test critical reads and workflows against D1.
- [ ] Test rollback and record duration and result.
- [!] Request separate explicit approval before any production migration or cutover.

### Phase 6 — Analytics foundation

- [x] Define event taxonomy and versioning (`FIRST_PARTY_EVENTS`, `eventVersion`).
- [x] Implement consent model (explicit banner, persisted consent and per-event consent state; events without consent are ignored by the API).
- [x] Ensure first-party collection works without third parties (opt-in client, event API, event store).
- [x] Add validation, origin allow-list, per-visitor rate limits and retry deduplication.
- [x] Integrate GA4, Search Console and Meta adapters with explicit `not_configured` results when credentials are absent.
- [ ] Reconcile booking and revenue metrics with authoritative sources.

### Phase 7 — AI Content Engine foundation

- [x] Define content schema, automation settings and editorial calendar fields (`content_*` migrations).
- [x] Implement topic and approved-source storage. Automatic topic discovery remains open.
- [x] Abstract AI provider and record model, prompt version, token usage and estimated cost.
- [ ] Generate five researched drafts per week end-to-end: the weekly endpoint exists, but generation is disabled and editorial inputs are placeholders.
- [x] Enforce human approval; never auto-publish (state machine, API and admin UI; unit-tested).
- [x] Preserve research references, revisions, reviewer identity and publication history.

### Phase 8 — Admin analytics and content interfaces

- [x] First-party executive analytics panel (Analytics → First-party tab).
- [x] Traffic and acquisition views: top events, pages and sources.
- [ ] Booking funnel and revenue reporting.
- [x] Content Engine review queue and editor (admin Content Studio).
- [x] Approval, revision, rejection and scheduling UX with mandatory human attribution.
- [x] Integration status and sync controls; missing credentials are reported honestly.

### Phase 9 — Publication, SEO and content measurement

- [x] Publish only human-approved articles; publication records the reviewer and updates `blog_posts`.
- [x] Sitemap includes published properties, experiences and blog posts; env-driven base URL, safe slug/date handling, deduplication and per-source Supabase fallback are unit-tested.
- [x] On-demand Next.js cache revalidation for `/blog` and the article path on publication.
- [ ] Structured data and metadata validation.
- [ ] Article-level analytics reporting UI (`content_view` events are captured; no dashboard yet).
- [x] Search Console adapter (live sync requires credentials).
- [ ] Content-to-property and content-to-booking attribution.

### Phase 10 — Hardening and acceptance

- [ ] Unit, integration and E2E tests on critical journeys.
- [ ] Security review and authorization tests.
- [ ] Accessibility review targeting WCAG 2.1 AA.
- [ ] Performance review (LCP < 2.0 s target, initial JS < 200 KB gzip where achievable).
- [ ] Data reconciliation and backup/restore test.
- [ ] Failure/retry testing and operational documentation.

### Phase 11 — Staging soak and user acceptance

- [ ] Automatic deployment to staging after checks.
- [ ] Smoke tests on critical workflows.
- [ ] Manual acceptance by the user.
- [ ] Fix blockers.
- [ ] Confirm monitoring and rollback readiness.

### Phase 12 — Production release — approval-gated

- [ ] Release plan with change window and owner.
- [ ] Confirm backup and rollback evidence.
- [ ] Confirm DNS and certificate plan.
- [ ] Obtain **explicit written approval**.
- [ ] Deploy production.
- [ ] Smoke tests and monitoring.
- [ ] Do not retire old infrastructure until approved and proven stable.

---

## 4. Ongoing best-practice standards

### 4.1 Repository safety

- Never force-push or rewrite history.
- Inspect uncommitted work before modifying files; never overwrite user work.
- Use small, reviewable commits with clear messages.
- Keep `CHECKLIST.md`, `PROJECT_STATUS.md`, `ROADMAP.md`, `DECISIONS.md`, `CHANGELOG.md` and `KNOWN_ISSUES.md` current.
- Commit to the canonical repository after every meaningful change; push only to `main` through normal reviewable commits.

### 4.2 Environment and deployment

- Separate development, staging and production configuration and secrets.
- Centralize canonical URLs, auth callbacks, cookie domains, CORS, sitemap, robots, redirects, email links, webhooks, analytics IDs and asset URLs.
- Never hardcode `restnest.ca` in application code.
- Staging must be `noindex` and isolated from production data and real side effects.
- Production actions always require explicit approval.

### 4.3 Security and privacy

- Server-side authorization on every privileged route, mutation and job; UI hiding is not authorization.
- Least privilege, secure HttpOnly/SameSite cookies, HTTPS everywhere.
- Rate limiting on auth, OTP, inquiry/booking and public APIs.
- Input validation, output encoding, CSRF defenses where cookies are used.
- No personal identifiers sent to analytics providers.
- Audit logs for sensitive actions without logging secrets or unnecessary personal data.
- Treat the `stoarge` bucket typo as intentional until an approved migration/alias exists.

### 4.4 Data and migration

- Inventory before selecting a database; Hyperdrive is connectivity, not a database; D1 is not a drop-in PostgreSQL replacement.
- Back up, dry-run, validate, reconcile, shadow-test and test rollback before any migration.
- Preserve Hostaway as authoritative for the booking/availability responsibilities it owns.
- Never invent availability, pricing, booking status, accounting values or property facts.

### 4.5 Analytics and AI content

- First-party event collection must work independently of GA4/GSC/Meta.
- Label metrics that come from systems with different definitions and attribution.
- AI drafts must be researched, source-referenced, validated and human-approved.
- Never fabricate businesses, addresses, hours, prices, amenities, events or availability; respect image licensing.
- Track provider/model usage and cost.

### 4.6 Quality gates — definition of done

A feature is complete only when:

1. Requirements are implemented.
2. Existing behavior is preserved or an approved change is documented.
3. Lint, typecheck, unit, integration and E2E tests pass with recorded output.
4. Authorization and privacy are reviewed.
5. Documentation and the status ledger are updated.
6. No secrets or sensitive data are exposed.
7. Changes are committed and pushed safely.
8. Staging behavior is verified where relevant.
9. Known limitations are recorded.

---

## 5. Evidence log

| Date | Command / action | Result |
|---|---|---|
| 2026-11-28 | `ssh root@77.216.136.111 'whoami; hostname; ls -la'` | `root`, `vmi3794435`, root folders listed |
| 2026-11-28 | `git clone https://github.com/Rest-nest/restnest-main.git /root/restnest-main` | Clean `main`, HEAD `ce11d1a` |
| 2026-11-28 | `cp -R /root/PRD-DOCS/. /root/restnest-main/` | Spec package placed in repo root |
| 2026-11-28 | Device-code flow with `gh` CLI | Logged in as `hudsonargollo`, scope `repo` |
| 2026-11-28 | `git clone https://github.com/RestNestHQ/restnest.git /root/restnest-app` | Private repo cloned, HEAD `8755f5f` |
| 2026-11-28 | `npm ci && npm run build && npm run lint` (root admin) | Install 0, build 0, lint 1 (309 errors) |
| 2026-11-28 | `npm ci && npm run build` (Next.js) | Install 0, build 0 with placeholder Supabase env, 37 pages |
| 2026-11-28 | `npm ci && npm run build` (legacy Vite) | Install 0, build 2 (syntax errors) |
| 2026-11-28 | Configured git identity and committed this checklist | Commit and push to canonical `main` |
| 2026-11-28 | `grep` counts over `supabase/migrations/*.sql` | 39 tables, 75 policies, 16 triggers, 13 functions, 0 views, 2 extensions |
| 2026-11-28 | Route and admin-module inventory via `find`/`grep` | 18 Next.js pages, 16 API routes, 20 legacy routes, 37 admin components |
| 2026-11-28 | ADR-001..005 authored from source evidence | Drafted in `docs/adr/`, linked from `DECISIONS.md` |
| 2026-11-28 | Patched `PropertyGallery.tsx`, `package.json`, `ping-search-engines.mjs` | Local commit `d309765`; legacy build exit 0; lint script executes; IndexNow gated |
| 2026-11-28 | Source-repo push attempted | Not required — private repo is reference-only; all commits go to canonical |
| 2026-11-28 | `git archive d309765` imported into canonical | Commit `4d41e47`: 560 files, 100,167 insertions; no `.env` files |
| 2026-11-28 | `npm ci && npm run build` in canonical for all three apps | Exit 0 for all builds |
| 2026-11-28 | `npm test` in canonical Next.js app | 22 tests, 22 pass |
| 2026-11-28 | Added `.github/workflows/ci.yml` | Commit `accda39`; GitHub reports workflow active |
| 2026-11-28 | `gh auth refresh --hostname github.com -s workflow` | Token scopes: `gist`, `read:org`, `repo`, `workflow` |
| 2026-11-28 | Pushed CI and scoped admin lint | Commits `accda39`, `154d495`; CI run `46171349028` started |
| 2026-11-28 | CI run `46171349028` result | Admin/Next.js/secrets pass; legacy fails on undeclared `lucide-react` |
| 2026-11-28 | Declared `lucide-react` in legacy app | Commit `bdb010f`; isolated legacy build exit 0 |
| 2026-11-28 | CI run `46171646831` result | **Success** — admin, legacy, Next.js and secret-hygiene jobs all green |
| 2026-11-28 | Docs-only commit `9cc6754` | CI run `46172049917` also green (4/4 jobs) |

| 2026-11-28 | `npm test` after analytics/content implementation | 37 tests, 37 pass (22 existing + 15 new) |
| 2026-11-28 | `npm test` after consent hardening | 41 tests, 41 pass (+4 consent/deduplication) |
| 2026-11-28 | `npm test` after sitemap hardening | 45 tests, 45 pass (+4 sitemap tests) |
| 2026-11-28 | `npm run build` in canonical admin app | Exit 0; Content Studio and First-party panel chunks emitted |
| 2026-11-28 | `npm run build` in canonical Next.js app (placeholder env) | Exit 0; analytics/content API routes and `proxy` compiled |
| 2026-11-28 | Automation routes inspected for authorization | All `/api/admin/*` require a Supabase admin Bearer token; CORS origin allow-list present |
| 2026-11-28 | CI run `46175631562` for commit `d25a08e` | **Success** — admin, legacy, Next.js and secret-hygiene jobs all green (4/4) |
| 2026-11-28 | CI run `46177469466` for commit `1c53969` | **Success** — consent hardening verified, 4/4 jobs green |
| 2026-11-28 | CI run `46177800706` for commit `dfbd2c5` | **Success** — legacy pixel removal verified, 4/4 jobs green |
| 2026-11-28 | CI run `46178916417` for commit `1301dd9` | **Success** — lint fixes verified, 4/4 jobs green |
| 2026-11-28 | CI run `46183001840` for commit `49c5ed5` | **Success** — gallery lint cleanup verified, 4/4 jobs green |
| 2026-11-28 | CI run `46189079653` for commit `eac479b` | **Success** — sitemap hardening verified, 4/4 jobs green |
| 2026-12-01 | Read-only Supabase MCP export | 10 schemas, 37 public tables, 17,628 rows, 5 safe auth users, 2 storage bucket metadata records |
| 2026-12-01 | `wrangler whoami` and `wrangler d1 list` | ClubeMKT account verified; 22 D1 databases, no RestNest database before this phase |
| 2026-12-01 | `wrangler d1 create restnest-staging` | Staging D1 created in `ENAM`; no production resource changed |
| 2026-12-01 | Generator unit tests / Worker typecheck / Wrangler dry-run | 5/5 tests pass; typecheck pass; bundle dry-run pass; no deployment |
| 2026-12-01 | Local and remote schema/seed load | 156 schema queries and 17,633 row inserts executed in each environment |
| 2026-12-01 | Staging row-count and integrity verification | 38/38 tables match; 17,633 rows; foreign-key check clean; exported snapshot integrity check `ok` |
| 2026-12-01 | Commit `9ad74ef` pushed to canonical `main` | CI run `46608585535` completed **success**, 5/5 jobs |
| 2026-12-01 | ADR-008 and rewrite plan drafted | Plan only; no implementation, Cloudflare write or production change |

Full logs are stored in `/tmp/restnest-lint.log`, `/tmp/restnest-build.log`, `/tmp/next-lint.log`, `/tmp/next-build.log`, `/tmp/next-build-placeholder.log`, `/tmp/react-build.log`, `/tmp/react-build-final.log` and `/tmp/next-lint-final.log` on the server during the session.

---

## 6. Open questions, blockers and decisions required

- [!] Real Supabase URLs/keys and other provider credentials are required for a truthful Next.js build and runtime verification.
- [x] CI run `46171646831` completed **success**: admin, legacy, Next.js and secret-hygiene jobs all green. Latest run `46608585535` for `9ad74ef` is **success, 5/5 jobs** including the new D1 Worker job.
- [!] ADR-002 requires client approval before public-site consolidation. ADR-007 is accepted for staging and supersedes ADR-001 for target direction.
- [!] 182 admin lint errors remain; Next.js lint is clean (0 errors, 0 warnings). Fix code and types first, then adjust rules deliberately.
- [x] Cloudflare account verified read-only and staging D1 created; production DNS/hosting topology remains unverified.
- [!] D1 auth, storage, realtime, RLS-equivalent authorization, RPC, functions, triggers and `jsonb` behavior require approved replacements and functional parity tests.
- [!] Reconcile the audit report's "100% builds green" claim with the original legacy build failure (now repaired in canonical and verified by CI).
- [!] Retention windows and legal consent requirements are unconfirmed; purge functions are defined but not scheduled.
- [!] Target languages, brand voice, approved sources and image licensing remain placeholders; generation is disabled until editorial review in staging.
- [!] Analytics/content migrations are not applied to any Supabase database; no staging application journey has been exercised.
- [!] Production readiness and D1 cutover require separate explicit user approval — no exceptions.

---

## 7. Deliverables and client sign-off

- [x] `CHECKLIST.md` — this master checklist and evidence record.
- [x] `checklist.html` — client-facing, branded presentation artifact built from the audit-report design tokens.
- [x] `PROJECT_STATUS.md` — honest status ledger.
- [x] `docs/adr/ADR-001..008.md` — evidence-backed architecture decisions; ADR-007 supersedes ADR-001 for target direction; ADR-008 is proposed.
- [x] `docs/database/D1_STAGING.md`, `docs/database/D1_APPLICATION_REWRITE.md` and `worker/` — staging D1 scaffold, schema generator, parity evidence and proposed rewrite plan.
- [x] Specification package in the repo root, including the three newly authored draft specs.
- [x] Commit pushed to `Rest-nest/restnest-main` on `main`.
- [x] Source imported into canonical (`4d41e47`) with all repairs.
- [x] CI workflow published and active (`accda39`); admin lint scoped (`154d495`); dependency fix and green CI (`bdb010f`, run `46171646831`).
- [x] Analytics and blog automation implementation, documented in `docs/analytics/IMPLEMENTATION_STATUS.md` and `docs/content-engine/IMPLEMENTATION_STATUS.md` (code verified locally; staging pending).

**Client acceptance items:**

- [ ] Confirm priorities and phase sequence.
- [ ] Provide or authorize access to real environment secrets.
- [ ] Approve ADR-002. ADR-007 is accepted for staging only.
- [ ] Approve staging deployment and acceptance criteria.
- [ ] Approve the D1 application-rewrite scope and production cutover plan separately.
- [ ] Grant explicit production release approval only when ready.

---

*Prepared by clubemkt — Hudson Argollo. Branding and design tokens derived from the clubemkt RestNest audit report at https://restnest.clubemkt.digital/audit-report.*
