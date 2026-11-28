# Testing Strategy and Acceptance Criteria

## 1. Quality gates

- Lint.
- Typecheck.
- Unit tests.
- Integration tests.
- E2E tests.
- Build.
- Migration tests.
- Authorization tests.
- Accessibility checks.
- Performance checks.
- Security checks.

## 2. Public website tests

- Homepage renders.
- Property search and filters work.
- Property details show verified data.
- Images and maps load safely.
- Booking/inquiry flow handles success and failure.
- No duplicate submissions.
- Journal listing and article pages work.
- SEO metadata and canonical URLs are correct.
- Staging is not indexed.
- Mobile layouts work.

## 3. Admin tests

- Authentication.
- Role and permission enforcement.
- Property CRUD.
- Experiences and amenities.
- Inquiry and guest workflows.
- Booking visibility and status.
- Accounting integrity.
- User management.
- Settings and integration secrets handling.
- Audit logging.

## 4. Analytics tests

### Unit
- Event validation and versioning.
- UTM parsing.
- Sessionization.
- Deduplication.
- Consent behavior.
- Attribution calculations.
- Funnel calculations.
- Revenue aggregation.
- Date/time boundaries.

### Integration
- First-party ingestion.
- GA4 sync.
- Search Console sync.
- Meta event mapping.
- Queue retries.
- Aggregation.
- Booking reconciliation.
- Accounting reconciliation.
- CSV export.

### E2E
- Open analytics dashboard.
- Change date range.
- Filter property and acquisition source.
- Inspect booking funnel.
- Inspect article performance.
- Export report.
- View integration health.

## 5. AI Content Engine tests

### Unit
- Topic validation.
- Slug uniqueness.
- Article validation.
- SEO metadata.
- State transitions.
- Permission to approve.
- Publication idempotency.
- Cost accounting.

### Integration
- Research retrieval.
- AI provider adapter.
- Failed generation retry.
- Draft persistence.
- Revision history.
- Approval audit.
- Scheduled publication.
- Sitemap/cache revalidation.
- Media storage and attribution.

### E2E
1. Create topic.
2. Add to calendar.
3. Generate draft.
4. Inspect sources.
5. Validate quality and SEO.
6. Edit.
7. Request revision.
8. Approve as authorized reviewer.
9. Schedule.
10. Publish.
11. Verify public page.
12. Verify analytics event.

### Mandatory negative tests
- Unapproved article cannot publish.
- Rejected article cannot publish.
- Failed validation cannot be marked ready.
- Duplicate generation job does not create duplicate articles.
- Duplicate publish job does not duplicate publication.
- Unauthorized user cannot approve.
- Provider failure does not corrupt records.
- Analytics payload rejects direct personal identifiers.

## 6. Booking and financial tests

- Booking state matches authoritative provider.
- Booking IDs reconcile.
- Duplicate callbacks are idempotent.
- Currency precision is preserved.
- Financial totals reconcile with source ledger.
- Analytics does not mutate accounting data.

## 7. Release acceptance

A release candidate must include test evidence, unresolved defect list, security review, migration/backup status, staging smoke-test result and rollback plan.
