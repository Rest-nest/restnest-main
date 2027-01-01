# RestNest Implementation Roadmap

**Version:** 1.1.0  
**Status:** Updated 2027-01-01 15:39 UTC (the D-035 merged tree is published to `staging.restnest.ca` with three agreeing shas per file and a no-drift route fingerprint; production untouched) and 2026-12-22 15:04 UTC: their three `RestNestHQ` guest-portal commits are synced into this lineage with authorship intact and content parity measured (`--diff-filter=D` = 0), D-022's super_admin-only Content Automation rule is enforced and browser-walked (`3c0664f`, D-033), and the staging bundle that carries Owner CRM + Content Automation + Analytics is published and hash-gated (`20261222T145136Z`, disk == edge). Per-feature readiness is in `CHANGELOG.md`/`KNOWN_ISSUES.md`: automation and analytics are ready on staging, analytics ships empty values and one dead panel, and all three are blocked in production by the same thing — the Plesk vhost proxies neither `/admin/*` nor `/crm/*` and `restnest.ca/owners` is 404 (`#179`). **Production publication stays owner-gated** (D-013/D-031: the overlay gate must print `OVERLAY GATE PASS` before any write, `GO=PROD-OVERLAY-GO` required). ADR-007 remains accepted for staging D1 implementation.

## Phase 0 — Access, inventory and baseline

- Authenticate to source and destination GitHub repositories.
- Verify repository identity, branches, permissions and history.
- Inspect working tree and current destination state.
- Inventory apps, packages, services, dependencies and build commands.
- Inventory environment variables without exposing values.
- Inspect database migrations and schema.
- Map current routes, admin modules and user roles.
- Inventory external integrations.
- Establish baseline build, lint, typecheck and tests.
- Capture current staging/production topology without changing production.

**Exit:** Verified repository map, risk register, baseline report and initial project status.

## Phase 1 — Architecture and database decisions

- Document current architecture.
- Compare D1, PostgreSQL + Hyperdrive and other viable options.
- Assess compatibility with existing PostgreSQL/Supabase features.
- Document target public/admin architecture.
- Define environment configuration strategy.
- Record ADRs.
- Obtain approval for high-impact architecture or data changes.
- ADR-007 accepted: Cloudflare D1 is the target database for a staged rewrite; ADR-001 is retained as the superseded evaluation.
- ADR-008 proposed: single Worker API, first-party auth, R2 storage, server-side authorization, realtime replacement, and function/trigger migration.
- ADR-002 (public-site consolidation) still requires approval.

**Exit:** Approved architecture decisions and migration strategy. Staging D1 direction approved; production cutover not approved.

## Phase 2 — Repository foundation and CI

- Establish consistent scripts and checks.
- Add or refine CI.
- Configure branch protections where permitted.
- Establish staging deployment workflow.
- Centralize environment-specific configuration.
- Add baseline monitoring and error reporting.

**Exit:** Reproducible build and safe staging deployment.

## Phase 3 — Public website modernization

- Audit legacy and Next.js public implementations.
- Map route and feature parity.
- Consolidate public experience on Next.js only after parity tests.
- Preserve SEO and redirects.
- Verify property, destination, experience and journal pages.
- Validate mobile, accessibility and performance.

**Exit:** Staging public site passes parity and acceptance checks.

## Phase 4 — Admin and core operations

- Preserve admin functionality.
- Audit properties, amenities, experiences, inquiries, guests, owners, bookings, accounting, users and settings.
- Fix critical defects.
- Improve permissions, validation and audit logs.
- Verify Hostaway and guest authentication workflows.

**Exit:** Critical operational journeys verified in staging.

## Phase 5 — Database and infrastructure migration (staging verified; cutover gated)

- Back up.
- Dry-run.
- Migrate non-production data. **Done for staging D1: 38/38 counts, 17,633 rows.**
- Validate records and relationships. **Done at data level: foreign-key and integrity checks clean.**
- Replace Supabase Auth, Storage, Realtime, RLS, RPC, functions, triggers and `jsonb` behavior.
- Reconcile financial and booking data.
- Test rollback.
- Conduct shadow validation.
- Request explicit production migration approval before production changes.

**Exit:** Approved and verified data migration with rollback evidence. Staging data parity is achieved; application parity and cutover are not.

## Phase 6 — Analytics foundation

- Event taxonomy and versioning.
- Consent model.
- First-party collector.
- Event validation and deduplication.
- Storage and aggregation.
- Attribution model.
- GA4, GSC and Meta integration foundations.

**Exit:** Verified first-party event collection and integration sync in staging.

## Phase 7 — AI Content Engine foundation

- Content schema.
- Editorial calendar.
- Topic discovery.
- Research and source storage.
- AI provider abstraction.
- Generation jobs and cost tracking.
- Draft validation.
- Approval workflow.

**Exit:** Draft pipeline generates five draft candidates per week without publishing automatically.

## Phase 8 — Admin analytics and content interfaces

- Executive analytics dashboard.
- Traffic, acquisition and property analytics.
- Booking funnel and revenue reporting.
- Content Engine dashboard.
- Review queue and editor.
- Approval, revision and scheduling UX.
- Integration settings and status.

**Exit:** Admin can review analytics and manage article drafts end to end.

## Phase 9 — Publication, SEO and content measurement

- Approved article publishing.
- Sitemap and cache revalidation.
- Structured data and metadata.
- Article-level analytics.
- Search Console reporting.
- Content-to-property and content-to-booking attribution.

**Exit:** Approved content can publish and its performance can be measured.

## Phase 10 — Hardening and acceptance

- Unit, integration and E2E tests.
- Security review.
- Accessibility review.
- Performance review.
- Data reconciliation.
- Backup and restore test.
- Failure/retry testing.
- Operational documentation.

**Exit:** Release candidate meets acceptance criteria.

## Phase 11 — Staging soak and user acceptance

- Deploy to staging — a manual script run on the `restnest` VPS today (`scripts/deploy-preview.sh` / `deploy-worker.sh` / `deploy-admin.sh`); adding a CI deploy step is still open (D-004 amended 2026-12-14, `ci.yml` has 0 deploy steps).
- Owner CRM demo parity (D-028, staging only) — **complete on staging, executed not just built.** Code is `c1bb716`, `b3f5783`, `69315af`, `0f66c1a` plus the gate repair `3e58bd3`. Both ops actions the last revision of this line listed are done: the admin bundle was published at `20261222T024440Z` (`#163` closed, disk sha `1cf73081…` == edge == local build), and the token-gated sequence ran in order — `scripts/crm-db-migrate.sh` at `20261222T030337Z` (0012 a proven no-op, 0013 landed `crm_photographers`), `scripts/deploy-worker.sh` at `20261222T033756Z` (version `65adfeb3-b667-49b8-ab4d-232c5bc4bb80`), `node worker/scripts/seed-crm-staging.mjs` at `20261222T041557Z` (photographers 0 → 4, ten stages, 30 clients), `bash scripts/qa-crm-check.sh` at `20261222T041903Z` (**239 ok / 3 FAIL / 0 skip / 0 warn**, all three failures the gate's own instrument, repaired in `3e58bd3` as `#167`/`#168`; `#164` closed). What remains is **not** an ops action: Sales overview and Team are `adminOnly` and the seed writes no `admin_user_roles` row, so the owner needs their own staging super_admin login to see them (`#165`). Production is explicitly out of scope for this build.  
- **Re-published from the D-035 merged tree 2027-01-01 15:39 UTC** — the docroot now serves `assets/index-BwJeL6xZ.js`, built with `VITE_RESTNEST_API_ORIGIN=https://restnest-staging-api.restnest.workers.dev` (without it the merged data layer stays on Supabase and the CRM never calls the Worker). Disk sha == edge sha == local build sha for `index.html`, the entry and `CrmPanel-C2lGdGPG.js`; the previous tree is kept at `/var/www/restnest-admin.bak-20270101T153851Z`. Headless Chrome mounts at 1440/768/390 with the single expected `401 …/auth/me`, and the lazy CRM chunk resolves exporting `CrmPanel` against a rejecting negative control. The signed-in four-view walk stays open on `#165`. Production: zero change.
- Run smoke tests.
- Verify critical workflows.
- Conduct manual acceptance.
- Fix blockers.
- Confirm monitoring and rollback readiness.

**Exit:** User explicitly confirms production readiness.

## Phase 12 — Production release (approval-gated)

**Measured 2026-12-14, and it changes what this phase means:** production `restnest.ca` is Next.js under **Plesk + Phusion Passenger 6.2.0** built from `RestNestHQ/restnest` `main` (`1f09ce7`), not from this repository and not from this VPS — the trees diverged at `ff83ddb` on 2026-12-02, theirs +10 commits / ours +219. So "deploy production" cannot mean pushing `main` here; it means shipping a **reviewable patch onto their lineage**, which is what `docs/operations/PRODUCTION_RELEASE_CANDIDATE_2026-12-14.md` now provides for the analytics panel and the rebuilt `/management` page (7 files, `1,600 insertions/457 deletions`, verified in `/root/scratch`, not applied). D-016 records the rule; `#116` records the open decisions.

**Regenerated 2026-12-14 18:51 CET, because the `/management` page changed under it.** The owner-review rebuild touched `ManagementPageClient.tsx`, `page.tsx` **and `globals.css`** — the last of those was not in the 16:30 candidate at all, so applying that older patch would have shipped a page whose `.ken-burns` classes match no keyframes and whose headings keep the descender clip. The candidate is now **8 files, `1,702 insertions(+)/457 deletions(-)`** at `/root/scratch/rn-prod-port-20261214T1851.patch` (1,347,686 B, md5 `7a3c7f9777e145b81a94dc52839c8ec5`), re-verified the same way: `git apply --check` and `git apply` both rc=0 on a clean worktree of their `1f09ce7`, `npx tsc --noEmit` in `restnest-nextjs` rc=0, their own `npm run build` (`tsc -b && vite build`) rc=0 at `✓ built in 14.38s`, and **zero overlap** against their 10 commits / 69 files. The two `globals.css` copies were byte-identical before this change (`bd13f2b1d2db5cb6ab1cb1436f9065c5`, 7,955 B on both lineages), which is why the port can take ours whole: the diff is one purely additive hunk `@@ -161,6 +161,74 @@` and touches none of their styles. **Re-checked against the live remote at 19:35 CET, because the 18:51 check rested on a clone fetched at 16:05:** a `git fetch` from the VPS leaves `origin/main` at `1f09ce7` with **0** commits since the patch base and their divergence still +10, a fresh detached worktree gives `git apply --check` / `git apply` both rc=0 on the same 8 paths, and the overlap recomputes to 0 lines; their `staging` branch has been untouched since 2026-12-02, so it is not a delivery target. **Still not applied, not pushed, not deployed.**

**Superseded at 20:21 CET on the delivery mechanism, not on the gate:** the owner has confirmed the production site leaves Plesk entirely and is served from this VPS (D-018), with **Supabase staying as the production database (zero migration)**, mail staying on Plesk, and blog automation on a new isolated prod D1 (D-020); the admin login email becomes `info@restnest.ca` (D-019). The patch-handoff route below is replaced by `docs/operations/PRODUCTION_CUTOVER_TO_VPS_PLAN.md` — the 8-file patch still ships (it rides on the VPS's local checkout of their `1f09ce7`), but there is no third party left to hand it to, which absorbs `#101`, `#116`, `#121` and `#122`; `#117` resolves by construction, because the VPS build is a production-mode `next build`. The approval gate is unchanged: the flip needs the owner's GO plus a scoped Cloudflare token, and no write happens before its phase.

**2026-12-21: the admin half of production shipping happened, on Plesk, and it is not the cutover.** The owner rejected moving `admin.restnest.ca` onto the VPS ("but i want to keep the plesk admin and the new crm admin be inside of it"), so **D-027** ships the Owner CRM by replacing the contents of `/var/www/vhosts/restnest.ca/admin.restnest.ca/dist` — a directory *inside* the `restnest.ca` subscription, not a subscription of its own — with a production-mode Vite build made on this VPS. Deploy #1 blanked the admin (keyless bundle, `eyJ` 0, `createClient` throwing `Missing Supabase environment variables` at module evaluation) and was rolled back at `20261221T171457Z`; **deploy #2 at `20261221T174904Z` is live**, verified by index sha `89eb7180…` matching between disk and edge, 57 assets, `.htaccess` untouched at `7faacbcb…` and the Plesk-managed `.php-ini` / `.php-version` surviving `--delete`. **The public-site cutover in D-018 has not happened and is untouched:** `restnest.ca` still answers from Plesk + Phusion Passenger 6.2.0 (`PleskLin`), and that app's 2026-12-14 build has no `/owners` route — `#159`. This phase therefore now has **two independent release paths**, and the admin one is measured while the public one is still a plan.

- **Superseded 2026-12-14 20:21 CET:** the release path is the VPS cutover plan above; the bullets that follow remain as the record of the patch-handoff approach they replaced.
- Resolve `#116`: confirm how code actually reaches the Plesk box (read-only preflight C1 in the candidate doc), and decide the durable release path between the two lineages.
- **2026-12-22 13:55 UTC: the access question in `#116` has an answer, and the release path now has a gate (D-031).** A read-only pass on the box named the mechanism — `private/dist-before-275355a-20261222T062406Z` and `private/dist-before-22df1a2-20261222T070121Z`, a live-tree backup before each write, both commits `Waseem <waseem@softylus.com>` 100 s and 135 s ahead of them — so the box is *their* deploy target, not a shared staging drop. What follows from that is procedure, not hope: `scripts/crm-prod-overlay-gate.sh` refuses any admin bundle that does not carry every live UI string literal plus the CRM markers. Measured verdicts — the 2026-12-21 CRM bundle **FAIL** (4 live reward/filter literals absent, rc=1), their own newest build FAILs only `NOT A CRM BUILD` (the control), and a candidate composed as their `origin/main` (`22df1a2`) + the port as a patch **PASSES** (58 assets, index `6d914be0…`). **Nothing has been published.** The durable half — merge the port upstream, own the host, or agree a deploy contract — is still `#177`'s and still the owner's call, and `#179` is the public-side counterpart: `/owners` is 404 at the edge because that host's origin is still this box's 2026-12-14 Next build.
- ~~**Resolve the access blocker first (17:15 CET):** no shell on `157.180.15.83` exists~~ **Resolved 2026-12-21 — the channel chosen was "obtain access".** The owner supplied credentials for the box's `restnest` account (uid 10021, gid 1004 `psacln`, **no passwordless sudo**, home `/var/www/vhosts/restnest.ca`), so this session now has a shell on `157.180.15.83`. The password is passed only through `sshpass -f`, with host and user in separate non-secret identifier files and never in an argv, a log or a message; the owner was advised to **rotate it** and declined installing a public key, so password auth is the standing transport. `F.0`'s other two channels are not taken and D-016 still holds — nothing has been pushed to or branched in `RestNestHQ/restnest`. `docs/operations/PRODUCTION_HANDOFF_BRIEF_2026-12-14.md` is now historical.
- ~~Resolve `#117`~~ **Resolved 2026-12-21, with the box's own build mode still unknown.** The dev-mode bundle was replaced by a production-mode build **made on the VPS** and rsynced into the Plesk docroot (`/root/rn-crm-deploy2.sh`, stamp `20261221T174904Z`); the served entry is now `index-YLxLsCkg.js` (515,630 B) with `validateDOMNesting` **0** and `Download the React DevTools` **0**. **The behaviour change this bullet warned about is real and has now happened** — minified production React, the Supabase anon key baked in by Vite from `/root/restnest-prod/.env.production`, and the CRM in its own chunks — which is why a staging smoke test (`20261221T174802Z`) had to precede the deploy rather than follow it, and why deploy #1's keyless artefact blanked `#root` before being rolled back at `20261221T171457Z`. Still unresolved: nobody has run a build *on* `157.180.15.83`, so if the vendor rebuilds through Plesk the dev-mode bundle can come back.
- Prepare release plan — **done 2026-12-14 20:21 CET:** `docs/operations/PRODUCTION_CUTOVER_TO_VPS_PLAN.md` (phases 0–7, gates, rollback).
- Confirm backup and rollback.
- Confirm DNS and certificate plan.
- Obtain explicit user approval.
- Deploy production.
- Verify smoke tests.
- Monitor.
- Do not retire old infrastructure until the user approves and the new production is proven stable.

**Exit:** Production release accepted by user.

## Phase 13 — Owner CRM (new feature module, staging-first)

**Added 2026-12-18.** A sales-journey pipeline for acquiring vacation-rental owners, built from the approved demo MVP analysis. D-023 records the scope decisions. **Phase 1 ships staging only** (D1 `restnest-staging`); the Supabase migration is written but not applied — production stays Supabase per D-018 and needs owner approval.

**Phase 1 (built, commit `29affee`):** Stages 1–6 (new → contact → review → visit → proposal → signed), gated stage checklists with debounced autosave, Today + Clients + Client-detail views, agent roles + city routing (first-call assignment), a public `/owners` enquiry form with honeypot + rate-limit + city routing, optimistic concurrency via `revision`, and owners-linking on `won` (idempotent, dedupe by email). Worker CRM API (`worker/src/crm.mjs`) with session-gated `/crm/*` and admin-only `/admin/crm/*` routes; SPA dual-mode data layer; Next.js `/owners` page + `/api/owner-enquiries` route. Seed script (`worker/scripts/seed-crm-staging.mjs`) for 30 test clients + 4 first-call agents.

**Phase 1 in production (2026-12-19 → 2026-12-21):** D-024 put the server half on the Worker + production D1 (`restnest-prod-content` migration 0012 behind a mode-0600 pre-write dump, Worker version `fc75ae96-b778-423a-91f8-7086f777a093`, both rollback lines printed at the time), P3 ported the client half into `/root/restnest-prod` on 2026-12-19 (5 patched + 21 new files, the `#147` gold alias included), and the production gate reached **0 failures / 0 skipped** at 20:47:16Z with `H1–H6` re-reading the ledger unchanged — the zero-write proof. **2026-12-21 closed the delivery gap on the admin side:** `admin.restnest.ca` was found to be a Plesk docroot serving a pre-CRM dev-mode build, and deploy #2 (`20261221T174904Z`) replaced it with the production-mode bundle carrying `CrmPanel`, `CrmAccessGate`, D-026's emerald sidebar section and `#157`'s drawer repair (the repair proved at a stylesheet offset — `.dashboard-sidebar.open` at 62145 against the hiding media rule's 61913 — not asserted). **What Phase 1 still does not have:** the Supabase `app_metadata.restnest_panel` claim (D-025, handed to the owner, its application unverified), the `crm_agents` rows the bridge seeds on that first sign-in (still **0**), the owner's logged-in walk at 1440/768/390, the eight `#147` alias surfaces, and — new, **`#159`** — the public `/owners` form, which answers **404** at the production edge because the Plesk Next app has no such route while the VPS origin answers it 200. **The enquiry step of the exit criteria below is therefore blocked**, and the Supabase migration `20261219000000_create_owner_crm_tables.sql` stays unapplied per D-024(e).

**Phase 2 (deferred):** Sales overview dashboard, Team management UI, photographer directory, preparer handoff link, launch stages 7–10 (photography → website → Hostaway/OTAs → live), Supabase RLS hardening for CRM tables, production migration.

**Exit:** Staging E2E verified (enquiry submit → client row → agent advance → won → owners link); UI checked at 1440/768/390; production migration approved by owner.
