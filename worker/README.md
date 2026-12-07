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
- `OPTIONS` — CORS preflight. Answered with an echo of the request origin only when
  that origin is listed in `ALLOWED_ORIGINS`; a preflight from anywhere else returns
  `204` with no `Access-Control-Allow-*` headers.

## Configuration

`wrangler.toml` binds the staging D1 database and sets `ENVIRONMENT=staging`. No
production binding is present.

`ALLOWED_ORIGINS` is a comma-separated list of bare `http(s)://host[:port]` origins,
and it is a grant list rather than a display string: the same set decides (1) which
origin gets a credentialed CORS echo, (2) which origin may send a mutating request
that carries an admin session cookie — the CSRF gate in
`src/request-security.mjs`, and (3) since `8736a9a` which origin may read `/media/*`
from a script. Entries that are not a bare origin (`*`, a path, a query, a
non-`http(s)` scheme, credentials) are dropped and logged by `parseAllowedOrigins()`
instead of being trusted, so a typo cannot quietly widen or silently break a grant.

The tracked file lists `https://staging.restnest.ca` only — the host the admin SPA is
deployed on. Until RN-S6 it also listed two `localhost` dev ports and a different
client's domain, which meant any local process on a developer's machine, and any XSS
on that shared-hosting neighbour, held a credentialed grant to the admin API.

### Developing with the Worker from a browser

Do not add a dev origin to `wrangler.toml`: it deploys. Copy the example file and run
the Worker locally.

```sh
cp worker/.dev.vars.example worker/.dev.vars     # git-ignored (**/.dev.vars)
cd worker && npx --yes wrangler@4.169.1 dev --local --port 8787
VITE_RESTNEST_API_ORIGIN=http://127.0.0.1:8787 npm run dev
```

`.dev.vars` is read by `wrangler dev` only, and — verified against the simulation
rather than assumed — its value **replaces** `[vars]`, it does not merge with it. So a
`.dev.vars` `ALLOWED_ORIGINS` that omits `https://staging.restnest.ca` will refuse that
origin locally. Secrets belong in the same file, never in `wrangler.toml`.

## Local checks

```sh
node --test scripts/generate-sqlite.test.mjs
npx --yes --package typescript@5.9.3 tsc --noEmit -p tsconfig.json
npx --yes wrangler@4.169.1 deploy --dry-run --config wrangler.toml --outdir /tmp/restnest-worker-dry-run
```

The generated seed SQL is not in this repository because it contains production-derived row data.
