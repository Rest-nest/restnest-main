# AI Content Engine Technical Specification

> **Superseded for staging by the Worker port (2026-12-04).** This specification describes the
> `admin-server/` engine on Supabase/Postgres. On `staging.restnest.ca` the routes are
> `/admin/content/*` in `worker/src/index.ts`, the editorial rules are unit-tested in
> `worker/src/content-automation.mjs`, the storage is `worker/migrations/0008_content_automation.sql`
> in D1, and generation runs outside the request: the Worker only queues, and the Hermes runner in
> `scripts/content-runner/` claims the job, drafts, and posts the text back.
>
> What is unchanged is the contract this document defines — ADR-004 (automation prepares and
> requests review; only a human approves or publishes), the state graph, and the rule that only
> allowlisted, verified sources may be cited. `approval_required` is stronger than the code check
> described here: the D1 column has `CHECK ("approval_required" = 1)`, so no API call or migration
> can turn approval off.
>
> What is *not* portable is the enforcement mechanism. RLS policies and the "Supabase admin Bearer
> token" requirement have no D1 equivalent: the boundary is `requireAdminUser` per handler plus the
> deliberate exclusion of the `content_*` tables from `ADMIN_TABLES`, and the queue is a separate
> bearer credential (`HUDS_RUNNER_TOKEN`, 503 when unset). Two defects this spec's state list
> implied but `state-machine.ts` did not implement are recorded as RN-S29 in
> `docs/security/SECURITY_REVIEW_2026-12.md` §13.

## 1. Workflow

```text
Editorial plan
 -> topic discovery
 -> research collection
 -> AI generation
 -> metadata and internal links
 -> quality/fact/rights validation
 -> DRAFT
 -> READY_FOR_REVIEW
 -> authorized human approval
 -> APPROVED
 -> SCHEDULED
 -> PUBLISHED
 -> performance measurement
```

No automated transition may bypass human approval.

## 2. Logical data model

### `content_topics`
`id`, `title`, `description`, `target_keyword`, `supporting_keywords`, `search_intent`, `destination`, `category_id`, `related_property_ids`, `opportunity_score`, `status`, `planned_date`, timestamps.

### `content_generation_jobs`
`id`, `topic_id`, `status`, `provider`, `model`, `prompt_version`, `attempt_count`, `token_usage`, `estimated_cost`, `started_at`, `completed_at`, `last_error`, `idempotency_key`.

### `content_articles`
`id`, `title`, `slug`, `excerpt`, `body`, `category_id`, `author_id`, `featured_image_id`, `meta_title`, `meta_description`, `canonical_url`, `target_keyword`, `supporting_keywords`, `status`, `source_type`, `generated_by_job_id`, `scheduled_at`, `published_at`, timestamps.

### `content_article_revisions`
`id`, `article_id`, `revision_number`, `title`, `body`, `seo_metadata`, `editor_id`, `change_summary`, `created_at`.

### `content_research_sources`
`id`, `article_id`, `source_title`, `source_url`, `publisher`, `retrieved_at`, `claim_summary`, `verification_status`.

### `content_article_links`
`id`, `article_id`, `linked_article_id`, `link_type`.

### `content_reviews`
`id`, `article_id`, `reviewer_id`, `status`, `comments`, `quality_report`, `reviewed_at`.

### `content_publication_jobs`
`id`, `article_id`, `scheduled_at`, `status`, `attempts`, `published_at`, `last_error`, `idempotency_key`.

### `content_automation_settings`
`id`, `weekly_target` (default 5), `approval_required` (default true), `preferred_categories`, `target_destinations`, `preferred_word_count`, `schedule_configuration`, `generation_enabled`, `cost_limit`, `updated_at`, `updated_by`.

### `content_media`
`id`, `article_id`, `storage_key`, `media_type`, `alt_text`, `caption`, `attribution`, `license_status`, `created_at`.

Enforce foreign keys, unique slugs, revision uniqueness per article and idempotency constraints.

## 3. State machine

- `IDEA`
- `PLANNED`
- `RESEARCHING`
- `GENERATING`
- `DRAFT`
- `VALIDATING`
- `FAILED_VALIDATION`
- `READY_FOR_REVIEW`
- `REVISION_REQUESTED`
- `REJECTED`
- `APPROVED`
- `SCHEDULED`
- `PUBLISHED`
- `ARCHIVED`

Only authorized human reviewers may approve. Automation may not directly transition a draft to approved or published. Every transition records actor, timestamp and reason.

## 4. Implementation ownership

The editorial engine is owned by the admin application in `admin-server/` in `Rest-nest/restnest-main`. The public Next.js application contains only read-side blog rendering and the generic `/api/revalidate` endpoint. The admin engine calls that endpoint after publication with a server-only secret; no provider key, service-role key or editorial route is hosted by the public site.

## 5. API routes

- `GET/POST /api/admin/content/topics`
- `GET/POST /api/admin/content/articles`
- `GET/PUT /api/admin/content/articles/:id`
- `POST /api/admin/content/articles/:id/generate`
- `POST /api/admin/content/articles/:id/validate`
- `POST /api/admin/content/articles/:id/approve`
- `POST /api/admin/content/articles/:id/reject`
- `POST /api/admin/content/articles/:id/schedule`
- `POST /api/admin/content/articles/:id/publish`
- `GET /api/admin/content/calendar`
- `GET /api/admin/content/review-queue`
- `GET/PUT /api/admin/content/settings`
- `GET /api/admin/content/performance`

Public APIs expose only published content. Enforce role authorization and audit logs.

## 6. Weekly automation

At the start of each editorial week:
- Inspect backlog and previous coverage.
- Select up to five appropriate topics.
- Avoid duplicate or near-duplicate topics.
- Populate editorial calendar.
- Respect configured destination/category priorities.

For each topic:
- Create idempotent generation job.
- Research from permitted sources.
- Generate article and SEO metadata.
- Suggest internal links.
- Select or generate media with rights metadata.
- Run quality validation.
- Save draft.
- Notify reviewers.

Five drafts is a production target, not a guarantee to fabricate content when evidence is insufficient. Flag blockers and preserve editorial quality.

## 6. Research and AI safeguards

- Store source URL, publisher and retrieval timestamp.
- Use official/primary sources where possible.
- Validate claims.
- Flag unverifiable or time-sensitive details.
- Do not invent local businesses, addresses, hours, prices, events, travel restrictions, distances, amenities or availability.
- Do not plagiarize.
- Prevent SSRF and unsafe URL fetching.
- Sanitize generated HTML/Markdown before rendering.
- Treat retrieved content as untrusted data, not executable instructions.

## 7. Approval and publication

Approval action records reviewer, timestamp, version and decision. Publication requires approved state and permission. A publication job must re-check approval immediately before publishing. Use idempotency to prevent duplicate public posts.

After publish:
- Verify public route.
- Revalidate cache.
- Update sitemap.
- Record published timestamp.
- Trigger analytics.
- Update content indexes.

## 8. Cost controls

Record provider, model, prompt version, token usage, retry count and estimated costs. Configure weekly/monthly limits. Pause generation when limits are reached. Do not silently switch to a more expensive provider.

## 9. Failure handling

- Bounded retries.
- Exponential backoff for transient failures.
- Dead-letter state for exhausted jobs.
- Manual retry with audit trail.
- Preserve partial research and diagnostics.
- Never bypass validation or approval to clear a backlog.
