# RestNest D1 Worker scaffold

Staging-only Worker API for the approved Cloudflare D1 phase. See [ADR-007](../docs/adr/ADR-007.md) and [D1 staging notes](../docs/database/D1_STAGING.md).

## Endpoints

- `GET /health` — reports binding/environment status.
- `GET /api/properties?limit=&offset=` — bounded read over `properties`, restricted
  to published, unhidden rows and the columns in `src/public-rows.mjs`. A Draft or
  hidden slug answers 404 on `GET /api/properties/:slug`.
- `GET /admin/properties` — the same relation shape, every row and every column,
  admin session required. This is what the Properties manager reads.
- `GET /api/tables` — row counts for the table allow-list, admin session required.
- `OPTIONS` — CORS preflight when `ALLOWED_ORIGIN` matches the request origin exactly.

Mutation routes are intentionally absent. Authorization, auth, storage and realtime remain to be designed before application integration.

## Configuration

`wrangler.toml` binds the staging D1 database and sets `ENVIRONMENT=staging`. `ALLOWED_ORIGIN` is optional and should be supplied through environment/secret configuration when deployed. No production binding is present.

## Local checks

```sh
node --test scripts/generate-sqlite.test.mjs
npx --yes --package typescript@5.9.3 tsc --noEmit -p tsconfig.json
npx --yes wrangler@4.169.1 deploy --dry-run --config wrangler.toml --outdir /tmp/restnest-worker-dry-run
```

The generated seed SQL is not in this repository because it contains production-derived row data.
