# D1 rollback test

**Status:** Local rollback drill passed; staging procedure documented  
**Date:** 2026-12-01

## Drill performed

A local D1 export was restored into a fresh SQLite database, mutated, and restored again from the same export.

| Step | Result |
|---|---|
| Export local staging D1 to SQL | Success |
| Restore export into `/tmp/rollback-before.sqlite` | Success |
| Properties before mutation | 43 |
| Insert temporary test row | Success |
| Properties after mutation | 44 |
| Restore export into `/tmp/rollback-restored.sqlite` | Success |
| Properties after restore | 43 |
| `PRAGMA integrity_check` | `ok` |
| `PRAGMA foreign_key_check` | 0 violations |

## Staging rollback procedure

1. Export staging D1 with `wrangler d1 export restnest-staging --remote --output <file>`.
2. Store the export and manifest checksum in the approved secure location.
3. If a migration fails, stop writes and record the failure.
4. Restore with `wrangler d1 execute restnest-staging --remote --file <export>`.
5. Run row-count, foreign-key and integrity checks.
6. Re-run smoke tests for health, property reads, auth and admin writes.
7. Record the drill result and duration before any production attempt.

## Not tested

- Remote D1 restore timing.
- R2 object rollback.
- Application-level rollback of a deployed Worker.
- Production rollback.
EOF