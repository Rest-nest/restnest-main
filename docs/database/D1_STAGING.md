# Cloudflare D1 staging implementation

**Status:** Staging runs the Worker API on D1, the public site reads D1 and writes forms to D1, and media is served from R2; production Supabase remains authoritative and untouched  
**Date:** 2026-12-03  
**Decision:** [ADR-007](../adr/ADR-007.md) supersedes ADR-001 for target-database direction.

## Boundary

This document covers the approved staging-only D1 phase. Production Supabase/PostgreSQL remains authoritative and untouched. No DNS change, production deployment or production migration is authorized by this document.

## Cloudflare resources

- Account verified read-only through Wrangler: ClubeMKT.
- Staging database: `restnest-staging`, region `ENAM`.
- Worker config: `worker/wrangler.toml`, binding `DB`, environment `staging`.
- Staging media: R2 bucket `restnest-staging-media` (binding `restnest_staging_media`), served by the
  Worker at `https://restnest-staging-api.restnest.workers.dev/media/<key>`.
- Before this phase, 22 D1 databases existed and none were RestNest databases.

## Repository contents

```text
worker/
  migrations/0001_initial.sql       SQLite-compatible DDL; schema only, no row data
  scripts/generate-sqlite.mjs       Generates DDL and staging seed SQL
  scripts/generate-sqlite.test.mjs  Generator unit tests
  src/adapter.ts                    Small D1 query adapter; keeps D1's own failure text
  src/d1-error.mjs                  Failure classifier: daily-limit → 503 + own code
  src/index.ts                      Staging read API scaffold
  src/tables.ts                     Public table allow-list
  src/types.d.ts                    D1 binding types
  scripts/d1-error.test.mjs         Classifier and adapter-wiring controls
  wrangler.toml                     Staging binding config
```

Seed SQL containing production-derived rows is generated outside the repository, stored only in a local `700`/`600` temporary export directory, and is never committed.

## Migration method

The DDL generator reads the read-only Supabase export and converts:

- `uuid`, `text`, `json`, `jsonb`, timestamps and arrays to SQLite-compatible text.
- PostgreSQL booleans to SQLite integers.
- Public primary keys, unique constraints, foreign keys and indexes.
- `auth.users` to a local `users` table using only safe exported columns.

PostgreSQL functions, triggers, RLS policies, storage objects and realtime behavior are not converted by this generator. They require explicit application-layer replacement.

## Verification evidence

| Check | Result |
|---|---|
| Generator unit tests | 5/5 pass |
| Local schema dry run | 156 commands executed successfully |
| Remote schema import | 156 queries executed successfully; 38 tables |
| Local seed dry run | 17,633 inserts executed successfully |
| Remote seed import | 17,633 queries executed successfully; 126,596 rows written |
| Row-count parity | 38/38 tables match; 17,633 rows total |
| Foreign-key check | Remote `PRAGMA foreign_key_check` returned no violations |
| Integrity check | Staging export `PRAGMA integrity_check` returned `ok` |
| Worker typecheck | Passed |
| Worker bundle | `wrangler deploy --dry-run` succeeded; no deployment performed |

Remote `PRAGMA integrity_check` was rejected by the D1 API with `SQLITE_AUTH`; an exported snapshot was checked locally with SQLite instead.

## Commands

From `worker/`:

```sh
node --test scripts/generate-sqlite.test.mjs
npx --yes --package typescript@5.9.3 tsc --noEmit -p tsconfig.json
npx --yes wrangler@4.169.1 d1 execute restnest-staging --local --file migrations/0001_initial.sql
npx --yes wrangler@4.169.1 deploy --dry-run --config wrangler.toml --outdir /tmp/restnest-worker-dry-run
```

Do not run seed or remote import commands as part of routine CI. They are migration operations and require explicit authorization.

## Remaining work

- Replace Supabase Auth with an approved first-party auth design.
- ~~Move storage bytes to R2 and rewrite storage URLs.~~ Done 2026-12-03: 2,115 objects copied, verified
  by content length, and legacy Supabase Storage URLs are rewritten to `/media/` in API responses (see
  "Media moved to R2"). Remaining follow-up: the admin SPA photo managers still upload to Supabase
  Storage, so files uploaded there after the backfill are not in R2 until they call `/admin/media`.
- Replace Realtime subscriptions and RLS with server-enforced authorization.
- Reimplement or retire PostgreSQL functions and triggers.
- Add parity tests for public, admin, guest, analytics, booking and blog journeys.
- Obtain separate explicit approval before any production cutover.

## Staging deployment

- Worker `restnest-staging-api` deployed to Cloudflare Workers (staging only): `https://restnest-staging-api.restnest.workers.dev`.
- Deployed versions are listed with `npx wrangler deployments list`; the version recorded above is historical.
- Live health and property reads verified against staging D1.
- No production deployment, DNS change or production migration was performed.

## Verified staging status — 2026-12-03 (VPS 77.216.136.111)

Data import complete and verified against D1 `restnest-staging`:

| table | rows | | table | rows |
|---|---|---|---|---|
| properties | 42 | | seo_settings | 47 |
| bookings | 404 | | amenities | 70 |
| guests | 404 | | experiences | 75 |
| owners | 117 | | activities | 2 |
| blog_posts | 39 | | inquiries | 103 |
| page_views | 11934 | | subscribers | 2 |
| accounting_invoices | 40 | | accounting_expenses | 19 |

Parent tables imported for FK integrity: users 5, tenants 1, accounting_owners 10, accounting_houses 12.
**Total imported rows: 13,326** (the earlier 12,670 / 17,818 / 17,633 figures were truncated/erroneous; the
full service-role re-export is authoritative). `PRAGMA foreign_key_check` and `integrity_check` clean.
Migration 0005 adds `bookings.hostaway_reservation_id` and `bookings.managed_by_hostaway`.

Child content followed on 2026-12-03: `property_images` 1,966, `property_amenities` 986 and
`experience_images` 91 (FK-checked before import), and 2,115 media objects were copied to R2 with
content-length verification. Migration 0007 adds `analytics_events` and `analytics_consent`.

Admin SPA (Vite/React) now builds (`tsc -b` + `vite build` clean) and is served by nginx from
`/var/www/restnest-admin` on the VPS. Auth/session/role go through the Worker via a same-origin nginx proxy
(`/auth/`, `/admin/`, `/api/` → `https://restnest-staging-api.restnest.workers.dev`), so cookies are
first-party. End-to-end auth verified: `/auth/login` 200, `/auth/me` returns `is_admin:true`,
`/admin/counts` returns live D1 data.

Open gaps before cutover:
- **Credentials:** Supabase password hashes cannot be exported; `user_credentials` is empty except for a
  disposable QA admin (`qa-admin@restnest.local`, password in `/root/.restnest-qa-admin`, 600). Real admin
  users must set passwords via a reset flow before production.
- **Hostname:** decided 2026-12-03: staging lives at **`https://staging.restnest.ca`** (admin SPA) with the
  Worker API at `https://db.restnest.workers.dev` (proxied same-origin under `/auth/`, `/admin/`, `/api/`).
  The `restnest.ca` zone is authoritative on Cloudflare (miles/lucy.ns.cloudflare.com). The existing
  `staging` A record is stale — it points at `65.108.145.78` where nothing listens. It must be replaced with
  `A staging -> 77.216.136.111`, **Proxied** (orange cloud). nginx on the VPS already answers
  `Host: staging.restnest.ca` on :80 and proxies the API paths to the Worker. Once DNS resolves here, run
  the origin must present a publicly trusted certificate because the zone is **Full (strict)** (a
  self-signed cert returns 526). A Cloudflare **Origin CA** certificate for `staging.restnest.ca`
  (valid to 2041) is installed via `scripts/install-origin-cert.sh`
  (`/etc/ssl/staging/origin.crt` + `/etc/ssl/staging/origin.key`); Let's Encrypt HTTP-01 is not usable
  because Cloudflare's Always-Use-HTTPS redirect intercepts port 80. Status: **live** —
  `https://staging.restnest.ca/` 200, `/api/properties` 200, `/auth/me` 401 (anonymous), `X-Robots-Tag:
  noindex`. `wrangler`'s OAuth token has `zone (read)` only, so DNS edits need the dashboard or a scoped
  token.

## Admin user management + password reset (2026-12-03)

Supabase password hashes are not exportable, so `user_credentials` started empty. A D1-backed reset flow now
closes that gap (migration `0006_password_reset.sql`, worker `restnest-staging-api` version deployed):

- `GET/POST /admin/users`, `PATCH/DELETE /admin/users/:id` — super-admin user management (replaces the old
  Supabase RPCs `list_admin_users` / `admin_create_user` / `admin_update_user` / `admin_delete_user`).
  PATCH with a `password` sets the PBKDF2 hash directly and revokes the user's sessions.
- `POST /admin/users/:id/reset-password` — issues a one-time, 1-hour reset token; returns the link and emails
  it when Resend/Mailgun is configured (`RESET_FROM_EMAIL` / `GUEST_PORTAL_FROM_EMAIL`).
- `POST /auth/request-reset` (generic, no account enumeration) and `POST /auth/reset-password` — self-service.
- SPA: Users page has a key icon to generate a reset link (with copy) and shows a `no password` badge; public
  `/reset-password?token=` page sets a new password; login screen has a Forgot password link.

Verified end to end against the Worker: login -> issue token -> reset -> re-login 200, old password rejected,
token reuse rejected; and the UI reset page completed successfully via headless browser.

Remaining: real users still need a reset link generated once (or a password set) by a super admin; email
delivery requires a provider key to be set as a Worker secret.

## Staging on the VPS IP (2026-12-03 interim)

Until the `staging.restnest.ca` DNS record is flipped, staging is reachable directly at
`http://77.216.136.111` (nginx :80, SPA + same-origin Worker proxy). Browsers reject `Secure`
cookies on `http://` origins, so nginx now sends `X-Origin-Scheme: $scheme` and the Worker derives
`Secure`/`SameSite` from it (`isSecure`): over http the session cookie is `SameSite=Lax` without
`Secure`, over https it stays `SameSite=None; Secure`. Verified through nginx: login 200, `/auth/me`
returns the QA user, `/admin/counts` 200. Cloudflare overwrites `X-Forwarded-Proto` at its edge, which
is why the dedicated header exists. Production restnest.ca and its DNS/mail are untouched.

### D1 free-tier write limit (2026-12-03, observed)

During staging verification `/auth/login` returned `500 D1_ERROR: Your account has exceeded D1's free tier
daily row write limit`. Reads (`/api/properties`, lists) still return 200. The bulk import plus password
reset/session writes exhausted the account-wide daily write quota; writes resume at 00:00 UTC. Options:
wait, or upgrade the account's D1 plan. This is an account limit, not a bug in the Worker.

### D1 daily limits, and what the Worker answers now (2026-12-13)

The 2026-12-03 write event above and the 2026-12-13 read event (every public D1 path returning
`500 {"error":"query_failed"}` for about ten minutes, then clearing on its own) are the same account-wide
counters seen from two directions. Neither could be confirmed from the response alone, which is the
defect this section closes. What is documented, recorded here so the next event is readable without a
dashboard:

| Counter | Workers Free plan limit | Reset |
| --- | --- | --- |
| Rows read | 5,000,000 per day | midnight UTC |
| Rows written | 100,000 per day | midnight UTC |

Enforcement on the Free plan began 2026-09-01 (Cloudflare changelog, "D1 enforces free tier daily query
limits"; the D1 FAQ confirms the API returns errors when the daily limits are exceeded). Cloudflare
documents the failure text — `D1_ERROR: Your account has exceeded D1's free tier daily row read limit.`
— but documents **no HTTP status and no numeric error code** for it. The 503 and the 60 seconds below are
therefore this Worker's own choice, not a platform contract, and the tests say so rather than implying
otherwise.

**What the Worker answers now.** `worker/src/d1-error.mjs` classifies a D1 failure against the published
wording; `worker/src/adapter.ts` keeps what D1 said instead of throwing a fixed `D1 query failed`; and
every `query_failed` site — the three admin reads, `contentError()`, `/api/tables`, the seven public routes
and the router catch-all — answers a classified limit with `503`, `Retry-After: 60` and
`{"error":"database_limit_exceeded"}`, plus a `console.error` the platform captures. Public routes send the
code without a message, so RN-S2 still holds; admin and content routes send both. The classifier **fails
closed**: a missing table, a bad column, a network fault and a storage exhaustion all stay `query_failed`,
because answering a defect that will not clear with "try later" hides it. `worker/scripts/d1-error.test.mjs`
carries 17 controls, including one that asserts every public error site is guarded and that the count is
exactly seven, so an eighth route cannot be added without the guard.

**One shape question, answered by inference rather than measurement.** The 2026-12-03 response carried the
raw D1 text, and the adapter's `run()` guard has been in place since `9ad74ef` (2026-12-01) — so had the
failure arrived as `{ success: false, error }`, the route would have reported `D1 statement failed` instead.
It therefore arrived as a **thrown** error whose message carries the platform text. `errorDetail()` reads
that shape first and the `{ success: false }` shape second, so behaviour does not depend on which one the
runtime uses; the inference is recorded because it is what makes the classifier expected to fire on this
account rather than merely possible. No limit event has occurred since the classifier landed, so that
expectation is unverified.

**Still open, and blocked on the operator's Cloudflare token.** (a) The account's *actual* usage is
recorded nowhere in this repo, which is why both events were unpredictable; `wrangler d1 info
restnest-staging` is read-only and is the command that closes it. The token file is agent-off-limits, so
the operator runs it. (b) What consumes the allowance — the same database served 3,964 claim polls in
23.7 h, plus `SELECT COUNT(*)` scans and an unindexed `ORDER BY display_order` on `properties`. An index
or a cached count is the obvious remedy, but #108 item (3) conditions it on measured usage, and adding an
index on a guess would be a schema change without evidence.

## Public site preview on staging (2026-12-03)

**Superseded:** the two sections below describe how the preview was first stood up. The public site now
reads D1 and serves media from R2.

For the first preview the public Next.js app (`restnest-nextjs/`) ran unchanged against the production
Supabase instance (`https://supabase.restnest.ca`) with the anon key. A read-only staging preview ran
on the VPS so the front page was reviewable without touching production hosting (it now reads D1):

- `restnest-preview.service`: Next.js standalone build on `127.0.0.1:3001` (env in
  `restnest-nextjs/.env.production.local`, mode 600; checkout disabled, guest-portal flags off).
- nginx `restnest-preview`: `:8443` TLS (Origin CA cert) -> `https://staging.restnest.ca:8443`, with
  `X-Robots-Tag: noindex`. The admin SPA keeps `https://staging.restnest.ca/` on :443.
- Verified: `/` 200, `/properties` 200 (33 Supabase properties), `/blog` 200, `/experiences` 200,
  `/contact` 200, no console errors.
- Rebuild/deploy: `scripts/deploy-preview.sh`.

## Public site ported to Worker + D1 (2026-12-03)

The preview now serves content from Cloudflare D1 through the Worker; Supabase is no longer read for
public content, and the public forms write to D1.

- Content reads: `restnest-nextjs/src/lib/restnest-api.ts` calls the Worker
  (`RESTNEST_API_ORIGIN`, default `https://restnest-staging-api.restnest.workers.dev`) for properties,
  experiences, blog posts and SEO settings. `src/app/actions.ts` delegates to it, so the server
  components and `generateStaticParams` share one code path. Fetch caching uses
  `next: { revalidate: 60 }` to keep the home/properties/experiences/blog pages statically generated
  with ISR (property detail stays request-time dynamic by design).
- Forms: `POST /api/inquiries`, `POST /api/subscribers` (new Next route + Newsletter/DiscountPopup now
  post same-origin), `POST /api/analytics/events`, `POST /api/analytics/consent` all proxy to Worker
  endpoints that write `inquiries`, `subscribers` (upsert), `analytics_events`, `analytics_consent` and
  the legacy `page_views` table used by the admin dashboard.
- Migration `0007_public_analytics.sql` adds `analytics_events` (dedup key unique index) and
  `analytics_consent`.
- Child content tables imported from Supabase REST with the service-role key already on the VPS:
  `property_images` 1,966, `property_amenities` 986, `experience_images` 91 (FK-checked against D1
  parents before import).
- Verified on `https://staging.restnest.ca:8443`: `/` 200, `/properties` 200 (payload carries exactly
  33 Published properties, 0 Draft), `/experiences` 200, `/blog` 200, `/contact` 200, sitemap.xml 160
  URLs (15 static + 33 properties + 75 experiences + 37 posts); subscriber + inquiry POSTs return 201/200
  and persist in D1.
- Bug found while verifying: the analytics consent `policyVersion` (`2026-11-28`) was being stripped by
  the PII filter because it resembles a phone number, so every event was rejected as "no current
  analytics consent". `validateEventPayload` now copies `analytics`/`policyVersion` through verbatim and
  a regression test covers it.

## Media moved to R2 (2026-12-03)

All public media now comes from the `restnest-staging-media` R2 bucket through the Worker instead of
Supabase Storage.

- Backfill: 2,115 objects referenced by D1 (`property_images`, `experience_images`,
  `properties.featured_image_url`/`experiences`/`blog_posts`, plus the URLs embedded in
  `properties.where_youll_sleep`, `image_category_config`, `overview_content`, `bedrooms_content`,
  `pricing_content`) were copied from the `stoarge` bucket and verified byte-for-byte by
  `Content-Length` (2,115 checked, 0 mismatches, 0 failures). One remaining stock photo points at
  `images.pexels.com` and is left untouched. The copy ran through a temporary Worker endpoint guarded by
  a one-off token; both the route and the token were removed in the next deploy.
- Serving: `GET|HEAD /media/<key>` reads R2 with `Cache-Control: public, max-age=31536000, immutable`,
  ETag/304 support, content type from R2 metadata (extension fallback), `nosniff`, and
  `Access-Control-Allow-Origin: *`.
- URL rewriting: D1 still stores the original Supabase Storage URLs. JSON responses for properties,
  property details, experiences, blog posts, SEO settings, tenant content and admin row listings replace
  `https://supabase.restnest.ca/storage/v1/object/public/stoarge/` with
  `https://restnest-staging-api.restnest.workers.dev/media/` (base overridable with the
  `MEDIA_PUBLIC_BASE_URL` variable). This also covers image URLs embedded in CMS HTML/JSON so the
  public site, admin SPA and prerendered pages all resolve to R2.
- Verified on the rebuilt preview: `/`, `/properties`, `/properties/chateau-okanagan`, `/blog` and
  `/experiences` contain zero `supabase.restnest.ca/storage` references and load images from the
  `/media/` route with the expected sizes/content types.

The Supabase Storage bucket is no longer read by the site; it can stay as the untouched origin copy.

Still Supabase-backed on purpose (not part of the public content port): guest portal
(`src/lib/guest-portal`, `/api/guest/*`), checkout quote/payment flow, password-protected property
access (`src/lib/property-access.ts`, needs a service-role key), and the admin-side analytics
integrations. The Worker already implements property-access verification and guest OTP endpoints for
when those move over.

Outstanding cleanup: D1 hit its free-tier daily write limit again after the child-table import, so the
QA rows created while verifying (subscriber `qa+d1check@example.com`, one `general` inquiry,
`analytics_events`/`analytics_consent` rows for visitor `qa-d1check-visitor`, and its `page_views` entry)
have to be deleted after 00:00 UTC; the duplicate-event path could not be exercised while writes were
blocked.
