# Changelog

## 2026-11-28 — Phase 1 audit foundation

- Authored five evidence-backed ADRs in `docs/adr/` and linked them from `DECISIONS.md`.
  - ADR-001: retain Supabase/PostgreSQL; Hyperdrive only as optional connectivity; no D1 replacement (approval pending).
  - ADR-002: consolidate public site on Next.js after parity; keep Vite admin for now (approval pending).
  - ADR-003: first-party analytics is the internal source of truth.
  - ADR-004: AI drafts require explicit human approval.
  - ADR-005: staging automation allowed; production always approval-gated.
- Completed static database inventory: 39 tables, 75 RLS policies, 16 triggers, 13 functions, 0 views, 2 extensions.
- Completed route and admin-module inventory: 18 Next.js pages, 16 API routes, 20 legacy routes, 37 admin components.
- Updated `PROJECT_STATUS.md`, `CHECKLIST.md`, `KNOWN_ISSUES.md` and the branded `checklist.html` with verified results.
- Source repairs made locally in `RestNestHQ/restnest` as commit `d309765`:
  - Replaced the removed `next lint` command with a working ESLint invocation.
  - Repaired `PropertyGallery.tsx` JSX and undefined helpers so the legacy build exits 0.
  - Gated IndexNow notifications behind an explicit environment flag.
- Source repo is reference-only; no commits or pushes are made to it. All deliverable commits target the canonical repository.

## 2026-11-27 — Specification package 1.0.0

- Consolidated RestNest master PRD.
- Added OpenCode agent instructions.
- Added roadmap, status ledger and decisions register.
- Added architecture, database, infrastructure, integrations, security, testing and operations specifications.
- Added approved Analytics and AI Content Engine PRD.
- Added technical specifications for analytics and AI content.
- Recorded confirmed staging/production deployment boundary.
- Recorded five-draft-per-week target and mandatory human approval.
