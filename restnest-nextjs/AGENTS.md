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

There is no `npm test` script in the current repo.

## Coding Style & Naming Conventions
Follow the existing TypeScript and React style: 2-space indentation, single quotes, and no semicolons. Use the `@/*` path alias from `tsconfig.json` instead of deep relative imports. Name shared React components in PascalCase, hooks in camelCase with a `use` prefix, and App Router folders in lowercase with hyphens where needed (`booking-policy`, `privacy-policy`, `[slug]`). Prefer function components and keep Tailwind utility classes close to the JSX they style.

## Testing Guidelines
Automated tests are not configured yet, so every change should at minimum pass `npm run lint` and be manually checked in `npm run dev`. For UI work, verify the touched routes, responsive states, and image-heavy flows such as `/properties/[slug]`. For API changes, exercise the relevant handlers in `src/app/api/` with valid environment variables and confirm failure paths are still handled cleanly.

## Commit & Pull Request Guidelines
Recent history follows Conventional Commit prefixes such as `feat:`. Continue using short, imperative messages like `fix: harden hostaway auth error handling`. PRs should include a concise summary, linked issue or task, affected routes/endpoints, screenshots or GIFs for visible UI changes, and notes about any new environment variables or image host configuration.

## Security & Configuration Tips
Keep secrets in environment variables only. This codebase expects values such as Supabase keys, Google Maps keys, Hostaway credentials, Twilio secrets, `NEXT_PUBLIC_GA_MEASUREMENT_ID`, and `REVALIDATE_SECRET` (shared with the admin dashboard, which calls `POST /api/revalidate` after property changes so cached pages refresh immediately; `/`, `/properties` and `/properties/[slug]` otherwise refresh via ISR every 60s). Never hardcode tokens in components or route handlers, and update `next.config.js` when introducing new external image domains.
