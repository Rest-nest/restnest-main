# RestNest Operations Runbook

## 1. Operational principles

- Staging first.
- Production only with explicit approval.
- Preserve production availability.
- Prefer reversible operations.
- Maintain observable, auditable workflows.
- Do not claim success without evidence.

## 2. Deployment runbook

1. Confirm target branch and commit.
2. Confirm CI checks.
3. Confirm staging environment configuration.
4. Deploy staging — authorized without approval, but **not automatic** (D-004, corrected 2026-12-14): run `scripts/deploy-preview.sh`, `scripts/deploy-worker.sh` or `scripts/deploy-admin.sh` on the `restnest` VPS, since CI contains no deploy step.
5. Run smoke tests.
6. Inspect logs and integration health.
7. Record deployment artifact/commit.
8. Obtain user acceptance.
9. For production, prepare a separate release plan and request explicit approval.
10. Deploy only after approval.
11. Run production smoke tests and monitor.

## 3. Incident handling

For an incident:
- Identify severity and affected workflows.
- Stop unsafe automation if necessary.
- Preserve logs and evidence.
- Avoid destructive remediation.
- Notify responsible stakeholders.
- Mitigate using reversible steps.
- Document root cause and follow-up actions.

## 4. Queue and scheduled job operations

Monitor:
- Queue depth.
- Retry count.
- Dead-letter count.
- Job duration.
- Provider rate limits.
- Cron success/failure.
- Idempotency collisions.

Provide safe replay tools with authorization and audit logging.

## 5. Analytics operations

- Monitor event ingestion volume and validation failures.
- Monitor provider sync freshness.
- Re-run failed date windows idempotently.
- Track schema version changes.
- Reconcile important booking/revenue metrics.
- Document provider outages and data gaps.

## 6. Content Engine operations

- Monitor weekly planned/generating/ready/reviewed/published counts.
- Monitor generation cost.
- Monitor failed research and validation.
- Never bypass approval to clear a backlog.
- Keep failed drafts and diagnostics.
- Provide authorized retry and revision actions.

## 7. Backup and restore

Document and periodically test:
- Database backups.
- Object storage backup/versioning.
- Configuration and infrastructure recovery.
- Restore procedures.
- Recovery objectives.

## 8. Release and rollback

Each release must have:
- Known-good previous artifact.
- Database compatibility assessment.
- Rollback trigger.
- Rollback steps.
- Data recovery or forward-fix plan.
- DNS rollback plan where applicable.
- Approver record.
