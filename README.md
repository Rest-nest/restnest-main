# RestNest Product Requirements & Engineering Specification Package

**Package version:** 1.0.0  
**Prepared:** 2026-11-27  
**Status:** Consolidated working specification  
**Canonical destination repository:** `https://github.com/Rest-nest/restnest-main/`  
**Private source repository:** `https://github.com/RestNestHQ/restnest`

This package consolidates the RestNest product and engineering requirements developed collaboratively. It is designed to be copied into the root of the canonical repository and used by OpenCode as its governing specification.

## Included documents

| File | Purpose |
|---|---|
| `MASTER_PRD.md` | Complete product requirements and project-wide constraints |
| `AGENTS.md` | Persistent instructions for the OpenCode coding agent |
| `ROADMAP.md` | Phased implementation sequence and dependencies |
| `PROJECT_STATUS.md` | Initial status ledger; agent must update it as work proceeds |
| `DECISIONS.md` | Confirmed decisions and decisions requiring investigation/approval |
| `docs/architecture/ARCHITECTURE.md` | Target application and service architecture |
| `docs/database/DATABASE_AND_MIGRATION.md` | Database evaluation, schema principles and safe migration plan |
| `docs/infrastructure/INFRASTRUCTURE_AND_DEPLOYMENT.md` | Cloudflare, environments, CI/CD and release controls |
| `docs/integrations/INTEGRATIONS.md` | Hostaway, guest OTP, maps, messaging, email and analytics integrations |
| `docs/security/SECURITY_AND_PRIVACY.md` | Security, privacy, authorization and secrets requirements |
| `docs/testing/TESTING_AND_ACCEPTANCE.md` | Test strategy and acceptance gates |
| `docs/operations/OPERATIONS.md` | Monitoring, backup, rollback and operational runbooks |
| `docs/analytics/ANALYTICS_AND_AI_CONTENT_PRD.md` | Full Analytics and AI Content Engine PRD |
| `docs/analytics/ANALYTICS_TECHNICAL_SPEC.md` | Analytics event model, APIs, data model and integrations |
| `docs/content-engine/CONTENT_ENGINE_TECHNICAL_SPEC.md` | AI editorial pipeline, data model, state machine and APIs |

## Important status caveat

These are specifications, not evidence that the features have already been implemented, deployed, audited, or tested. OpenCode must inspect the private source repository and the destination repository after authenticating. It must verify every audit finding against actual code, migrations, configuration and runtime behavior.

## Installation

1. Authenticate to GitHub with access to both repositories.
2. Verify the source and destination repository identities and default branches.
3. Clone the canonical destination repository and inspect its current state.
4. Copy this package into the repository root, preserving the directory structure.
5. Read `AGENTS.md`, then `MASTER_PRD.md`, `DECISIONS.md` and `PROJECT_STATUS.md`.
6. Create/update architecture decision records before committing to unresolved architecture choices.
7. Begin with the repository and infrastructure audit. Do not start destructive migration or production changes.

## Non-negotiable deployment boundary

Automatic deployments are authorized only for staging at `https://restnestnew.clubemkt.digital`. The existing production site at `https://restnest.ca` must remain untouched until the product is ready and the user explicitly approves production deployment and DNS/cutover.
