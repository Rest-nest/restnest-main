# D1 admin API and change polling

**Status:** Staging implementation and live verification complete; broader admin
component migration remains open  
**Date:** 2026-12-02  
**Worker version verified:** `7992989d-231f-4252-8c5e-d004dd99d02e`  
**Database:** `restnest-staging` (`1c8786a0-bcd7-49f2-8b94-71f07c21324f`)

## Purpose

The Vite admin app previously talked to Supabase for authentication, table
reads, writes and Realtime. This change adds the D1 equivalents behind
`VITE_RESTNEST_API_ORIGIN`, while keeping Supabase as the default when the
variable is unset. Production behavior is unchanged.

## Worker endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/admin/counts` | Dashboard counts for properties, owners, guests and bookings |
| GET | `/admin/rows/:table` | Paged admin read with allowlisted tables and order columns |
| POST | `/admin/rows/:table` | Insert a row; generates `id`, `created_at`, `updated_at` when present |
| PATCH | `/admin/rows/:table/:id` | Update allowlisted columns and bump `updated_at` |
| DELETE | `/admin/rows/:table/:id` | Delete by `id` |
| GET | `/admin/changes` | Cursor poll for rows updated after `since` |

All endpoints require an authenticated admin session. Unauthenticated calls
return `401`; non-allowlisted tables return `403`.

### Type coercion

`/admin/rows` reads column metadata from `PRAGMA table_info`:

- integer/numeric/real columns receive numbers
- objects and arrays are JSON-stringified for text columns
- booleans become `1`/`0`

Column names are taken from table metadata and table names from an explicit
allowlist, so request data cannot inject identifiers.

## Change polling

D1 cannot push `postgres_changes`, so `GET /admin/changes` returns the ids and
`updated_at` values of rows changed after a cursor. `julianday()` is used for
comparison so timestamps stored as `+00:00` and `Z` compare chronologically.

The admin client uses `src/lib/restnest-poll.ts`:

- polls every 15 seconds
- skips requests while the tab is hidden
- backs off exponentially to 120 seconds after failures
- advances the cursor from the server's `now` value

`src/hooks/useAdminChanges.ts` chooses polling in Worker mode and keeps the
existing Supabase `postgres_changes` subscriptions in Supabase mode.

### Tables covered by the cursor

`properties`, `experiences`, `blog_posts`, `amenities`, `bookings`, `guests`,
`owners`, `owner_properties`, `accounting_*`, `guest_interests`, `locations`,
`seo_settings`, `subscribers`, `tenant_*`, `admin_user_roles`, `users`.

`activities`, `inquiries`, `property_images` and `experience_images` have no
`updated_at` column, so they are not observable by this cursor. Their hooks
still fetch on mount and after local writes.

## Admin client

On the deployed staging host nothing needs to be set: `src/lib/restnest-admin.ts`
defaults to `window.location.origin`, and nginx proxies `/auth/`, `/api/` and
`/admin/` to the Worker, so the SPA talks to its own origin — first-party cookies,
no CORS involved. To work against a Worker host directly, set:

```bash
VITE_RESTNEST_API_ORIGIN=https://restnest-staging-api.restnest.workers.dev
```

That second form is cross-origin, so the browser's origin has to be in the Worker's
`ALLOWED_ORIGINS`. Since RN-S6 (2026-12-07) that list on the deployed Worker holds
`https://staging.restnest.ca` only, which means **a local Vite dev server cannot use
it**: run the Worker locally and point the app at that instead (`worker/README.md`).
Do not add a dev origin to `worker/wrangler.toml` — that file deploys, and the list is
also the CSRF allowlist.

`src/lib/restnest-admin.ts` sends `credentials: 'include'`, and
`src/lib/admin-auth.ts` switches login, logout, session lookup and role lookup
to the Worker. In Worker mode:

- `POST /auth/login` sets `restnest_session` with `SameSite=None; Secure` when the
  client really is on another host; through the same-host proxy it stays `Lax`
- CORS echoes only the origins in `ALLOWED_ORIGINS`, with credentials
- non-admin users are logged out and rejected

`src/lib/supabase.ts` no longer throws at import time when Supabase variables
are absent; unmigrated features fail with a clear message instead of breaking
the whole bundle.

## Migrated admin hooks

`useProperties`, `useProperty`, `useBookings`, `useGuests`, `useOwners`,
`useAmenities`, `useExperiences`, `useBlogPosts`, `useInquiries`,
`useGuestInterests`, `useActivities`, `useSEOSettings`, `useAdminCounts`,
`useDashboardStats`, `usePropertyOrder`, `propertyOrder` persistence and the
accounting store (`useAccountingStore` / `AccountingSystem`).

Each keeps the Supabase path as a fallback and uses the Worker path only when
`VITE_RESTNEST_API_ORIGIN` is set.

## Verification evidence

Live checks against Worker version `7992989d-231f-4252-8c5e-d004dd99d02e`:

| Check | Result |
|---|---|
| Preflight from `http://localhost:5173` | `204` with allow-origin, allow-credentials and allowed methods |
| Disallowed origin | `204` without allow-origin |
| Login | `200`, cookie `HttpOnly; Path=/; Max-Age=604800; SameSite=None; Secure` |
| `GET /admin/counts` | properties 42, owners 117, guests 123, bookings 1 |
| `GET /admin/rows/properties` | total 42, first title `Chateau Okanagan` |
| `GET /admin/changes` from 2020 cursor | properties 5, guests 5, bookings 1, 0 errors |
| Create activity row | created with generated id and `created_at` |
| Update activity row | subject updated, `duration_minutes` coerced to number 5 |
| Delete activity row | deleted; verification rows 0 |
| Cleanup | users 5, credentials 0, temp roles 0, properties 42, invoices 40, expenses 19 |

Unauthenticated `/admin/counts`, `/admin/rows/guests` and `/admin/changes` return `401`.

The first two rows above were true of the 2026-12-02 bundle, when `worker/wrangler.toml`
listed `http://localhost:5173`. RN-S6 removed the dev origins, so that preflight now
answers `204` **without** allow-origin; the row is kept as the dated record of what was
measured then, not as a check that still reproduces.

## Tests and build

- Worker suite: 17/17 tests, including 5 change-cursor tests.
- Admin helper tests: 2/2 (`npm test`).
- Worker typecheck and Wrangler bundle dry-run pass.
- Admin production build passes, including with
  `VITE_RESTNEST_API_ORIGIN` set and no Supabase variables.

## Still open

- Admin components that still call Supabase directly: `PropertyForm`,
  `BlogForm`, `OwnerForm`, photo managers, `UsersManager`, guest-portal settings
  and analytics. The accounting store is migrated.
- Admin uploads now write to R2. `src/lib/media-upload.ts` (`uploadMediaFile`)
  posts files to the Worker `/admin/media` in Worker mode (Supabase Storage is
  the fallback) and is wired into the photo managers, the property/blog/owner
  forms, the guest-guide photo field and accounting invoices. The Worker stores
  the bytes in `restnest-staging-media` and returns the `/media/<key>` URL. The
  surrounding record writes in `PropertyForm`/`PhotoManager`
  (e.g. the `property_images` insert) still use the Supabase client and remain
  to be ported to `/admin/rows/:table`.
- Admin users/RPC management still uses Supabase functions.
- Cursor coverage for tables without `updated_at`.
- Realtime latency has not been measured against a real admin workload.
- Production cutover remains separately approval-gated.
