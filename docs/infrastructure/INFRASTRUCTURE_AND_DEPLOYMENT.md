# Infrastructure and Deployment

**Status:** Draft specification — current Cloudflare account, DNS and hosting state not yet verified.

## 1. Deployment boundary

- **Development:** local and disposable preview environments.
- **Staging:** the VPS `restnest` (77.216.136.111) — public Next.js preview on `https://staging.restnest.ca:8443`, admin SPA and Worker on `https://staging.restnest.ca`, API on `https://restnest-staging-api.restnest.workers.dev`, media on `https://media-staging.restnest.ca`. Corrected 2026-12-14 (D-004): the value recorded here until then, `https://restnestnew.clubemkt.digital`, is another client's site on the shared ClubMKT box. **Deployment is authorized without approval but is not automatic** — GitHub CI runs checks only and contains no deploy step, so a push goes live on staging when `scripts/deploy-preview.sh` / `scripts/deploy-worker.sh` / `scripts/deploy-admin.sh` is run on the VPS. Staging must be noindex, isolated from production data and free of real guest communications or financial side effects.
- **Production:** `https://restnest.ca`. Existing production must remain untouched until the user explicitly approves deployment, DNS changes, cutover and any production data migration.

No automated workflow may promote a staging build to production without a manual approval gate.

## 2. Cloudflare resources to evaluate

Confirm account access, existing resources and permissions before proposing changes:

- DNS zones, records, proxy mode and certificate status for both domains.
- Pages or Workers projects, build settings and branch aliases.
- R2 buckets and public/private access rules (verify the `stoarge` spelling lead).
- Queues, Cron Triggers, KV namespaces and Durable Objects usage.
- Hyperdrive configurations, if PostgreSQL is retained.
- WAF, rate limiting, caching rules, redirects and Page Rules.
- Analytics, logs and alerting destinations.

Record findings as evidence before modifying any resource. Do not alter production DNS, certificates, caching or redirects.

## 3. CI/CD requirements

Required checks before a staging deployment:

- Install/dependency verification.
- Lint, typecheck and unit tests.
- Integration tests where applicable.
- Build for public and admin applications.
- Migration validation against a non-production database.
- Secret scanning and check that no `.env` or private key is tracked.

Staging deployment must produce a recorded deployment ID, commit SHA, timestamp and smoke-test result. Production deployment additionally requires:

- A release plan with change window and owner.
- Verified backup and tested rollback.
- DNS/certificate plan.
- Explicit user approval recorded in `DECISIONS.md` or a release record.
- Post-deploy smoke tests, monitoring and a defined rollback trigger.

## 4. Environment configuration

Centralize all environment-specific values; never hardcode `restnest.ca` in application code:

- Public canonical URL and admin URL.
- Authentication callback URLs, cookie domains and secure flags.
- CORS origins and allowed webhook origins.
- Sitemap base URL, robots directives and redirect maps.
- Email links and template base URLs.
- Webhook URLs and external API endpoints.
- Analytics identifiers (GA4, GSC, Meta) and first-party collector endpoint.
- Storage/public asset base URLs.
- Feature flags for approval-gated behavior.

Use separate secrets per environment. Store secrets in the provider's secret store or CI secrets, document only variable names, and rotate any credential that has appeared in source control or logs.

## 5. Rollback

A rollback plan must exist for every deployment:

1. Record the last known-good deploy ID and commit SHA.
2. Define the command/action to restore it and the expected duration.
3. Identify data changes that cannot be rolled back by redeploy alone.
4. Verify rollback in staging before relying on it.
5. Define monitoring signals that trigger rollback (error rate, failed bookings, auth failures).

## 6. Evidence and reporting

For each deployment, report: inspected resources, commands run, checks and actual results, deploy ID/URL, smoke-test outcomes, blockers, decisions required and remaining risks. Never claim a deployment succeeded without provider or command evidence.
