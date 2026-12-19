# Phase 7 — Blog automation on production (mini-plan)

Status: **owner decisions settled 2026-12-16, recorded as D-022** — build authorized; nothing executes until each gate GO.

## Goal

The live blog gains the automated content pipeline: the runner drafts articles through Hermes, the owner reviews them in a Content Automation panel on the production admin SPA, and an approved article is published into the existing production Supabase `blog_posts` table (with its cover in a production R2 bucket), which is what the live blog page already reads. Human approval before publishing is unchanged (ADR-004).

## What production already has (measured 2026-12-16)

- The admin SPA served at admin.restnest.ca ships the analytics panel and the rebuilt `/management` page, but **no Content Automation section** — the panel exists only in the main repo's staging admin SPA (task #43) and must be ported.
- The public site's blog page reads `blog_posts` from production Supabase and is untouched.
- `SUPABASE_SERVICE_ROLE_KEY` is already present in `/root/restnest-prod/restnest-nextjs/.env.production` (key name verified; value never read). That is the one place production Supabase credentials live, per D-020.
- The staging pipeline — the template — runs on the VPS today: Worker `restnest-staging-api` (wrangler `database_id` `6db8f37a-…`, R2 bucket `restnest-staging-media`), `restnest-content-runner.service` (`User=restnest-runner`, `EnvironmentFile=/etc/restnest/content-runner.env`, `ExecStart=node /usr/local/lib/restnest-content-runner/run-drafts.mjs`), and `restnest-hermes-proxy.service` (the loopback OpenAI-compatible gateway to Hermes, shared).
- Branded generation (the RestNest voice prompt and 4:3 typeset covers) ships inside the runner and needs no separate work.

## Components

### 7.1 Cloudflare resources (new, isolated per D-020)

- Worker `restnest-prod-api` — the same `worker/` code with a prod wrangler config; routes under a new origin hostname, proposed `content.restnest.ca` (proxied, zone-scoped, same pattern as `media-staging.restnest.ca`).
- D1 `restnest-prod-content` — fresh database, `worker/migrations` applied; never the staging D1.
- R2 `restnest-prod-media` — public bucket for blog covers, served under a media hostname (proposed `media.restnest.ca`, custom domain on the bucket).
- Deploy path: a prod variant of `deploy-worker.sh`. **Gate item:** wrangler deploys need a Cloudflare token with Workers + D1 + R2 scopes; the phase-6 token was DNS/zone-scoped, so the owner either extends it or hands a second scoped token (values never harvested — the self-fill routine applies).

### 7.2 Production runner

- New systemd unit `restnest-content-runner-prod`, `User=restnest-runner`, `EnvironmentFile=/etc/restnest/content-runner-prod.env` (owner-filled, 0600, values never read — key-name count verification only), a `run-drafts.mjs` variant pointed at the prod Worker and prod Supabase.
- Publish step: the runner POSTs the approved article to Supabase REST with `SUPABASE_SERVICE_ROLE_KEY` (D-020's recommended path) and uploads the cover to prod R2.
- Hermes proxy unit is reused as-is (loopback, no new exposure).

### 7.3 Admin UI port

- Port the Content Automation panel + BlogManager from the main repo's admin SPA into `/root/restnest-prod/src` (D-016 pattern: a reviewable patch, `git apply --check` on a clean worktree of their tree, reverse-apply rollback), API base pointed at `content.restnest.ca`.
- Build and copy the new dist to `/var/www/restnest-prod-admin`; the admin bundle-name delta this creates is a recorded known class in the G4 gate.

### 7.4 Rehearsal and first publish

- One real draft through the deployed prod queue into the review list (no publish) — verified in the panel.
- Preflight for the publish step: owner runs a read-only column check on `blog_posts` in the SQL editor so the insert matches the live blog page's render contract (handed query, no secrets).

## Gates and sequencing

- 7.1 resources — GO after the wrangler-token question is settled.
- 7.2 runner — GO after the owner fills the prod runner env file.
- 7.3 UI port — GO after the patch builds clean and the admin panel loads with the new section.
- 7.5 first publish — GO on the article itself (ADR-004).
**Sequencing (settled 2026-12-16):** build now — the two DNS records are created only after G6b closes the 48 h post-flip window.

## Risks and rollback

- The only production write in the whole plan is the `blog_posts` insert (reversible: unpublish/delete the row). Everything else is new isolated resources whose deletion restores nothing and touches nothing.
- D1 quota: staging taught us the usage lesson (task #108); the prod plan carries a usage watch from day one.
- Rollback for the UI port is the reverse patch; for the runner it is `systemctl disable --now`; for the Worker/D1/R2 it is deleting the prod resources (staging untouched).

## Owner decisions (settled 2026-12-16, recorded as D-022)

1. Cloudflare: extend the existing token with Workers + D1 + R2 scopes — no second token.
2. Hostnames: `content.restnest.ca` and `media.restnest.ca` as proposed; their DNS records are created only after G6b closes the 48 h post-flip window.
3. Cadence: weekly batch — 3-5 topics per tick.
4. Panel: the Content Automation section is visible to `super_admin` only.

Implementation note: the production admin SPA authenticates against Supabase while the panel endpoints live on the prod Worker, so the ported panel carries its own Worker login (a seeded admin user in prod D1). This keeps production Supabase credentials in exactly one place (D-020) — the Worker never holds them.

## Execution record — 7.3 Admin UI port (executed 2026-12-16)

Patch `/root/scratch/rn149/rn149-port.patch` (apply with `git apply -p2`), 6 files against `/root/restnest-prod` at HEAD 1f09ce7:

- NEW `src/lib/restnest-admin.ts` — Worker content-service client; API base pinned to `https://content.restnest.ca` (`VITE_RESTNEST_API_ORIGIN` override), `credentials:'include'`; only `RestnestApiError`/`restnestFetch`/`workerMe`/`workerLogin`/`workerLogout` (no `/admin/rows` CRUD — prod blog and stats stay on Supabase, D-020).
- NEW `src/hooks/useContentAutomation.ts` — worker-only port (legacy automation-api branch dropped); the jobs read degrades to an empty queue on failure.
- NEW `src/components/admin/ContentAutomationManager.tsx` — staging manager plus a scoped Worker login gate: `workerMe` → signed-out card (`workerLogin` + `is_admin` check) / forbidden / unreachable (with the DNS hint) / ready; sign-out logs out of the Worker only, never the Supabase session.
- MOD `src/App.tsx` — lazy route `'content'`; `SUPER_ADMIN_ONLY_SECTIONS` gains `'content'`.
- MOD `src/components/admin/Sidebar.tsx` — nav item "Content Automation" (FileText), `adminOnly: true`.
- MOD `src/components/admin/BlogManager.tsx` — null-safe guards only (title/category/publish_date/tags). `BlogForm`/`useBlogPosts` intentionally not ported: their Worker-mode forms would write the empty prod D1 mirror; the prod blog stays Supabase.

D-016 checks: the patch applies clean to a clean HEAD worktree and to the real tree (the tree carries the owner's uncommitted analytics-recorder work; the hunks were placed not to overlap it). Reverse-apply check passes (`git apply -R --check -p2`) — the rollback is the reverse patch.

Build and deploy: `tsc -b` + `vite build` green; dist copied to `/var/www/restnest-prod-admin` (53 assets; 47 stale hashed chunks pruned, `.htaccess` untouched). Headless Chrome: `admin.restnest.ca` renders the Supabase login page with no page errors.

Bundle-name delta (recorded G4 known class): assets 52 → 53 — new `ContentAutomationManager-*.js` chunk; rehashed: `index-*`, `BlogManager-*`, `FirstPartyAnalyticsPanel-*` (the owner's in-flight recorder build now ships), and the rest. Lists kept at `/root/scratch/rn149/assets-{before,after,new,stale}.txt`.

Known pending: the panel's Worker sign-in cannot complete until `content.restnest.ca` is bound (DNS step after G6b); until then the section shows the unreachable card by design. The super_admin-only visibility of the section still needs the owner's logged-in visual check.

## Execution record — #151 DNS binding (executed 2026-12-16)

The owner closed G6b on 2026-12-16 (recorded in the cutover plan), satisfying D-022's gate, and approved the binding. The method is the staging §12 pair — proxied CNAME plus zone route — because the Workers custom-domain API remains unusable with the tokens available:

- CNAME content → restnest-prod-api.restnest.workers.dev, proxied — record c94e8e91ce9d16348efe983bd4d78c81
- route content.restnest.ca/* → restnest-prod-api — route 1439bbf64b5148e3ae843d2daca92cb1
- CNAME media → restnest-prod-api.restnest.workers.dev, proxied — record 26f9dabcf9db278bfe889691f3e23c84
- route media.restnest.ca/* → restnest-prod-api — route 5045f00ec59c4431b021ec6a561ac57f

Created with the designated scoped token through /root/scratch/cf-api.sh (that script is the only reader of the token; nothing else in the zone moved — preflight listed 36 records with no content/media names, and the phase-6 rollback source rn-zone-preflip.json is untouched).

Verified: the API re-list shows both CNAMEs proxied and three zone routes (the staging media route untouched); edge probes with pinned IPs — content /auth/me → 401 {'error':'unauthenticated'}, media /health → 200, media /auth/me → 401 (one transient 522 on the first media probe: route-activation lag, cleared within seconds); public DNS from the Mac via 1.1.1.1 already serves both hostnames on Cloudflare edge IPs.

Known next: the panel on admin.restnest.ca is now reachable — the unreachable card yields to the Worker sign-in. The media var flips (9a MEDIA_HOST, 9b MEDIA_PUBLIC_BASE_URL) wait on their own GO; the public site's image allowlist rebuild follows 9b.

## Execution record — #151 media flips and allowlist (executed 2026-12-16)

Owner GO for both flips the same day. Staging's two-deploy discipline kept: 9a and 9b are separate commits and separate wrangler deploys, each with the full prod probe set (DNS_READY=1).

- 9a (`0e31912`): `MEDIA_HOST = "media.restnest.ca"` — worker version `21837f39-e4b6-4450-b793-1fb1e59f8a75`. All probes green; the media origin's first `/health` probe needed one retry (edge propagation of the new version), then refused `/health` 404, refused `POST /auth/login` 404, set no cookie. `MEDIA_PUBLIC_BASE_URL` deliberately stayed on the workers.dev base during 9a, so no stored URL moved until the cookieless host was proven.
- 9b (`51f2b04`): `MEDIA_PUBLIC_BASE_URL = "https://media.restnest.ca/media"` — worker version `d01e430a-47ae-4fdd-a1bf-15a5b10d7ab1`; the deploy output's binding list names the new base. The same probe set ran green again, including the content.restnest.ca path over real DNS.

Prod-specific note: staging's 9b assertion (grep-count the catalog for the new host) has no prod twin — prod D1 holds no public catalog by design (D-020). The first media.restnest.ca URLs in production will come from the first runner draft (7.4) and are verified by the owner in the panel.

Public site allowlist (owner-approved in the same GO): `remotePatterns` in the prod tree's next.config.js gained `media.restnest.ca` (uncommitted, per the D-016 prod-tree convention). Rebuild rc=0; standalone re-synced (public/ 28 entries, .next/static); `restnest-prod` restarted and active; https://restnest.ca/ 200 with the production title. The optimizer probe proves the pattern is live: a media.restnest.ca URL answers `url parameter is valid but upstream response is invalid` (allowed, fetch attempted — no object exists yet), while `attacker.example` answers `url parameter is not allowed` (gated). Same distinction staging §13 recorded.

Rollbacks: 9a = empty `MEDIA_HOST` and redeploy; 9b = restore the workers.dev base and redeploy (stored URLs are rewritten at read time, nothing persisted); allowlist = drop the one pattern block and rebuild.
## Execution record — 7.2 Production runner (executed 2026-12-16)

Owner GO ("Proceed to #150"). The runner now exists on the VPS in exactly the staging shape plus the production gate:

- Unit `restnest-content-runner-prod` (User=restnest-runner, installed and enabled) — the same sandbox as staging: NoNewPrivileges, PrivateTmp, ProtectSystem=full, ProtectHome=true, InaccessiblePaths=/var/run/docker.sock, ReadWritePaths=/var/lib/restnest-content-runner-prod, UMask=0077.
- Install dir /usr/local/lib/restnest-content-runner-prod, work dir /var/lib/restnest-content-runner-prod, env /etc/restnest/content-runner-prod.env — 10 keys, 0600, values never read (key-name count verification only). Hermes proxy unit reused as-is (loopback, no new exposure). Runner config matches staging key-for-key plus RUNNER_ALLOW_PRODUCTION_ORIGIN=1; no image step (IMAGE_API_URL absent, same as staging).
- Secret: deploy-worker-prod.sh pushed the runner token (64 chars) to the prod Worker — version `351e2962-…`, DEPLOY_RC=0, full probe set green. Anonymous claim gates now answer 401 on both the job and the publication path.
- First install self-test was 3/4 with the then-expected "runner token accepted" 503 (secret not yet pushed). A re-run through the interactive installer with piped answers misaligned on the second pass (a drifted prompt line landed in the SUPABASE_URL slot, exit 1) — disk state was already correct and untouched. Resolved by running the self-test directly via systemd-run in the exact installer sandbox (the unit's own properties): **checks=4 failures=0** — worker reachable (content.restnest.ca → 401 unauthenticated), runner token accepted (gate passed, probe job not found — the pushed secret proven), work directory, hermes proxy reachable (200, the operator's model resolves on the free path).
- Unit started: active; journal shows the healthy loop — runner_start mode=http origin=https://content.restnest.ca production=YES publication=no, then claim_idle reason=queue_empty queued=0.

Publication config is the last owner item: the two SUPABASE lines are absent from the env until the owner fills them (self-fill, values never read — key-name count verification only), so publication=no and the runner cannot write anywhere until then; drafts still flow into the review queue regardless.

Known next (7.4): owner self-fill of SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, the read-only blog_posts preflight in the SQL editor, then one draft through the prod queue (no publish) verified in the panel; first publish on its own GO (ADR-004).


## Execution record — D-023 Supabase session bridge (executed 2026-12-16)

The Content Studio no longer shows its own sign-in card: the panel session is now derived from the
admin Supabase session. Worker: new `POST /auth/bridge` (module `worker/src/supabase-bridge.mjs`)
verifies the SPA's Supabase access token server-side against
`GET https://supabase.restnest.ca/auth/v1/user` using the **public** anon key (pushed as a Worker
secret by `deploy-worker-prod.sh` step 3b, extracted from the public admin bundle — no env file is
ever read), then requires `app_metadata.restnest_panel === 'super_admin'` (admin-only-writable claim,
fail-closed 403 `panel_denied`), upserts the local `users` + `admin_user_roles` rows and mints the
standard `restnest_session` cookie. Rate limit `bridge:ip` 20/15 min per IP; unset vars → 503
(fail-closed). SPA: `ensurePanelSession()` auto-bridges on gate check and `restnestFetch` silently
re-bridges once on 401; the sign-in card, `workerLogin` UI and `PanelLogin` component are gone. The
seeded Worker password login stays as a hidden break-glass (endpoints only, no UI). CSRF gate
unchanged: the first bridge carries no cookie, a re-bridge presents the allowlisted admin Origin.

Deploy 2026-12-16 ~19:50 CET: prod Worker `restnest-prod-api` v`d82e4814`; `SUPABASE_ANON_KEY` secret
pushed (169 characters); all 19 deploy probes green, including `bridge without token → 400` and
`bridge with a garbage token → 403`; same two shapes confirmed live on the DNS-bound host
content.restnest.ca. The admin SPA was rebuilt and served with stale chunks pruned. One deploy-script
fix on the way: the anon-key extraction filter expected the configured host inside the JWT `iss`, but
the self-hosted issuer is literally `supabase` — the filter now accepts `iss == "supabase"` or the
configured host, still requiring `role == "anon"` and exactly one match in the bundle.

Owner handoff: in the Supabase dashboard (Authentication → Users), set on each authorized user
`app_metadata = {"restnest_panel": "super_admin"}`, then open Content Studio while logged into the
admin panel — no card, the panel loads straight from the derived session. Users without the claim see
the denied card.

## Execution record — #159–#162 blog autopilot, brand gate, live proof (executed 2026-12-16)

Worker (#159): brand-gate auto-approval (`autoApproveDecision` — production, setting on, validation
passed, no blocking warning; the only tolerated warning is the config-class approved-source-domains
one), runner-gated `POST /admin/content/topics/ingest` (≤25 topics, title/dedupe/destination/
related-property validation, IDEA rows), `GET /admin/content/properties/brief` for the topic prompt,
migration `0011_auto_publish.sql` (`content_settings.auto_publish_enabled`,
`content_articles.auto_approved`). Runner (#160): `weekly-topics.mjs` (destinations Kelowna /
Whistler / Sunshine Coast, Monday gate, ISO-week done-marker, bracket-scan JSON parse),
`--topic-gen-once` mode, publish pacing via `countPublishedOn` (15-min cache, default-deny on an
unprovable Supabase count) and `PUBLISH_PER_DAY` (default 1, clamp 1–10). Tests: worker 74, runner 57.

Deploy (#161, owner GO "Full deploy + live proof"): migration 0011 applied to prod D1; prod Worker
deployed three times (ingest-enqueue fix, then the INSERT-param fix below), every deploy's probe set
green; `generation_enabled=1` and `auto_publish_enabled=1` written in prod D1; the runner unit was
updated by copying the code files into the install dir and restarting — the interactive installer
was deliberately not re-run because it rewrites the env file from a fixed template. Live
`--topic-gen-once` proof: 5 topics generated and ingested → 5 generation jobs → 5 drafts through the
gate: **3 APPROVED** (review rows with NULL reviewer, publication jobs queued), **1 READY_FOR_REVIEW**
(blocking warning: "The draft links no RestNest property"), **1 FAILED_VALIDATION** (0 `## ` headings
in a 702-word body). Both holds are the gate working as designed and stay for the owner's review.

Bug caught by the live proof: the #159 article INSERT swapped two bound params, so
`auto_approved` held job UUIDs and `generated_by_job_id` held the boolean. Fixed in `worker/src/index.ts`
(now `autoApprove ? 1 : 0, id` in the columns' order), pinned by a source-regex regression test in
`content-automation.test.mjs`, redeployed, and the 5 affected prod rows repaired with one audited
UPDATE and read back to confirm. Staging was brought onto the same source for consistency (migration
0011 + worker deploy, probes green). SPA (#162): Content Studio now shows an "Auto-approved" badge
for `auto_approved` articles and labels the reviewer line "Approved by the brand gate" instead of
mislabeling it "Human approved"; prod admin rebuilt and pruned into `/var/www/restnest-prod-admin`.

Remaining owner items (updated 2026-12-19): the env self-fill landed (record below) and the two
gate-held drafts still need a human decision (edit or re-queue); the first publish awaits its own
ADR-004 GO.

## Execution record — local image API (executed 2026-12-16)

The owner chose local image generation over an external API. The VPS has no GPU (8 cores, 23 GB RAM,
383 GB free), so covers are generated on CPU by a self-hosted OpenAI-compatible service:
`restnest-image-api.service` runs `scripts/content-runner/image-api/app.py` (FastAPI) from a venv at
/opt/restnest-image-api, bound to 127.0.0.1:7860 only, sandboxed like the runner (NoNewPrivileges,
ProtectSystem=full, ProtectHome, MemoryMax 20G, OMP_NUM_THREADS=8) as user `restnest-image`. Model:
SDXL-Lightning 8-step (Apache 2.0) over the SDXL base (Open RAIL++-M) — commercial use OK, no external
API key. It speaks the runner's contract exactly: POST /v1/images/generations {model,prompt,n,size} →
{"data":[{"b64_json":…}]}; guidance pinned to 0.0 as Lightning requires; requested sizes mapped to the
SDXL aspect-ratio buckets. Measured live: pipeline loads in ~21 s, one brand-cover prompt (1536x1024)
in 190 s. Runner env handed to the owner: IMAGE_API_URL=http://127.0.0.1:7860/v1/images/generations,
IMAGE_MODEL=sdxl-lightning-8step, IMAGE_SIZE=1536x1024, IMAGE_TIMEOUT_MS=600000; IMAGE_API_KEY is not
needed (the loopback service ignores bearer). The SUPABASE lines were filled by the owner on 2026-12-19 (next record).




## Execution record — publication env + schema contract (executed 2026-12-19)

The runner env is complete: the owner filled SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (plus the four
IMAGE_API lines). The first attempt crashed because SUPABASE_URL carried an invisible leading
character — the https gate raised ConfigError and the unit exited 2 with USAGE. The owner rewrote
only that line (python one-liner, dedupes, 0600 preserved); the restart's runner_start line reads
publication=yes image=yes, and the service-role key is proven real by Supabase itself: the three
queued publication jobs reached it and got a real Postgres answer back.

That answer was 42P10 on every attempt: blog_posts had no unique constraint on slug, which the
executor's on_conflict=slug + merge-duplicates upsert requires. The error also proves the table and
every payload column exist (a missing column would be 42703). All three jobs went failed at
attempts=3; nothing was written. The owner ran the read-only preflight in the SQL editor and created
the unique index on slug. Verified write-free from the VPS: a probe POST of only {slug: <a slug
already live>} with merge-duplicates — a no-op merge on an existing row — now plans clean (200, no
42P10) and the row count is 1 before and after. Constraint in place, nothing written.

Owner decision: hold the attempts reset. The three failed jobs stay failed; Monday's autopilot tick
queues fresh jobs and the first publish lands then, on its own ADR-004 GO.


## Execution record — D-023 claim applied (executed 2026-12-19)

The bridge is live and fail-closed end to end: POST /auth/bridge with no token answers 400
invalid_json, a wrong body shape answers token_required, and a garbage supabaseToken answers 403
panel_denied — the last proving the Worker verified against Supabase with the anon key (the
SUPABASE_ANON_KEY Worker secret is set) and only the claim check denied entry. The claim was applied
through the GoTrue admin API by a staged script (/root/scratch/d023-claim.mjs) that reads the runner
env at runtime and prints status/email/claim only: info@restnest.ca answered 200 with
app_metadata.restnest_panel = super_admin (merged, so prior metadata survives). The production auth
roster is four users — cavernacentral@gmail.com, beatricecaryl@gmail.com, accounting@restnest.ca,
info@restnest.ca — and hudsonargollo@gmail.com is NOT in it (the D-021 roster predates the cutover).
Owner decision: the panel claim stays on info@restnest.ca alone; no account is created for the
gmail. The end-to-end proof is the owner opening Content Studio at admin.restnest.ca — the bridge
mints the panel session from the Supabase login, so there is no sign-in card and no panel_denied.
