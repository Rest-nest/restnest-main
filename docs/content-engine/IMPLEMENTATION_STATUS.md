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
> `node --experimental-sqlite --test worker/scripts/*.test.mjs` → **126/126** (see the 2026-12-05 note below; 57 of them are the engine's own, the rest are `public-rows.test.mjs` and the other suites), plus
> `node --test scripts/content-runner/runner-core.test.mjs` → **23/23** and
> `sudo bash scripts/content-runner/dry-run-installer.sh` → **40 checks** on the installer itself, and
> `scripts/qa-content-check.sh` → **238 probes / 0 failures** against a copy of the local simulation.
> The runner's model call has since been exercised against a live `hermes proxy` end to end (one draft:
> 295 words, 763 tokens, cost 0, accepted by `parseDraft`/`validateDraft`); see `CHANGELOG.md`
> 2026-12-04 and `docs/security/SECURITY_REVIEW_2026-12.md` §13 for what that run did and did not cover.
> The runner is **installed and running** on the VPS now (`restnest-content-runner.service` active as
> `restnest-runner`, self test 4/4, token accepted by the deployed Worker), and **the deployed queue has
> since handed out a real job** — `scripts/qa-first-draft.sh` queued one topic and the runner claimed it
> within a poll. What the Worker rejected is the interesting part: Hermes answered with literal newlines
> inside the Markdown body, which is invalid JSON, so all three attempts died before an article row
> existed. `parseDraft()` now repairs that shape (`PROMPT_VERSION` `2026-12-04.2`), and a draft accepted
> *by the deployed bundle* happened on 2026-12-05: `content-db-migrate.sh` applied 0009 to
> `restnest-staging`, `DEPLOY=1 bash scripts/qa-first-draft.sh` published Worker
> `0b34712c-1d70-48db-bac1-5d7d9c16f015` (26/26 probes) and the queue returned
> `success` on attempt 1 — article `4b92ba89`, 254 words, READY_FOR_REVIEW, `blog_posts` left `Draft`.
> A second press of Generate also used to answer **500**:
> the idempotency index was unique over finished jobs while the handler only reuses pending ones, so
> `worker/migrations/0009_content_job_requeue.sql` scopes it to `('queued','running')` — and that file
> is now applied on staging, which is what makes an already-drafted topic queueable again.
> `generation_enabled` stays off and `approved_source_domains` empty between runs; the driver sets both and
> restores them. Worker suite: **126/126** (57 of them in `content-automation.test.mjs`, 14 in
> `public-rows.test.mjs`) and `scripts/qa-content-check.sh` **238 probes / 0 failures** as of 2026-12-05.
> **Both the RN-S2/RN-S3 batch and the 2026-12-05 reading-experience batch went live on 2026-12-06**, in
> Worker version `fa84ff9a-7b46-4100-b357-1cc393c7a6aa`, with the admin SPA rebuilt behind it: they share
> `worker/src/index.ts` and `worker/src/content-automation.mjs`, so one publish carried both. `scripts/deploy-worker.sh`
> now asserts the RN-S2/RN-S3 shape on every deploy and printed 0 failures against the live host. The live
> model call under the new prompt followed the same day: `scripts/qa-first-draft.sh` took topic
> `134e23be-e59a-4fb2-ada9-299c4b591696` → job `558dac1c-e237-4949-b70f-03be00925e58` → article
> `8636ca1e-0335-4262-b374-0d1b4ddc775d` to `success` on attempt 1 (326 words, 1 692 tokens, cost 0,
> `upstage/solar-mini-4-5:free`), with `internal_links_known` and `external_links_approved` both true and
> `blog_posts` left `Draft` — **RESULT PASS, 0 failures**. What that run does not cover: it uses the driver's
> short word target rather than the 1 200 staging prefers, and nobody has looked at the draft's
> `cover_image_url`, so the R2 cover path is still verified only by the sim.
> Article bodies stay
> Markdown in `content_articles.body` and become HTML only at the write seam; covers come from owned R2
> property photography because `hermes proxy` refuses `/v1/images/generations`; `validateDraft` gained
> `internal_links_known` so a draft that invents a `/properties/` slug fails instead of shipping a dead link;
> `PROMPT_VERSION` is `2026-12-05.1`. Separately, the blog page's `.blog-content` rules had never applied —
> a scoped `<style jsx>` cannot reach markup injected by `dangerouslySetInnerHTML` — and are fixed in
> `restnest-nextjs`, which is a preview-visible, deploy-independent change.
>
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
