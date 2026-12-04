# Content engine implementation status

> **Stale as to staging (2026-12-04).** The `admin-server/` routes, the Supabase Bearer auth and the
> deterministic mock provider below are not what `staging.restnest.ca` runs. The engine was ported to
> the Worker (`/admin/content/*` in `worker/src/index.ts` + `worker/src/content-automation.mjs`), the
> tables exist in D1 as `worker/migrations/0008_content_automation.sql`, and the mock is replaced by a
> real model call made off-request: `scripts/content-runner/` claims queued jobs and calls
> `hermes proxy` on the VPS (`http://127.0.0.1:8645/v1/chat/completions`; the dashboard on :57427 has
> no completions route). Read the workflow and state semantics here; read the current implementation in
> `CHANGELOG.md` 2026-12-04, `KNOWN_ISSUES.md` §AI content and `docs/security/SECURITY_REVIEW_2026-12.md` §13.
>
> The verification figures below are superseded too: `npm test` for the engine is now
> `node --experimental-sqlite --test worker/scripts/*.test.mjs` → **88/88** (33 content cases), plus
> `node --test scripts/content-runner/runner-core.test.mjs` → **23/23** and
> `sudo bash scripts/content-runner/dry-run-installer.sh` → **40 checks** on the installer itself, and
> `scripts/qa-content-check.sh` → **152 probes / 0 failures** against a copy of the local simulation.
> The runner's model call has since been exercised against a live `hermes proxy` end to end (one draft:
> 295 words, 763 tokens, cost 0, accepted by `parseDraft`/`validateDraft`); see `CHANGELOG.md`
> 2026-12-04 and `docs/security/SECURITY_REVIEW_2026-12.md` §13 for what that run did and did not cover.
> The runner is **installed and running** on the VPS now (`restnest-content-runner.service` active as
> `restnest-runner`, self test 4/4, token accepted by the deployed Worker), but the queue has still never
> handed out a job: `generation_enabled` is off and `approved_source_domains` is empty.
> The `supabase/migrations/20261128000002_content_automation.sql` reference is historical — D1 has no
> RLS, so nothing here enforces row-level policies on staging.
>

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
