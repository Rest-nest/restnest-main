# D1 production cutover plan

**Status:** Proposed — requires explicit approval; no production action authorized  
**Date:** 2026-12-01

This is a plan only. It does not authorize production deployment, DNS change, data migration or cutover.

## Preconditions

- ADR-007 and ADR-008 approved.
- Staging Worker deployed and verified.
- All client reads and writes migrated from Supabase to the Worker API.
- Auth, storage, realtime, authorization and Hostaway flows pass staging tests.
- Booking and accounting totals reconcile against authoritative records.
- Storage bytes migrated to R2 with checksum verification.
- Rollback drill completed and timed.
- Backup and restore procedure documented.
- Maintenance window and rollback owner agreed.

## Cutover sequence

1. Freeze content and admin writes.
2. Take final Supabase backup and final D1 export.
3. Run final data sync into staging D1 and verify counts, foreign keys and integrity.
4. Re-run functional parity and reconciliation checks.
5. Switch application configuration to the production Worker and D1 database.
6. Deploy production Worker.
7. Update DNS or routing only after explicit approval.
8. Run smoke tests for health, properties, experiences, blog, guest access, admin login and booking flows.
9. Monitor errors, latency and D1 limits.
10. Keep Supabase read-only until stability is confirmed.

## Rollback sequence

1. Revert application configuration to Supabase.
2. Redeploy the previous Worker version or restore Supabase-backed deployment.
3. Restore Supabase as authoritative if any D1 write occurred.
4. Re-run smoke tests.
5. Record the incident, duration and root cause.

## Approval gate

No production deployment, DNS change, data migration, R2 cutover or retirement of Supabase may occur without a separate explicit written approval.
EOF