# Known Issues and Open Questions

This document records items that require repository or provider verification. It must be updated during the audit.

**Last updated:** 2026-12-04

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
- [x] D1's missing array/object types are handled in one place: `worker/src/row-codec.mjs` maps which columns hold JSON text and decodes them on read (`/admin/rows/:table`, the create/PATCH echoes and the public normalizers), while `fetchAdminRows({ jsonFields })` + `parseJsonArray()` give the admin SPA the same guarantee. This closed the `blog_posts.tags.map` crash that blanked the Blog manager; `properties.location` is decoded as an object, verified against the snapshot shapes (42/42 rows are JSON objects).
- [ ] The codec is **opt-in per column**: a new JSON column is a string until it is added to `JSON_COLUMNS`, and the Worker half is not live until `scripts/deploy-worker.sh` runs. Prefer normalizing the storage layout (child tables) over widening the map when a column grows real query needs.

## Integrations

- [ ] Verify Hostaway responsibilities and credentials availability (56 source references found).
- [ ] Verify OTP details, expiry, session behavior and rate limits (guest API routes and migrations found).
- [ ] Verify Maps, Twilio, Mailgun/Resend and Meta configuration.
- [ ] Confirm GA4 and Search Console property access.

## Analytics

- [x] **The staging Analytics panel had no data source — four independent blockers, verified 2026-12-04, now closed in code.** Raw traffic always existed (`page_views` = 11,935 rows in staging D1, from the public `/api/tables`), but nothing reached the screen:
  1. **Wrong origin.** `useFirstPartyAnalytics` fetched `/api/admin/analytics/overview`, and nginx proxies `/api/` on `staging.restnest.ca` to the Worker, which implemented no `/api/admin/*` route → 404 `{"error":"not_found"}`. *Closed:* `GET /admin/analytics/overview` exists in the Worker and the client calls `/admin/…`.
  2. **No session step.** `automationFetch` first fetches `/api/admin/session`; `restnest-nextjs/src/app/api/admin/` contains only `analytics/{overview,refresh,sync}` and `hostaway/{homes,listings,etransfer}`, and the Worker has no such route — nothing in the tree serves it, so the hook throws `Admin session failed` before the data call. *Closed for analytics:* both hooks now go through `restnestFetch`, which rides the Worker session cookie; `automationFetch` still needs the route for the blog engine (§AI content).
  3. **Supabase-only server code.** Those Next routes authenticate with `requireAdmin()` → `client.auth.getUser(token)` on a service-role client (`restnest-nextjs/src/lib/server/admin.ts:21`), i.e. they need `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`; on the preview origin the same path answers 503 `{"error":"Server database is not configured"}` (probed at `https://staging.restnest.ca:8443`). *Taken off the path:* the aggregation runs in the Worker, so those three routes are no longer reachable code for the panel.
  4. **The roll-up was never computed.** `overview` read `analytics_daily_aggregates`, which is not among the 37 staging D1 tables; D1 has `daily_page_stats` (migration `0001_initial.sql`) with **0** rows, and the Worker only INSERTs into `page_views` (index.ts:1795) — no aggregation job exists. *Closed by removing the need for one:* `worker/src/analytics-overview.mjs` runs eight bounded grouped passes over `page_views`/`analytics_events` — no table, no job, no D1 write.
  Also found and fixed: the Analytics tab renders `AnalyticsManager` (`src/App.tsx:119`), **not** `FirstPartyAnalyticsPanel`, which nothing imports — dead code. `useAnalytics`/`useTodayStats` now read the aggregated route, and the custom date-range picker reaches the API at all (its `from`/`to` were ignored, as was the `useCallback` dependency list, so changing the range refetched nothing).
  **The Worker deploy was the last gate, and it landed 2026-12-04.** `GET /admin/analytics/overview` on `https://staging.restnest.ca` now returns 401 `unauthenticated` instead of 404 `not_found` — the marker the deploy script asserts — on version `0f867a14`, so the tab has a data source for a logged-in admin. What remains unverified from here is whether migration `0007` reached the live D1; the endpoint reports any missing table in `meta.errors`, which is exactly what that field is for. Earlier local verification: `bash scripts/qa-analytics-check.sh` → 49 probes green against the miniflare simulation, with disposable QA identities and every `qa-*` row deleted afterwards. Whether migration `0007` is applied to the **live** staging D1 stays unverified from here; the endpoint reports it in `meta.errors` after the deploy, which is exactly what that field is for.
- [ ] Analytics migrations are not applied to a live database; endpoint behaviour is verified only by unit tests and builds.
- [ ] Consent banner and API are implemented; purge functions exist but are not scheduled. Legal requirements and the retention window remain unconfirmed.
- [x] The hardcoded Meta Pixel ID was removed from both public sites; legacy tracking is disabled until it is replaced by the consent-gated Next.js implementation.
- [ ] Retry deduplication is implemented in code but its migration is not applied; booking-funnel and revenue reconciliation remain open.
- [ ] Define metric semantics with business stakeholders (ADR-003 establishes first-party as internal source of truth).
- [ ] Confirm consent requirements and retention.
- [ ] Define revenue and occupancy formulas against accounting and booking data.
- [ ] Confirm attribution model and any available ad spend sources.

## AI content

- [x] **Blog automation is reachable from the Worker now; the three stacked reasons were one problem.** The `admin-server/` engine that owned `/api/admin/content/{topics,articles,generate,generate-weekly,settings}` authenticated a **Supabase** JWT (`admin-server/src/admin.ts:21`) that a D1 login cannot produce, and the SPA reached it through `automationFetch` → `/api/admin/session`, which nothing served. The routes are now `worker/src/index.ts` handlers under `/admin/content/*` using the same `requireAdminUser` session cookie as every other admin route, the editorial rules are unit-tested in `worker/src/content-automation.mjs`, and the missing tables are `worker/migrations/0008_content_automation.sql`. `useContentAutomation` selects the Worker transport in D1 mode and keeps the legacy branch only for an admin-server build, so no `/api/admin/session` is needed and `VITE_AUTOMATION_API_ORIGIN` is no longer on the path. Generation is real rather than the labelled deterministic mock: a VPS runner (`scripts/content-runner/`) claims queued jobs and drives **Hermes** on that box.
- [x] **It is live on staging now.** Migration 0008 was applied to `restnest-staging` (9 `content_*` tables, 0 rows outside the settings seed, and the ADR-004 `UPDATE … approval_required = 0` refusal verified against the remote database), and `restnest-staging-api` version `0f867a14-50d4-4eaa-8227-9293fe4f1b64` serves `/admin/content/*`. 24 live probes pass through `https://staging.restnest.ca`: 401 on every editorial route without a session, 503 on the queue without `HUDS_RUNNER_TOKEN`, and 403 `csrf_blocked` on the cross-origin writes. Content Studio is reachable with an admin login instead of showing its error banner. See `CHANGELOG.md` 2026-12-04.
- [ ] **The runner is not installed, so nothing can be drafted.** `sudo bash scripts/content-runner/install-runner.sh` on the VPS generates the shared token, writes a `0600` EnvironmentFile, enables `restnest-content-runner.service` and sets the Worker's `HUDS_RUNNER_TOKEN` secret. Until that secret exists, `POST /admin/content/jobs/claim` answers **503 `runner_not_configured`** by design — a half-configured deploy must not expose a writable queue — and `generate` only enqueues. Production is refused unless `RUNNER_ALLOW_PRODUCTION_ORIGIN=1` is set deliberately, because a runner writes `blog_posts` rows.
- [ ] No real Hermes draft has been through the queue end to end. The claim/complete/fail path, validation and the editorial transitions are proven against the local miniflare simulation with a synthetic runner (`scripts/qa-content-check.sh`, 152 probes); the model call itself has only been validated by `--self-test`, which claims nothing.
- [ ] **`docs/content-engine/` describes the topology this replaced.** `CONTENT_ENGINE_TECHNICAL_SPEC.md` and `IMPLEMENTATION_STATUS.md` still document the `admin-server/` routes, its Supabase auth and the mock generator. They need a rewrite or a superseded banner pointing at `CHANGELOG.md` 2026-12-04.
- [ ] `ContentAutomationManager`'s render path has not been walked in a browser: it is typechecked, built and served (`ContentAutomationManager-*.js` → 200 with `/admin/content` inside), and every response shape it consumes is asserted by the probe, but no admin session is available to the agent by policy. The panel being unrouted at all was found this way (grep of the published bundle, not of the source) — the same class as `FirstPartyAnalyticsPanel`.
- [ ] Target languages, brand voice, approved sources and image licensing are placeholders; scheduled generation is disabled by default (`generation_enabled = 0`, and `approval_required` cannot be anything but `1`).
- [ ] With the default empty `approved_source_domains`, every source a topic creates is stored `pending`, so a queued job ships a prompt with **zero** approved sources. The list must be populated before generation is useful; the runner receives only sources that are both allowlisted and `verification_status='verified'`.
- [ ] No live AI credentials beyond Hermes on this host; drafts cannot be published without human approval (ADR-004, now column-enforced).
- [ ] Automatic topic discovery and reviewer notifications are not implemented.
- [ ] Select AI provider/model and approved research sources.
- [ ] Define brand voice and editorial templates from existing content.
- [ ] Define target languages and word-count defaults.
- [ ] Define image sourcing/generation provider and licensing rules.
- [ ] Configure reviewer roles and notification channels (ADR-004 forbids automatic approval/publication).

## Security (2026-12-03 review)

See `docs/security/SECURITY_REVIEW_2026-12.md` for evidence, file:line references and remediation order. Findings are tracked as RN-S1…RN-S30 and RN-D1…RN-D3.

- [ ] **RN-S1 CSRF.** *Fixed and live on staging 2026-12-04 (Worker version `0f867a14`).* `worker/src/request-security.mjs` gates every mutating request that carries `restnest_session` on an allowlisted `Origin`/`Referer`, falling back to `Sec-Fetch-Site`; the check runs once in the router so no handler can forget it. Verified in the local simulation (§13 of the review). Verified on the deployed bundle: foreign-origin cookie writes to `/admin/users` and `/admin/rows/guests` are 403 `origin_not_allowed`, a cookie write with no `Origin` is 403 `origin_missing`, a same-origin write still reaches auth (401) and a cookie-less login stays open. Remaining: remove the `X-CSRF-Token` header that CORS still advertises and nothing reads (`worker/src/index.ts:50`); extend the gate to `restnest_guest_session` if those routes ever gain privileges.
- [ ] **RN-S2.** Unauthenticated `/api/tables` returns 37 table row counts (live: 117 owners, 404 guests, 104 inquiries) plus raw D1 error text.
- [ ] **RN-S3.** `/api/properties` is `SELECT *` with no `status`/`hidden` predicate: live probe returned 2 `Draft` and 7 `hidden=true` rows, and a Draft is readable by slug. Owner-PII columns (`owner_email`, `owner_phone`, `street_address`, `license_number`) ship in the response shape; currently empty. Filtering exists only in `restnest-api.ts:61`.
- [ ] **RN-S4.** `worker/.wrangler/state/v3/**` is tracked and present on `origin/main`, including a 12 MB D1 snapshot with 1 password hash, 4 session token hashes, 123 guests and 117 owners. **This falsifies the earlier claim in this file that no secrets were included in the source import.** Untrack, purge history, then invalidate those sessions and that password.
- [ ] **RN-S21.** `VITE_REVALIDATE_SECRET` is a privileged shared secret read in browser code (`src/lib/revalidate.ts:13`). Unset today, so inert; any build that sets it publishes a cache-flush credential for the public site.
- [ ] **RN-S5.** `/media/*` is unauthenticated, reflects uploader-controlled `Content-Type`, and sends `ACAO: *` from the API origin.
- [x] **RN-S13 cookie `Secure`.** Closed in code 2026-12-04: `isSecure()` is deleted and `cookieSitePolicy()` derives `Secure` from the Worker's own request protocol, so `x-origin-scheme`/`x-forwarded-proto` no longer control it. `SameSite` is now `Lax` for the proxy topology (needs `X-Forwarded-Host`, added by `scripts/add-forwarded-host.sh`) and `None` only for genuine cross-origin clients. Live since 2026-12-04: a failed login on the deployed bundle sets no `Set-Cookie` at all, with forged `X-Origin-Scheme`/`X-Forwarded-Proto` headers present.
- [x] **RN-S28 public blog feed served Draft rows.** Found while porting the content automation, not in the 2026-12-03 sweep: the automation writes a `blog_posts` row with status `Draft`, and `GET /api/blog-posts` — public, unauthenticated, `ACAO: *` — had no status predicate at all, so a draft was readable by anyone from the list *and* by slug, on both origins. Closed in code 2026-12-04: published-only for anonymous callers, `drafts_included` in the payload so a client can tell which view it received, an admin's session cookie widening it, and a draft slug 404 for anonymous / 200 for admin. Live since 2026-12-04, measured on the public feed: 39 rows with 2 Drafts became 37 rows, all Published, and the two draft slugs went 404 while a published slug still returns 200. `scripts/deploy-worker.sh` fails the deploy if a Draft row reappears in the live feed.
- [x] **RN-S29 dead editorial transitions in the automation engine.** `admin-server`'s transition map omitted `REVISION_REQUESTED → DRAFT`, so the panel's Revise action could never succeed, and `FAILED_VALIDATION` had no outgoing edge at all — a draft rejected by the validator was permanently un-editable, which turns every bad model run into a dead row. `HUMAN_TRANSITIONS` now carries both, and `AUTOMATION_TRANSITIONS.READY_FOR_REVIEW` is the empty set so a runner cannot advance its own draft. Proven end to end by `scripts/qa-content-check.sh`.
- [ ] **RN-S30 — the content automation adds a second machine credential, and it is the reason generation is not a Worker job.** `HUDS_RUNNER_TOKEN` gates `POST /admin/content/jobs/claim` and `/jobs/:id/complete|fail` — a bearer secret, not a session, because the runner has no browser and the CSRF gate only covers cookie-bearing writes. Unset ⇒ **503**, so a deploy that forgets `wrangler secret put HUDS_RUNNER_TOKEN` cannot leave an open write path. Mitigating shape: the queue hands out prompts and accepts drafts only; it cannot approve, publish or read anything outside `content_*`, and the content tables stay out of `ADMIN_TABLES` so a generic column `PATCH` cannot set `status='PUBLISHED'`. Still open: the token is a static shared secret with no rotation or expiry path, it is not bound to a per-runner identity (any holder can claim every queued job), and rotating it means `wrangler secret put` plus rewriting the runner EnvironmentFile. See §13 of the review.
- [ ] **RN-S6 CORS/CSRF allowlist.** Ships `localhost:5173/4173` and the third-party `restnestnew.clubemkt.digital` origin with credentials enabled. Now load-bearing for RN-S1 as well: `csrfViolation` trusts the same set, so those origins are allowed to *write*, not just read.
- [ ] **RN-S7 / RN-S8 / RN-S9 / RN-S11.** `/auth/reset-password` unthrottled and `/auth/request-reset` has no per-email cap; admin reset returns the raw token; `/admin/storage/migrate`, `/admin/media`, `/api/tables` unthrottled; `auth_sessions` rows are never pruned.
- [ ] **RN-S10.** A failed `rate_limits` write makes login return HTTP 500, which locked the admin panel during the D1 free-tier write exhaustion on 2026-12-03.
- [ ] **RN-S12.** Worker holds `SUPABASE_SERVICE_ROLE_KEY` (legacy RLS bypass) and a copy is parked at `/root/.restnest-sr-key` (mode 600).
- [ ] **RN-S14.** `.gitignore:14` `.env` does not match `.env.production`, which is tracked (currently only `VITE_ENV`).
- [ ] **RN-S16.** `/api/properties/:id/access` issues an `access_token` that no route validates; password-protected properties are not actually gated.
- [ ] **RN-S22 / RN-S23 / RN-S24.** `/.htaccess` is served publicly (200, 3,992 bytes) with security headers nginx never applies; no CSP/XFO/XCTO/Referrer-Policy/Permissions-Policy/HSTS on any server block; origin answers on the bare IP (`:80`, `:8443`) bypassing Cloudflare, with `server_tokens` and `x-powered-by` disclosure.
- [ ] **RN-S15 / RN-S25 / RN-D3.** Legacy `restnest-react/` (156 tracked files) duplicates the admin app; ~45 unreachable `supabase.*` call sites remain compiled (one selects guest `wifi_password`/`emergency_contact`); `supabase.restnest.ca` is hardcoded in executing components and still an allowed image host. `BlogManager`'s delete and `BlogForm`'s save left that group on 2026-12-04 — they called the `null` client and failed silently in Worker mode. `PhotoManager` (14 `from()` calls: 11 on `property_images`, 3 on `properties`) and `PropertyForm` (amenities/locations/property_amenities reads) are the confirmed remaining ones in a build without `VITE_SUPABASE_*`.
- [ ] Dead `/api/admin/*` paths still sit in the SPA as fallbacks (`/api/admin/session`, `/api/admin/blog_posts`, `/api/admin/activities`, `/api/admin/seo_settings`, `/api/admin/properties`, `/api/admin/accounting/expenses`, and — since the analytics work — `/api/admin/analytics`, `/api/admin/analytics/today`, `/api/admin/analytics/entity` in `useAnalytics`) and no deployed server serves any of them. They are unreachable while `VITE_RESTNEST_API_ORIGIN` is baked into the build, but they are the reason a broken panel reads as an auth failure rather than a missing endpoint. Delete them or move them behind the Worker client in `src/lib/restnest-admin.ts` when each manager is ported. `useEntityAnalytics` is the one still on the old path with no Worker equivalent, so property/blog/experience drill-downs stay empty on D1 builds.
- [ ] `src/components/admin/FirstPartyAnalyticsPanel.tsx` is imported by nothing (the Analytics tab mounts `AnalyticsManager` instead), so it and its ADR-003 explainer are dead code that still builds into the bundle. Either route it — it is the panel the `sources`, `topEvents` and `thirdParty` fields of the overview payload were shaped for — or delete it.
- [ ] Add secret and repository-state scanning to CI, as `docs/security/SECURITY_AND_PRIVACY.md` §3 already requires.
- [ ] Confirm whether retaining production personal data in staging is an accepted exception or requires a masked dataset.

## Production release

- [ ] Production DNS/cutover and deployment remain approval-gated (ADR-005).
- [ ] D1 production cutover requires a separate explicit approval after functional parity and reconciliation (ADR-007).
- [ ] Existing `restnest.ca` production and Supabase database remain untouched until explicit approval.
