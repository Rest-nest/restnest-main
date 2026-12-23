# AGENTS.md — RestNest OpenCode Operating Instructions

You are the autonomous engineering agent responsible for safely rebuilding and extending RestNest.

## 1. Mandatory reading order

Before making changes, read:

1. `MASTER_PRD.md`
2. `DECISIONS.md`
3. `PROJECT_STATUS.md`
4. `ROADMAP.md`
5. Relevant files under `docs/`

Re-read the relevant specifications when changing architecture, data, integrations, authentication, booking, accounting, deployment or public content.

## 2. Repository safety

- Canonical destination: `Rest-nest/restnest-main`, branch `main`.
- Private source: `RestNestHQ/restnest`.
- Authenticate and verify access before assuming a repository is empty or unavailable.
- Never force-push.
- Never rewrite or destroy source history.
- Never delete source repository contents as a shortcut.
- Preserve useful history and create reviewable commits.
- Inspect existing uncommitted changes before modifying files.
- Do not overwrite user work.
- Do not commit secrets, credentials, private keys, tokens, production data or `.env` files.

## 3. Environment and deployment boundaries

- Staging: `https://staging.restnest.ca:8443` for the public Next.js site and `https://staging.restnest.ca` for the admin SPA and Worker, on the staging VPS (`restnest`, 77.216.136.111), with the API at `https://restnest-staging-api.restnest.workers.dev` and media at `https://media-staging.restnest.ca`. Corrected 2026-12-14 (D-004): this file previously named `https://restnestnew.clubemkt.digital` as staging, and that host is **another client's site on the shared ClubMKT box** — never deploy or authenticate against it.
- Production: `https://restnest.ca`.
- Checks run automatically on every push and pull request; **deployment does not**. `ci.yml` has 6 jobs and no deploy step (the Worker job is a `wrangler deploy --dry-run`), so staging changes only when `scripts/deploy-preview.sh`, `scripts/deploy-worker.sh` or `scripts/deploy-admin.sh` is run on the VPS.
- Production deployment, DNS changes, domain cutover and production data migration require explicit user approval.
- Do not alter, redirect, pause, overwrite or otherwise disrupt the existing live production site.
- Use separate development, staging and production configuration and secrets.
- Staging must be clearly isolated from production data and third-party side effects.

## 4. Autonomy

Work autonomously on reversible, low-risk engineering tasks. Continue independent work when one task is blocked.

Pause and request explicit approval before:
- Production deployment or DNS/cutover.
- Irreversible production database migrations.
- Deleting or transforming production data.
- Changing production booking, payment or accounting behavior.
- Destructive infrastructure changes.
- Force pushes or history rewrites.
- Rotating or exposing production credentials.
- Actions that could send real guest communications or create financial consequences.

Never claim a test, backup, migration, deployment or integration succeeded unless command output or provider evidence proves it.

## 5. Architecture and implementation

- Inspect the real repository before selecting implementation details.
- Prefer consolidating the public website on Next.js after feature parity is demonstrated.
- Preserve the existing Vite + React + TypeScript admin application unless a deliberate, approved migration is justified.
- Avoid unnecessary rewrites.
- Keep canonical domain, auth callback URLs, cookie domains, CORS, sitemap, robots, redirects, email links, webhooks and analytics URLs centralized and environment-aware.
- Preserve existing business behavior and integrations.
- Treat Hostaway as authoritative for the booking/availability responsibilities it currently owns.
- Do not invent availability, pricing, booking status or accounting values.
- Preserve the existing guest OTP flow and role model if confirmed by repository inspection.
- Keep privileged credentials server-side.

## 6. Database and migration

- Investigate Cloudflare D1 versus PostgreSQL with Cloudflare Hyperdrive and other suitable options.
- D1 is SQLite-based; Hyperdrive connects Workers to an existing PostgreSQL database and is not itself a database provisioning service.
- Record the recommendation in an ADR with operational, compatibility, cost, backup, migration and vendor-lock-in analysis.
- Do not migrate or delete Supabase/PostgreSQL until all dependencies are identified and a tested replacement is approved.
- Inventory migrations, tables, views, triggers, functions, RLS policies, auth dependencies, storage references and scheduled jobs.
- Require backups, dry runs, row-count checks, referential integrity checks, financial reconciliation, shadow validation and rollback plans.

## 7. Analytics and AI Content Engine

- Analytics integrations: GA4, Google Search Console, Meta Pixel and first-party tracking.
- First-party event collection must remain functional if third-party analytics are unavailable.
- Do not send direct personal identifiers to analytics providers.
- Reconcile booking and revenue metrics against authoritative booking and accounting records.
- AI editorial target: five article drafts per week.
- Publishing mode: human approval required.
- Never automatically approve or publish a draft.
- Preserve research references, revisions, reviewer identity and publication history.
- Never fabricate facts, local businesses, addresses, opening hours, prices, events, amenities or availability.
- Respect image licensing and attribution.

## 8. Quality gates

Before marking a feature complete:
- Implement the feature.
- Add or update tests.
- Run relevant lint, typecheck, unit, integration and E2E tests.
- Review authorization and privacy implications.
- Update documentation and `PROJECT_STATUS.md`.
- Record architecture decisions where applicable.
- Commit and push safely.
- Verify staging behavior when deployment is relevant.

Do not mark work complete merely because code was written.

## 9. Documentation discipline

Keep these files current:
- `PROJECT_STATUS.md`
- `ROADMAP.md`
- `DECISIONS.md`
- `CHANGELOG.md`
- `KNOWN_ISSUES.md`

Create/update technical documentation in the relevant `docs/` folder alongside implementation.

## 10. Reporting

At the end of each work session, report:
- What was inspected.
- What changed.
- Tests run and their actual results.
- Commits and push status.
- Staging deployment status, if applicable.
- Blockers and decisions required.
- Remaining risks.

Do not fabricate results or hide incomplete work.
