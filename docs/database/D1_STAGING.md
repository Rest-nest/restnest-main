# Cloudflare D1 staging implementation

**Status:** Data-level staging parity verified; application integration pending  
**Date:** 2026-12-01  
**Decision:** [ADR-007](../adr/ADR-007.md) supersedes ADR-001 for target-database direction.

## Boundary

This document covers the approved staging-only D1 phase. Production Supabase/PostgreSQL remains authoritative and untouched. No DNS change, production deployment or production migration is authorized by this document.

## Cloudflare resources

- Account verified read-only through Wrangler: ClubeMKT.
- Staging database: `restnest-staging`, region `ENAM`.
- Worker config: `worker/wrangler.toml`, binding `DB`, environment `staging`.
- Before this phase, 22 D1 databases existed and none were RestNest databases.

## Repository contents

```text
worker/
  migrations/0001_initial.sql       SQLite-compatible DDL; schema only, no row data
  scripts/generate-sqlite.mjs       Generates DDL and staging seed SQL
  scripts/generate-sqlite.test.mjs  Generator unit tests
  src/adapter.ts                    Small D1 query adapter
  src/index.ts                      Staging read API scaffold
  src/tables.ts                     Public table allow-list
  src/types.d.ts                    D1 binding types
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
- Move storage bytes to R2 and rewrite storage URLs.
- Replace Realtime subscriptions and RLS with server-enforced authorization.
- Reimplement or retire PostgreSQL functions and triggers.
- Add parity tests for public, admin, guest, analytics, booking and blog journeys.
- Obtain separate explicit approval before any production cutover.

## Staging deployment

- Worker `restnest-staging-api` deployed to Cloudflare Workers (staging only): `https://restnest-staging-api.hudsonargollo2.workers.dev`.
- Version ID: `e78d8ec4-35fd-4203-b517-280cf69f6406`.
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

Admin SPA (Vite/React) now builds (`tsc -b` + `vite build` clean) and is served by nginx from
`/var/www/restnest-admin` on the VPS. Auth/session/role go through the Worker via a same-origin nginx proxy
(`/auth/`, `/admin/`, `/api/` → `https://restnest-staging-api.restnest.workers.dev`), so cookies are
first-party. End-to-end auth verified: `/auth/login` 200, `/auth/me` returns `is_admin:true`,
`/admin/counts` returns live D1 data.

Open gaps before cutover:
- **Credentials:** Supabase password hashes cannot be exported; `user_credentials` is empty except for a
  disposable QA admin (`qa-admin@restnest.local`, password in `/root/.restnest-qa-admin`, 600). Real admin
  users must set passwords via a reset flow before production.
- **Hostname:** `restnestnew.clubemkt.digital` is NOT free — it currently serves a different ClubeMkt
  Laravel/Livewire app ("WebKit by ClubeMkt") and the `clubemkt.digital` zone is not accessible from the
  RestNest Cloudflare account (only `restnest.ca` is). A staging hostname must be chosen and its Cloudflare
  origin pointed at the VPS (or a new subdomain under `restnest.ca` created). No DNS change was made.
