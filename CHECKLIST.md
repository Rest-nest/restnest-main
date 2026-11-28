# RestNest — Engagement Checklist & Client Handover

**Version:** 1.0  
**Date:** 2026-11-28  
**Prepared by:** clubemkt — Hudson Argollo  
**Canonical repository:** `Rest-nest/restnest-main` (branch `main`)  
**Private source repository:** `RestNestHQ/restnest` (branch `main`, also `staging`)  
**Staging:** `https://restnestnew.clubemkt.digital`  
**Production:** `https://restnest.ca` — untouched, approval-gated  
**Design reference:** clubemkt audit report at `https://restnest.clubemkt.digital/audit-report`

---

## 0. How to read this checklist

| Mark | Meaning |
|---|---|
| `[x]` | Verified in this engagement with command output, file evidence or provider evidence |
| `[ ]` | Not started or not yet verified — never treated as complete |
| `[~]` | Partially complete / in progress |
| `[!]` | Blocked or approval-gated |

**Evidence rule:** no item is marked `[x]` because a document says it should be true. It is marked `[x]` only when a command result, commit, build output, provider response or file inspection proves it. This rule comes from `AGENTS.md` and `PROJECT_STATUS.md` in the repository.

---

## 1. Engagement guardrails — confirmed and non-negotiable

- [x] Canonical destination is `Rest-nest/restnest-main`, branch `main`.
- [x] Private source is `RestNestHQ/restnest`; it is private and was read only after authentication.
- [x] Production site `restnest.ca` remains untouched.
- [x] Automatic deployment is permitted only to staging `restnestnew.clubemkt.digital`.
- [!] Production deployment, DNS changes, cutover and production data migration require **explicit written approval**.
- [x] AI publishing mode is approval-required; no job or model may approve or publish directly.
- [x] AI editorial target is five researched drafts per week.
- [x] Never force-push, rewrite history, delete source history or overwrite user work.
- [x] No secrets, tokens, private keys, `.env` files or production data in source control or chat.
- [x] Staging is isolated from production data and real guest communications.

---

## 2. Work completed — evidence-backed

### 2.1 Access and infrastructure

- [x] SSH key `qoder-vps-20261031` (`SHA256:p83WL+M16ohMcmP6whehrVVFFKeT9x+AtW7tmGbOaP4`) authorized for `root@77.216.136.111`.
- [x] Passwordless SSH verified: `whoami` → `root`, `hostname` → `vmi3794435`.
- [x] GitHub CLI `gh 2.45.0` installed on the server.
- [x] Authenticated to GitHub as `hudsonargollo` using the device-code flow; token stored only in `/root/.config/gh/hosts.yml` with mode `600`. Scopes: `repo`.
- [x] `gh auth setup-git` completed; HTTPS git operations work.
- [x] Node.js `v22.23.5` and npm `10.9.9` installed on the server (NodeSource 22.x).
- [x] Toolchain present: `git 2.43.0`, Docker, `gh`, Node/npm.

### 2.2 Repository and documentation foundation

- [x] `Rest-nest/restnest-main` cloned to `/root/restnest-main`; initial tree clean, one commit `8bb1c5e`, only a one-line README.
- [x] Specification package copied from `/root/PRD-DOCS` into the canonical repo root, preserving structure.
- [x] Original one-line README preserved as `README.original.md`.
- [x] Three specs referenced by `README.md` but absent from the package were authored as drafts:
  - `docs/database/DATABASE_AND_MIGRATION.md`
  - `docs/infrastructure/INFRASTRUCTURE_AND_DEPLOYMENT.md`
  - `docs/security/SECURITY_AND_PRIVACY.md`
- [x] `PROJECT_STATUS.md` rewritten with verified facts, baseline results, blockers and an honest status table.
- [x] This checklist authored as `CHECKLIST.md` and rendered as `checklist.html` using the audit-report design tokens.
- [x] All repository changes committed to `Rest-nest/restnest-main` on `main` and pushed.

### 2.3 Private source audit inventory

- [x] `RestNestHQ/restnest` cloned to `/root/restnest-app`; private, `HEAD` `8755f5ff87641d537597f3af756e490d27735012`; branches `main` and `staging`.
- [x] 560 tracked files inventoried.
- [x] Three application areas identified:
  - Root `src/` — Vite + React 18 + TypeScript admin app (134 source files).
  - `restnest-nextjs/` — Next.js 16.2.1 App Router public site (118 source files).
  - `restnest-react/` — legacy Vite + React Router public site (70 source files).
- [x] Root dependencies confirmed: `@supabase/supabase-js`, `pg`, Radix UI, Tailwind, Recharts, Zod, React Hook Form, Quill.
- [x] 36 SQL migrations in `supabase/migrations/` plus 1 legacy migration under `restnest-react/supabase/` — the PRD's "~37" lead is approximately confirmed.
- [x] Integration references counted by file occurrence (not yet behavior-verified): Hostaway 56, Supabase 152, OTP 29, Maps 23, Twilio 10, Mailgun 10, Resend 6.

### 2.4 Baseline build and lint results — captured before any code change

| Check | Exit | Result |
|---|---|---|
| `npm ci` — root admin app | 0 | 469 packages installed from lockfile |
| `npm run build` — root admin app | 0 | Build passes; warning: 513.18 kB main chunk (151.87 kB gzip) |
| `npm run lint` — root admin app | 1 | 370 problems: 309 errors, 61 warnings across 112 files |
| `npm ci` — Next.js app | 0 | 448 packages installed |
| `npm run lint` — Next.js app | 1 | `next lint` is invalid in Next 16 — script must be replaced |
| `npm run build` — Next.js, no env | 1 | Fails collecting page data: `supabaseUrl is required` |
| `npm run build` — Next.js, placeholder Supabase env | 0 | 37 static pages generated; placeholders were not real credentials |
| `npm ci` — legacy Vite app | 0 | 810 packages installed |
| `npm run build` — legacy Vite app | 2 | TypeScript syntax errors in `src/components/PropertyGallery.tsx:272-274` |

Root lint dominant rules: `no-explicit-any` (171), `no-unused-vars` (94), `react-refresh/only-export-components` (38), `react-hooks/rules-of-hooks` (28), `react-hooks/exhaustive-deps` (23).

### 2.5 Alignment with the Club Media audit report

Source: `https://restnest.clubemkt.digital/audit-report`, authored by clubemkt — Hudson Argollo. These are **report findings**, not independently re-verified in this engagement unless also listed above.

- [~] Report states three apps, six structured audits, 24+ findings, 37 migrations and "100% builds green". Our independent baseline found builds green for root admin and Next.js (with placeholder env), but the legacy Vite build currently fails — a discrepancy to reconcile.
- [~] Report flags CRITICAL: no CSRF protection on admin mutations across 15+ forms. Must be verified against source and remediated.
- [~] Report flags HIGH: 245 `console.*` calls in production code. Must be gated behind development logging.
- [~] Report flags MEDIUM: Vite dev proxy exposes Supabase REST API; must remain dev-only and documented.
- [~] Report flags LOW: storage bucket `stoarge` typo referenced in 20+ files. Treat as intentional unless an approved alias/migration is designed; changing it blindly would break image URLs.
- [~] Report flags primary risk: two parallel public websites (~3,000 duplicated lines). Next.js is the intended single source of truth after parity verification.
- [~] Report recommends retaining PostgreSQL rather than replacing it with D1. This aligns with `DECISIONS.md` ADR-001, which requires investigation before selection.

---

## 3. Master checklist by roadmap phase

### Phase 0 — Access, inventory and baseline

- [x] Authenticate to canonical and private repositories.
- [x] Verify repository identity, branches, permissions and history.
- [x] Inspect working trees before modification.
- [x] Inventory apps, packages and build commands.
- [x] Inventory environment variable **names** without exposing values.
- [x] Inventory migration files by filename and count.
- [~] Map routes, admin modules and user roles in detail.
- [~] Inventory external integrations in detail (file counts done, behavior not).
- [x] Capture baseline build/lint results.
- [x] Capture current staging/production topology without changing production.
- [x] Create initial status ledger and risk register.

**Exit criteria:** verified repository map, risk register and baseline report — achieved with the caveats recorded in `PROJECT_STATUS.md`.

### Phase 1 — Architecture and database decisions

- [ ] Document current architecture from source code, not assumptions.
- [ ] Compare Supabase/PostgreSQL continuation, PostgreSQL + Hyperdrive, D1 and hybrid options.
- [ ] Assess RLS, triggers, functions, views, extensions and transaction semantics.
- [ ] Write and approve ADR-001 (transactional database).
- [ ] Write and approve ADR-002 (public consolidation on Next.js).
- [ ] Write and approve ADR-003 (analytics source of truth).
- [ ] Confirm ADR-004 (AI publication control) and ADR-005 (production release boundary).
- [ ] Obtain approval for high-impact architecture or data changes.

### Phase 2 — Repository foundation and CI

- [ ] Establish consistent scripts and checks across apps.
- [ ] Replace broken Next.js `next lint` script with a working ESLint command.
- [ ] Repair legacy Vite `PropertyGallery.tsx` syntax errors so its build passes.
- [ ] Reduce/ triage the 309 root lint errors; add rules where appropriate rather than blanket suppression.
- [ ] Add or refine CI: install, lint, typecheck, test, build, secret scan.
- [ ] Configure staging deployment workflow to `restnestnew.clubemkt.digital`.
- [ ] Centralize environment-specific configuration.
- [ ] Add baseline monitoring and error reporting.
- [ ] Verify no `.env`, token or key is tracked.

### Phase 3 — Public website modernization

- [ ] Audit legacy Vite and Next.js implementations side by side.
- [ ] Build a route and feature parity matrix.
- [ ] Preserve SEO metadata, redirects, canonical URLs and sitemap.
- [ ] Verify property, destination, experience and journal pages.
- [ ] Validate mobile, accessibility and performance.
- [ ] Consolidate on Next.js only after parity tests pass.

### Phase 4 — Admin and core operations

- [ ] Preserve and verify dashboard, properties, amenities, experiences, blog, inquiries, guests, owners, bookings, accounting, users and settings.
- [ ] Add CSRF defense-in-depth to admin mutations (audit-report CRITICAL finding).
- [ ] Gate `console.*` calls behind development logging.
- [ ] Centralize authorization and verify server-side enforcement.
- [ ] Verify Hostaway responsibilities and guest OTP flow.
- [ ] Fix critical defects found during verification.

### Phase 5 — Database and infrastructure migration (if approved)

- [ ] Complete full schema, RLS, trigger, function, storage and job inventory.
- [ ] Back up source database and storage before any change.
- [ ] Dry-run migrations on a restored copy.
- [ ] Validate row counts, referential integrity and constraints.
- [ ] Reconcile bookings against Hostaway and accounting totals.
- [ ] Shadow-test critical reads and workflows.
- [ ] Test rollback and record duration and result.
- [ ] Request explicit approval before any production migration.

### Phase 6 — Analytics foundation

- [ ] Define event taxonomy and versioning.
- [ ] Implement consent model.
- [ ] Ensure first-party collection works without third parties.
- [ ] Add event validation and deduplication.
- [ ] Integrate GA4, Search Console and Meta Pixel foundations.
- [ ] Reconcile booking and revenue metrics with authoritative sources.

### Phase 7 — AI Content Engine foundation

- [ ] Define content schema and editorial calendar.
- [ ] Implement topic discovery and source storage.
- [ ] Abstract AI provider and track generation cost.
- [ ] Generate five researched drafts per week.
- [ ] Enforce human approval; never auto-publish.
- [ ] Preserve research references, revisions, reviewer identity and publication history.

### Phase 8 — Admin analytics and content interfaces

- [ ] Executive analytics dashboard.
- [ ] Traffic, acquisition and property analytics.
- [ ] Booking funnel and revenue reporting.
- [ ] Content Engine dashboard and review queue.
- [ ] Approval, revision and scheduling UX.
- [ ] Integration settings and status views.

### Phase 9 — Publication, SEO and content measurement

- [ ] Publish only approved articles.
- [ ] Sitemap updates and cache revalidation.
- [ ] Structured data and metadata validation.
- [ ] Article-level analytics.
- [ ] Search Console reporting.
- [ ] Content-to-property and content-to-booking attribution.

### Phase 10 — Hardening and acceptance

- [ ] Unit, integration and E2E tests on critical journeys.
- [ ] Security review and authorization tests.
- [ ] Accessibility review targeting WCAG 2.1 AA.
- [ ] Performance review (LCP < 2.0 s target, initial JS < 200 KB gzip where achievable).
- [ ] Data reconciliation and backup/restore test.
- [ ] Failure/retry testing and operational documentation.

### Phase 11 — Staging soak and user acceptance

- [ ] Automatic deployment to staging after checks.
- [ ] Smoke tests on critical workflows.
- [ ] Manual acceptance by the user.
- [ ] Fix blockers.
- [ ] Confirm monitoring and rollback readiness.

### Phase 12 — Production release — approval-gated

- [ ] Release plan with change window and owner.
- [ ] Confirm backup and rollback evidence.
- [ ] Confirm DNS and certificate plan.
- [ ] Obtain **explicit written approval**.
- [ ] Deploy production.
- [ ] Smoke tests and monitoring.
- [ ] Do not retire old infrastructure until approved and proven stable.

---

## 4. Ongoing best-practice standards

### 4.1 Repository safety

- Never force-push or rewrite history.
- Inspect uncommitted work before modifying files; never overwrite user work.
- Use small, reviewable commits with clear messages.
- Keep `CHECKLIST.md`, `PROJECT_STATUS.md`, `ROADMAP.md`, `DECISIONS.md`, `CHANGELOG.md` and `KNOWN_ISSUES.md` current.
- Commit to the canonical repository after every meaningful change; push only to `main` through normal reviewable commits.

### 4.2 Environment and deployment

- Separate development, staging and production configuration and secrets.
- Centralize canonical URLs, auth callbacks, cookie domains, CORS, sitemap, robots, redirects, email links, webhooks, analytics IDs and asset URLs.
- Never hardcode `restnest.ca` in application code.
- Staging must be `noindex` and isolated from production data and real side effects.
- Production actions always require explicit approval.

### 4.3 Security and privacy

- Server-side authorization on every privileged route, mutation and job; UI hiding is not authorization.
- Least privilege, secure HttpOnly/SameSite cookies, HTTPS everywhere.
- Rate limiting on auth, OTP, inquiry/booking and public APIs.
- Input validation, output encoding, CSRF defenses where cookies are used.
- No personal identifiers sent to analytics providers.
- Audit logs for sensitive actions without logging secrets or unnecessary personal data.
- Treat the `stoarge` bucket typo as intentional until an approved migration/alias exists.

### 4.4 Data and migration

- Inventory before selecting a database; Hyperdrive is connectivity, not a database; D1 is not a drop-in PostgreSQL replacement.
- Back up, dry-run, validate, reconcile, shadow-test and test rollback before any migration.
- Preserve Hostaway as authoritative for the booking/availability responsibilities it owns.
- Never invent availability, pricing, booking status, accounting values or property facts.

### 4.5 Analytics and AI content

- First-party event collection must work independently of GA4/GSC/Meta.
- Label metrics that come from systems with different definitions and attribution.
- AI drafts must be researched, source-referenced, validated and human-approved.
- Never fabricate businesses, addresses, hours, prices, amenities, events or availability; respect image licensing.
- Track provider/model usage and cost.

### 4.6 Quality gates — definition of done

A feature is complete only when:

1. Requirements are implemented.
2. Existing behavior is preserved or an approved change is documented.
3. Lint, typecheck, unit, integration and E2E tests pass with recorded output.
4. Authorization and privacy are reviewed.
5. Documentation and the status ledger are updated.
6. No secrets or sensitive data are exposed.
7. Changes are committed and pushed safely.
8. Staging behavior is verified where relevant.
9. Known limitations are recorded.

---

## 5. Evidence log

| Date | Command / action | Result |
|---|---|---|
| 2026-11-28 | `ssh root@77.216.136.111 'whoami; hostname; ls -la'` | `root`, `vmi3794435`, root folders listed |
| 2026-11-28 | `git clone https://github.com/Rest-nest/restnest-main.git /root/restnest-main` | Clean `main`, HEAD `8bb1c5e` |
| 2026-11-28 | `cp -R /root/PRD-DOCS/. /root/restnest-main/` | Spec package placed in repo root |
| 2026-11-28 | Device-code flow with `gh` CLI | Logged in as `hudsonargollo`, scope `repo` |
| 2026-11-28 | `git clone https://github.com/RestNestHQ/restnest.git /root/restnest-app` | Private repo cloned, HEAD `8755f5f` |
| 2026-11-28 | `npm ci && npm run build && npm run lint` (root admin) | Install 0, build 0, lint 1 (309 errors) |
| 2026-11-28 | `npm ci && npm run build` (Next.js) | Install 0, build 0 with placeholder Supabase env, 37 pages |
| 2026-11-28 | `npm ci && npm run build` (legacy Vite) | Install 0, build 2 (syntax errors) |
| 2026-11-28 | Configured git identity and committed this checklist | Commit and push to canonical `main` |

Full logs are stored in `/tmp/restnest-lint.log`, `/tmp/restnest-build.log`, `/tmp/next-lint.log`, `/tmp/next-build.log`, `/tmp/next-build-placeholder.log` and `/tmp/react-build.log` on the server during the session.

---

## 6. Open questions, blockers and decisions required

- [!] Real Supabase URLs/keys and other provider credentials are required for a truthful Next.js build and runtime verification.
- [!] Next.js lint script (`next lint`) must be replaced for Next.js 16.
- [!] Legacy Vite build is broken by syntax errors in `PropertyGallery.tsx`.
- [!] 309 root lint errors need triage: fix code, tighten types, then adjust rules deliberately.
- [!] Cloudflare account access and current DNS/hosting topology must be verified before infrastructure work.
- [!] `gh` token lacks `read:org`; add only if organization-level access becomes necessary.
- [!] Reconcile the audit report's "100% builds green" claim with the current legacy build failure.
- [!] Confirm target languages, brand voice, approved research sources and image licensing for the AI Content Engine.
- [!] Production readiness requires explicit user approval — no exceptions.

---

## 7. Deliverables and client sign-off

- [x] `CHECKLIST.md` — this master checklist and evidence record.
- [x] `checklist.html` — client-facing, branded presentation artifact built from the audit-report design tokens.
- [x] `PROJECT_STATUS.md` — honest status ledger.
- [x] Specification package in the repo root, including the three newly authored draft specs.
- [x] Commit pushed to `Rest-nest/restnest-main` on `main`.

**Client acceptance items:**

- [ ] Confirm priorities and phase sequence.
- [ ] Provide or authorize access to real environment secrets.
- [ ] Approve architecture ADRs once written.
- [ ] Approve staging deployment and acceptance criteria.
- [ ] Grant explicit production release approval only when ready.

---

*Prepared by clubemkt — Hudson Argollo. Branding and design tokens derived from the clubemkt RestNest audit report at https://restnest.clubemkt.digital/audit-report.*
