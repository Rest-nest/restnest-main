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
- [ ] **RN-S15 / RN-S25 / RN-D3.** Legacy `restnest-react/` (156 tracked files) duplicates the admin app; ~45 unreachable `supabase.*` call sites remain compiled (one selects guest `wifi_password`/`emergency_contact`); `supabase.restnest.ca` is hardcoded in executing components and still an allowed image host.
- [ ] Add secret and repository-state scanning to CI, as `docs/security/SECURITY_AND_PRIVACY.md` §3 already requires.
- [ ] Confirm whether retaining production personal data in staging is an accepted exception or requires a masked dataset.

## Production release

- [ ] Production DNS/cutover and deployment remain approval-gated (ADR-005).
- [ ] D1 production cutover requires a separate explicit approval after functional parity and reconciliation (ADR-007).
- [ ] Existing `restnest.ca` production and Supabase database remain untouched until explicit approval.
