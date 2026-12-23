# Analytics Technical Specification

## 1. Architecture

```text
Browser
  -> first-party event endpoint
  -> schema validation / consent / rate limit
  -> queue or ingestion service
  -> raw event store
  -> aggregation jobs
  -> analytics API
  -> admin dashboard

External sources:
  GA4 Data API -> sync jobs -> normalized external metrics
  Search Console API -> sync jobs -> normalized search metrics
  Meta Pixel/CAPI -> event delivery and diagnostics
```

Keep first-party and external metrics distinguishable.

## 2. Logical data model

### `analytics_events`
- `id` UUID
- `event_name` string
- `event_version` integer
- `occurred_at` timestamp
- `received_at` timestamp
- `visitor_id` pseudonymous string
- `session_id` string
- `page_path` string
- `referrer` string nullable
- `source` string nullable
- `medium` string nullable
- `campaign` string nullable
- `property_id` UUID nullable
- `article_id` UUID nullable
- `event_properties` JSON
- `consent_state` JSON

### `analytics_daily_aggregates`
- `id`
- `date`
- `dimension_type`
- `dimension_key`
- `metric_name`
- `metric_value`
- `aggregation_version`
- `calculated_at`

### `analytics_integrations`
- `id`
- `provider`
- `account_identifier`
- `property_identifier`
- `status`
- `last_sync_at`
- `last_success_at`
- `last_error`
- `configuration`
- timestamps

No plaintext credentials.

### `analytics_sync_jobs`
- `id`
- `provider`
- `sync_type`
- `start_date`
- `end_date`
- `status`
- `attempts`
- `last_error`
- `started_at`
- `completed_at`

### `analytics_attribution`
- `id`
- `conversion_type`
- `conversion_id`
- `visitor_id`
- `session_id`
- `source`
- `medium`
- `campaign`
- `attribution_model`
- `attributed_value`
- `currency`
- `created_at`

### `analytics_consent`
- `id`
- `consent_identifier`
- `consent_categories`
- `policy_version`
- `consented_at`
- `updated_at`

Use indexes for time range, event name, property/article identifiers and relevant dimensions. Define retention and partitioning based on chosen database capabilities and event volume.

## 3. API contracts

Suggested routes:
- `POST /api/analytics/events`
- `GET /api/admin/analytics/overview`
- `GET /api/admin/analytics/traffic`
- `GET /api/admin/analytics/acquisition`
- `GET /api/admin/analytics/properties`
- `GET /api/admin/analytics/bookings`
- `GET /api/admin/analytics/revenue`
- `GET /api/admin/analytics/content`
- `GET /api/admin/analytics/campaigns`
- `GET /api/admin/analytics/reports`
- `POST /api/admin/analytics/sync`
- `GET /api/admin/analytics/integrations`
- `PUT /api/admin/analytics/integrations/:provider`

Validate date ranges, dimensions, filters and pagination. Enforce admin authorization. Public ingestion has strict payload limits, rate limits, origin policy and schema validation.

## 4. Attribution

Support separately labeled:
- First touch.
- Last non-direct touch.
- Conversion-associated session.
- Assisted conversion where sufficient data exists.

Persist the model used. Do not combine values from different models into one unlabeled total. Preserve UTM attribution only where consent and privacy rules allow.

## 5. Booking and financial reconciliation

- Confirmed booking events derive from authoritative booking state.
- Deduplicate using stable booking/conversion identifiers.
- Map currencies explicitly.
- Use exact decimal representation for money.
- Keep gross booking value separate from recognized revenue.
- Use existing accounting definitions.
- Analytics must be read-only with respect to the ledger.

## 6. External sync

GA4 and GSC scheduled synchronization should record date windows, provider, status, freshness, errors and retry count. Handle API quotas and partial data. Meta delivery should record event identifiers and deduplication outcomes where available.

## 7. Scheduled processing

- Ingest continuously.
- Aggregate at configurable intervals.
- Sync GA4 and GSC daily.
- Retry transient failures with bounded backoff.
- Use dead-letter handling.
- Produce daily snapshots.
- Generate weekly/monthly reports where enabled.

Jobs must be idempotent.

## 8. Privacy

- Do not send guest PII to GA4/Meta.
- Consent-aware collection.
- No covert fingerprinting.
- Retention policy and deletion strategy.
- Redact payloads from logs.
- Restrict raw event access.
