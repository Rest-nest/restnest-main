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
  **What still gates it: the Worker deploy.** `https://staging.restnest.ca/admin/analytics/overview` returns 404 `{"error":"not_found"}` on the published bundle, so the tab stays empty until `bash scripts/deploy-worker.sh` runs with a Cloudflare API token (the RN-S1 blocker). Verification so far is local: `bash scripts/qa-analytics-check.sh` → 49 probes green against the miniflare simulation, with disposable QA identities and every `qa-*` row deleted afterwards. Whether migration `0007` is applied to the **live** staging D1 stays unverified from here; the endpoint reports it in `meta.errors` after the deploy, which is exactly what that field is for.
- [ ] Analytics migrations are not applied to a live database; endpoint behaviour is verified only by unit tests and builds.
- [ ] Consent banner and API are implemented; purge functions exist but are not scheduled. Legal requirements and the retention window remain unconfirmed.
- [x] The hardcoded Meta Pixel ID was removed from both public sites; legacy tracking is disabled until it is replaced by the consent-gated Next.js implementation.
- [ ] Retry deduplication is implemented in code but its migration is not applied; booking-funnel and revenue reconciliation remain open.
- [ ] Define metric semantics with business stakeholders (ADR-003 establishes first-party as internal source of truth).
- [ ] Confirm consent requirements and retention.
- [ ] Define revenue and occupancy formulas against accounting and booking data.
- [ ] Confirm attribution model and any available ad spend sources.

## AI content

- [ ] **Blog automation is unreachable on staging for three stacked reasons, not one.** (1) Every automation call goes through `automationFetch`, which in D1 mode first fetches `/api/admin/session` — 404 `{"error":"not_found"}` on `staging.restnest.ca` and 404 (Next not-found HTML) on the `:8443` preview, and **nothing serves it**: the SPA has 9 callers, `restnest-nextjs/src/app/api/admin/` has no `session` route, and the Worker has no `/api/admin/*` route at all. It then sends `Authorization: Bearer <token>`, and the only token the D1 flow could produce is a Worker session cookie — the engine accepts nothing else. (2) `VITE_AUTOMATION_API_ORIGIN` has no deliberate default and is not baked into the staging admin build, so even past the session step it throws `AutomationApiError` 503. (3) The engine that owns `/api/admin/content/{topics,articles,generate,generate-weekly,settings}` is `admin-server/`, which is neither built nor running — no systemd unit, nothing listening besides nginx (80/443/8443) and `next-server` (127.0.0.1:3001) — and its own `requireAdmin()` (`admin-server/src/admin.ts:21`) needs `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` and validates a **Supabase** JWT, so a D1 login cannot authenticate to it as written. Its tables are missing too: `content_topics` and `content_research_sources` are absent from the 37 tables `/api/tables` lists. Wiring order matters: port the engine's auth to the Worker session, or move the routes into the Worker under `/admin/content/*`. The panel would then still only show mock drafts, because generation is the labelled deterministic mock with `generation_enabled` default `false` (ADR-004 forbids automatic publication).
- [ ] Target languages, brand voice, approved sources and image licensing are placeholders; scheduled generation is disabled by default.
- [ ] No live AI credentials: drafts come from a labelled deterministic mock and cannot be published without human approval.
- [ ] Automatic topic discovery and reviewer notifications are not implemented.
- [ ] Select AI provider/model and approved research sources.
- [ ] Define brand voice and editorial templates from existing content.
- [ ] Define target languages and word-count defaults.
- [ ] Define image sourcing/generation provider and licensing rules.
- [ ] Configure reviewer roles and notification channels (ADR-004 forbids automatic approval/publication).

## Security (2026-12-03 review)

See `docs/security/SECURITY_REVIEW_2026-12.md` for evidence, file:line references and remediation order. Findings are tracked as RN-S1…RN-S27 and RN-D1…RN-D3.

- [ ] **RN-S1 CSRF.** *Fixed in code 2026-12-04, not live until the Worker is redeployed.* `worker/src/request-security.mjs` gates every mutating request that carries `restnest_session` on an allowlisted `Origin`/`Referer`, falling back to `Sec-Fetch-Site`; the check runs once in the router so no handler can forget it. Verified in the local simulation (§13 of the review). Remaining: publish with `bash scripts/deploy-worker.sh`, which also asserts the live 403 probes; remove the `X-CSRF-Token` header that CORS still advertises and nothing reads (`worker/src/index.ts:50`); extend the gate to `restnest_guest_session` if those routes ever gain privileges.
- [ ] **RN-S2.** Unauthenticated `/api/tables` returns 37 table row counts (live: 117 owners, 404 guests, 104 inquiries) plus raw D1 error text.
- [ ] **RN-S3.** `/api/properties` is `SELECT *` with no `status`/`hidden` predicate: live probe returned 2 `Draft` and 7 `hidden=true` rows, and a Draft is readable by slug. Owner-PII columns (`owner_email`, `owner_phone`, `street_address`, `license_number`) ship in the response shape; currently empty. Filtering exists only in `restnest-api.ts:61`.
- [ ] **RN-S4.** `worker/.wrangler/state/v3/**` is tracked and present on `origin/main`, including a 12 MB D1 snapshot with 1 password hash, 4 session token hashes, 123 guests and 117 owners. **This falsifies the earlier claim in this file that no secrets were included in the source import.** Untrack, purge history, then invalidate those sessions and that password.
- [ ] **RN-S21.** `VITE_REVALIDATE_SECRET` is a privileged shared secret read in browser code (`src/lib/revalidate.ts:13`). Unset today, so inert; any build that sets it publishes a cache-flush credential for the public site.
- [ ] **RN-S5.** `/media/*` is unauthenticated, reflects uploader-controlled `Content-Type`, and sends `ACAO: *` from the API origin.
- [x] **RN-S13 cookie `Secure`.** Closed in code 2026-12-04: `isSecure()` is deleted and `cookieSitePolicy()` derives `Secure` from the Worker's own request protocol, so `x-origin-scheme`/`x-forwarded-proto` no longer control it. `SameSite` is now `Lax` for the proxy topology (needs `X-Forwarded-Host`, added by `scripts/add-forwarded-host.sh`) and `None` only for genuine cross-origin clients. Live deploy still pending.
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
