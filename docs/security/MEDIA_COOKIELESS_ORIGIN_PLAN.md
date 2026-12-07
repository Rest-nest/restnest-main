# Cookieless origin for `/media/*` — the last half of RN-S5

**Status: plan, not started.** Written 2026-12-07 at tip `dda387d`, after the content-type half (`c84e79c8-933f-4c34-93c7-c48232faf4dd`) and the CORS narrowing (`8736a9a` → `e83122d9-4d09-481b-a6a9-77d0d5ce32ad`) both went live on staging.
**Blocked on one owner action:** a DNS record / custom-domain binding in Cloudflare. Everything in §5 except step 8 is code and is sim-verifiable *before* that action exists.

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
