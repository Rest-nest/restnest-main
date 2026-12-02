# D1 staging parity verification

**Status:** Data-level and integrity checks passed; functional parity and reconciliation remain open  
**Date:** 2026-12-01  
**Database:** `restnest-staging` (staging only)

## Verified checks

| Check | Result |
|---|---|
| Table row counts | 38/38 tables match the read-only Supabase export; 17,633 rows total |
| `PRAGMA foreign_key_check` | No violations |
| Staging export `PRAGMA integrity_check` | `ok` |
| Properties without title | 0 |
| Properties without slug | 0 |
| Experiences without title | 0 |
| Blog posts without title | 0 |
| Users without email | 0 |
| Owner invoice amount vs accounting expense amount | 8,912.35 = 8,912.35 |
| Worker `/health` | ok |
| Worker `/api/properties?limit=2` | rows returned |
| Worker `/api/tables` | 44 tables reported, including auth/media tables |
| Worker auth round trip | login, `/auth/me`, logout passed remotely before credential cleanup |

## Not verified

- Full functional parity for public, admin, guest, analytics, booking and blog journeys.
- Booking and accounting reconciliation beyond the owner-invoice/expense total above.
- Storage byte migration and checksum comparison.
- Realtime replacement latency.
- Rollback timing.
- Production cutover.

## Evidence commands

```sh
wrangler d1 execute restnest-staging --remote --json --command 'PRAGMA foreign_key_check;'
wrangler d1 execute restnest-staging --remote --json --command 'SELECT ...'
```

Raw command output is retained in the local export directory and is not committed.
