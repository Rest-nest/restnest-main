# Database Evaluation and Migration Plan

**Status:** Draft specification — current state not yet verified against the private source repository.

This document supports ADR-001 in `DECISIONS.md`. It defines how the transactional database must be evaluated and migrated. It does not authorize a migration.

## 1. Non-negotiable constraints

- Preserve all business data: properties, amenities, experiences, inquiries, guests, owners, bookings, accounting, users and settings.
- Never invent, transform or discard production records as a shortcut.
- No production migration, deletion or schema rewrite without explicit user approval.
- No credential, token, production data dump or `.env` file may be committed.
- Hostaway remains authoritative for the booking/availability responsibilities it currently owns; do not derive or overwrite those values locally.

## 2. Current-state inventory (required before any decision)

Verify against `RestNestHQ/restnest`, not against assumptions in the PRD. Record evidence (file paths, commit SHAs, command output).

- [ ] Database provider, project/account, region and default branch configuration.
- [ ] Migration tool and full migration inventory (the PRD mentions roughly 37 migrations — verify the exact count and order).
- [ ] Tables, columns, constraints, indexes and foreign keys.
- [ ] Views, functions, triggers, extensions and stored procedures.
- [ ] Row Level Security policies and the roles they apply to.
- [ ] Supabase Auth dependencies: users, identities, sessions, callback URLs and role claims.
- [ ] Storage buckets (including the `stoarge` spelling lead), object references and public/private rules.
- [ ] Scheduled jobs, cron tasks, webhooks and queues.
- [ ] Environment variables and secrets names only — never their values.
- [ ] Application code that depends on PostgreSQL-specific SQL, transactions or RLS behavior.

Output of this phase must be a checked-in inventory and a risk register. An unauthenticated GitHub lookup is not evidence that the repository is empty.

## 3. Provider options to compare

| Option | Strengths | Risks / limits | Evidence required |
|---|---|---|---|
| Continue Supabase/PostgreSQL | Lowest change risk; existing RLS, auth, storage, functions and migrations remain valid | Vendor lock-in, cost, connection limits under Workers | Provider configuration and current usage inventory |
| PostgreSQL + Cloudflare Hyperdrive | Worker-native pooled connectivity to existing PostgreSQL | Hyperdrive is a connection layer, not a database or provisioning service; does not provide RLS/storage/auth by itself | Hyperdrive config test, latency and connection-pool results |
| Cloudflare D1 (SQLite) | Edge-native, low operational overhead, simple backup story | SQLite semantics are not PostgreSQL; RLS, extensions, some functions and migration syntax need rework; not a drop-in replacement | Compatibility matrix of every migration/query against SQLite |
| Hybrid | Keep transactional/accounting data on PostgreSQL, move read-heavy/edge data to D1/KV | More complexity, consistency and dual-write risk, unclear source of truth | Documented ownership boundary and consistency strategy |

Selection criteria: feature compatibility, transaction semantics, migration complexity, backup/PITR, cost, scaling, operations ownership, vendor lock-in, data residency and compliance.

## 4. Migration safety plan

Every migration must follow this sequence, in non-production first:

1. **Back up** the source database and storage objects; record backup ID, timestamp and restore test result.
2. **Dry run** against a restored copy using the exact migration scripts.
3. **Validate** row counts per table, foreign-key integrity, unique constraints and null constraints.
4. **Reconcile** bookings against Hostaway/authoritative records and accounting totals against the existing accounting source.
5. **Shadow validate** critical reads and workflows: public property pages, inquiry/booking flow, admin modules, OTP login, role checks and storage asset delivery.
6. **Test rollback** from backup and record the result and elapsed time.
7. **Approval gate** — present the evidence to the user; do not touch production without explicit approval.
8. **Production execution** only after approval, with a maintenance/change plan, monitoring and a documented rollback owner.

## 5. Definition of done for a migration

- Inventory and ADR-001 are approved.
- Dry-run, reconciliation, shadow-validation and rollback evidence are attached.
- No financial or booking discrepancy remains unexplained.
- Application configuration uses environment-specific values, with no hardcoded production URLs or secrets.
- `PROJECT_STATUS.md`, `CHANGELOG.md` and `KNOWN_ISSUES.md` are updated with actual results.
