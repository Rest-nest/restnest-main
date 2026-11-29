# Content engine implementation status

Status: **code complete, staging not verified** (2026-11-28).

## Implemented

- `supabase/migrations/20261128000002_content_automation.sql`: topics, generation jobs, articles, revisions, research sources, article links, reviews, publication jobs, media and automation settings with RLS/admin policies. `approval_required` defaults to true and API writes cannot disable it.
- `admin-server/src/content/state-machine.ts`: explicit states and transitions. Automation may prepare and submit drafts and publish already human-approved scheduled articles; it can never approve or publish an unapproved draft.
- `admin-server/src/content/provider.ts`: provider abstraction with a deterministic labelled mock fallback, slug generation and approved-domain filtering. Live provider is opt-in via `CONTENT_AI_BASE_URL` / `CONTENT_AI_API_KEY`.
- `admin-server/src/content/service.ts`: topic → verified sources → draft → job → article → revision → `blog_posts` row.
- Admin-owned engine APIs in `admin-server/src/routes/`: topics, generate, weekly generate, article list/detail, transitions (submit, approve, request revision, reject, revise, schedule, publish) and settings. Every route requires a Supabase admin Bearer token; publication asks the public site to revalidate `/blog` and the article path when revalidation is configured.
- Admin UI: `ContentAutomationManager.tsx` with review queue, editor, topics and settings; `useContentAutomation.ts`; `automation-api.ts` requires an explicit `VITE_AUTOMATION_API_ORIGIN` so staging never targets production implicitly.

## Verified

- State-machine tests: automation cannot approve; humans require a reviewer id; unapproved publication is blocked.
- Provider tests: mock draft is labelled, costs zero, and only approved source domains contribute claims.
- `npm test`: 37/37 pass. Admin and Next.js builds exit 0.

## Not verified / open

- Editorial inputs (languages, brand voice, approved sources, image licensing) are placeholders; generation is disabled by default.
- No live AI provider credentials; mock drafts are for workflow exercise only.
- Migrations are not applied to any live database; no staging review or publication journey has been exercised.
- Automatic topic discovery, reviewer notifications, structured-data validation and content-to-booking attribution are not implemented.
