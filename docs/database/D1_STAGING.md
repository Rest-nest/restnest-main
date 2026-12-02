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
