# D1 application rewrite plan

**Status:** Proposed — requires explicit approval  
**Date:** 2026-12-01  
**Decision:** [ADR-008](../adr/ADR-008.md); complements [ADR-007](../adr/ADR-007.md).

This document converts the D1 target decision into an application rewrite plan. It is plan-only: no Cloudflare write, deployment, DNS change or production migration is authorized by this document.

## Current dependency surface

| Dependency | Evidence |
|---|---|
| Supabase client usage | 108 repository files reference Supabase |
| Next.js API routes | 23 files under `restnest-nextjs/src/app/api` |
| Supabase Auth methods | `getUser`, `getSession`, `onAuthStateChange`, `signInWithPassword`, `signOut` |
| Supabase Storage references | 21 references; bucket name `stoarge` is intentional |
| Supabase Realtime | 10 files |
| RPC calls | 11 distinct RPC names |
| Application `jsonb` columns | 6 |
| Public PostgreSQL functions | 19 |
| Public triggers | 14 |
| Staging data parity | 38/38 tables, 17,633 rows |

Environment variables currently include `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_AUTOMATION_API_ORIGIN`, `SUPABASE_PUBLIC_OBJECT_SEGMENT` and `SUPABASE_PUBLIC_RENDER_SEGMENT`.

## RPC replacement map

| RPC | Replacement |
|---|---|
| `admin_create_user` | Worker admin user-management service with password hashing and role assignment |
| `admin_update_user` | Worker admin user-management service |
| `admin_delete_user` | Worker admin user-management service with audit and safety checks |
| `list_admin_users` | Worker admin read service |
| `is_full_admin` | Worker authorization helper |
| `allow_guest_login_attempt` | Worker rate-limit service using D1 |
| `consume_guest_login_challenge` | Worker guest OTP service using D1 |
| `allow_property_access_attempt` | Worker rate-limit service using D1 |
| `set_property_password` | Worker property-protection service using approved password hashing |
| `verify_property_password` | Worker property-protection service using constant-time verification |
| `refresh_analytics_daily_aggregates` | Worker analytics service or scheduled job |
| `exec_sql` | Remove from application; use migrations and explicit admin tooling only |

## Trigger and function replacement map

| Database object | Replacement |
|---|---|
| `update_updated_at_column` and variants | Set `updated_at` in Worker service methods |
| `update_daily_stats` | Analytics ingestion or scheduled aggregation job |
| `sync_ledger_expense_from_invoice` | Accounting service transaction in Worker |
| `update_featured_image_url` | Property service logic on insert/update |
| `update_property_featured_on_image_add` | Property image service logic |
| `update_tenant_page_content_updated_at` | Service method sets timestamp |
| `update_tenants_updated_at` | Service method sets timestamp |
| `seed_home_page_content` | Migration/seed script or tenant onboarding job |
| `get_tenant_page_section` | Worker read service with JSON parsing |
| `update_tenant_page_section` | Worker write service with JSON validation |
| `search_all_tables` | Dedicated search service or D1 FTS; do not expose arbitrary SQL |
| `verify_property_password` | Worker property-protection service |
| `set_property_password` | Worker property-protection service |

## JSON column handling

| Table | Column | Handling |
|---|---|---|
| `owners` | `documents` | Validate and store as JSON text |
| `properties` | `owner_documents` | Validate and store as JSON text |
| `properties` | `image_category_config` | Validate and store as JSON text |
| `properties` | `where_youll_sleep` | Validate and store as JSON text |
| `subscribers` | `metadata` | Validate and store as JSON text |
| `tenant_page_content` | `content` | Validate and store as JSON text; preserve section keys |

## Storage migration

1. Inventory objects in both Supabase buckets, including the `stoarge` bucket.
2. Create an R2 bucket and migration mapping table.
3. Copy bytes with checksum verification.
4. Rewrite public URLs or provide a compatibility redirect.
5. Upload new media through signed R2 URLs from the Worker.
6. Keep the `stoarge` source name in migration records even if the R2 bucket uses a clearer name.

The production export contains bucket metadata only; file bytes still require source access.

## Auth migration

1. Export safe user columns only; password hashes are unavailable.
2. Create first-party users in D1.
3. Send password-reset or invitation links.
4. Migrate admin roles.
5. Reimplement guest OTP, rate limits and sessions.
6. Reimplement property-password protection.
7. Add MFA or recovery only if approved separately.

## API migration order

1. Read APIs: properties, locations, amenities, experiences, blog posts, tenant content.
2. Guest APIs: request code, verify, account, history, payments, support, services.
3. Inquiry and Hostaway proxy APIs.
4. Admin auth and user management.
5. Admin property, experience, blog, booking and accounting APIs.
6. Analytics and content-engine APIs.
7. Revalidation and SMS/webhook endpoints.

## Realtime replacement

| Surface | Proposed replacement | Notes |
|---|---|---|
| Guest stay updates | Polling every 30-60 seconds | Simplest staging replacement |
| Admin dashboard updates | Polling or SSE | Avoid Durable Objects initially |
| Content publication | On-demand revalidation | Already supported by Next.js |
| Booking status | Polling with Hostaway as source of truth | Do not invent status locally |

## Verification plan

- Unit tests for authorization, password hashing, OTP expiry and rate limits.
- Integration tests for every Worker route.
- Row-count and checksum checks after each migration.
- Foreign-key and integrity checks after writes.
- Booking and accounting reconciliation against authoritative records.
- Storage checksum comparison.
- Security review for cookies, CSRF, CORS, rate limits and input validation.
- E2E tests for guest, admin, inquiry, booking and blog journeys.
- Rollback test with documented duration.

## Open decisions

- Approve first-party auth and session cookie model.
- Approve R2 bucket naming and public delivery method.
- Approve realtime latency targets.
- Approve whether analytics/content APIs move to the Worker in phase 1 or remain in Next.js temporarily.
- Approve storage migration source access.
- Approve production cutover window separately.
