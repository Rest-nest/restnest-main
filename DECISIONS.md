# RestNest Decisions Register

**Version:** 1.1.0  
**Date:** 2026-11-27  
**Updated:** 2026-12-14 — D-018 (production `restnest.ca` moves off the Plesk box onto the RestNest VPS, **Supabase stays and zero data is migrated** — the cutover moves the origin only), D-019 (the main admin login account's email becomes `info@restnest.ca` — a single `auth.users` row, `user_id` intact so `admin_user_roles` survives), D-020 (production blog automation runs on a **new isolated prod D1** with its own Worker/R2, and the published article lands in the existing prod Supabase `blog_posts`), D-017 (public marketing pages take the brand's warm tokens and CSS-only pan/zoom, because the tokens were already the system in six files while `/management` alone shipped cool grays), D-013 (the public site's origin is resolved in one place; as of `#112`'s closure that sentence is measured, not aspirational — `grep -rl https://restnest.ca restnest-nextjs/src/app` returns nothing), D-014 (a stored canonical URL is a path, resolved against that origin — and the 47 staging rows now hold paths; **staging only** — production's own `seo.ts` emits the column verbatim, see `#116`), D-015 (a migration prints its rollback file's path, not a live-fire command), D-016 (production work is ported onto `RestNestHQ/restnest` as a reviewable patch, because that repo — not this one — is what `restnest.ca` runs on Plesk today; D-002 amended), D-004 amended (**twice-wrong**: the staging origin it named, `restnestnew.clubemkt.digital`, is another client's store on the shared ClubMKT box and was never ours — real staging is `https://staging.restnest.ca:8443` plus `https://staging.restnest.ca` on the `restnest` VPS; and deployment is authorized without approval but is **not** automatic, since `ci.yml` is 6 jobs with 0 deploy steps). D-021 (a second owner login created on production Supabase — executed 2026-12-16), D-022 (phase 7 settled 2026-12-16: Cloudflare = extend the existing token with Workers+D1+R2 scopes, no second token; hostnames = content.restnest.ca and media.restnest.ca as proposed, their DNS records created only after G6b closes the 48 h window; cadence = weekly batch of 3-5 topics per tick; panel = the Content Automation section is super_admin only), Detailed evidence-backed ADRs are maintained in [`docs/adr/`](docs/adr/).

## Confirmed decisions

| ID | Decision | Status |
|---|---|---|
| D-001 | `Rest-nest/restnest-main` is the canonical destination repository. | Confirmed |
| D-002 | `RestNestHQ/restnest` is the private source repository to inspect and migrate from. **Amended 2026-12-14: it is also the repository production `restnest.ca` is deployed from right now** (`main` at `1f09ce7`, 2026-12-14 10:59 +0300, onto Plesk + Phusion Passenger), not a frozen migration source — see `#116`. | Confirmed (amended) |
| D-003 | Use `main` as the canonical destination branch. | Confirmed |
| D-004 | Deploy to **staging** without asking; deploy nowhere else. **Amended 2026-12-14 — both halves of the original sentence were wrong.** (1) *The domain was never ours.* Staging is the VPS `restnest` (77.216.136.111) and its three surfaces: the public Next.js site on **`https://staging.restnest.ca:8443`** (nginx → `127.0.0.1:3001`, rebuilt by `scripts/deploy-preview.sh`, which pins `NEXT_PUBLIC_SITE_URL` to exactly that origin — read live 2026-12-14 17:49 CET: `/` 200 / 366,975 B (366,986 B one minute earlier — it is an ISR page, so expect byte drift and assert on the heading, not the size) and `/management` 200 / 100,284 B carrying the rebuilt page's `Vacation rental management, handled locally.`), the admin SPA and Worker routes on **`https://staging.restnest.ca`** (443), and **`https://restnest-staging-api.restnest.workers.dev`** (`/health` 200) with media on `https://media-staging.restnest.ca`. `https://restnestnew.clubemkt.digital` is **another client's store on the shared ClubMKT box**; `docs/security/SECURITY_REVIEW_2026-12.md` says so in terms ("nothing in this repo… **remove**"), RN-S6 (`615d284`) took it out of `ALLOWED_ORIGINS`, and it answers 500 at the apex / 404 on `/management` today. Leaving it named as this project's staging origin was a live hazard, not a stale label: it points a future deploy at somebody else's site. (2) ***Deployment is not automatic.*** `.github/workflows/ci.yml` has **6 jobs and 0 deploy steps** — the Worker job is explicitly `wrangler deploy --dry-run` — so a green push proves the tree and then stops; staging changes only when `scripts/deploy-preview.sh`, `scripts/deploy-worker.sh` or `scripts/deploy-admin.sh` is run on the VPS. The approval boundary itself is unchanged and still holds (D-005, D-006). | Confirmed (amended) |
| D-005 | Keep existing `restnest.ca` production untouched until explicit approval. | Confirmed |
| D-006 | Production deployment and DNS/cutover require explicit approval. | Confirmed |
| D-007 | Investigate and recommend the database architecture; do not assume D1. | Confirmed |
| D-008 | Analytics integrations are GA4, Google Search Console, Meta Pixel and first-party tracking. | Confirmed |
| D-009 | AI content target is five article drafts per week. | Confirmed |
| D-010 | AI publishing requires human approval. | Confirmed |
| D-011 | Cloudflare D1 is the target transactional database; ADR-007 supersedes ADR-001 for target direction. Production cutover remains separately approval-gated. | Confirmed |
| D-012 | D1 migration is a staged application rewrite behind one Worker API; ADR-008 is proposed and requires explicit approval. | Proposed |
| D-013 | The public site's origin is resolved in exactly one place, `restnest-nextjs/src/lib/site-url.js`, from `NEXT_PUBLIC_SITE_URL` at build time. Its default is the production origin, so a build with no override is unchanged; `scripts/deploy-preview.sh` sets `https://staging.restnest.ca:8443` for the staging preview and validates the value with the module that consumes it. No page, layout, sitemap or schema block holds its own copy of the origin. | Confirmed |
| D-014 | A stored `seo_settings.canonical_url` holds a **path**, not an absolute URL, and `buildMetadataFromSEO` resolves it through `toAbsoluteUrl()` against D-013's `SITE_URL`. The column still accepts an absolute value — `toAbsoluteUrl` passes one through — so an operator who edits a row by hand keeps working. Rationale: a host and port baked into 47 rows is wrong the moment the preview moves, a path follows the build, and this is the same rule AGENTS.md §5 already states for canonical, sitemap and analytics URLs. **Scope limit, measured 2026-12-14:** this is a rule about *this* codebase. Production's lineage (`RestNestHQ/restnest`) has no `toAbsoluteUrl` call in its `seo.ts:31` — it emits `seo?.canonical_url` raw — so a production `seo_settings` row must keep an absolute URL or the head loses its origin. See `#116`. | Confirmed (staging) |
| D-015 | A data-migration script prints the **path** to its own rollback file, never a runnable undo command. The command is available only behind `SHOW_ROLLBACK_COMMAND=1`, and the gate is asserted in `restnest-nextjs/src/lib/site-url.test.mjs`. Rationale: on 2026-12-13 the last line of a successful apply was a paste-ready rollback; 91 minutes later it was pasted and reverted 47 rows that had been correct, and the run that did the damage was indistinguishable from any other run. | Confirmed |
| D-016 | Work that must reach `restnest.ca` is **ported onto `RestNestHQ/restnest` as a reviewable patch and handed to the operator**, never delivered by pushing this repository's `main` or by opening a branch or commit in the private repo. Rationale (measured 2026-12-14): production is a separate active lineage — merge-base `ff83ddb`, theirs +10 commits, ours +219 — so pushing our `main` would overwrite ten commits of live production work rather than ship a page. The port is built and verified inside `/root/scratch`, offered as `git apply`, and paired with a read-only preflight (C1/C2) plus a reverse-apply rollback. Scope: locked by the owner for the 2026-12-14 analytics + `/management` candidate; the durable release path for the two lineages stays open as `#116`. Consequence measured 17:15 CET: the "operator" is a **third party** — neither this session nor the repository owner holds credentials for `157.180.15.83` — so choosing the hand-off route itself (forward the runbook, obtain access, or open a branch/PR in the private repo) is an owner decision, recorded as `F.0` of the candidate doc. | Confirmed (this release) |
| D-017 | Public marketing pages are styled from RestNest's **own warm token set** and animated with **CSS keyframes**, not with ad-hoc Tailwind grays or a JS tween. Concretely: surfaces use `#fbfaf7` / `#f7f3ec` / `#d2c7b7` / `#554d43` with gold `#ac9576`, display headings come from named constants (`revealHeading`, `displayH1`, `displayH2`, `displayH2Inverse`, `cardH3`) rather than repeated class strings, and full-bleed photo motion uses `.ken-burns` / `.ken-burns-reverse` in `globals.css` — `transform`-only keyframes that keep `scale ≥ 1.03` inside an `overflow: hidden` box, offset so two images never sweep in lockstep, and disabled under `prefers-reduced-motion`. Two consequences that are easy to miss: animating only `transform` is what keeps a pan composited instead of re-laid-out, and because SplitType masks each word in an `overflow: hidden` box a display heading tighter than `line-height: 1.2` clips Cormorant's descenders — hence `.management-heading .word { padding-bottom: .14em; margin-bottom: -.14em }`. Rationale (measured 2026-12-14): the warm tokens were already the de facto system in six files (`CheckoutPayment`, `PropertyGallery`, `HostawayCheckout`, `GuestAccountMenu`, `PropertyPasswordGate`, `guest.module.css`) while `/management` alone still shipped cool grays, so this is convergence on what the product already does rather than a new style. | Confirmed |
| D-018 | **Production moves off the Plesk box onto the RestNest VPS, and Supabase stays.** The cutover relocates the origin serving `restnest.ca` / `www` / `admin` only: the VPS runs a local checkout of `RestNestHQ/restnest` `main` `1f09ce7` plus the 8-file analytics + `/management` port patch (D-016), built in production mode, while all data — properties, owners, clients, guests, bookings, `blog_posts`, `page_views`, `seo_settings`, auth, `admin_user_roles` — remains on production Supabase with **zero migration**. Mail stays on Plesk (MX 10 fallback) and Plesk stays up as the warm rollback origin, so rollback is a DNS-only flip-back. Rationale (owner-confirmed 2026-12-14): the live site gains the analytics panel, the rebuilt `/management` page and the blog automation without re-plumbing a second active lineage, and the 42 live API routes keep working unchanged. Plan: `docs/operations/PRODUCTION_CUTOVER_TO_VPS_PLAN.md`; the flip itself is additionally gated on owner GO plus a scoped Cloudflare token (ADR-005). | Confirmed |
| D-019 | The **main admin login account's email** is set to `info@restnest.ca`. It is a single-row email change on production Supabase `auth.users` (dashboard edit or an explicitly authorized service-role statement), planned last, and the account's role survives because `admin_user_roles` keys on `user_id`, not email. Scoped deliberately to the login account only — no other account, sender identity or contact row changes. | Confirmed — **executed 2026-12-15** ahead of activation at the owner's direction (Supabase SQL editor); the prior holder of the address, a second `super_admin`, was renamed to `info-old@restnest.ca` first — nothing deleted, both roles intact |
| D-020 | Production blog automation runs on a **new, isolated production D1** — its own Worker, D1 database and R2 bucket, never the staging D1 — and the publish step writes the approved article into the existing production Supabase `blog_posts` table, which is what the live blog reads. Recommended publish path: the VPS prod runner POSTs to Supabase REST with the service key already in the prod env file, keeping production Supabase credentials in exactly one place; ADR-004 (human approval before publishing) is unchanged. | Confirmed |
| D-021 | A second owner login is created on production Supabase — email `hudsonargollo@gmail.com`, created via the dashboard (Auto Confirm) plus an `admin_user_roles` row inserted in the SQL editor, and verified by a working admin.restnest.ca login. The credential is typed by the owner in the dashboard UI only and never passes through any command, message or log. The panel native Add User path (`admin_create_user`, migration 20260715000000_admin_user_management.sql) was not exercised, so whether that migration is applied in production remains unverified. | Confirmed — **executed 2026-12-16**; admin login verified by the owner |
| D-022 | Phase 7 blog automation decisions, settled 2026-12-16: Cloudflare — extend the existing token with Workers + D1 + R2 scopes (no second token). Hostnames — `content.restnest.ca` (prod Worker origin) and `media.restnest.ca` (cookieless media host) as proposed; their DNS records are created only after G6b closes the 48 h post-flip window. Cadence — weekly batch, 3-5 topics per tick. Panel — the Content Automation section on the production admin SPA is visible to `super_admin` only. | Confirmed |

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
