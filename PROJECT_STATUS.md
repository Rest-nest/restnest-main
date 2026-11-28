# RestNest Project Status

**Last updated:** 2026-11-28  
**Status:** Phase 0 baseline captured; source audit in progress.

## Confirmed product decisions

- [x] Canonical destination repository: `Rest-nest/restnest-main`.
- [x] Private source repository: `RestNestHQ/restnest`.
- [x] Canonical branch: `main`.
- [x] Staging domain: `https://restnestnew.clubemkt.digital`.
- [x] Production domain: `https://restnest.ca`.
- [x] Automatic deployment to staging.
- [x] Production and DNS/cutover require explicit approval.
- [x] Database architecture must be investigated and documented before selection.
- [x] Analytics integrations: GA4, Google Search Console, Meta Pixel and first-party tracking.
- [x] AI publishing mode: approval required.
- [x] AI content target: five article drafts per week.

## Verified during 2026-11-28 setup

- [x] `Rest-nest/restnest-main` is publicly readable; `HEAD` = `8bb1c5e9740386fb644b7b6e2ff67fe0079e185c`. Cloned to `/root/restnest-main`; initial tree was clean with only a one-line README.
- [x] Copied the specification package from `/root/PRD-DOCS` into the repository root. Original README preserved as `README.original.md`.
- [x] Added the three specs referenced by `README.md` but missing from the package: `docs/database/DATABASE_AND_MIGRATION.md`, `docs/infrastructure/INFRASTRUCTURE_AND_DEPLOYMENT.md`, `docs/security/SECURITY_AND_PRIVACY.md`. Drafts only, not verified implementations.
- [x] GitHub CLI installed on the server and authenticated as `hudsonargollo` (scopes: `repo`; `read:org` not granted). Git operations configured for HTTPS.
- [x] Private source repo `RestNestHQ/restnest` is accessible and PRIVATE; `HEAD` = `8755f5ff87641d537597f3af756e490d27735012`; branches `main` and `staging`. Cloned to `/root/restnest-app`.
- [x] Source repo has 560 tracked files. Root package is Vite + React + TypeScript (`react` 18.3, `vite` 5.4) with `@supabase/supabase-js`, `pg`, Radix UI, Tailwind, Recharts, Zod. Scripts: `dev`, `build` (`tsc -b && vite build`), `lint`, `preview`.
- [x] Source contains three application areas: `src/` (134 files, admin components), `restnest-nextjs/` (118 files, Next.js 16.2.1 public app), `restnest-react/` (70 files, legacy Vite public app).
- [x] Database: 36 SQL migrations in `supabase/migrations/`, plus 1 legacy migration under `restnest-react/supabase/`. PRD lead of "~37" is approximately confirmed.
- [x] Integration references found: Hostaway (56 files), Twilio (10), Mailgun (10), Resend (6), Maps (23), OTP (29), Supabase (152) — file counts only, behavior not yet verified.
- [x] Toolchain installed on server: Node.js v22.23.5, npm 10.9.9, gh 2.45.0, git 2.43.0, Docker.

## Baseline build and lint results (2026-11-28, no code changes)

| Command | Exit | Result |
|---|---|---|
| `npm ci` (root app) | 0 | 469 packages installed from lockfile |
| `npm run lint` (root app) | 1 | 370 problems: 309 errors, 61 warnings across 112 files |
| `npm run build` (root app) | 0 | Build succeeded; warning: chunk >500 kB (`index-BIJY3yxt.js` 513.18 kB / 151.87 kB gzip) |
| `npm ci` (Next.js app) | 0 | 448 packages installed |
| `npm run lint` (Next.js app) | 1 | `next lint` is invalid in Next.js 16 — script needs replacing |
| `npm run build` (Next.js app, no env) | 1 | Fails collecting page data: `supabaseUrl is required` |
| `npm run build` (Next.js app, placeholder Supabase env) | 0 | 37 static pages generated; env values were placeholders, not real credentials |
| `npm ci` (legacy Vite app) | 0 | 810 packages installed |
| `npm run build` (legacy Vite app) | 2 | TypeScript syntax errors in `src/components/PropertyGallery.tsx` lines 272-274 |

Root-app lint dominant rules: `no-explicit-any` (171), `no-unused-vars` (94), `react-refresh/only-export-components` (38), `react-hooks/rules-of-hooks` (28), `react-hooks/exhaustive-deps` (23). Full logs: `/tmp/restnest-lint.log`, `/tmp/restnest-build.log`, `/tmp/next-lint.log`, `/tmp/next-build.log`, `/tmp/react-build.log`.

## Not yet verified

- [ ] Actual database provider, live schema and production data.
- [ ] Full migration inventory details beyond file counts (RLS, triggers, functions, views, auth, storage).
- [ ] Hostaway integration behavior and credentials.
- [ ] Guest OTP implementation details, expiry, session rules and rate limits.
- [ ] Existing admin roles and permission model.
- [ ] Current Cloudflare account resources and permissions.
- [ ] Current production hosting and DNS configuration.
- [ ] Existing GA4, GSC and Meta account configuration.
- [ ] Current email/SMS provider configuration.
- [ ] Storage bucket names and object references.
- [ ] Real environment configuration; Next.js build was verified only with placeholder values.

## Implementation tracking

| Workstream | Status | Evidence / link | Blockers |
|---|---|---|---|
| Repository audit | In progress | Both repos cloned; source HEAD `8755f5f`; baseline table above | Detailed code/schema audit pending |
| Specification package | Done (placement) | PRD-DOCS copied to repo root; three missing draft specs added | None |
| Architecture ADR | Not started | `DECISIONS.md` ADR-001..005 pending | Detailed source/database audit |
| Database evaluation | Not started | 36 + 1 migrations inventoried by filename; draft spec added | DB schema/RLS inventory, provider access |
| CI and staging | Not started | Canonical repo has docs only | Cloudflare access, real secrets |
| Public website | Not started | Next.js 16 and legacy Vite apps found; baseline builds recorded | Feature-parity audit; legacy build broken; Next lint broken |
| Admin application | Not started | Vite React admin found; build passes, lint fails | 309 lint errors |
| Core integrations | Not started | Hostaway/Twilio/Mailgun/Resend references found | Credentials and runtime verification |
| Analytics | Not started | Specs present in `docs/analytics/` | Account access, event taxonomy |
| AI Content Engine | Not started | Specs present in `docs/content-engine/` | Provider/model selection |
| Testing and hardening | Not started | No test dependencies found in root package.json | Test framework selection |
| Production readiness | Approval-gated | Production must remain untouched | Explicit user approval |

## Reporting rule

Never convert "not verified" into "complete" without direct evidence. Record commands, test results, deployment IDs, migration validation and relevant commits.
