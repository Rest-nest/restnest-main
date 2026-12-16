# Analytics recorder — production spec (the `page_views` writer)

Status: **spec for owner GO** · 2026-12-16. The admin Analytics panel is live and reads production Supabase `page_views`; this spec adds the missing writer. Nothing here is executed.

## The problem, measured

- The admin SPA's Analytics section reads `page_views` directly (`useAnalytics`, `useFirstPartyAnalytics`) with columns `viewed_at, visitor_id, session_id, page_path, page_title, referrer, duration_seconds, country, city, entity_type, entity_id`.
- A full grep of `/root/restnest-prod/restnest-nextjs/src` finds **zero references to `page_views`** — the production public site (old Plesk build and the VPS build alike, same tree) has no writer. The panel therefore shows stale rows or nothing.

## Preflight (owner, SQL editor, read-only, no secrets)

1. Confirm the table shape: `select column_name from information_schema.columns where table_name = 'page_views' order by ordinal_position;`
2. Confirm the read path: if the panel shows an error rather than empty data, RLS may block reads for the admin session — that is a policy decision (add a select policy for authenticated admins), listed below.
3. Baseline count: `select count(*) from page_views where viewed_at > now() - interval '1 day';`

## Design — two pieces, both inside `/root/restnest-prod/restnest-nextjs`

### 1. Server route `POST /api/analytics/pageview`

- New route `src/app/api/analytics/pageview/route.ts`, Supabase client using `SUPABASE_SERVICE_ROLE_KEY` (already in the prod env) — writes bypass RLS, and the anon key gains no write surface.
- Accepted payload: `page_path`, `page_title`, `referrer`, `visitor_id`, `session_id`, `entity_type`, `entity_id`, `duration_seconds` (optional). The server stamps `viewed_at = now()` and fills `country`/`city` from the Cloudflare `CF-IPCountry`/`CF-IPCity` headers nginx already forwards (realip is configured); no IP is stored.
- Validation: types checked, path strings capped in length, a small bot-user-agent blocklist, unknown fields dropped. Returns 204.
- Schema drift guard: inserts only the intersection of the payload with the preflight's confirmed column list — if a column does not exist, it is skipped rather than erroring.
- Entity mapping done server-side: `/properties/<slug>` → `property` / slug; `/blog/...` → `blog`; everything else plain pages.

### 2. Client beacon `AnalyticsBeacon`

- New component mounted once in the root layout beside the GA4/Facebook scripts.
- On each route change it sends `page_path` (from the router), `page_title` (`document.title`), `referrer` (`document.referrer`), `entity_type`/`entity_id` parsed from the path.
- `visitor_id` and `session_id` are two random UUIDs kept in `localStorage` (session rotated per browser session) — exactly what the panel groups by; no cookies, no personal data.
- Transport: `fetch` with `keepalive` (sendBeacon fallback), fire-and-forget; `duration_seconds` sent on `pagehide` as a final beacon. No blocking, no retries.

## Deployment and verification

- Apply as a reviewable patch to the prod tree (D-016 pattern): 2 new files + a one-line mount in `layout.tsx`; `git apply --check` on a clean worktree; build in `/root/scratch` first; reverse-apply is the rollback; restart `restnest-prod`.
- Rehearsal: run the route against a local fake Supabase client (the established sim pattern) before the live apply.
- G4 parity note: the gate will flag the new `/api/analytics/pageview` route — record it as an expected delta class, not a regression.
- After deploy: curl the route with a test payload (expect 204), then the owner's `count(*)` query increases by exactly one — the service outcome is the verification. The panel's today view should tick up, and a property page should accrue its own entity row.
- Journal/nginx logs clean; the route answers 204 even if Supabase is briefly down (error logged server-side, never thrown to the visitor).

## Rollback

- Reverse the patch and restart the unit; the route and beacon disappear with the change. Inserted rows are additive data — optionally delete the test rows in the SQL editor.

## Open decisions for the owner

1. Read policy: if preflight step 2 shows RLS blocking the panel's reads, approve a select policy for authenticated admin roles.
2. Historical backfill: optionally a one-off script to rebuild past views from nginx access logs (separate from this spec).
3. Privacy line: the beacon stores only two random UUIDs — decide whether the privacy page should mention it (one sentence).
