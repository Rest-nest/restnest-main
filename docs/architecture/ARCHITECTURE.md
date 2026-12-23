# RestNest Target Architecture

## 1. Architecture objectives

- Preserve business-critical behavior.
- Reduce duplicated public-site implementations.
- Retain a stable admin application.
- Keep data ownership and system authority explicit.
- Support Cloudflare edge delivery and asynchronous processing.
- Keep staging isolated from production.
- Support analytics and AI editorial workflows without coupling them to a single provider.

## 2. Logical architecture

```text
                    PUBLIC WEB
                       |
                Next.js application
                       |
             Server/API application layer
                       |
       +---------------+----------------+
       |               |                |
  Properties       Booking flows    Journal/SEO
       |               |                |
       +---------------+----------------+
                       |
                 Domain services
                       |
      +----------------+------------------+
      |                |                  |
 Transaction DB   Hostaway adapter   Integrations
      |                |                  |
      |                |           Email / SMS / Maps
      |                |
      +----------------+
                       |
                 Admin application
                       |
          Analytics and Content Engine
                       |
       Workers / Queues / Scheduled jobs
                       |
              Object storage / R2
```

## 3. Application boundaries

### Public application
- Server-rendered or statically generated pages where appropriate.
- Property and destination discovery.
- Booking/inquiry entry points.
- Public journal.
- SEO and structured data.
- First-party event collection.

### Admin application
- Preserve current Vite + React + TypeScript admin unless approved architecture changes are justified.
- Centralized API client and authorization.
- Operational modules.
- Analytics dashboard.
- AI Content Engine.

### Backend/domain layer
- Authentication and authorization.
- Property data.
- Booking integration.
- Guest/owner workflows.
- Accounting integration.
- Content management.
- Analytics ingestion and reporting.
- Integration adapters.

## 4. External system authority

- Hostaway remains authoritative for booking/availability data where currently designated.
- Existing accounting system remains authoritative for financial ledger data.
- Existing identity/authentication source remains authoritative until migration is planned and approved.
- GA4 and Meta are external measurement providers.
- Search Console is authoritative for its own search performance reports.
- First-party analytics is authoritative only for events collected by RestNest itself.

## 5. Cloudflare services to evaluate

- Workers: APIs, edge handlers and scheduled jobs.
- Pages or Workers static assets: frontend hosting, based on framework compatibility.
- R2: media and object storage.
- Queues: asynchronous generation, sync and event processing.
- Cron Triggers: scheduled aggregation and editorial planning.
- KV: cache/configuration only where eventual consistency is acceptable.
- D1: only if SQLite constraints and data model are appropriate.
- Hyperdrive: connectivity to PostgreSQL.
- CDN, WAF, Turnstile and DNS: based on actual needs.

## 6. Reliability patterns

- Idempotency keys for booking-related and publication operations.
- Retries with exponential backoff and dead-letter handling.
- Timeouts and bounded retries for external APIs.
- Circuit-breaker behavior where appropriate.
- Structured logs with correlation IDs.
- Health checks for external integrations.
- Graceful degradation when non-critical analytics providers fail.
- Explicit handling for Hostaway failures; never fabricate availability.

## 7. Domain configuration

Centralize:
- `PUBLIC_SITE_URL`
- `ADMIN_SITE_URL`
- `CANONICAL_SITE_URL`
- `AUTH_CALLBACK_URL`
- `COOKIE_DOMAIN`
- `CORS_ALLOWED_ORIGINS`
- `SITEMAP_BASE_URL`
- `WEBHOOK_BASE_URL`
- provider-specific callback URLs

Use environment-specific values. Do not hardcode production URLs in shared code.
