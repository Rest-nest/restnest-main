# RESTNEST — MASTER PRODUCT REQUIREMENTS DOCUMENT

**Version:** 2.1.0  
**Date:** 2026-11-27  
**Status:** Consolidated requirements baseline  
**Product:** RestNest — luxury rental discovery, booking and operations platform

---

## 1. Executive summary

RestNest is a hospitality and luxury-rental platform with a public-facing discovery and booking experience and a private administrative/operations application. The project is to audit, stabilize, modernize and deploy the existing product while preserving current business behavior, data integrity and production availability.

The product scope includes:

1. Public website and content experience.
2. Property discovery and detail pages.
3. Booking and inquiry journeys integrated with Hostaway where applicable.
4. Administrative dashboard and operational modules.
5. Guest authentication and role-based access.
6. Accounting and owner-related workflows already present in the source product.
7. External integrations.
8. Analytics and Business Intelligence.
9. AI Content Engine with approval-required publication.
10. Cloudflare infrastructure, automated staging delivery and controlled production release.

This PRD is a requirements baseline. It does not authorize destructive production operations.

## 2. Business goals

- Deliver a reliable, premium public experience for discovering luxury rentals.
- Preserve and improve administrative workflows.
- Maintain accurate property, booking, guest, owner and financial information.
- Improve organic acquisition and conversion measurement.
- Build an editorial engine that can prepare five researched article drafts per week.
- Centralize operational visibility and performance reporting.
- Reduce deployment risk through repeatable staging and release processes.
- Keep the platform maintainable, observable, secure and domain-independent.

## 3. Project repositories and domains

| Purpose | Value |
|---|---|
| Private source repository | `https://github.com/RestNestHQ/restnest` |
| Canonical destination repository | `https://github.com/Rest-nest/restnest-main/` |
| Canonical branch | `main` |
| Staging domains | `https://staging.restnest.ca:8443` (public Next.js preview) · `https://staging.restnest.ca` (admin SPA + Worker) · `https://restnest-staging-api.restnest.workers.dev` · `https://media-staging.restnest.ca` — corrected 2026-12-14, see D-004 |
| Production domain | `https://restnest.ca` |
| Existing production | Must remain untouched until explicit approval |

The agent must authenticate to private repositories and verify repository identity, branches, permissions and history. A failed unauthenticated lookup is not evidence that the repository is empty.

## 4. Product principles

- Preserve behavior before replacing implementation.
- Audit before architecture changes.
- Prefer incremental modernization over a risky rewrite.
- Keep business-critical systems authoritative and consistent.
- Never fabricate property, booking, pricing, accounting or destination facts.
- Secure by default.
- Document decisions and operational assumptions.
- Stage first; production only with explicit approval.
- Human approval is mandatory for AI-generated publication.

## 5. Existing system audit baseline — verify against source

The existing audit notes indicate a mixed application landscape:
- Vite + React + TypeScript administrative application.
- Legacy Vite public website.
- Next.js 16 public website.
- Supabase/PostgreSQL backend.
- Approximately 37 database migrations.
- Hostaway integration.
- Guest OTP authentication.
- Accounting workflows.
- Google Maps.
- Twilio.
- Mailgun and/or Resend.
- Meta Pixel.
- Object storage bucket named `stoarge` (spelling must be verified).

These are investigation leads, not guaranteed current facts. Verify package manifests, source, migrations, environment references, database objects, runtime configuration and external provider settings.

## 6. User types and authorization

Preserve existing user roles and permission behavior. The audit baseline mentions:
- `super_admin`
- `admin`

Verify actual role names, policies and privilege boundaries. Do not assume these two roles are exhaustive.

Requirements:
- Centralized authorization checks.
- Server-side enforcement for all privileged operations.
- Least-privilege access.
- Audit logs for sensitive administrative actions.
- No reliance on hiding UI elements as the sole authorization mechanism.
- Explicit permission for analytics integration configuration, article approval, publication, user administration, accounting and destructive actions.

## 7. Public website requirements

### 7.1 General experience
- Premium, responsive, accessible design.
- Fast page loads and stable layouts.
- Consistent brand presentation.
- Mobile-first usability.
- SEO-friendly rendering and metadata.
- Clear calls to action.

### 7.2 Core pages
- Homepage.
- Property listing/search.
- Property detail.
- Booking or inquiry journey.
- Experiences.
- Journal/blog.
- About and informational pages.
- Contact.
- Legal and privacy pages.

### 7.3 Property discovery
- Search and filter properties using supported data.
- Destination and property information.
- Property photography and galleries.
- Amenities and features.
- Guest capacity and other verified details.
- Availability and booking actions integrated with the authoritative booking provider.
- Related properties and experiences where relevant.

### 7.4 Property detail
- Accurate title and description.
- Image gallery.
- Location information and map where configured.
- Amenities.
- Capacity and property attributes.
- Availability/booking CTA.
- Inquiry path.
- Related content.
- SEO metadata and structured data where accurate.

### 7.5 Booking and inquiry
- Preserve current business rules and Hostaway responsibilities.
- Clearly distinguish inquiry, booking request and confirmed booking.
- Do not display invented availability or pricing.
- Handle API errors and stale data gracefully.
- Avoid duplicate booking submissions.
- Preserve booking identifiers and reconciliation data.
- Test the full booking journey in staging with safe test data.

### 7.6 Journal
- Public article listing and category pages.
- Article detail pages.
- Search and related articles where appropriate.
- SEO metadata, canonical URLs, Open Graph metadata and Article structured data.
- Only approved and published articles are public.
- Drafts and review material must never leak through public APIs or page rendering.

## 8. Administrative application requirements

Preserve existing functionality and validate the exact module inventory during audit. The known product scope includes:

- Dashboard.
- Properties.
- Amenities.
- Experiences.
- Blog/content management.
- Inquiries/CRM.
- Guests.
- Owners.
- Bookings.
- Accounting.
- Users and roles.
- Settings.

Requirements:
- Preserve existing data and workflows.
- Consistent navigation and permission behavior.
- Form validation and clear error states.
- Audit logging for sensitive operations.
- Responsive layouts appropriate for operational use.
- Avoid removing features without explicit approval.

## 9. Analytics and Business Intelligence

The complete detailed specification is in:
- `docs/analytics/ANALYTICS_AND_AI_CONTENT_PRD.md`
- `docs/analytics/ANALYTICS_TECHNICAL_SPEC.md`

Confirmed decisions:
- Integrations: Google Analytics 4, Google Search Console, Meta Pixel and first-party tracking.
- First-party tracking is foundational and must work independently.
- Analytics must cover traffic, acquisition, properties, inquiries, bookings, campaigns, content and financial reporting.
- Reconcile booking data with Hostaway/authoritative booking records.
- Reconcile financial data with the existing accounting source.
- Define every metric and attribution model.
- Respect consent and privacy requirements.

## 10. AI Content Engine

The complete detailed specification is in:
- `docs/analytics/ANALYTICS_AND_AI_CONTENT_PRD.md`
- `docs/content-engine/CONTENT_ENGINE_TECHNICAL_SPEC.md`

Confirmed decisions:
- Target: five article drafts per week.
- Publishing mode: approval required.
- AI must not directly approve or publish an article.
- Drafts must be researched, source-referenced, validated and editable.
- Support editorial calendar, topic discovery, generation, review queue, revisions, scheduling and publication.
- Connect published content to analytics and booking outcomes.
- Track generation cost and provider/model usage.

## 11. Integrations

Investigate and preserve:
- Hostaway.
- Guest OTP/authentication.
- Google Maps.
- Twilio.
- Mailgun and/or Resend.
- Meta Pixel.
- Supabase services currently in use.
- Analytics integrations: GA4 and Google Search Console.
- Cloudflare services selected by architecture.

See `docs/integrations/INTEGRATIONS.md`.

## 12. Domain independence

Centralize environment-specific configuration for:
- Public canonical URL.
- Admin URL.
- Authentication callback URLs.
- Cookie domains and secure flags.
- CORS origins.
- Sitemap base URL.
- Robots directives.
- Redirects.
- Email links.
- Webhook URLs.
- Analytics identifiers.
- OAuth callback URLs.
- Storage/public asset URLs.

Do not hardcode `restnest.ca` throughout application code. Staging must use staging-specific URLs and identifiers. Production configuration must remain isolated.

## 13. Technical architecture direction

- Inspect the real repository before choosing final architecture.
- Preferred direction: consolidate public experience on Next.js after feature parity and regression verification.
- Preserve the Vite + React + TypeScript admin application unless a deliberate migration has a documented benefit and approval.
- Do not perform a wholesale rewrite without evidence.
- Evaluate Cloudflare Workers, Pages, R2, Queues, Cron, KV, D1 and Hyperdrive based on actual compatibility and requirements.
- Select transactional database only after an ADR.
- Do not assume Cloudflare D1 is a drop-in PostgreSQL replacement.
- Hyperdrive provides connectivity to PostgreSQL; it does not provision or replace the database.

## 14. Data integrity and migration

- Preserve all business data.
- Inventory all schema and database dependencies.
- Understand RLS, triggers, functions, views, auth, storage and scheduled jobs.
- Back up before migration.
- Run repeatable dry runs.
- Validate row counts and referential integrity.
- Reconcile bookings and financial records.
- Validate storage references and files.
- Shadow-test critical reads and workflows.
- Maintain tested rollback.
- No production migration without explicit approval.

## 15. Security and privacy

- Server-side secrets only.
- No secrets in source control, browser bundles or logs.
- Secure session and authentication configuration.
- Rate limiting and abuse protection.
- Input validation and output encoding.
- CSRF protections where applicable.
- Secure cookies.
- Least privilege.
- Audit logging.
- Consent-aware analytics.
- Data minimization and retention.
- Protect guest and owner information.
- No sensitive personal data sent to analytics providers.

See `docs/security/SECURITY_AND_PRIVACY.md`.

## 16. Performance, accessibility and SEO

Initial targets, to be measured and refined after baseline profiling:
- Public LCP target: under 2.0 seconds for representative pages under defined test conditions.
- Admin interaction readiness target: under 2.0 seconds for representative workflows under defined test conditions.
- Public JavaScript target: under 200 KB initial compressed transfer where achievable without sacrificing required functionality.
- Zero uncaught production console errors on critical journeys.
- WCAG 2.1 AA target.
- Critical-path automated test coverage target: greater than 60%, with meaningful scenario coverage rather than a coverage number alone.

SEO:
- Canonical metadata.
- Sitemap.
- Robots rules.
- Redirect management.
- Open Graph.
- Relevant structured data.
- Search-friendly URLs.
- Noindex for staging.
- No accidental indexing of drafts, admin pages or staging.
- Validate metadata and structured data.

## 17. Testing

Use the test tools that fit the repository:
- Unit tests, e.g. Vitest where compatible.
- Integration tests.
- Playwright E2E.
- Type checking.
- Linting.
- Build checks.
- Migration tests.
- Security and authorization tests.
- Accessibility checks.
- Performance checks.

See `docs/testing/TESTING_AND_ACCEPTANCE.md`.

## 18. Infrastructure and deployment

- Cloudflare infrastructure must be evaluated and documented.
- Development, staging and production must be isolated.
- Staging may be deployed to without asking; production may not. **Corrected 2026-12-14 (D-004):** the line read "Staging deploys automatically after CI checks", which is not what happens — CI runs checks only (`ci.yml`: 6 jobs, 0 deploy steps) and staging is deployed by hand on the `restnest` VPS.
- Staging domains: `https://staging.restnest.ca:8443` (public preview) and `https://staging.restnest.ca` (admin SPA + Worker). The previous value, `https://restnestnew.clubemkt.digital`, is another client's store on the shared ClubMKT box and was never this project's environment.
- Production domain: `https://restnest.ca`.
- Existing production remains untouched.
- Production deployment and DNS/cutover require explicit user approval.
- Use protected production environments and manual approval gates.

See `docs/infrastructure/INFRASTRUCTURE_AND_DEPLOYMENT.md`.

## 19. Documentation and project tracking

Maintain:
- `MASTER_PRD.md`
- `AGENTS.md`
- `ROADMAP.md`
- `PROJECT_STATUS.md`
- `DECISIONS.md`
- `CHANGELOG.md`
- `KNOWN_ISSUES.md`
- `docs/` architecture, database, security, integrations, testing and operations material.

Every completed feature requires implementation, tests, documentation, authorization review, safe commit/push and staging verification where applicable.

## 20. Definition of done

A feature is complete only when:
1. Requirements are implemented.
2. Existing behavior is preserved or approved changes are documented.
3. Tests pass and evidence is recorded.
4. Authorization and privacy are reviewed.
5. Documentation is updated.
6. No secrets or sensitive data are exposed.
7. Changes are committed and pushed safely.
8. Staging is verified where relevant.
9. Known limitations are documented.

## 21. Release policy

Staging is the default integration environment. Production is a separate controlled release.

No production deploy, DNS change, data migration or cutover may occur without explicit approval from the user, even if all automated checks pass.
