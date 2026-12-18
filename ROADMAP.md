# RestNest Implementation Roadmap

**Version:** 1.1.0  
**Status:** Updated 2026-12-01: ADR-007 accepted for staging D1 implementation; production cutover remains approval-gated.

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

- **Superseded 2026-12-14 20:21 CET:** the release path is the VPS cutover plan above; the bullets that follow remain as the record of the patch-handoff approach they replaced.
- Resolve `#116`: confirm how code actually reaches the Plesk box (read-only preflight C1 in the candidate doc), and decide the durable release path between the two lineages.
- **Resolve the access blocker first (17:15 CET):** no shell on `157.180.15.83` exists for this session or for the repository owner, so preflight and apply are both a hand-off. Pick the channel in `F.0` of the candidate doc — forward the runbook to the box's administrator, obtain access, or land the patch as a branch/PR on `RestNestHQ/restnest` (approval-gated, D-016). The forwardable version is `docs/operations/PRODUCTION_HANDOFF_BRIEF_2026-12-14.md`.
- Resolve `#117`: production serves a development-mode React admin bundle, so establish the box's build mode before any rebuild, since a production-mode build is a behaviour change rather than a no-op.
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

**Phase 2 (deferred):** Sales overview dashboard, Team management UI, photographer directory, preparer handoff link, launch stages 7–10 (photography → website → Hostaway/OTAs → live), Supabase RLS hardening for CRM tables, production migration.

**Exit:** Staging E2E verified (enquiry submit → client row → agent advance → won → owners link); UI checked at 1440/768/390; production migration approved by owner.
