# RestNest admin content engine

This directory is the **admin-owned backend for Content Studio** in
`Rest-nest/restnest-main`. It contains every privileged part of the blog
engine: prompt/provider, state machine, draft pipeline, Supabase service-role
access, admin authorization and the HTTP routes used by the Vite admin app.

The public Next.js site no longer hosts content generation or editorial APIs.
It keeps read-side blog rendering and the generic on-demand revalidation
endpoint; publishing asks that endpoint to refresh `/blog` and the article path.

## Run locally

From the repository root:

```bash
npm run content-engine:dev
```

By default the engine listens on `http://127.0.0.1:8787`. Point the admin build
at it explicitly:

```bash
VITE_AUTOMATION_API_ORIGIN=http://127.0.0.1:8787 npm run dev
```

No production origin is ever inferred.

## Environment (server-only)

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` / `VITE_SUPABASE_URL` | Supabase project URL for the service client |
| `SUPABASE_SERVICE_ROLE_KEY` | Service-role key; never exposed to the browser |
| `ADMIN_ENGINE_HOST` | Bind host (default `127.0.0.1`) |
| `ADMIN_ENGINE_PORT` | Bind port (default `8787`) |
| `ADMIN_ENGINE_ALLOWED_ORIGINS` | Comma-separated admin UI origins allowed by CORS |
| `CONTENT_AI_BASE_URL` | Optional OpenAI-compatible base URL |
| `CONTENT_AI_API_KEY` | Optional provider key; without it drafts are labelled mocks |
| `CONTENT_AI_MODEL` | Optional model name (default `gpt-4o-mini`) |
| `REVALIDATE_API_ORIGIN` / `NEXT_PUBLIC_SITE_URL` | Public site origin for post-publish revalidation |
| `REVALIDATE_SECRET` | Must match `REVALIDATE_SECRET` on the public Next.js site |

`ADMIN_ENGINE_ALLOWED_ORIGINS` must include the deployed admin origin. Localhost
origins are allowed for development; an unlisted browser origin receives no
CORS headers and a `403`.

## Safety rules

- Every route requires the signed-in user's Supabase access token as `Authorization: Bearer …`.
- The service-role key stays in this process.
- `approval_required = false` is rejected by the settings and transition routes.
- Automation cannot approve a draft or publish an unapproved article.
- Without provider credentials the generator returns a clearly labelled mock draft.
- Revalidation failure does not block publication; it is returned as a warning and ISR still refreshes the page on its normal window.

## Verification

```bash
npm run content-engine:test
npm run content-engine:typecheck
```
