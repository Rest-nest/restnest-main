# RestNest Decisions Register

**Version:** 1.1.0  
**Date:** 2026-11-27  
**Updated:** 2026-12-14 — D-013 (the public site's origin is resolved in one place; as of `#112`'s closure that sentence is measured, not aspirational — `grep -rl https://restnest.ca restnest-nextjs/src/app` returns nothing), D-014 (a stored canonical URL is a path, resolved against that origin — and the 47 staging rows now hold paths), D-015 (a migration prints its rollback file's path, not a live-fire command). Detailed evidence-backed ADRs are maintained in [`docs/adr/`](docs/adr/).

## Confirmed decisions

| ID | Decision | Status |
|---|---|---|
| D-001 | `Rest-nest/restnest-main` is the canonical destination repository. | Confirmed |
| D-002 | `RestNestHQ/restnest` is the private source repository to inspect and migrate from. | Confirmed |
| D-003 | Use `main` as the canonical destination branch. | Confirmed |
| D-004 | Deploy automatically to staging at `restnestnew.clubemkt.digital`. | Confirmed |
| D-005 | Keep existing `restnest.ca` production untouched until explicit approval. | Confirmed |
| D-006 | Production deployment and DNS/cutover require explicit approval. | Confirmed |
| D-007 | Investigate and recommend the database architecture; do not assume D1. | Confirmed |
| D-008 | Analytics integrations are GA4, Google Search Console, Meta Pixel and first-party tracking. | Confirmed |
| D-009 | AI content target is five article drafts per week. | Confirmed |
| D-010 | AI publishing requires human approval. | Confirmed |
| D-011 | Cloudflare D1 is the target transactional database; ADR-007 supersedes ADR-001 for target direction. Production cutover remains separately approval-gated. | Confirmed |
| D-012 | D1 migration is a staged application rewrite behind one Worker API; ADR-008 is proposed and requires explicit approval. | Proposed |
| D-013 | The public site's origin is resolved in exactly one place, `restnest-nextjs/src/lib/site-url.js`, from `NEXT_PUBLIC_SITE_URL` at build time. Its default is the production origin, so a build with no override is unchanged; `scripts/deploy-preview.sh` sets `https://staging.restnest.ca:8443` for the staging preview and validates the value with the module that consumes it. No page, layout, sitemap or schema block holds its own copy of the origin. | Confirmed |
| D-014 | A stored `seo_settings.canonical_url` holds a **path**, not an absolute URL, and `buildMetadataFromSEO` resolves it through `toAbsoluteUrl()` against D-013's `SITE_URL`. The column still accepts an absolute value — `toAbsoluteUrl` passes one through — so an operator who edits a row by hand keeps working. Rationale: a host and port baked into 47 rows is wrong the moment the preview moves, a path follows the build, and this is the same rule AGENTS.md §5 already states for canonical, sitemap and analytics URLs. | Confirmed |
| D-015 | A data-migration script prints the **path** to its own rollback file, never a runnable undo command. The command is available only behind `SHOW_ROLLBACK_COMMAND=1`, and the gate is asserted in `restnest-nextjs/src/lib/site-url.test.mjs`. Rationale: on 2026-12-13 the last line of a successful apply was a paste-ready rollback; 91 minutes later it was pasted and reverted 47 rows that had been correct, and the run that did the damage was indistinguishable from any other run. | Confirmed |

## Architecture decisions requiring investigation

### ADR-001 — Transactional database ([full ADR](docs/adr/ADR-001.md)) — superseded by ADR-007

Retained as the original evidence-backed evaluation. Its recommendation to stay on Supabase/PostgreSQL has been superseded for target architecture by ADR-007.

Evaluate:
- Existing Supabase/PostgreSQL continuation.
- Managed PostgreSQL with Cloudflare Hyperdrive.
- Cloudflare D1.
- Hybrid architecture where appropriate.

Compare:
- PostgreSQL feature compatibility.
- SQLite/D1 limitations.
- RLS, triggers, functions, views and transaction semantics.
- Connection management.
- Worker runtime compatibility.
- Migration complexity.
- Backups and point-in-time recovery.
- Cost and scaling.
- Operational ownership.
- Vendor lock-in.
- Data residency and compliance needs.

Important: Hyperdrive is a connection-pooling/connectivity layer for existing databases, not a database engine or database provisioning service. D1 is SQLite-based and is not a transparent PostgreSQL replacement.

No production migration until the ADR is reviewed and explicitly approved.

### ADR-002 — Public website consolidation ([full ADR](docs/adr/ADR-002.md))

Preferred direction: consolidate the public site on Next.js after mapping and testing feature parity. Keep the existing admin app unless a separate migration is justified.

### ADR-003 — Analytics source of truth ([full ADR](docs/adr/ADR-003.md))

First-party event collection is the platform's internal event source. GA4, Search Console and Meta remain external systems with their own definitions, sampling, attribution and reporting limits. Do not merge incompatible metrics without labeling.

### ADR-004 — AI publication control ([full ADR](docs/adr/ADR-004.md))

AI-generated articles require explicit human approval. No background job or model output may transition an article directly to approved or published.

### ADR-005 — Production release boundary ([full ADR](docs/adr/ADR-005.md))

Staging automation is authorized. Production deployment, DNS changes, cutover and production data migration require explicit approval.

### ADR-006 — Admin-owned content engine ([full ADR](docs/adr/ADR-006.md))

All blog-engine code lives in `admin-server/` under the admin application in `restnest-main`. The public Next.js site keeps read-side blog rendering and generic revalidation only.

### ADR-007 — Cloudflare D1 target database ([full ADR](docs/adr/ADR-007.md))

Accepted for staging implementation on 2026-12-01. D1 replaces the ADR-001 target direction. This is a rewrite, not a dump/restore: auth, storage, realtime, RLS, functions, triggers and PostgreSQL types need application-layer replacement. Staging data-level parity is verified; production cutover requires separate explicit approval. See [D1 staging notes](docs/database/D1_STAGING.md).

### ADR-008 — D1 application rewrite architecture ([full ADR](docs/adr/ADR-008.md))

Proposed — requires explicit approval. Defines the single Cloudflare Worker API, first-party auth, R2 storage, server-side authorization, realtime replacement, and function/trigger migration approach. See [rewrite plan](docs/database/D1_APPLICATION_REWRITE.md).
