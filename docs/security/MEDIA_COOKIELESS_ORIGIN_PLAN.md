# Cookieless origin for `/media/*` — the last half of RN-S5

**Status: steps 1–7 landed in code 2026-12-07 (`ee08f59`) and have been on the deployed bundle since Worker version `8480ac74-fec2-4356-9c21-83c5b3d3168b`; step 8 was bound on 2026-12-08 (§12), and 9a put `MEDIA_HOST` live the same day as Worker version `11a437b5-6bbb-4ad4-9139-0b2d9b5353cb` (`8e38bae`), verified by 48 live assertions rc=0. Step 9b — flipping `MEDIA_PUBLIC_BASE_URL` onto the new host — and step 10 are what remain.** Written 2026-12-07 at tip `dda387d`, after the content-type half (`c84e79c8-933f-4c34-93c7-c48232faf4dd`) and the CORS narrowing (`8736a9a` → `e83122d9-4d09-481b-a6a9-77d0d5ce32ad`) both went live on staging.
**No longer blocked:** the DNS binding §5 step 8 waited on exists (§12), built as a proxied CNAME plus a zone route rather than the custom-domain flow the dashboard offers. Everything in §5 except step 8 was code and was sim-verifiable before that action existed — which is how it was built — and §11 records what each step is proved by, §12 what step 8 and 9a are.

Every number below was measured on 2026-12-07, not inferred from the review. §10 lists what this box cannot measure and therefore what still has to be confirmed live.

---

## 1. What moving the host buys — and what it does not

Media bytes are currently served from `restnest-staging-api.restnest.workers.dev`, which is also the origin that can mint an admin session: `/auth/login`, `/auth/logout`, `/admin/*` are all routable there (`worker/src/index.ts:3190+`), `isSecure()` trusts client-supplied headers on that origin (RN-S13), and RN-S19's direct-Worker mode is what puts cookies on it. So the whole point of RN-S5's type allowlist is that a *page* can never be built out of uploaded bytes on a session-bearing origin. That guarantee is only as strong as the routing: one handler that returns HTML, one redirect, one `Set-Cookie` added to the media path later, and the stored-XSS class becomes session theft again.

A cookieless origin turns that into a structural property instead of a behavioural one. On `https://media-staging.restnest.ca` there would be **no route other than `GET|HEAD /media/*`**, therefore nothing that can set a cookie, therefore any future media bug — including one this review has not imagined — lands on an origin that holds no credentials. Browsers help here for free: no cookie is sent to a host that never received one, and measured today **no cookie in this Worker is scoped to the parent domain** (`git grep "Domain=" -- worker/src` is empty; the three `Set-Cookie` sites are `index.ts:282`, `:293`, `:925`, all host-only), so a subdomain genuinely starts clean.

What it does **not** buy: authorization. `/media/*` stays unauthenticated, so an owner document remains readable by anyone holding its `uploads/<folder>/<uuid>-<name>` key. That is a different change — signed/expiring URLs or a session check on the read — and it is listed as Option C below only so nobody mistakes this plan for it.

---

## 2. Starting state, measured

| Fact | Value | Source |
|---|---|---|
| Media URLs a client can reach today | 1,649, all on `restnest-staging-api.restnest.workers.dev`, 0 on any other host | `/root/scratch/rn-s5/census-cors-live.tsv` (f6) |
| How those URLs get there | read-time string rewrite, not storage | `worker/src/index.ts:99-108` (`LEGACY_MEDIA_PREFIX` → `mediaBase(env)`), applied only inside `jsonMedia()` (`:120-124`) |
| What D1 actually stores | **2,250 values in 6 columns, 100% legacy `https://supabase.restnest.ca/storage/v1/object/public/stoarge/…`; 0 with the workers.dev host; 0 relative** | scan of every text column of the local copy of the staging D1 (`worker/.wrangler/state/v3/d1/…/6bf359b3….sqlite`): `property_images.image_url` 1,965, `experience_images.image_url` 91, `experiences.featured_image_url` 75, `properties.featured_image_url` 42, `accounting_invoices.file_url` 39, `blog_posts.featured_image_url` 38 |
| Rewritten response paths | 9 call sites: property list/detail, experience list/detail, blog list/detail, locations, amenities, SEO settings | `grep -n jsonMedia( worker/src/index.ts` |
| Un-rewritten response paths | 196 plain `return json(` — including the admin reads `handleAdminRows` (`:1212`, returns at `:1233`) and `handleAdminProperties` (`:558`) | same grep |
| Consequence of that gap | the admin panel still gets legacy-host URLs, and five components hard-code them outright: `src/components/admin/Sidebar.tsx:71`, `src/components/auth/LoginPage.tsx:85`, `restnest-nextjs/src/app/journey/page.tsx:11`, `…/journey/JourneyPageClient.tsx:86,326`, plus a third host allowlist in `…/app/guest/GuestImage.tsx:6` | `git grep -n supabase.restnest.ca` |
| Is the legacy host still alive? | yes — `supabase.restnest.ca` → 95.217.57.161, `/` answers `401 application/json` | curl from the VPS |
| Media policy already on the route | inline allowlist type + sandbox CSP, `octet-stream`+`attachment` otherwise, `nosniff`, `immutable`, ETag/304, HEAD, ACAO = `ALLOWED_ORIGINS` echo, never `*`, never credentialed, `Vary: Origin`; not CDN-cached (no `cf-cache-status`/`Age`) | `worker/src/media-type.mjs`, §RN-S5 of the review |
| Places the host is compiled in | `worker/wrangler.toml:11`, `worker/src/index.ts:100`, `restnest-nextjs/next.config.js:28`, `restnest-nextjs/src/app/layout.tsx:118-119` — and in tooling: `scripts/deploy-worker.sh:33,115`, `scripts/rn-s5-media-census.sh:20`, `scripts/rn-s5-media-check.sh:43`, `scripts/qa-content-check.sh:276,277,490` | `git grep -n restnest-staging-api` |

**Zone facts, from the authoritative nameservers (`dig @lucy.ns.cloudflare.com`), not the resolver.** `restnest.ca` NS is `miles`/`lucy` (Cloudflare). `staging.restnest.ca` resolves to Cloudflare edge IPs (proxied) and its origin cert is a Cloudflare **Origin CA** cert valid 2026-12-03 → 2041. Three subdomains already exist and point at a **Hetzner box that is not ours** (`65.108.145.78`, rDNS `static.78.145.108.65.clients.your-server.de`, ports 80 and 443 both refusing): `media.restnest.ca`, `api.restnest.ca`, `cdn.restnest.ca`. And the zone has a **wildcard**: `zz-qwerty-8842.restnest.ca` answers `65.108.145.78` with the `aa` flag set.

Two things follow. A new subdomain is *not* free-by-default — the wildcard already claims it, so the change is "add an explicit record that outranks the wildcard", which is exactly what a Worker custom-domain binding does for you. And a mistyped media hostname will not NXDOMAIN; it will resolve to somebody else's server, which is a reason to retire `media.restnest.ca` / `api.restnest.ca` / `cdn.restnest.ca` and the wildcard as a separate owner decision (§9).

---

## 3. How to hang the host

**Option A — Worker custom domain (recommended).** Bind `media-staging.restnest.ca` to the existing `restnest-staging-api` Worker in the Cloudflare dashboard. Cloudflare creates the DNS record and terminates TLS itself: no Origin CA request, no nginx server block, no cert renewal, and the bytes go edge → R2 without crossing the Contabo box. Requirement to confirm (owner, one look): the `restnest.ca` zone must be in the same Cloudflare account as the Worker — `CHECKLIST.md:221` records account `c0678b9f10613711c4373fb17dd0a7d0` (`info@restnest.ca`) as the Worker's account, but this box has no API access to verify the zone's account. Cost: it binds *the whole Worker* to that hostname, so the code gate in §4 is mandatory rather than nice.

**Option B — nginx on the VPS.** Explicit DNS-only A → `77.216.136.111`, reuse the existing Origin CA cert, add a `server` block that proxies `/media/` to the Worker with `proxy_set_header Host restnest-staging-api.restnest.workers.dev` — `scripts/add-forwarded-host.sh` is the precedent for editing these blocks idempotently, including a timestamped backup of the config first. Works without the same-account condition, and is the fallback if Option A is refused. Two costs beyond money: every gallery byte transits the VPS, and it adds a second place where the trap this review already documented lives — `staging.restnest.ca` has *no* `location /media`, so nginx silently answers media paths with the SPA's `index.html`. It also breaks the §4 comparison: nginx rewrites `Host` to the Worker hostname, so the gate would have to trust `X-Forwarded-Host` — the same header RN-S1 had to learn about — and a header a client can forge is a weak thing to hang "this origin has no routes" on.

**Option C — not this plan.** Signed/expiring R2 URLs, or a session check on `/media/*`. This is the only thing that removes "public by key", and it is what RN-S5's §"Open: access control" ultimately points at. Do A first: it is the prerequisite that makes C safe to add later, because C puts a credential on the media path and the media path must not be the session path.

**Name choice.** Do not touch `media.restnest.ca`: it exists in a production zone and repointing it is a production DNS change. Use `media-staging.restnest.ca` for staging. The code takes the host from a variable, so the production cutover reuses the identical path with `media.restnest.ca` once the owner decides what happens to the legacy record.

---

## 4. The invariant, and the code that enforces it

`MEDIA_HOST` is a new optional var (plain `[vars]`, not a secret — same class as `MEDIA_PUBLIC_BASE_URL`). Two behaviours, both trivially testable:

1. **Host gate, first thing in `fetch`** — before the CSRF check at `index.ts:3176` and before routing at `:3181`. If `url.hostname === MEDIA_HOST`: serve `GET|HEAD /media/*` and nothing else; every other path returns `404 {"error":"not_found"}`. The response on that host never carries `Set-Cookie`, and that must be an assertion in the gate (§6), not a hope. (Option A gives a truthful `url.hostname`. Under Option B the Worker only learns the browser-facing host from `X-Forwarded-Host`, which a direct caller of `…workers.dev` can set to anything — so if B is chosen, the gate must key on the *Worker's own* hostname for that deployment, e.g. a dedicated `MEDIA_WORKER_HOSTNAME`, and treat the forwarded header as informational only. This is the RN-S1 lesson repeating: never decide a trust boundary from a header the client controls.)
2. **Unset means unchanged.** If `MEDIA_HOST` is absent, behaviour is exactly today's. That is what lets the code ship days before DNS exists, and it is the reason this can be landed without the owner being available.

Controls, in a new `worker/scripts/media-host.test.mjs` alongside the 22 existing media ones: media host answers `/media/x.jpg`; media host 404s `/health`, `/api/properties`, `/admin/rows/guests`, `POST /auth/login`; the login 404 carries no `Set-Cookie`; with `MEDIA_HOST` unset the API host still serves media; and one control that walks *every* registered route and asserts the media host rejects it — so adding a route later cannot silently reopen the host.

---

## 5. Changes, in dependency order

| # | Change | Where | Who | Proved by |
|---|---|---|---|---|
| 1 | `MEDIA_HOST` var + host gate + `mediaCorsHeaders` unchanged on the new host | `worker/src/index.ts:3168-3188`, `wrangler.toml [vars]` | me | §4 controls, sim |
| 2 | `rewriteMediaUrls()` from one prefix to an ordered prefix list, adding **the old absolute media base** → new base | `worker/src/index.ts:99-108` | me | unit control; also fixes rows written absolute by `scripts/qa-content-check.sh:490-491` |
| 3 | Put the admin read paths behind the rewrite: `handleAdminRows`, `handleAdminCreateRow`, `handleAdminUpdateRow`, `handleAdminProperties` (`:558`, `:1212`, `:1239`, `:1277`) | `worker/src/index.ts` | me | new sim check: an admin row read contains no `supabase.restnest.ca` |
| 4 | Retire the five hard-coded legacy URLs in components, and fold `GuestImage.tsx:6`'s allowlist into one constant | admin SPA + Next app | me | build + the existing screenshot pass |
| 5 | Next allowlist **pair**: `remotePatterns` host and the `preconnect`/`dns-prefetch` links, both edited together, old host kept for one release | `next.config.js:28`, `layout.tsx:118-119` | me | headless-Chrome desktop+mobile render of a gallery page |
| 6 | `referrerHost`'s internal list, so a media host never counts as referral traffic | `worker/src/analytics-overview` + its test at `worker/scripts/analytics-overview.test.mjs:150` | me | existing test extended |
| 7 | Tooling: census `API=` default, `rn-s5-media-check.sh` `LIVE=`, `deploy-worker.sh` `WORKER_ORIGIN` stays (the API host is unchanged), `qa-content-check.sh` cover URLs → keys, not absolute URLs | `scripts/*` | me | the runs themselves |
| 8 | **DNS / custom-domain binding for `media-staging.restnest.ca`** | Cloudflare dashboard | **owner** | `dig` returns a Cloudflare edge IP, not `65.108.145.78` |
| 9 | Flip the var and publish: `MEDIA_PUBLIC_BASE_URL = https://media-staging.restnest.ca/media`, then the gate | `worker/wrangler.toml:11` + `scripts/deploy-worker.sh` | me with the token | §6 |
| 10 | Post-cutover decision: keep answering on the old host for the cache tail, or 301 `/media/*` on the API origin to the new one | `worker/src/index.ts` | me after step 9 | a probe that an old-host URL still resolves or redirects, never 404s |

Steps 1-7 are one reviewable batch and none of them changes what the deployed site does until step 9.

**Where each step stands after `ee08f59`.** 1 ✅ `MEDIA_HOST` is in `worker/wrangler.toml:27` as an empty plain var and the gate is the first thing `fetch()` does; 2 ✅ `mediaPrefixPairs()` in `worker/src/media-type.mjs` replaced the single-prefix `split/join`, and `LEGACY_MEDIA_PREFIX` moved out of `index.ts` with it; 3 ✅ seven admin/media reads return `jsonMedia` — `handleAdminProperties`, `handleAdminRows`, `handleAdminCreateRow`, `handleAdminUpdateRow`, `handleMediaList`, `listInvoices`, `handleChanges`; 4 ✅ the five hard-coded component URLs are gone (Sidebar, LoginPage, `journey/page.tsx` metadata, both `JourneyPageClient` heroes) and `GuestImage.tsx`'s private allowlist is now the shared list; 5 ✅ `remotePatterns` and the preconnect pair both read `restnest-nextjs/src/lib/media-hosts.js`, so they cannot drift apart again; 6 ✅ `mediaInternalHosts()` feeds the overview's referral classifier; 7 ✅ `scripts/media-config.sh` derives the host from the tracked toml and the census / media-check / content-check / deploy gate all default to it. 8 ⬜ owner. 9–10 ⬜ after 8.

Two corrections to §2 that only showed up while building this: the six legacy-prefixed columns are **not** all reachable from the sim's database (see §11's seed note), and `accounting_invoices` is not in `ADMIN_TABLES` — its media column leaves through `/admin/accounting/invoices` (`listInvoices`), which is why step 3 names the invoices handler rather than a fourth row route.

---

## 6. Gate additions — what the deploy must refuse to pass

Rehearsed the same way the CORS section was: fail against the bundle deployed now, pass against the fixed code, and prove a stale edge cannot produce a false pass — using `wait_for_bundle()` plus the `media_head()` retry pattern, because Cloudflare activates versions gradually and header assertions are exactly what races it (measured on 2026-12-07, §RN-S5 of the review).

- Every `/media/…` URL returned by the public API is on `MEDIA_HOST`; **0** responses still contain `restnest-staging-api…workers.dev/media` and **0** contain `supabase.restnest.ca`.
- `MEDIA_HOST/health`, `/api/properties`, `/admin/rows/guests` → 404; `POST /auth/login` on `MEDIA_HOST` → 404 **with no `Set-Cookie` in the response** — this is the invariant, so it is the probe that matters most.
- `MEDIA_HOST/media/<sampled key>` still answers `image/jpeg` + sandbox CSP + `nosniff` + `immutable` + ETag + `304` + HEAD; a legacy html/svg key still answers `octet-stream` + `attachment`.
- CORS on the new host unchanged: foreign origin refused, **`SAME_ORIGIN` still echoed** — note this is a real dependency, not a leftover: `src/components/admin/accounting/InvoicesTab.tsx:177` fetches `inv.fileUrl`, and after step 9 that URL is a media-host URL, so the media host must still answer the allowlist or invoice → Drive breaks.
- The API origin keeps working while the transition window is open: an old-host media URL returns the object (or a 301, per step 10), never the SPA index — the `staging.restnest.ca` `try_files` trap, asserted explicitly this time.
- Whole-bucket re-census with `API=https://media-staging.restnest.ca`, expecting 1,649 objects, 1,649 CSPs, 0 script-capable, 0 foreign grants, on the new host.

---

## 7. Rollout and rollback

The property that makes this cheap: **nothing writes to D1 or R2.** Stored rows are 100% legacy-prefixed (2,250 values, 0 absolute), so the served host is a variable plus a read-time rewrite. Backing any step out is a var change and a redeploy; there is no data to restore.

1. Land 1-7, sim-verified, `MEDIA_HOST` unset → live behaviour bit-identical. Rollback: revert commit.
2. Owner adds the hostname (step 8). No effect until step 9 — a bound host with `MEDIA_HOST` unset simply answers the API routes, which is why the gate should be merged *before* the DNS step, not after.
3. Flip the var, publish, run the gate; wait out activation rather than trusting the first answer.
4. Re-census on the new host; screenshot the public gallery and the admin invoice/owner-document tabs.
5. Rollback at any point: `MEDIA_PUBLIC_BASE_URL` back to the workers.dev base and redeploy. Objects are unchanged, keys unchanged, caches keyed by URL go cold but not stale.

---

## 8. Order of work

Do **RN-S6 first, or in the same batch.** `ALLOWED_ORIGINS` now decides which origins may script-read `/media/*`, and this change moves that grant to a second hostname; tightening the list (`worker/wrangler.toml:9` — two `localhost` ports and an unrelated client domain) while the media host is still the API host is strictly easier than after, when a second host is in play. Then 1-7, then ask for the 5-minute owner action, then 9-10.

Rough effort: one session for 1-7 including controls and gate rehearsals; 5 minutes owner time; one short live pass. No bucket copy, no D1 migration, no frontend release beyond step 5.

---

## 9. Risks worth naming

- **Same-account unknown.** If `restnest.ca` is not in the Worker's Cloudflare account, Option A is refused and Option B (nginx) becomes the path. Confirmable in one dashboard look, or by a scoped token.
- **The wildcard.** Any name under `restnest.ca` that has no explicit record answers `65.108.145.78`. A stale hard-coded hostname will therefore resolve rather than fail loudly, and if that Hetzner box ever serves again it could quietly serve the wrong bytes under our domain. Retiring `media.restnest.ca`/`api.restnest.ca`/`cdn.restnest.ca` and the wildcard is an owner action this plan depends on for tidiness, not for function.
- **The legacy host is alive.** `supabase.restnest.ca` answers today, which is why the un-rewritten admin paths have gone unnoticed. Step 3 is what makes the new host actually replace it; skipping step 3 leaves the admin panel loading owner documents from the legacy origin.
- **Two allowlists for one host.** `next.config.js` `remotePatterns` and `layout.tsx` preconnect must move together — this exact drift caused the 2026-12-03 image outage. Step 5 and the screenshot pass exist for that reason.
- **Caches.** Client and edge caches hold old-host URLs with `immutable`; nothing invalidates them, they simply stop being referenced. Only matters if step 10 makes the old host 404 — it must not.
- **Propagation.** Measured on the `e83122d9` publish: a section can contain passing and failing probes in the same run. Every new assertion above is a header assertion, so all of them go behind the retry loop.

---

## 10. Not verifiable from this box

No Cloudflare credentials exist on the VPS (`/root/.wrangler` holds only a cache dir), so these stay open until a token or a dashboard look: which account owns the `restnest.ca` zone; the full record list (the wildcard and the three legacy subdomains are inferred from DNS answers, not from the zone file); whether a Worker custom domain is permitted for this Worker; and the live D1, which is where the 2,250-value figure really lives — measured here on the local copy of the staging database, so a live re-check belongs in the step-9 run (`wrangler d1 --remote` with the same six-column query as §2).

---

## 11. What landed on 2026-12-07, and what proved it

`ee08f59` (28 files) is steps 1–7. `MEDIA_HOST` ships empty, so deployed behaviour is unchanged until step 9 — which is also why every proof below is a sim proof. It has been deployed since `8480ac74-fec2-4356-9c21-83c5b3d3168b` (published with RN-S6's `615d284` the same evening), and that version's own gate output is the confirmation: the media-type section is green on the live bucket (12 inline images all carrying the sandbox CSP, 0 script-capable, 304 intact, only the allowlisted origin echoed) and the new section ends `[skip] MEDIA_HOST is empty in worker/wrangler.toml: no media origin exists yet (plan step 8)`. That publish also fixed a §6 bug in the same script — see the RN-S6 entry of the review: an origin-echo probe that waited on one marker request reported a still-wide allowlist on an edge that had not flipped, and every origin now waits on its own answer.

**The gate has its own runner: `scripts/media-host-gate-check.sh`.** `sim` and `live` modes; the stored run prints **51 `[ok  ]` assertions, 0 `[FAIL]`, rc=0** (`/root/scratch/rn-s5/final-verify-20261207-140312/verify.log`, 2026-12-07 19:03 — the same file holds worker 173/173, `tsc --noEmit` clean and Next 40/40, so one log carries the batch). It is §4's controls plus more. The media host answers `GET|HEAD /media/<key>` with the full type / CSP / ETag / `immutable` / 304 set; `/health`, `/api/properties`, `/admin/rows/guests`, `/admin/media`, `/auth/me`, `/guest/verify` and `/` are 404 there — and the same three admin paths **re-probed with a forged `Cookie: restnest_session=…`** still 404 and still set no cookie, which is the case that would break first if the gate ever moved below auth. `POST /auth/login` is a 404 with no `Set-Cookie`; `POST/PUT/PATCH/DELETE` on a media key are refused; `/media` and `/media/` are 404 rather than a listing; `OPTIONS` on a media path is a 204 preflight without `Allow-Credentials` while `OPTIONS` anywhere else is the 404; the admin origin is echoed and a foreign one is not. Then the API host is shown untouched (200 / 200 / 200, login still `401`), and the whole set is re-run with `MEDIA_HOST` unset to prove §4's second behaviour. An earlier sim run also passed, but only its `wrangler dev` log survived (`/root/scratch/rn-s5/gate-20261207-181613`) — no stdout, so it is not evidence; the file above is the one stored PASS.

**It cannot pass against code that lacks the gate.** Rehearsed in a `git worktree` at the previous tip (`0e79519`): rc=1 and **zero** checks executed, because the run opens with a premise guard — it asks the media hostname for `/health` and refuses to continue unless that is a 404. The guard exists because the sim's whole trick is that `wrangler dev` answers one port under two hostnames with `--var MEDIA_HOST:127.0.0.1`; if workerd ever normalised the Host to its bind address, every assertion under it would be measuring the API origin and passing anyway. Log: `/root/scratch/rn-s5/prefix-rehearsal-20261207-133948/gate-prefix.log`.

**Step 3 is asserted, not assumed.** `scripts/rn-s5-media-check.sh` phase b gained a section that seeds three legacy-prefixed values (`property_images.image_url`, `blog_posts.featured_image_url`, `accounting_invoices.file_url`), prints each back out of D1 as the negative control, then reads the three admin surfaces and requires 0 × `supabase.restnest.ca` and the seeded key present on the configured media base. rc=0 (`/root/scratch/rn-s5/adminread-20261207-133745/phase-b.log`); the same script against `0e79519` fails **exactly those six assertions and nothing else** (rc=6, `phase-b-prefix.log`), so the section is a step-3 detector rather than a general health check.

**Two measurements that changed how the sim is used.** (a) `worker/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/` holds two D1 files and the one `wrangler dev` binds (`3d995c45…`, `users=1` after seeding) is schema-only: 0 `property_images`, 0 `blog_posts`, 0 `accounting_invoices`. The 1,965 legacy image URLs behind §2's 2,250 figure live in the older `6bf359b3…` file, which no longer matches the binding id — so an assertion that leans on snapshot media rows reports on which file wrangler happens to open, not on the code. Hence the seeding. (b) D1 enforces foreign keys here, and the script's `d1` helper discards output, so an image row with a dangling `property_id` is rejected *silently* and then reads as a clean answer from an empty table. The seed creates its parent `properties` row and deletes both, asserting the cleanup.

**Proved separately:** `worker/scripts/media-host.test.mjs` is the 173/173's new section (same log as above); `scripts/media-config.sh` and `normalizeMediaHost()` agreeing on every hostname shape tried (`Media-Staging.RestNest.CA`, `…:8443`, `https://user@pw@media.restnest.ca/x?y=1#z`, `ok.ca/../etc`, `a.ca, b.ca`, `restnest*.ca`, `""`); `deploy-worker.sh`'s new section extracted into a stub harness and verified in all three branches (`[skip]` when unset, `[FAIL]` when set but no object was sampled, correct URLs probed when both exist); `qa-content-check.sh` rc=0 with cover URLs built from `$MEDIA_BASE_URL`; the census, traced with `bash -x`, defaulting to the toml-derived origin and still honouring `API=` (`/root/scratch/rn-s5/censuswiring-20261207-134302/wiring.log`); SPA and Next builds rc=0; and a headless-Chrome pass at 1280 / 390 / 320 in which the built SPA holds **0** legacy-host references and its login page is **byte-identical** (same md5) to the deployed one, while `/journey` emits the `preconnect` + `dns-prefetch` pair for the media base with 0 legacy references and `/properties` embeds 1,663 media-host URLs.

**Still unproved from this box:** everything in §10, plus §6's two live halves — the invoice → Drive read on the *new* host, and a whole-bucket re-census against `media-staging.restnest.ca`. Both need step 8.

## 12. Step 8 was bound and 9a went live — 2026-12-08

**Step 8 is done, and not by the path this plan assumed.** The dashboard's "Connect your domain" dialog created nothing: after it, `GET /zones/{Z}/workers/domains`, `GET /accounts/{A}/workers/domains` and `GET /zones/{Z}/workers/routes` were all empty, and `media-staging.restnest.ca` still resolved through the `*.restnest.ca` wildcard to `65.108.145.78`, refusing 443. The custom-domain *API* is not reachable with the tokens available either. `PUT /accounts/{A}/workers/domains` is the only shape that parses a `hostname` field — `host` gives `10022`, a `name` field is ignored, `zone` is ignored — but it answers `10091 Missing required url parameter 'name'` as soon as the hostname's zone resolves, while `example.com` (not in the account) fails earlier with `10082`/`10083`. Every path form, the zone-scoped form and the script-nested form return `10091`, and the script-nested `PUT …/workers/scripts/<name>/domains` returns `success:true` with an empty result and creates nothing — checked across four listings so no stray binding was left behind. So the binding is the documented pair instead, run by the owner on the VPS with their own deploy token:

- proxied CNAME `media-staging` → `restnest-staging-api.restnest.workers.dev`, dns record `93245cff29674480d1d479a0a06ef7b7`
- zone route `media-staging.restnest.ca/*` → `restnest-staging-api`, route `e24eef8a206f4ed18db9e5a5e1486a37`

Nothing else in the zone moved: apex, `www`, MX and the existing wildcard are untouched, and `restnest.ca` plus `www.restnest.ca` still answer 200. Resolution moved off `65.108.145.78` onto Cloudflare edge and TLS completed. The account's workers.dev subdomain is `restnest`, which is what the CNAME target is derived from.

**Measured before the flip, and worth keeping as the record of the window this closes:** with the binding live but `MEDIA_HOST` still empty, the new hostname served the *ordinary* router — `/health` 200, `/api/properties?limit=1` 200, `/admin/rows/guests` 401, bare `/media` 404. A proxied route makes the hostname a second entry point to the whole API, so the binding alone is not the end state; 9a is.

**9a: `MEDIA_HOST = "media-staging.restnest.ca"`, nothing else moved (`8e38bae`, Worker version `11a437b5-6bbb-4ad4-9139-0b2d9b5353cb`).** `MEDIA_PUBLIC_BASE_URL` deliberately stays on workers.dev, so every stored media URL resolves exactly as it did before and the change is strictly additive. The deploy's media-origin section stopped printing `[skip]` and reported `media origin gate answering after 0s (/health -> 404)` plus four green probes; `bash scripts/media-host-gate-check.sh live` then ran **48 `[ok  ]`, 0 `[FAIL]`, rc=0** (`/root/scratch/rn-s5/bind/gate-live-20261208-202655.log`, 2026-12-08 20:27) — 48 rather than §11's 51 because the `MEDIA_HOST`-unset control section is sim-only and prints its header with no body in live mode. The key it sampled was a real bucket object (`properties/chateau-okanagan/chateau-okanagan-0-1764367332168-jinnye.jpg`), so these are assertions about the deployed bundle and live R2, not a seed: `image/jpeg` + `nosniff` + sandbox CSP + `immutable` + ETag + 304 + HEAD 200 with no `Set-Cookie`; all seven non-media paths 404 with no cookie, including under a forged `restnest_session`; `POST /auth/login` a plain `not_found`; the admin origin echoed and a foreign one refused; and the API host still 200/200/200 with login at 401 — §7's transition window is open, and rollback remains a var change.

**`wait_media_gate()` in `scripts/deploy-worker.sh` is §6's lesson applied a third time.** Those three probes are the only ones whose expected answer depends on a var that was *empty* in the previous bundle, so a stale edge (`/health` → 200) and a broken flip are indistinguishable — and `probe()`'s two attempts are a 15-second floor, shorter than activation took on `8480ac74`. It polls that one discriminator to 404 under a 90-second bound, treating 200 and 000 as "not yet" rather than as answers. It was not needed on this publish (the gate answered on the first poll), which is the honest reading: the wait is insurance, not a measurement.

**Still open: steps 9 and 10.** 9b flips `MEDIA_PUBLIC_BASE_URL` to `https://media-staging.restnest.ca/media`, and it has a trap in the tooling that must be fixed in the same commit: `scripts/media-config.sh` derives `MEDIA_ORIGIN` from `MEDIA_PUBLIC_BASE_URL`, and three consumers — `rn-s5-media-census.sh`, `rn-s5-media-check.sh`, and `media-host-gate-check.sh`'s live API side — read that as the *API* origin. After the flip all three would silently start probing the media host, where `/health` is a 404, so the census would measure a host that serves no catalog. It must derive from `PUBLIC_ADMIN_ORIGIN` instead. Then 10: the 1,649-object re-census against the new origin and the invoice → Google Drive cross-origin read, both of which §11 listed as unproved.
