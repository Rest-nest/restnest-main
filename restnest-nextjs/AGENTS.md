# Repository Guidelines

## Project Structure & Module Organization
`src/app/` contains the Next.js App Router surface: route folders, `layout.tsx`, `page.tsx`, `loading.tsx`, metadata files, and API handlers under `src/app/api/`. Keep route-specific client components beside their route when they are only used once, and place reusable UI in `src/components/` (for example `PropertyGallery.tsx` or `Header.tsx`). Shared integrations and helpers live in `src/lib/`, reusable hooks in `src/hooks/`, and top-level context/providers in `src/providers/`. Static images, icons, and brand assets belong in `public/`.

## Build, Test, and Development Commands
Use npm; the repo is committed with `package-lock.json`.

- `npm install`: install dependencies.
- `npm run dev`: start the local Next.js dev server.
- `npm run build`: create a production build; catches many routing and type issues.
- `npm run start`: serve the production build locally.
- `npm run lint`: run the shared ESLint ruleset.
- `npm test`: run every Node test suite — `src/lib/media-hosts.test.mjs`, `src/lib/site-url.test.mjs` and `src/lib/checkout/*.test.mjs` (51 tests as of 2026-12-13).
- `npm run test:media-hosts`, `npm run test:site-url`, `npm run test:checkout`: run one suite on its own.

These are `node --test` suites, not Jest or Vitest, and they need no build step: run them before pushing. Several are *structural* gates that read source files and assert a pattern is absent — `site-url.test.mjs` fails if any of `src/lib/seo.ts`, `src/app/sitemap.ts`, `src/app/layout.tsx` or `src/app/management/page.tsx` hard-codes the production origin again, and `media-hosts.test.mjs` fails if a media origin is hard-coded outside `src/lib/media-hosts.js`. Note that a gate like that also trips on a **comment** naming the value, so describe it rather than spelling it out.

Two values are read at **build** time and must exist in the build environment, because Next inlines `NEXT_PUBLIC_*` by text substitution and a prerendered page bakes the result in: `NEXT_PUBLIC_MEDIA_HOST` (the media origin, set by `../scripts/deploy-preview.sh` from `worker/wrangler.toml`) and `NEXT_PUBLIC_SITE_URL` (the origin every absolute URL on a page resolves from, set by the same script to `https://staging.restnest.ca:8443`). Both live in one CommonJS module each — `src/lib/media-hosts.js`, `src/lib/site-url.js` — and both default to the production value, so a build with no override is unchanged. `src/lib/site-url.js` is CommonJS rather than TypeScript for the same reason: `next.config.js` can `require` it before any compiler runs. Write the env reference as a literal `process.env.NEXT_PUBLIC_X` at the call site; a value reached through a variable does not survive bundling.

## Coding Style & Naming Conventions
Follow the existing TypeScript and React style: 2-space indentation, single quotes, and no semicolons. Use the `@/*` path alias from `tsconfig.json` instead of deep relative imports. Name shared React components in PascalCase, hooks in camelCase with a `use` prefix, and App Router folders in lowercase with hyphens where needed (`booking-policy`, `privacy-policy`, `[slug]`). Prefer function components and keep Tailwind utility classes close to the JSX they style.

## Testing Guidelines
Automated tests exist and CI runs them. The `Next.js public app — install, test, lint, build` job (`.github/workflows/ci.yml`, Node 22, working directory `restnest-nextjs`) applies four steps, and they are not all gates:

- `npm ci` and **`npm test`** — a real gate; the job fails if a test fails. 51 tests as of 2026-12-13.
- **`npm run lint`** — **advisory**, `continue-on-error: true`, with the debt tracked in `KNOWN_ISSUES.md`. It cannot fail the job, so read its output rather than its exit code.
- **`npm run build`** — a real gate, and it is where typechecking happens (Next runs `tsc` as part of the build). There is no separate `tsc --noEmit` step in this job; the `D1 Worker` job has one, for `worker/`. The build step supplies placeholder `NEXT_PUBLIC_SUPABASE_*` values when the repository variables are absent, and sets neither `NEXT_PUBLIC_SITE_URL` nor `NEXT_PUBLIC_MEDIA_HOST`, so a CI build resolves both to their production defaults.

Run `npm test` and `npm run build` locally before pushing, and read `npm run lint`'s warnings even though it will not stop you. For UI work, verify the touched routes, responsive states, and image-heavy flows such as `/properties/[slug]`. For API changes, exercise the relevant handlers in `src/app/api/` with valid environment variables and confirm failure paths are still handled cleanly. For metadata, SEO and origin changes, the check is the served `<head>` on the deployed preview, not the source: fetch the page and read `canonical`, `og:url` and `og:image`, then fetch each absolute URL those names and confirm the status and content type — a 200 `text/html` on an asset path is the SPA fallback and is not the asset.

## Commit & Pull Request Guidelines
Recent history follows Conventional Commit prefixes such as `feat:`. Continue using short, imperative messages like `fix: harden hostaway auth error handling`. PRs should include a concise summary, linked issue or task, affected routes/endpoints, screenshots or GIFs for visible UI changes, and notes about any new environment variables or image host configuration.

## Security & Configuration Tips
Keep secrets in environment variables only. This codebase expects values such as Supabase keys, Google Maps keys, Hostaway credentials, Twilio secrets, `NEXT_PUBLIC_GA_MEASUREMENT_ID`, and `REVALIDATE_SECRET` (shared with the admin dashboard, which calls `POST /api/revalidate` after property changes so cached pages refresh immediately; `/`, `/properties` and `/properties/[slug]` otherwise refresh via ISR every 60s). Never hardcode tokens in components or route handlers, and update `next.config.js` when introducing new external image domains.
