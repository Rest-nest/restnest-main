# Staging Security Review — Worker, D1/R2, Admin SPA, Public Site, Host

**Date:** 2026-12-03
**Environment audited:** `staging.restnest.ca` (admin SPA + nginx proxy), `staging.restnest.ca:8443` (Next.js preview), `restnest-staging-api.restnest.workers.dev` (Worker), D1 `restnest-staging`, R2 `restnest-staging-media`, Contabo VPS `77.216.136.111`, canonical repo `Rest-nest/restnest-main`.
**Method:** source read of `worker/src`, `src/` (admin SPA), `restnest-nextjs/src`, nginx server blocks, host file modes, `git` history and the built bundles — plus unauthenticated live probes against the deployed Worker, the admin origin and the preview. Every finding carries the evidence that produced it. **No secret value appears anywhere in this document**; where a credential had to be identified, only its variable name, prefix or length is recorded.
**Relationship to `SECURITY_AND_PRIVACY.md`:** that file is a *requirements spec* marked "Draft … must be verified during the repository audit". This is that verification. §12 maps every checklist item to a verdict.

---

## 1. How to read this

Severity describes impact **if exploited today on staging**. `→ PROD` marks a finding that must be closed before restnest.ca is cut over to this stack, because the same code and configuration would carry it into production. Production itself was not modified, probed or referenced beyond configuration that this staging deployment inherits.

Findings are recorded as they were found. §13 is the remediation log: it says which items have since been closed, by which change, and how each was verified.

Two structural facts drive most of what follows.

**D1 has no RLS.** Supabase enforced 75 row-level-security policies inside the database. The Worker replaced them with TypeScript allowlists (`ADMIN_TABLES`, per-entity field lists) and a per-handler `requireAdminUser()` call. A single forgotten gate, or one over-broad `SELECT *`, is now a full data exposure with no database backstop. `SECURITY_AND_PRIVACY.md` §2 "Enforce authorization server-side on every privileged route" went from one-of-two layers to the *only* layer.

**The Worker is directly reachable.** `restnest-staging-api.restnest.workers.dev` is a public origin holding the same D1 and R2 bindings as the nginx-proxied path. Reviewing `staging.restnest.ca` alone is not a review of the attack surface, and every probe below was run against both.

---

## 2. Findings register

| ID | Severity | Area | Summary | → PROD |
|---|---|---|---|---|
| RN-S1 | High | CSRF | Mutating routes accept cross-site, preflight-free requests; no Origin or token check. `POST /admin/users` can mint a `super_admin`. | yes |
| RN-S2 | High | Data exposure | Unauthenticated `/api/tables` returns 37 row counts plus raw D1 error text. Closed in code 2026-12-05 (`handleAdminTables` + `publicQueryError()`), **deployed 2026-12-06** (`fa84ff9a`): the route is 401 anonymously on the live host. | yes |
| RN-S3 | High | Data exposure | Public property API returns Draft and `hidden` rows and carries owner-PII columns; filtering exists only in the Next client. Closed in code 2026-12-05 (`public-rows.mjs` allowlist + predicate, new `GET /admin/properties`), **deployed 2026-12-06** (`fa84ff9a`): live `?limit=100` is 33 Published rows, 0 staff columns, drafts 404. | yes |
| RN-S4 | High | Secrets / PII | A 12 MB local D1 snapshot with users, a password hash, session token hashes and guest/owner data was committed to git and present on `origin/main`. Untracked, history-rewritten and force-pushed 2026-12-05; the leaked sessions and password proved not live, and both backups holding the snapshot were deleted 2026-12-06. **The branch is clean and the objects are not — `786c599…` is still served by SHA, and the data-removal request that closes it is drafted, unsent.** Steps 1–3 and 5 are closed: the revocation ran and passed, both backups are deleted, and CI + a `pre-commit` hook now run `scripts/secret-state-guard.sh`, which refuses the surviving snapshot on three independent rules. Step 4 (staging holding production personal data) is still an unanswered policy question. | yes |
| RN-S21 | High (latent) | Secrets in client | `VITE_REVALIDATE_SECRET` is a privileged shared secret read in browser code. Unset in this build, so inert; any build that sets it publishes a cache-flush credential. | yes |
| RN-S28 | High | Data exposure | `/api/blog-posts` had no status predicate, so automation **Draft** posts were public (list and by-slug) on both origins. Found 2026-12-04 while porting the content engine; closed and live on staging the same day. | yes |
| RN-S5 | Medium-High | Media / XSS | `/media/*` is unauthenticated and serves uploader-controlled `Content-Type` on the API origin with `ACAO: *`. | yes |
| RN-S6 | Medium | CORS | Allowlist ships two `localhost` ports and an unrelated client's domain with `Allow-Credentials: true`. | yes |
| RN-S7 | Medium | Abuse | `/auth/reset-password` has no rate limit; `/auth/request-reset` has no per-email cap. | yes |
| RN-S8 | Medium | Secrets | Admin reset endpoint returns the raw reset token and full URL in the response body. | yes |
| RN-S9 | Medium | Abuse | `/admin/storage/migrate`, `/admin/media`, `/api/tables` unthrottled and expensive. | yes |
| RN-S10 | Medium | Availability | A failed `rate_limits` write turns login into HTTP 500 (observed 2026-12-03). | yes |
| RN-S11 | Medium | Sessions | No pruning of expired/revoked `auth_sessions`; 7-day TTL; logout revokes one token. | yes |
| RN-S12 | Medium | Supabase | Worker holds `SUPABASE_SERVICE_ROLE_KEY`; a copy is parked on the VPS. | yes |
| RN-S13 | Medium | Cookies | `isSecure()` trusts caller-supplied `x-origin-scheme` / `x-forwarded-proto`, so a cookie can be issued without `Secure`. | yes |
| RN-S14 | Medium | Repo hygiene | `.gitignore` `.env` does not match `.env.production`, which is tracked. | yes |
| RN-S22 | Medium | Host config | `/.htaccess` is served publicly (200, 3,992 bytes) and its Apache security headers never apply under nginx. | yes |
| RN-S23 | Medium | Transport | No CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy or HSTS on any server block. | yes |
| RN-S24 | Medium | Perimeter | Origin answers on the bare IP, bypassing Cloudflare; nginx and Next.js versions disclosed. | yes |
| RN-S16 | Medium | Logic | `/api/properties/:id/access` issues an `access_token` no route ever validates — dead gate. | yes |
| RN-S29 | Medium | Logic | The content engine's transition map omitted `REVISION_REQUESTED → DRAFT` and every edge out of `FAILED_VALIDATION`, so the panel's Revise action could not succeed and a rejected draft was un-editable. Closed in code 2026-12-04, live with the same deploy. | yes |
| RN-S30 | Medium | Credential design | `HUDS_RUNNER_TOKEN` is a static shared bearer secret for the draft queue: no expiry, no rotation path, not bound to a per-runner identity. Fail-closed (503) when unset. | yes |
| RN-S31 | Medium | Host trust | The draft runner was to run as the `hermes` account, which is in `sudo` and `docker` (`/var/run/docker.sock` is `srw-rw---- root:docker`), so the process handling text from a queue had root-equivalent reach; and the gateway it now uses — `hermes proxy`, `127.0.0.1:8645` — accepts **any** bearer token by design, so any local process that reaches that port can spend the Hermes account's inference quota. | yes |
| RN-S15 | Medium | Duplication | Legacy `restnest-react` tree duplicates the admin app, including its own Supabase client. | no |
| RN-S17 | Low | Abuse | Analytics/consent limits key on a client-supplied `visitorId`, so they are self-service. | yes |
| RN-S18 | Low | Auth policy | Password rule is length ≥ 8 only; no upper bound, complexity or breach-password check. | yes |
| RN-S25 | Low | Dead code | ~45 unguarded `supabase.*` call sites remain compiled into the deployed bundle; `supabase` is `null`, so they would throw. | no |
| RN-S26 | Low | Legacy coupling | `supabase.restnest.ca` is hardcoded in executing code and still an allowed image host. | yes |
| RN-S33 | Low | Key in source | Found by the new CI guard on 2026-12-06, not by review: `restnest-react/vite.config.ts:152`, `restnest-react/scripts/generate-sitemap-routes.mjs:9` and `.claude/settings.local.json:17` each carry a JWT measured at exactly 169 characters — the length §7 records for the publishable `NEXT_PUBLIC_SUPABASE_ANON_KEY`, whose harmlessness rests on legacy RLS. Two distinct values, so two keys. The tracked pair is now decoded claim-only: `role=anon, HS256, iss=supabase, exp 2125-11-26`, so the publishable key rather than a service-role secret, and no rotation follows. The `.claude` copy is untracked and its role is deliberately unread by an agent (standing rule: machine-local agent config is off-limits); it is the owner's one-line check. Legacy pair sits in the dated baseline. | yes |
| RN-S19 | Info | Drift | Stale comment claims the admin SPA is cross-origin; the deployed build is same-origin. | no |
| RN-S20 | Info | Ops | `hostawayAccessToken` caches a PMS token in module scope across isolations. | yes |
| RN-S27 | Info | Disclosure | Production bundle prints the names `VITE_REVALIDATE_SECRET` / `VITE_PUBLIC_SITE_URL` on a console warning. | no |

§10 records the controls that are verified working. The headline result on credentials is genuinely good — no live secret was found in any world-readable file or built artifact — and §7 documents exactly how that was established. The problems are in **authorization breadth, transport policy and repository state**, not in leaked keys.

---

## 3. CORS, cookies and CSRF

### What the code does

`worker/src/index.ts:35-54` builds the CORS response from an exact-match allowlist and reflects the request origin when it matches; on no match it returns no CORS headers at all. `Access-Control-Allow-Headers` advertises `X-CSRF-Token`. The allowlist, from `worker/wrangler.toml:9`:

```
ALLOWED_ORIGINS = "http://localhost:5173,http://localhost:4173,https://restnestnew.clubemkt.digital,https://staging.restnest.ca"
```

`worker/src/auth-utils.mjs:84-96` sets the session cookie as:

```
restnest_session=…; HttpOnly; Path=/; Max-Age=<604800>; SameSite=None; Secure
```

The deployed SPA calls **its own origin** by default (`src/lib/restnest-admin.ts:6-14`, `credentials: 'include'` at `:45-49`), and nginx proxies `/auth/`, `/admin/`, `/api/` to the Worker. So the cookie is first-party in the shipped topology and `SameSite=None` is not required — the comment at `auth-utils.mjs:88-89` justifying it ("the admin app is served from a different origin than the Worker") describes a configuration that is no longer used (RN-S19).

### Live preflight matrix (probe 2026-12-03, `OPTIONS /auth/login`)

| `Origin` | Status | `Access-Control-Allow-Origin` | `Allow-Credentials` |
|---|---|---|---|
| `https://evil.example` | 204 | *absent* | *absent* |
| `https://restnestnew.clubemkt.digital` | 204 | reflected | `true` |
| `http://localhost:5173` | 204 | reflected | `true` |
| `https://staging.restnest.ca` | 204 | reflected | `true` |

The allowlist mechanism itself works correctly. The issue is what CORS does **not** protect.

### RN-S1 — CSRF on admin writes (High, → PROD)

CORS stops a cross-origin script from *reading* a response; it never stopped the request from executing. No `/admin/` handler checks `Origin`, `Referer` or `Sec-Fetch-Site`, and `readJson` (`index.ts:122-132`) calls `request.json()` without inspecting `Content-Type`, so a `text/plain` body containing JSON parses fine. Because the cookie is `SameSite=None`, any website the admin visits while logged in can drive these POSTs:

`/admin/users` (`index.ts:1516-1544`), `/admin/properties` (`:1912`), `/admin/users/:id/reset-password` (`:1931`), `/admin/rows/:table` (`:1940`), `/admin/media` (`:565`), `/admin/accounting/invoices` (`:1952`), `/admin/blog-posts`, `/admin/experiences`, `/admin/amenities`, `/admin/tenant-content`.

The chain matters: `handleAdminCreateUser` inserts a `users` row, calls `upsertCredential` with the supplied password and writes an `admin_user_roles` row defaulting to `super_admin` (`:1540-1542`). A single CSRF POST therefore yields a permanent admin account, which the attacker then logs into normally. `handleAdminResetPassword` (`:1931`) is a second path to the same end.

`X-CSRF-Token` is the sharpest detail: it occurs **exactly once** in the entire Worker source — at `index.ts:50`, in the header list the Worker *offers* to accept. Nothing reads it. A control that is advertised in a response header and absent from the code is worse than no header, because it reads as implemented in a later review.

Do not build a CSRF repro against production. On staging the safe assertion is: POST to `/admin/users` from a page on a non-allowlisted origin and expect 403; today it returns 201.

Remediation, cheapest first:

1. On every mutating route, reject when `Origin` is present and differs from the request host and is not in `ALLOWED_ORIGINS`. Roughly ten lines in `requireAdminUser`.
2. Ship the session cookie as `SameSite=Lax`, which the current same-origin topology supports and which blocks cross-site POST delivery of the cookie outright. Keep `None` behind an explicit flag if direct-Worker mode is still wanted.
3. If cross-origin direct mode stays supported, implement the double-submit token the header already names, and verify it.

### RN-S6 — allowlist contents (Medium, → PROD)

`http://localhost:5173` and `:4173` are dev servers committed into a deployed Worker config; a malicious local process, or any app a developer later runs on those ports, gains credentialed read of the admin API. `https://restnestnew.clubemkt.digital` is **a different client's website** on the shared ClubMKT VPS; an XSS there becomes credentialed data access here. Note also that `index.ts:36` reads both `ALLOWED_ORIGIN` (singular) and `ALLOWED_ORIGINS` — an unused alias is one typo away from a second, undocumented entry point. Recommendation: one variable, per-environment allowlists, no `localhost`, never a third-party origin.

### RN-S13 — `Secure` derived from a client header (Medium, → PROD)

`isSecure()` (`index.ts:93-103`) prefers `x-origin-scheme`, then `x-forwarded-proto`, then `request.url`. nginx sets the first for proxied traffic, but anyone calling `…workers.dev` directly supplies both. A request labelled non-HTTPS gets `SameSite=Lax` and **no** `Secure`. Recommendation: make `Secure` unconditional unless `ENVIRONMENT=development`, and have nginx drop inbound `x-origin-scheme` from clients.

---

## 4. Authentication, sessions and abuse controls

Verified in place: PBKDF2-SHA256 at 100,000 iterations (`auth-utils.mjs:29-40`), constant-time comparison (`:53-59`), session tokens stored only as SHA-256 hashes (`index.ts:240-246`), `safeUser()` never returns hashes (`:109-120`), login limits 20/IP/15 min (`:192`) and 5/email/15 min (`:205`), failed-attempt counting with `locked_until` (`:222-235`), reset tokens from 32 CSPRNG bytes (`auth-utils.mjs:61-63`) stored hashed (`index.ts:1441-1448`), 1-hour expiry, single-use (`:1646,1652`), older tokens invalidated (`:1444`), all sessions revoked on reset (`:1653`), and no user enumeration on login or either reset route.

Gaps:

- **RN-S7 (Medium).** `/auth/reset-password` (`index.ts:1629-1654`) contains no `checkRateLimit` call. `/auth/request-reset` (`:1608`) is IP-only at 10/15 min with no per-email cap, so many source IPs can flood one address with reset mail. The tokens are not brute-forceable; the exposure is mail abuse and phishing sent as restnest.ca.
- **RN-S8 (Medium).** `handleAdminResetPassword` (`:1594-1603`) returns `{ token, expiresAt, emailed, resetUrl }`. A plaintext credential in a response body reaches browser history, any proxy that logs bodies, and every support screenshot. Return `emailed` only and let the email carry the token.
- **RN-S10 (Medium).** `checkRateLimit` writes to D1 on every login; if the write throws, it propagates through `adapter.ts:20-25` to the global handler (`index.ts:1985-1987`) as **500**, so the entire admin panel is unreachable while the D1 write budget lasts. This is not theoretical: it locked admin login on 2026-12-03 from about 21:33 UTC until the 00:00 UTC quota reset. Fail-closed is correct for abuse and wrong for availability. Recommendation: treat the rate-limit write as best-effort, and either keep sessions in D1 as the sole mandatory write or move to stateless HMAC session cookies — the primitive already exists at `worker/src/guest.ts:30`.
- **RN-S11 (Medium).** Nothing deletes from `auth_sessions`: `grep "DELETE FROM auth_sessions\|expires_at <"` over `index.ts` returns nothing. Expired and revoked rows accumulate forever, and a revoked token hash stays recoverable from any snapshot (see RN-S4).
- **RN-S16 (Medium).** `/api/properties/:id/access` (`:679-709`) verifies a property password and returns an `access_token`, but no Worker route validates that token, and `/media/*` needs no session at all. The password-protected-property feature is a gate on the front door with the back wall open.
- **RN-S18 (Low).** Password rule is `length < 8` at `index.ts:543, 1528, 1575, 1640` — no maximum, no complexity, no breached-password check. An unbounded passphrase is also a free CPU-DoS on a path that runs 100k PBKDF2 iterations.
- **RN-S20 (Info).** `guest.ts:100-117` caches the Hostaway access token in module scope, so it survives across requests in one isolate. Correct for cost; relevant for revocation latency.

The guest OTP flow (`index.ts:711-822`, `guest.ts`) is the strongest part of the system: 6 digits from `crypto.getRandomValues`, 10-minute expiry, stored as HMAC-SHA256 keyed by `GUEST_PORTAL_OTP_SECRET` rather than plaintext, single-use, 5 attempts per challenge, 30/IP/hr plus 5/email/15 min on request, 60/IP/hr on verify, identical 202 for unknown emails, and a missing or short secret returns 503 instead of silently disabling the check (`:714-720,769`). Two notes: the modulo at `guest.ts:17-20` gives slight digit bias, and `/guest/verify` checks only the OTP secret while `/guest/request-code` also requires Hostaway and mail keys, so a partial configuration leaves a half-live flow.

---

## 5. Data exposure through public endpoints

### RN-S2 — `/api/tables` (High, → PROD)

`index.ts:1889-1900` iterates `PUBLIC_TABLES` (37 entries, `worker/src/tables.ts:3-41`) and returns `COUNT(*)` for each, with no session, and on failure embeds the raw database error string for that table (`:1896`). Live, no credentials, `GET /api/tables`:

```
owners = 117    guests = 404    inquiries = 104    accounting_invoices = 40
admin_user_roles = 2    property_access_passwords = 0    subscribers = 1 …
```

Two separate leaks: the counts publish the business's operational footprint, and the *membership* of the list maps the schema — an attacker learns `user_credentials` is unreachable while `admin_user_roles` and `property_access_passwords` exist and are named. `SECURITY_AND_PRIVACY.md` §5 forbids exposing admin-only records through public APIs. Recommendation: gate `/api/tables` with `requireAdminUser` (it exists for migration reconciliation, not the site) and drop the error-string passthrough.

**Closed in code 2026-12-05, deployed 2026-12-06 (Worker `fa84ff9a`).** The route now delegates to `handleAdminTables()` (`worker/src/index.ts`), which calls `requireAdminUser` before the first query and reports a failing table as `{ error: 'query_failed' }`. Confirmed by `grep` that nothing requests this path outside docs, so the gate costs no page anything. The error-text half was wider than `/api/tables`: `listProperties`, `getPropertyDetail`, `listExperiences`, `listBlogPosts`, `getBlogPostBySlug`, `listRows`, `listSeoSettings` and the router's catch-all each interpolated `error.message`. All eight now answer through `publicQueryError()`; the admin-gated handlers keep their detail, which is what let the `contentError()` bug in §13 be found in one request. `RN-S9` (throttling) stays open — an authenticated admin can still hammer 37 `COUNT(*)` queries. On the live bundle the anonymous route answers **401** `{"error":"unauthenticated"}` where it answered 200 with counts before; that pair of assertions now lives in `scripts/deploy-worker.sh`, so a stale or partial bundle fails the deploy gate rather than passing quietly.

### RN-S3 — properties (High, → PROD)

`listProperties` (`:302`) and `getPropertyDetail` (`:324`) are `SELECT *` with no `status`/`hidden` predicate. Verified against the deployed Worker:

| Probe (no credentials) | Result |
|---|---|
| `GET /api/properties?limit=500` | 42 rows — **2 `status='Draft'`**, **7 `hidden=true`** |
| `GET /api/properties/the-alder-and-birch-house` (a Draft) | **200**, 41 columns, `status: Draft` |
| Column inventory | `owner_name`, `owner_email`, `owner_phone`, `street_address`, `postal_code`, `pid`, `license_number`, `owner_documents` |
| Rows currently carrying an `owner_email` / `owner_phone` value | 0 |

So no owner PII is exposed *today*, because staging has those columns empty — but the response shape carries them and will publish them the moment the admin form is filled. Meanwhile drafts and hidden listings are readable right now. The Next layer filters correctly (`restnest-nextjs/src/lib/restnest-api.ts:61` — `status === 'Published' && !row.hidden`, with equivalents at `:86,103,115,132,144`), which is precisely the pattern §2 of the spec warns about: presentation filtering standing in for server-side authorization. Recommendation: push the predicate into SQL on public routes and return an explicit column list instead of `*`.

**Closed in code 2026-12-05, deployed 2026-12-06 (Worker `fa84ff9a`).** `worker/src/public-rows.mjs` is now the single place the public property contract lives: `PUBLIC_PROPERTY_COLUMNS` (31), `ADMIN_ONLY_PROPERTY_COLUMNS` (8), and `PUBLIC_PROPERTY_PREDICATE` (`status = 'Published' AND (hidden IS NULL OR hidden = 0)`). 31 + 8 = the 39 columns of `migrations/0001_initial.sql`, and `worker/scripts/public-rows.test.mjs` asserts that the two lists are disjoint and together exhaust the DDL, so a column added by a future migration cannot be published by accident — it has to be classified. Both `listProperties` and `getPropertyDetail` select that list under that predicate, so a Draft or hidden slug is a 404 rather than a 200 or a 403. Two columns the finding named are **still public on purpose**: `license_number` (rendered on the property page for short-term-rental verification) and `hostaway_listing_id` (required by the checkout quote route) — the register's "currently empty" note on `license_number` was about PII, and this one is a published registration number, not a private identifier. Grep over `restnest-nextjs/src` shows 0 references for each of the 8 dropped columns, and `created_at`/`updated_at` were kept because the list sorts by the former and `app/sitemap.ts:109` uses the latter. Measured on the live bundle after the 2026-12-06 deploy: anonymous `?limit=100` returns **33 rows, every one `Published`, `hidden` false on all of them, 33 distinct keys and none of the 8 staff columns** — the 42 − 33 gap is exactly the 2 drafts and 7 hidden listings, `the-alder-and-birch-house` and `campbell-rd` now 404, `catbird-house` still 200 with no `street_address`, and `license_number` present on 16 rows with `H009481935` rendering on the public page. `scripts/deploy-worker.sh` re-asserts all of it on every deploy.

The Properties manager legitimately needs drafts, hidden rows and the owner columns, which is why the fix adds `GET /admin/properties` (admin session, `SELECT *`, same `withPropertyRelations()` image shape) and repoints `fetchAdminProperties()` at it — narrowing the public route without moving data out of reach of the people who own it. Verification: the 38 new probes in `scripts/qa-content-check.sh` pass against the patched Worker on the local sim, and the same probe expressions run against the *deployed* Worker today still fail on all twelve counts (2 Draft, 7 hidden, 42/42 rows carrying each of the 8 private keys) — so the probes discriminate, and the fix is not yet live.

### RN-S5 — media (Medium-High, → PROD)

`handleMediaObject` (`index.ts:643-677`) requires no session, reflects the stored `Content-Type`, sends `Access-Control-Allow-Origin: *` (`:663`), and sets `X-Content-Type-Options: nosniff`. Uploads (`:565-608`) persist `file.type` verbatim on the object (`:592`), and the SPA may write under `uploads/owner-documents/…`. Therefore an owner document (passport, contract) uploaded on staging is readable by anyone holding its URL — keys are `uploads/<folder>/<uuid>-<name>` (`:589-591`), so this is protection by unguessability, not authorization — and an uploaded `.html` or `.svg` is served as `text/html` / `image/svg+xml` **from the API origin**, where `nosniff` does not override an explicitly declared type. That is stored XSS on the API origin; it only becomes admin session theft if a cookie was ever minted there, which is exactly what the direct-Worker mode in RN-S19 enables. Recommendation: serve media from a cookieless origin or force a safe type / `Content-Disposition: attachment` for anything off an image allowlist, and drop `ACAO: *` on `/media/*`.

### RN-S21 — privileged secret consumed in browser code (High latent, → PROD)

`src/lib/revalidate.ts:12-13` reads `VITE_PUBLIC_SITE_URL` and `VITE_REVALIDATE_SECRET` in the admin SPA, and `:31-35` posts the secret as `x-revalidate-secret` to the public site's `POST /api/revalidate`. The comment at `:9` states it must match `REVALIDATE_SECRET` on the Next server, i.e. it is a shared privileged credential — and any `VITE_`-prefixed variable is inlined into the public JS bundle at build time. It is **not** set in the current staging build (the bundle contains only the string inside a `console.warn`), so the path is inert; the moment someone enables revalidation the credential ships to every visitor, allowing arbitrary cache flushing on the production site.

The server side is, by contrast, well written: `restnest-nextjs/src/app/api/revalidate/route.ts` uses `timingSafeEqual`, a `REVALIDATE_ALLOWED_ORIGINS` allowlist, a `SAFE_PATH` regex, `MAX_PATHS = 20` and a 2-second per-path interval. The defect is purely the trust boundary on the client. Recommendation: call revalidation from a server component, a Worker route or the admin server, and never expose it as `VITE_*`. Rename to `RESTNEST_REVALIDATE_SECRET` in a server-only context so the mistake cannot recur.

---

## 6. Secrets, environment and repository state

### RN-S4 — committed database snapshot (High, urgent, → PROD)

The repository tracks the whole local miniflare state directory:

```
worker/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/6bf359b3…ac634.sqlite   12 MB
worker/.wrangler/state/v3/r2/**, state/v3/cache/**, state/v3/observability/miniflare-wobs-trace-store/**
```

Status checks: tracked in HEAD (`git ls-files --error-unmatch`), introduced by `d2812ae Merge: integrate D1 migration commits into main`, and **present on the pushed default branch** (`git cat-file -e origin/main:<path>` succeeds).

Read-only inspection of that sqlite's auth tables — counts only, no values:

```
users: 5 rows, 5 non-empty email
user_credentials: 1 row, 1 non-empty password_hash
auth_sessions: 4 rows, 4 non-empty token_hash
property_access_passwords: 0 rows
```

plus 123 `guests`, 117 `owners`, 103 `inquiries`, 40 `accounting_invoices`, 11,934 `page_views`, 1,965 `property_images`. This falsifies two existing statements: `KNOWN_ISSUES.md` "Full source imported into canonical (`4d41e47`) … **no `.env` files or secrets included**", and `SECURITY_AND_PRIVACY.md` §3 ("no secrets in source control") and §5 ("staging must not contain … production personal data"). A password hash and live session token hashes are credentials; a hashed password is only as safe as its entropy, and a token hash in a DB copy is equivalent to the token for a server that trusts the table.

Remediation, in order:

1. `git rm -r --cached worker/.wrangler`, add `worker/.wrangler/` to `.gitignore`, commit.
2. Purge history with `git filter-repo --path worker/.wrangler --invert-path` (or BFG) and force-push — coordinate first, since this rewrites the shared default branch.
3. Treat the snapshot's contents as compromised: invalidate `auth_sessions` and re-set the password for the affected account.
4. Resolve the separate policy question: 17,633 rows imported from the production export are production personal data living in staging. Either record an explicit, dated exception or load a masked dataset.
5. Add secret/state scanning to CI — `SECURITY_AND_PRIVACY.md` §3 already asks for it, and it would have caught this on day one. **Done 2026-12-06 as `scripts/secret-state-guard.sh`; see the step-5 bullet below.**

**Closed on this repository 2026-12-05 — steps 1–3, with step 3 unfinished on the server and a fourth thing left that no local command can do.**

- **Steps 1–2, measured rather than assumed.** `.wrangler/` is ignored (a global rule, not `worker/.wrangler/`, because `restnest-nextjs` and `restnest-react` can grow their own) and the 28 files were untracked at `f9b4672` — deleted from the index only, so the local sims keep their state directory. `git filter-repo --path worker/.wrangler --invert-paths` then rewrote **111 of 184 commits**; `main` moved `2baa142` → `9697c40` by `--force-with-lease`, and all three `v0.2.x` tags moved with it because filter-repo re-serialized the annotated tag objects too. Four checks had to pass before that push was worth making: the path matches **0 objects** in `git rev-list --objects --all`; `git fsck` is clean; **all 184 commits are byte-identical outside `worker/.wrangler`**, proved by comparing each rewritten tree against a clone of a verified all-refs bundle rather than trusting the tool; and the merge that introduced the files kept both parents, so no history was flattened. `git log --full-history -- worker/.wrangler` prints nothing on the *served* branch, re-read after a fresh `git fetch`.
- **The purge is not the end of the exposure, and the reason is worth stating plainly.** `git fetch origin 786c599eff85df3cead0fee669da9d37203d294f` **still succeeds** from this box and returns a tree containing the whole state directory — re-measured 2026-12-06 without credentials, `?recursive=1` on that tree lists **45 git objects under `worker/.wrangler`: 28 file blobs totalling 13,285,403 bytes, plus the 17 subtree objects that hold them**, the largest blob being the 11,943,936-byte database. Worth recording how that number was almost wrong: a first pass over the same listing, indexed by SHA instead of by path, reported "45 files" because it counted the 17 subtree objects as files and collapsed eight byte-identical `metadata.sqlite` blobs into one SHA (28 paths, 21 distinct blobs). The entry above says 28 files, and **28 is right**; 45 is the object count. And the old tip `2baa142e…` is not one of the leaking trees — it is the untrack commit, and its tree measures **0** objects under the path, so a request that named it as the leaking tree would be naming the wrong one. GitHub serves an unreachable-but-referenced commit by SHA until its own garbage collection runs. "Purged from history" therefore means *no new reader finds it by browsing*, not *it cannot be downloaded*. Closing that needs a data-removal request naming `d2812ae` and its descendants, plus a fork check — `git ls-remote` advertises only `refs/heads/main` and three tags, which rules out PR refs but not a fork network, and `gh` is not authenticated on either host here. **The fork half is answered anyway as of 2026-12-06, without credentials:** the public API reports repo id `1474828391`, visibility **public**, `forks_count: 0`, `network_count: 0`, and Software Heritage returns 404 for the origin, so nothing outside GitHub's own storage is in scope. The request is drafted (2026-12-06) with the measured object list, the still-served 200s and the data inventory above; **it has not been sent** — filing it through the privacy portal is an owner action, and this item stays open until GitHub confirms the commit page and the `git/commits` routes return 404. The refetch was cleaned afterwards (`FETCH_HEAD` dropped, reflog expired, `gc --prune=now` → 0 matching objects, pack back to 23.84 MiB), because verifying the leak had briefly put it back on disk.
- **Step 3 became a script, and its first staging run is the reason it has guards.** `scripts/revoke-leaked-credentials.sh` reads the snapshot on this host, deletes the matching `auth_sessions` rows by `token_hash` equality, re-reads to prove none survive, and names the one account whose stored `password_hash` is still the leaked one so `set-user-password.sh` can rotate it. Counts and that address are the only values it prints. Its first staging run **reported a clean target without ever reading one**: the script had no token prompt, so wrangler failed, every `COUNT` came back empty, and empty compared equal to "0 leaked sessions live here" and "the password has moved on". That is the same vacuous-pass class as the earlier `/health` and RN-S28 probes. Fixed at `3b21b28`: the token is prompted for when `TARGET=staging`, and every count goes through `need_number`, which exits with *"nothing has been revoked"* rather than a green line. **Until that script is re-run with a token, the four sessions and the password hash must be treated as live.** **Re-run with a token on 2026-12-06 — RESULT PASS, and nothing was live.** Staging held 11 `auth_sessions` rows, **0** matching the 4 leaked token hashes, and **0** accounts still carrying the leaked `pbkdf2-sha256` value: the sessions expired or rotated before the script reached them, which is exactly the outcome `need_number` was added to distinguish from the vacuous pass above. A password rotation for that account is now hygiene, not a response to a live credential. Same session, same guard re-applied to the history: `git log --full-history -- worker/.wrangler` prints nothing (0 commits) and 0 files are tracked. Still outstanding on the data side, as of that run: `/root/backups/restnest-main-all-refs-2026-12-05.bundle` (27 MB) and `/root/backups/wrangler-state-pre-rns4` (22 MB) still held the snapshot locally, and GitHub can still serve the unreachable commit by SHA until it garbage-collects. **Both backups were deleted later the same day (2026-12-06), `/root/backups` is empty, and `git fsck --unreachable` on the box now reports 0 unreachable objects — so `worker/.wrangler` (19 MB, gitignored, the sim database `TARGET=sim` needs) is the only local copy of real data left, and the data-removal request is the last open half of this item.** `TARGET=sim` rehearses it on a throwaway copy — where the copied databases are deliberately overwritten with the snapshot, so the rehearsal matches 4, deletes 4, re-reads 0 and reaches the rotate handover instead of passing against an empty file.
- **What the snapshot held was worse than the entry above said.** The auth tables were the headline; the body count is **307 email values and 209 phone values** (written here as 317 on 2026-12-05 and corrected on re-measurement 2026-12-06: the original sweep let SQLite read a missing `"email"` column as the string literal `'email'`, so every row of a table without that column matched. Counted per table through `PRAGMA table_info` and value-shape inspection, the list below sums to 307 and has always done so; the phone figure reproduced exactly) across seven tables — 117 owners, 103 inquiries (98 with phones), 123 guests (75 emails, 107 phones), 5 users, 5 admin-role rows, 1 subscriber, 1 tenant — alongside 11,934 `page_views`, 1,910 `daily_page_stats`, 1,965 `property_images` and 40 accounting invoices. Rotating credentials addresses the hashes; nothing addresses the personal data, which is why the removal request and step 4 both matter.
- **Step 4 is now measured, not hypothetical, and still unanswered.** The snapshot is a copy of the production export that staging was loaded from, so the personal data sitting in `restnest-staging` is the same data this file says staging should not hold. Either a dated exception or a masked dataset has to be recorded before the public cutover.
- **Step 5 is the guard, and its first run found two things the old job could not have.** `scripts/secret-state-guard.sh` replaced the `secret-hygiene` job's two greps — one for files named exactly `.env`, one for five key shapes with `*.md` excluded, both of which printed matched lines into the log. RN-S4 was invisible to that design: a SQLite state directory is not named `.env`, is not key-shaped, and its personal data is binary. The new script checks **path, size, personal-data density and credential shape** in one pass over every tracked file, and prints path, rule id, match count and first line number — never the value, because a scanner that echoes secrets turns a CI log into a second copy of the leak. The thresholds are measurements, not judgements: the busiest tracked text file holds 17 address-shaped strings (fail at 40), and the binary rule is **conjunctive** because the tree contains an AI-generated PNG with 84 digit runs and only 5 address shapes — numbers alone would have failed a legitimate asset, addresses alone would have missed a dump. Calibrating against the real thing was possible without re-downloading anything: `--check-file` run against the surviving snapshot in `worker/.wrangler` (11,943,936 bytes, the same content as blob `7fc8b12e…`) reports **934 address shapes and 70,311 phone-shaped runs** and refuses it on three independent rules. The same command refuses the trace-store and R2 metadata databases, and accepts the PNG.
- **`--self-test` is a CI gate, and it caught three of the guard's own bugs the day it was written.** The controls build a throwaway repository and require each rule to fire on a fixture and stay silent on an ordinary file — 19 controls, all passing. Three failures came from them: the env-path rule matched only basenames *beginning* with `.env`, so `config/deploy.env` scanned clean; the `PEM-PRIVATE-KEY` rule never fired at all because a pattern starting with `-` is handed to grep as an option — a credential rule that was silently dead, in the same class as the `MODE="--all"` vs `all` comparison that made the first version report "0 files, 0 findings" as a pass; and mute bookkeeping reported every live mute as `BASELINE-STALE`, because the match helper ran inside a command substitution and lost its "used" flag in the subshell. A fourth came from a real run rather than a control: **the guard refused its own source**, firing `CREDENTIAL:PEM-PRIVATE-KEY` and `CREDENTIAL:ASSIGNED-SECRET` on the two `--self-test` lines that spell the fixture data, which made the gate uncommittable through the hook it installs and would have failed CI's `--all` on the day it landed. The fix builds those strings at write time from pieces instead of exempting the file — a path exemption for the scanner is a hole anyone could hide a value inside, in the one file whose job is to notice values. All four now have their own control (`staging.env` must fail, a private key must fail, an assigned credential-shaped value must fail, an image-shaped binary and a prose reference to a key name must pass).
- **The fifth bug only existed on GitHub's runners, which is exactly where it had to be found.** The first real CI run of the new job failed at the `--self-test` step (`06efa3b`, run 47684149764) on the same commit whose scan step passed green two steps earlier — so the scanner was never broken, only its observable output. `report()` had been written as a choice: under `GITHUB_ACTIONS` it printed `::error file=…::[RULE] detail` **instead of** `[FAIL] RULE: path`, and every control asserts on `grep '\[FAIL\]'`. On the runner a genuine refusal therefore looked like silence, and the control that requires a rule to fire would have reported a **pass for a rule that stopped working** — the precise failure mode the suite exists to catch. The local repro passed because no local shell exports `GITHUB_ACTIONS`. The output is additive now (both markers always print), the variable is renamed `ANNOTATE` because `CI` shadowed the value every runner already exports, `mark_bad()` emits a `::error::` annotation so a failed control is readable without the job log — downloading logs on a public repository needs admin rights, and `actions/runs/{id}/logs` returns 403 anonymously while `check-runs/{id}/annotations` does not — and the 19th control runs the whole suite with `GITHUB_ACTIONS=true` and requires **both** markers. The run after the fix is green: `b2aa916`, run 47702898194, job 146250766166, conclusion `success`, with step 3 (scan), step 4 (self-test) **and** step 5 (hook tree-mode) all completed — step 5 had been `skipped` behind step 4's failure, which is worth noting because a skipped assertion is how a gate looks present while it is not running. Its four annotations are GitHub's own Node 20 deprecation notice for `actions/checkout@v4` plus the three baseline mutes, and no error annotation. This is the reason the gate runs the controls rather than only the scan: a rule that stops firing looks exactly like a clean repository, and a green self-test that cannot see a refusal looks exactly like a working one.
- **What muting looks like here.** `scripts/secret-state-guard.baseline` holds reviewed-and-unfixed findings as `rule<TAB>path<TAB>expiry<TAB>reason`. An entry past its date is a failure again by itself, and an entry that no longer matches anything fails as `BASELINE-STALE`, so a mute cannot outlive its reason or widen silently; the summary line prints how many findings were muted. Today: 841 tracked files (the count after the gate itself was committed), **0 findings**, 3 warnings — `.env.production` (RN-S14, kept as a named `KNOWN_TRACKED` exception so the ignore-rule gap stays visible) and two `restnest-react/` files carrying 169-character JWTs, which is RN-S33.
- **RN-S33, found by the guard rather than by a review.** `restnest-react/vite.config.ts:152`, `restnest-react/scripts/generate-sitemap-routes.mjs:9` and `.claude/settings.local.json:17` each hold a JWT-shaped value measured at exactly **169 characters** — the length §7 records for `NEXT_PUBLIC_SUPABASE_ANON_KEY`, whose safety the same section says rests entirely on RLS in the legacy project. The two `restnest-react/` values are identical; the third was a *different* 169-character key, so two keys sit in tracked source. §7's classification of that shape rested on **length alone**, so the finding was checked instead of repeated: the base64url payload of both tracked occurrences decodes to **`role=anon`, `alg=HS256`, `iss=supabase`, `exp` 2125-11-26** (`/root/scratch/rn-s5/rn-s33-role-check.py` — a script that prints the claim set and never the token, run outside the repository, so the check itself cannot put a credential in a log). That is the publishable key, not a service-role secret, so nothing needs rotating; the far-future expiry is the reason the fix is deleting the dead tree rather than swapping the value. **The third key is still unconfirmed, and by rule rather than by omission**: it sits in machine-local agent config, which stands outside what an agent may read here, so its owner runs the same claim-only check. `.claude/settings.local.json` is now **untracked** (referenced by nothing, still on disk); the two legacy-app lines are dated in the baseline until that dead tree is removed with RN-S15/RN-S25. The ignore rule had to be widened to `**/.claude/settings.local.json` first: a pattern with an interior slash is anchored to the directory holding the `.gitignore`, so the root-anchored version left a **second tracked copy** in place — `restnest-react/.claude/settings.local.json`, 608 bytes, which `--check-file` reports as **0 findings** (no credential shape, so this is not a second leak, but it is agent state in source, and RN-S14 is the story of a rule that matched one spelling of a filename and everyone believed it covered the class).
- **The honest limit of a hook.** `scripts/install-git-hooks.sh` points `core.hooksPath` at the repo's own `hooks/pre-commit`, which runs the same script in `--staged` mode against the **index**, so "cleaned up on disk but still dirty in the index" cannot pass — measured in a control. It exists because CI only sees a file once it is already on GitHub, which is exactly where RN-S4 sat for three days and where #54 says it may still be downloadable by SHA. But `--no-verify` is not preventable from inside a hook, and a hook is per-clone opt-in, so the pair is defence in depth, not a guarantee: CI is the part that cannot be skipped by whoever pushed.
- **The hook was proven in a throwaway clone, and the two attempts before it proved nothing.** `/root/scratch/rn-s5/hook-proof.sh` clones the repo, installs the gate, and runs **17 checks (17 ok, 0 bad)**, each one asserting the hook is present and executable before it commits: a force-added `.wrangler` snapshot, `backups/*.sql.gz`, `config/.dev.vars`, `worker/tmp.sqlite`, `deploy.env`, a 60-row address export and a private key are refused with no commit created; a plain documentation edit commits; `hooks/pre-commit` is **100755 in the committed tree** (and staging the same file from a 644 upload reproduces the 100644 that makes a hook silent — which is why `ci.yml` asserts the tree mode rather than the disk mode); and a `--no-verify` bypass still lands locally, then is refused by the `--all` mode CI runs. The earlier attempts failed in the direction that matters most here: the first run's "refusals" were `.gitignore` refusing `git add`, so the hook never ran; the second cleaned up with an unconditional `git reset --hard HEAD~1`, which after the first *refused* commit deleted the commit holding `hooks/pre-commit` — git then executed no hook at all and every remaining case passed silently. A missing hook is invisible from the outside, which is the same vacuous-pass class as `--all` reading zero files, and the reason `install-git-hooks.sh` runs the hook once as part of installing it. **Where the proof lives:** `/root/scratch/rn-s5/hook-proof.sh` and `rn-s33-role-check.py` sit outside the repository, deliberately for the first one — `--check-file` **refuses** `hook-proof.sh` with two findings (`CREDENTIAL:DSN-PASSWORD` and `CREDENTIAL:ASSIGNED-SECRET` on the line that spells its fixture), because a harness that proves a scanner must contain the shapes it expects to be caught, and committing it verbatim would need the same build-at-write-time concatenation the self-test fixtures use. So that pointer is ephemeral, and the durable half of the proof is the 19 controls inside the repo, which run on every push. The role-check script, which prints claims and never a token, is clean under the same command (0 findings).
- **Not done here:** step 5 (CI secret/state scanning), the removal request, the staging revocation, and deleting the two local copies that still hold the snapshot — `/root/backups/restnest-main-all-refs-2026-12-05.bundle`, which is the rollback for the rewrite and contains the leak, and `/root/backups/wrangler-state-pre-rns4`. Both are artifacts of this remediation and should go once the revocation passes. **Status of that list on 2026-12-06: the revocation ran and passed, both backups are deleted, and step 5 is done (CI gate, pre-commit hook, self-test, dated baseline) — so the only survivor here is the removal request, drafted and unsent, which is an owner action and not a local command.**

### RN-S14 — gitignore gap (Medium, → PROD)

`.gitignore:14` contains `.env`, which matches only a file named exactly `.env`. It does not match `.env.production`, which **is tracked** (added by `cb6cc7f`, mode 644). Today it holds one benign key (`VITE_ENV`), so nothing is leaked; the finding is that the rule is wrong and the next credential written there will be committed and pushed silently. Fix:

```
.env*
!.env.example
```

then re-verify with `git ls-files | grep -E '(^|/)\.env'`.

Verified clean, and this is the good news: no tracked file matches `*secret*`, `*.pem`, `*.key` or `*token*` (the one exception, `restnest-react/public/restnest-indexnow-key-2024.txt`, is public by protocol design); no `.env`, `.env.local` or `.env.production.local` was **ever** committed (`git log --all --name-only -- '*.env*'` returns only `.env.example` files and `.env.production`); both `.env.example` files contain placeholders with empty or `your-…` values; `/root/.restnest-sr-key` is mode 600 root:root; `restnest-nextjs/.env.production.local` is mode 600 root:root and untracked; `/etc/ssl/staging/origin.key` is 600.

### RN-S12 — service-role credentials (Medium, → PROD)

The Worker is configured with `SUPABASE_SERVICE_ROLE_KEY` + `SUPABASE_URL` and uses them at `index.ts:1273, 1288-1289, 1306-1307` to list and download legacy storage objects; only `/admin/storage/migrate` consumes them. A service-role key bypasses every RLS policy in the legacy project, so staging carries a credential with production-scale reach. Recommendation: replace it with a storage-scoped key or a signed-URL issuer, and delete the parked VPS copy once the media backfill is closed — the 2,115 objects are already in R2 and verified serving.

Secrets held by the Worker, names only:

| Variable | Grants | Used by |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | full legacy storage read/list/download, RLS bypass | `/admin/storage/migrate` |
| `GUEST_PORTAL_OTP_SECRET` | forge guest OTP challenges (HMAC key) | `/guest/request-code`, `/guest/verify` |
| `RESEND_API_KEY`, `MAILGUN_API_KEY`/`DOMAIN`/`REGION` | send mail as restnest.ca → phishing | reset + guest mail |
| `HOSTAWAY_CLIENT_ID`/`SECRET` | PMS API: reservations, guest emails | guest portal |

Non-secret vars: `ENVIRONMENT`, `ALLOWED_ORIGIN(S)`, `MEDIA_PUBLIC_BASE_URL`, `PUBLIC_ADMIN_ORIGIN`, `RESET_FROM_EMAIL`, `GUEST_PORTAL_FROM_EMAIL`, `GUEST_PORTAL_EMAIL_PROVIDER`, `GUEST_PORTAL_*_ENABLED`, plus the `DB` / R2 bindings.

---

## 7. Client artifacts and host transport surface

### Built artifacts

Admin SPA (`/var/www/restnest-admin`, mirrored by `dist/`): **no source maps** — `find … -name '*.map'` empty in both trees, and `GET /assets/index-Z1zmHp1G.js.map` returns 404. Original source is not reconstructable. Grep across `dist/assets/*.js` found **zero** matches for `service_role`, `eyJhbGciOi`, `sb_`, `MAILGUN`, `HOSTAWAY` credentials, `VITE_SUPABASE*` or `NEXT_PUBLIC_*`: **no token value of any kind is present in the admin bundle.** Two files at 644, tree owned `www-data:www-data`, nothing sensitive world-readable.

What *is* in the bundle: the Worker URL as a fallback constant (public by design), the legacy logo URL on `supabase.restnest.ca` (RN-S26), and a `console.warn` naming `VITE_REVALIDATE_SECRET` / `VITE_PUBLIC_SITE_URL` (RN-S27).

Next.js preview: the Supabase anon key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`, a 169-character HS256 JWT, value length only) was located in **server** chunks, adjacent to `createClient("https://supabase.restnest.ca", …)`. Scanning all 40 emitted browser chunks produced **zero** JWT-shaped strings, and the live `:8443` HTML contains no JWT. This is a publishable, RLS-scoped key rather than a secret, but note the dependency: its safety is entirely a property of RLS policies in the legacy Supabase project, which is the very control this migration removes. Service-role containment is correct — `src/lib/guest-portal/store.ts:1` and `src/lib/server/admin.ts:13` are `import 'server-only'`, no file containing `SERVICE_ROLE` carries `"use client"`.

`next.config.js` allows image hosts `www.visitwestside.com`, `images.unsplash.com`, `placehold.co`, `restnest.ca`, `restnest-staging-api.restnest.workers.dev` and `supabase.restnest.ca`; `dangerouslyAllowSVG: false`, `removeConsole` in production, 13 qualities. It sets **no** `headers()`, so there is no app-layer CSP/HSTS either.

### RN-S22 — `.htaccess` served publicly (Medium, → PROD)

Confirmed over HTTPS through Cloudflare: `GET https://staging.restnest.ca/.htaccess` → **200, 3,992 bytes**. `grep -rn "location ~ /\."` over `/etc/nginx/sites-available/` finds only a commented `#location ~ /\.ht {` in `default:68`. The file contains no credential (`grep -ci "key|token|secret|password"` → 0) but does disclose the legacy intent `ProxyPass /api/hostaway https://api.hostaway.com` and an Apache `mod_headers` block setting `X-Frame-Options: DENY`, `nosniff` and a Referrer-Policy. That block has never executed, because nginx serves this tree. It is information disclosure plus a false sense of protection: a later reader can inspect `.htaccess`, see security headers, and conclude they are on.

### RN-S23 — no security headers anywhere (Medium, → PROD)

`curl -sI https://staging.restnest.ca/` returns `HTTP/2 200` with none of CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` or `Strict-Transport-Security`; the only custom header on any of the three server blocks is `X-Robots-Tag` (`restnest-tls:17`, `restnest-preview:13`, `restnest:13`). The admin SPA is therefore frameable and MIME-sniffable, and a single click on an attacker page can host it in an iframe. Recommendation: one `add_header` block included by all three server blocks, with `Strict-Transport-Security` on the HTTPS ones and a CSP that allows the Worker origin.

### RN-S24 — origin reachable outside Cloudflare (Medium, → PROD)

Live from the public internet: `https://77.216.136.111:8443/` → 200 with `server: nginx/1.24.0 (Ubuntu)` and `x-powered-by: Next.js`; `http://77.216.136.111/` → 200. Both server blocks list the bare IP in `server_name` (`restnest-preview:8`, `restnest:7`), and `/etc/nginx/nginx.conf:21` has `# server_tokens off;` commented out. Consequence: Cloudflare WAF, bot management and rate limits are bypassable by any scripted client. One honest mitigation already in place: the origin certificate is a Cloudflare **Origin CA** cert, whose hostname does not match the IP, so a browser hitting the IP gets a TLS error — the bypass path is automation, not a victim's browser. Fix by firewalling :80/:443/:8443 to Cloudflare IP ranges only, enabling `server_tokens off`, `X-Powered-By` removal, and by not listing the IP as a `server_name`.

One agent-reported item was checked and **disproven**: "admin SPA served over plain HTTP with no HTTPS redirect, session cookies observable on first touch". `curl http://staging.restnest.ca/` returns **301 → https://staging.restnest.ca/** (the zone's Always Use HTTPS), and the cookie is `HttpOnly` + `Secure` on the HTTPS path. The residual issue is only plain HTTP on the bare IP above, which is RN-S24, not a cookie-observability finding.

### RN-S25 — legacy Supabase call sites still compiled (Low)

`src/lib/supabase.ts:131-139` exports `supabase = supConfigured ? createClient(…) : null`. The staging build bakes no `VITE_SUPABASE_*`, so `supabase === null` in production, and `adminAuthMode()` is permanently `'worker'` because `restnestAdminEnabled()` is `Boolean(API_ORIGIN)` with `API_ORIGIN` falling back to `window.location.origin` (`restnest-admin.ts:9-16`) — always truthy. Every Supabase branch is therefore unreachable-but-shipped, including ~45 unguarded dereferences across roughly 17 files (`GuestGuidesManager.tsx:64-67,104,125-146`, `PortalHomes.tsx:60,118-121,151-169`, `PortalRewards.tsx:207-245`, `GuestPortalOperations.tsx:185-350`, `GuestPortalSettings.tsx:21,40`, `PropertyForm.tsx:169,660`, `PhotoManager.tsx:515`, `ExperiencePhotoManager.tsx:199`, `hostawayService.ts:48,78`, `useAdminCounts.ts:36-54`, `useProperties.ts:32,114`), and `@supabase/supabase-js` still ships inside the 524 KB main chunk.

The concrete risk is not the dead code itself but what it selects. `GuestGuidesManager.tsx:67` queries `guest_property_guides` for `address, check_in_instructions, check_out_instructions, house_rules, wifi_name, wifi_password, emergency_contact`. If anyone ever sets `VITE_SUPABASE_URL`/`ANON_KEY` to "make the guest portal work again", that query resumes against the legacy project with only the anon key in front of it — guest addresses and Wi-Fi passwords. Recommendation: delete the branches as each module is ported, and treat any new `supabase.` import in `src/` as a regression.

---

## 8. Supabase residual risk surface

What still depends on the retired platform, and what each dependency costs.

- **Two auth systems on one UI.** `src/lib/admin-auth.ts:22-24` selects the mode at runtime; the Supabase branch (`:41-46,57-60,76-84`) is live code that becomes reachable the moment env vars are baked (RN-S25). Worse, `getAdminRole` (`:86-96`) returns `super_admin` when the role row is **missing or the query fails** — "No row (or table not migrated yet) means super admin, matching existing behavior" — so the legacy branch fails *open*. In Worker mode the same function collapses `is_admin` into `super_admin` for everyone, meaning the `admin` vs `super_admin` distinction stored in `admin_user_roles` is not enforced in the UI at all.
- **Public-site Supabase clients.** `restnest-nextjs/src/lib/supabase-client.ts:3` and `property-access.ts:8` read `NEXT_PUBLIC_SUPABASE_URL`, keeping the legacy host reachable from users' browsers and the anon key's RLS dependency alive (§7). `supabase-server.ts` retains typed server-side models.
- **Feature surface still on Supabase:** guest portal, Hostaway checkout, password-protected property access, and the record inserts behind the admin forms. Until those move, Supabase cannot be decommissioned and RN-S12's service-role credential stays in the Worker.
- **Retired-host coupling.** `worker/src/index.ts:56-68` rewrites the legacy storage prefix in API JSON — the right pattern — but hard-coded component URLs (RN-S26) bypass it, so some rendered content still points at `supabase.restnest.ca`: `src/components/auth/LoginPage.tsx:85`, `src/components/admin/Sidebar.tsx:70` (both executing, both load successfully today), plus `restnest-nextjs/src/app/journey/page.tsx`, `restnest-nextjs/src/app/journey/JourneyPageClient.tsx`, `restnest-react/src/pages/Journey.tsx`, and `next.config.js` `remotePatterns`. When the legacy instance is switched off, these break visibly on a login page and an admin sidebar.
- **Data class question.** The staging dataset is a production export (guests, owners, inquiries). `SECURITY_AND_PRIVACY.md` §5 prohibits this outright; see RN-S4 step 4.

---

## 9. Previously removed duplication — record of what was cleaned

The spec has no checklist line for this, but it matters for security: several findings are *regressions* of code that was already deleted, and the repo still carries shadow copies a contributor can copy back. This section is the record.

### RN-D1 — Admin upload duplication, removed in `84aa10c`

Before `84aa10c Route admin uploads through Worker /admin/media to R2`, seven admin components each hand-rolled the same Supabase Storage block — 111 deletions against 124 insertions across 11 files: `PropertyForm.tsx` (−32), `BlogForm.tsx` (−20), `PhotoManager.tsx` (−17), `accounting/InvoicesTab.tsx` (−17), `ExperiencePhotoManager.tsx` (−17), `OwnerForm.tsx` (−16), `GuidePhotoField.tsx` (−10).

Verbatim from the diff:

```ts
const { error: uploadError } = await supabase.storage
  .from('stoarge')
  .upload(filePath, file);
if (uploadError) throw uploadError;
const { data: urlData } = supabase.storage
  .from('stoarge')
  .getPublicUrl(filePath);
```

Security properties of the removed code, so nobody reintroduces them: it wrote to a bucket whose name is a typo (`stoarge`, not `storage`); the folder was hard-coded per component; names came from `Date.now()-<index>` (`${savedPropertyId}/sleep-rooms/${Date.now()}-${index}.${fileExt}`) — guessable and collision-prone under concurrent uploads; no MIME or extension validation; and authorization was whatever the legacy storage policy allowed, independently, seven times.

Replacement: `src/lib/media-upload.ts` is the single entry point; it posts to `POST /admin/media`, and its fallback branch at `:42-44` is the **only** surviving `supabase.storage.upload` call in the admin SPA. Verified: `grep -rn "\.upload(" src --include=*.ts --include=*.tsx` returns exactly those two lines, and `grep -rln "media-upload" src` returns the same seven components. Regression guard worth stating in review: any `.upload(` under `src/components/**` is a defect by definition, and so is any new literal `'stoarge'` outside the files listed in §7/RN-S26.

The Worker side supplies what the deleted code never had: `requireAdminUser` before the bucket is touched, a 10 MB rejection (`index.ts:575`), per-segment filename sanitisation with `.`/`..` dropped and a 4-segment folder cap (`:580-592`), and a UUID prefix on every key. Its remaining weakness is RN-S5 (unauthenticated read, uploader-controlled content type), not the routing.

### RN-D2 — Duplicated admin content API, removed in `24d08cc`

`git log --diff-filter=D` shows four Next.js route files deleted when the content engine moved behind the admin-owned server:

```
restnest-nextjs/src/app/api/admin/content/articles/[id]/route.ts
restnest-nextjs/src/app/api/admin/content/articles/route.ts
restnest-nextjs/src/app/api/admin/content/generate/route.ts
restnest-nextjs/src/app/api/admin/content/settings/route.ts
```

This was a real authorization defect, not tidiness: privileged content endpoints existed in the *public site's* API layer as well as the admin surface, so a fix applied to one silently left the other open. Content writes now go through the Worker's single `requireAdminUser` gate (`index.ts:1969`). Record it so nobody re-adds `/api/admin/**` to `restnest-nextjs`: privileged writes belong on the Worker.

### RN-D3 — Duplication still present

| What | Where | Security relevance |
|---|---|---|
| Legacy admin app tree, unreferenced by any build (`grep restnest-react vite.config.ts package.json Dockerfile` → no match) | `restnest-react/` — 21 MB, **156 tracked files**, own `src/lib/supabase.ts` (RN-S15) | shadow copy: fixes to `src/` never reach it, and it can be mistaken for the deployed app and redeployed with stale auth |
| Commented-out client + stale 5-phase roadmap that reads as current | `src/lib/supabase.ts:78-90`, `:92-127` (phases already done), live export `:133-140` | the file says "will be removed" while exporting the client; a reader follows the roadmap and re-enables Supabase auth |
| Two media-binding aliases | `index.ts:621` `env.restnest_staging_media ?? env.MEDIA` | staging-specific name baked into shared code; production needs the same fallback or a rename |
| Duplicate allowlist for one host | `restnest-nextjs/next.config.js` `remotePatterns` + `layout.tsx` preconnects | two places must change together — the 2026-12-03 image outage was exactly this drift |
| Repo hygiene | 8 `IMG-20251029-WA000*.jpg` at root, `README.original.md`, `README.source.md`, `task.md`, `checklist.html`, `csv-export/` (6 MB), loose `fix_null_featured_images.sql`, `SQL/`, `.git` 53 MB, 3.1 MB PNG and 2.7 MB JPG duplicated between `restnest-nextjs/public` and `restnest-react/public` | not a leak; inflates clone size and the cost of the RN-S4 history purge. The unreviewed photo exports warrant an EXIF glance before any repo is made public |
| Already-clean superseded tooling | `scripts/setup-staging-tls.sh` deleted in `0888ac6` (−99 lines), replaced by `scripts/install-origin-cert.sh`; `dfbd2c5` removed a hard-coded analytics pixel from the legacy site | recorded so deleted scripts are not restored from habit |

---

## 10. Controls verified as working

- Every admin handler is gated. The route table (`index.ts:1872-1984`) exposes 24 `/admin/` route entries resolving to 20 distinct handlers; a programmatic check of each function body found a `requireAdminUser()`/`isAdmin()` guard in **all 20**, with 26 `requireAdminUser(context)` call sites in total. No ungated admin handler found. Confirmed live without credentials: `GET /admin/rows/guests` → **401**, `POST /admin/media` → **401**.
- `/admin/rows/:table` is bound by `ADMIN_TABLES` (`index.ts:1068-1074`, enforced `:1102-1105`), which deliberately excludes `users`, `user_credentials`, `auth_sessions`, `admin_user_roles`, `property_access_passwords` and `rate_limits` — a valid admin session cannot read the credential tables through the generic row API. `limit` bounded 1-500 (`:1112`).
- SQL injection is contained: tables through `ADMIN_TABLES`, columns through `tableColumns()`/`*_FIELDS` allowlists (`:495-501,846-850,1117-1125`, `changes.mjs:48-52`), all values bound as `?`.
- Credentials hygiene in code: PBKDF2-100k with constant-time compare, hashed session tokens, hashed reset tokens, single-use resets, sessions revoked on reset, no enumeration, `safeUser()` returns no hashes.
- Media upload hardening: auth-gated, size-capped, sanitised folder and filename, UUID key, immutable cache with ETag/304 and `nosniff` on read.
- Guest OTP: HMAC-stored, expiring, attempt-capped, single-use, fails closed when the secret is missing.
- Transport: `staging.restnest.ca` is HTTPS with HSTS-to-be (RN-S23) enforced at the Cloudflare edge (301 from HTTP), zone is Full (strict), origin key 600.
- Artifacts: no source maps in either deployed bundle, no token value in the admin bundle, no JWT in the Next browser chunks, service-role code confined to `server-only` modules, `dangerouslyAllowSVG: false`, `removeConsole` in production builds, no `.htaccess` credential, no `autoindex` anywhere.
- Revalidate route server-side guard: `timingSafeEqual`, origin allowlist, path regex, path count and interval limits.
- `property_access_passwords` stores PBKDF2 hashes only, and `/api/properties/:id/access` never returns the password itself.

---

## 11. Priority order for remediation

1. **RN-S1** — `SameSite=Lax` plus an `Origin` check on mutating routes. Smallest diff, closes an admin-takeover path.
2. **RN-S4** — untrack `worker/.wrangler`, purge history, invalidate the sessions and password in that snapshot, correct the two `KNOWN_ISSUES.md` claims it falsifies. **Untracked, purged and force-pushed 2026-12-05; the two claims are corrected (and a third — 317 emails — was re-measured to 307 on 2026-12-06). The staging revocation ran 2026-12-06 and passed with nothing live, and both backups that still held the snapshot are deleted. Left: the GitHub removal request, drafted 2026-12-06 and not yet sent, because the old commit is still fetchable by SHA.**
3. **RN-S2 / RN-S3** — server-side predicates and explicit column lists for public routes; admin-gate `/api/tables`. **Closed in code 2026-12-05 (`public-rows.mjs`, `handleAdminTables`, `GET /admin/properties`) with 14 unit assertions and 38 sim probes, and deployed 2026-12-06 as Worker `fa84ff9a` — the deploy gate now carries the same two sections and passed against the live host.**
4. **RN-S21** — move revalidation out of `VITE_*` before it is ever enabled.
5. **RN-S14** — `.gitignore` fix, then secret and state scanning in CI so §3 of the spec is enforced rather than asserted.
6. **RN-S22 / RN-S23 / RN-S24** — dotfile deny + real headers in nginx, firewall origin ports to Cloudflare, `server_tokens off`.
7. **RN-S5** — cookieless media origin or forced safe content types.
8. **RN-S10 / RN-S9 / RN-S7 / RN-S8 / RN-S11** — quota-resilient login, throttle the expensive unthrottled routes, cap reset abuse, stop returning raw tokens, prune sessions.
9. **RN-S6 / RN-S13 / RN-S12 / RN-S16** — tighten the allowlist, make `Secure` unconditional, replace the service-role credential, resolve the dead access-token gate.
10. **RN-D3 / RN-S15 / RN-S25 / RN-S19 / RN-S18** — deletion pass: retire `restnest-react`, the commented client and roadmap, the dead Supabase branches and hard-coded legacy URLs, the stale cookie comment; add a password policy.

Items 1-5 are the ones I would not carry into a production cutover.

---

## 12. Mapping to `SECURITY_AND_PRIVACY.md` §7

| Checklist item | Verdict | Evidence |
|---|---|---|
| Role and permission inventory confirmed against source | **met** | `ADMIN_TABLES` `index.ts:1068`, `isAdmin` `:180`, `admin_user_roles` schema; but the UI collapses both roles (§8) |
| Authorization tests for every privileged route | **partially met** | static review clean (§10); no automated authorization test exists |
| OTP expiry, retry and rate-limit behavior tested | **verified in code, not exercised live** | `guest.ts:2,17-33`; `index.ts:737-738,785,792-801` |
| Secrets scan clean; no `.env` or key tracked | **NOT met** | RN-S4 (committed sqlite with hash + session tokens), RN-S14, RN-S21 |
| Secure cookie and CORS configuration verified per environment | **NOT met** | RN-S1, RN-S6, RN-S13, §3 matrix |
| Public API tested for draft/admin-data leakage | **met 2026-12-06** | RN-S2/RN-S3 closed 2026-12-05 and deployed on Worker `fa84ff9a`: `worker/scripts/public-rows.test.mjs` (14) and 38 probes in `scripts/qa-content-check.sh`, plus the same two sections now inside `scripts/deploy-worker.sh`, which passed on the live host after the deploy (33 Published rows, 0 staff columns, `/api/tables` 401, `/admin/properties` 401). |
| Analytics payload reviewed for personal identifiers | **not reviewed** | out of scope this pass; the client-controlled limit keys are noted (RN-S17) |
| Backup/restore and rollback runbook verified | met previously | `docs/database/D1_ROLLBACK_TEST.md` — RN-S4's snapshot *was* also sitting in git until 2026-12-05; the rollback bundle for that rewrite is itself a copy of it and is listed for deletion |
| Findings and residual risks recorded in `KNOWN_ISSUES.md` | **now recorded** | this document plus the entries added to `KNOWN_ISSUES.md` alongside it |

Additional controls the spec requires that this pass confirms **missing outright**: §4 CSRF defenses for cookie auth (RN-S1), §3 CI secret scanning (RN-S4 — **closed 2026-12-06** by `scripts/secret-state-guard.sh`, gate + hook + self-test), §5 staging must not hold production personal data (RN-S4), §2 server-side authorization as the sole boundary since D1 has no RLS (§1).

---

## 13. Remediation log

Sections 2–12 stay as audited on 2026-12-03 so the evidence remains reviewable; this section records what has since been closed, by what change, and how it was verified.

### RN-S1 + RN-S13 — closed in code and live on staging 2026-12-04 (Worker `0f867a14`)

Recommendations 1 and 2 of §3 (RN-S1) were implemented together with the RN-S13 cookie fix, because both live in the same two functions.

`worker/src/request-security.mjs` (new) holds two pure helpers, and the router calls them at one choke point instead of twenty handlers:

- `csrfViolation(request, allowedOrigins)` — only for `POST/PATCH/PUT/DELETE` that **carry the `restnest_session` cookie**. A write with no session cookie (`/auth/login`, public form posts) is not a CSRF target and stays open. When a cookie is present the request must show an allowlisted `Origin` (or `Referer` origin, for browsers that omit `Origin`); with neither, `Sec-Fetch-Site: same-origin|none` is accepted — a header script cannot forge. Anything else is `403 {"error":"csrf_blocked"}` before routing.
- `cookieSitePolicy(request)` — `Secure` now comes from the Worker's own request protocol, never from `x-origin-scheme`/`x-forwarded-proto`, so a direct `workers.dev` caller can no longer ask for a non-`Secure` cookie. `SameSite` is `Lax` when the caller origin's host equals the browser-facing host (`X-Forwarded-Host`, added by nginx) and `None` only for a genuine cross-origin client, which still requires `Secure`. `isSecure()` and the stale "the admin app is served from a different origin" comment (RN-S19) are gone.

Verification, in the miniflare simulation (`wrangler dev --local`, migrations applied locally, disposable QA admin created and then deleted; no remote D1 touched):

| probe, with a session cookie | before | after |
|---|---|---|
| `POST /admin/users` from `https://evil.example` | 201 — mints a `super_admin` | **403 `origin_not_allowed`** |
| `POST /admin/rows/:table` from `https://evil.example` | 201 | **403 `origin_not_allowed`** |
| `POST /auth/logout` from `https://evil.example` | 200 — logs the admin out | **403 `origin_not_allowed`** |
| `POST /admin/rows/:table` with no `Origin` | 201 | **403 `origin_missing`** |
| same, with `Sec-Fetch-Site: same-origin` | 201 | 201 (handler reached) |
| `POST /admin/rows/:table` from an allowlisted origin | 201 | 201 (handler reached) |
| `GET` any admin route from a foreign origin | 200 | 200 — reads unaffected |
| `POST /auth/login` from a foreign origin | 200 | 200 — no cookie, so not a target |
| `OPTIONS` preflight | 204 | 204 |
| `Set-Cookie` on login | `SameSite=None` | **`SameSite=Lax`** in the proxy topology, `Lax` on plain-http dev, cleared cookie on logout also `Lax` |

`node --experimental-sqlite --test scripts/*.mjs` → 28/28 pass, including eleven new cases in `worker/scripts/request-security.test.mjs`; `tsc --noEmit -p tsconfig.json` clean.

Host side: `scripts/add-forwarded-host.sh` inserts `proxy_set_header X-Forwarded-Host $host;` into the `/auth/`, `/admin/` and `/api/` locations of both staging server blocks. Previous configs backed up at `/root/nginx-backup-20261204072034`; `nginx -t` passed, nginx reloaded, and `/`, `/health`, `/api/properties` returned 200 with `/admin/rows/guests` still 401. That header feeds **only** the cookie `SameSite` decision; `csrfViolation` never reads it, because a direct `workers.dev` caller can set it to anything and it must not become a way to satisfy the gate.

Live state before this deploy, probed through `https://staging.restnest.ca` with a bogus session cookie: `POST /admin/users`, `POST /admin/rows/guests` (foreign `Origin`, and no-`Origin` with `Sec-Fetch-Site: cross-site`) all reach the session lookup and return **401 `unauthenticated`** — proof there is no router-level refusal on the deployed bundle. After the fix the same probes must return **403 `csrf_blocked`**; 401 vs 403 is the observable difference and is what the deploy script asserts.

`scripts/deploy-worker.sh` prompts for a scoped Cloudflare API token, runs `wrangler deploy`, then re-runs those eight probes against the live host (plus a check that a failed login sets no cookie) and exits non-zero if any differs. `SKIP_DEPLOY=1 STAGING_BASE=http://127.0.0.1:8787 SAME_ORIGIN=https://staging.restnest.ca bash scripts/deploy-worker.sh` runs the same suite against the local simulation, which is how the table above was produced: all eight pass on the new bundle.

Still open in this item:

- ~~The live Worker has not been redeployed~~ — **done 2026-12-04.** `scripts/deploy-worker.sh` published `restnest-staging-api` version `0f867a14-50d4-4eaa-8227-9293fe4f1b64` and the whole probe set passes against the live host: foreign-origin cookie writes to `/admin/users` and `/admin/rows/guests` → 403 `origin_not_allowed`, a cookie write with no `Origin` → 403 `origin_missing`, a same-origin write still → 401 (the panel can save), a cookie-less login → 401/429, `OPTIONS` → 204, and no `Set-Cookie` on a failed login with forged `X-Origin-Scheme`/`X-Forwarded-Proto`. RN-S1 and RN-S13 are no longer live findings.
- **The gate inherits the CORS allowlist**, so it depends on `https://staging.restnest.ca` staying in `ALLOWED_ORIGINS` (`worker/wrangler.toml:9`, confirmed present in source). If a deployment drops it — or a `wrangler secret put ALLOWED_ORIGINS` overrides the var, which cannot be checked from the VPS without Cloudflare auth — same-origin admin writes fail closed with 403. The `same-origin write reaches auth` probe exists precisely to catch that.
- **`X-CSRF-Token` is still advertised and still never verified** (`index.ts:50`). Recommendation 3 applies only if cross-origin direct mode is kept; otherwise the header should be deleted from `Access-Control-Allow-Headers`. Leaving it is the exact pattern §3 calls "worse than no header".
- The guest cookie (`restnest_guest_session`) is not covered by the gate — it is `SameSite=Strict` today and its routes are not privileged, so it was left out deliberately to keep this change to the admin path.
- RN-S6 (allowlist contents) is now load-bearing in a new way: `csrfViolation` trusts the same set, so `restnestnew.clubemkt.digital` is not only allowed to read, it is allowed to write. Tightening it belongs to the next batch.

### Not a finding, but it changed the picture in §8 — D1 JSON columns (2026-12-04)

`Uncaught TypeError: l.tags.map is not a function` in the Blog manager came from the type system, not from the migration's auth or transport layers: D1 stores `blog_posts.tags` as JSON TEXT, the Worker serialises on write and returned the raw string on read, and a string inside `.map()` throws during render — which unmounts the entire admin tree, the same failure mode as the null-Supabase crash fixed in `b1e3669`.

`worker/src/row-codec.mjs` now owns that conversion (one column map, decoded on admin list, create/PATCH echo and the three public normalizers), with `parseJsonArray`/`fetchAdminRows({ jsonFields })` mirroring it client-side so the crash clears with the SPA deploy alone. Two consequences for this register:

- **§8's "residual Supabase surface" got smaller by two call sites that were never in the count.** `BlogManager.handleDelete` and `BlogForm.handleSave` called `supabase.from('blog_posts')` on a client that is `null` in the staging build, so they could never have worked; they are now `deleteAdminRow`/`createAdminRow`/`updateAdminRow`. `PhotoManager` (14 `from()` calls, 11 of them on `property_images`) and `PropertyForm` (amenity/location reads) are the confirmed remainder.
- **A new class of silent breakage is recorded rather than assumed fixed.** Any column added later that holds JSON is a string until it is listed in `JSON_COLUMNS`; there is no schema-level guarantee. `KNOWN_ISSUES.md` §Database carries that as an open item.

Verification for this item is behavioural, against the local miniflare simulation and the published bundle only — no remote D1 write, and the Worker half still waits on the same Cloudflare token as RN-S1. See `CHANGELOG.md` 2026-12-04.

### Not a finding, but it stress-tested §1 and §3 — the analytics roll-up (2026-12-04)

Adding `GET /admin/analytics/overview` is the first handler that reads a table this register deliberately keeps away from the admin row API. `page_views` holds per-visitor `visitor_id`, `session_id`, `referrer`, `user_agent` and `country`, and it is outside `ADMIN_TABLES` precisely because §1 makes the allowlist plus `requireAdminUser()` the only authorisation boundary in D1 — there is no RLS underneath. So the endpoint could not be a generic row read wearing a different URL: it is an explicit `requireAdminUser` handler that returns aggregates only (counts, top-N groups, a cross-table distinct-visitor union), and the probe suite asserts that `/admin/rows/page_views` still answers `table_not_allowed` for an admin afterwards.

Two things the review recommended showed up as real constraints while building it:

- **§3's single router-level choke point is what made a new read route cheap.** No handler had to think about writes, and the evidence is the other direction: `POST /admin/analytics/overview` returns **403** from `csrfViolation()` rather than 404 from routing, which proves the gate still runs before route matching for an unauthenticated-looking path as well as the documented admin ones.
- **§1's "the boundary is the Worker" also governs what a metric may be.** The tracker's `page_views` INSERT omits `duration_seconds` and `ip_address` and binds `city` to a literal `NULL` (`worker/src/index.ts:1866`), so the payload lists those under `meta.unavailable` instead of approximating them, and `thirdParty.metrics` stays empty with a note because no provider credential exists. A panel that shows a derived guess would be indistinguishable from one that shows measured data.

The residual exposure is within an admin's existing remit: an admin can now read ranked referrer hosts and country-level visitor counts, which is strictly less than what unauthenticated `/api/tables` and `/api/properties` leaked before RN-S2/RN-S3 closed in code on 2026-12-05 — on the deployed Worker those two routes are still open until it is published. Verification is again local-simulation only — `scripts/qa-analytics-check.sh`, 49 probes, disposable identities, all rows deleted — and the live Worker still returns 404 for the route, with `scripts/deploy-worker.sh` asserting 401-instead-of-404 as the marker that it shipped. See `CHANGELOG.md` 2026-12-04.

### RN-S28 + RN-S29 (+ RN-S30) — the content automation moved onto the Worker, 2026-12-04, live on staging

This is the batch §5 and §10 warned about in the abstract: a new privileged surface was added to the same codebase that has no database-level authorisation. `admin-server/` used to own `/api/admin/content/*` and validated a **Supabase** JWT; nothing about that engine is compatible with D1, and it was never running on this host. The routes are now `worker/src/index.ts` handlers under `/admin/content/*` over nine new tables (`worker/migrations/0008_content_automation.sql`), which means every authorisation claim in §1 applies to them with no backstop.

**§1's "the Worker is the only boundary" decided the shape of the surface.** Two credentials, not one:

- *Editorial* — `GET/POST /admin/content/topics`, `GET /admin/content/articles{,/:id}`, `GET/PUT /admin/content/settings`, `POST /admin/content/generate{,-weekly}`, `GET /admin/content/jobs`, `POST /admin/content/articles/:id/transition` — is `requireAdminUser`, the same session-cookie check as every other admin route. Verified: 401 anonymous, 403 for a plain (non-admin) user, 200 for an admin.
- *Queue* — `POST /admin/content/jobs/claim`, `/jobs/:id/complete`, `/jobs/:id/fail` — has no browser and therefore no cookie, so it authenticates `Authorization: Bearer` against `HUDS_RUNNER_TOKEN`. **An unset token answers 503 `runner_not_configured` rather than accepting anything**, which is what keeps a deploy that forgot `wrangler secret put` from shipping an open write path; a wrong token answers 401. Recorded as RN-S30 because it is a new static shared secret with no rotation or per-runner identity.

The queue's authority is deliberately narrow: a claim hands out a prompt for jobs that are already `queued`, and a completion may only write a `content_articles` row labelled `source_type='automation'` at `READY_FOR_REVIEW`, plus the `blog_posts` Draft and revision history. It cannot approve, publish, schedule, or touch any table outside `content_*`. `AUTOMATION_TRANSITIONS.READY_FOR_REVIEW` is the empty set, so a runner cannot advance its own draft.

**`ADMIN_TABLES` exclusion is load-bearing here, in a way it was not for analytics.** `/admin/rows/:table` accepts arbitrary column writes for any allowlisted table, so if `content_articles` were in that list a single `PATCH {"status":"PUBLISHED"}` would move a draft onto the public site with no review, no review row and no human — ADR-004 reduced to a UI convention. The content tables are therefore excluded and `scripts/qa-content-check.sh` asserts `table_not_allowed` for all five while confirming `blog_posts` is still an admin table. ADR-004 is also the *schema's* problem now: `content_automation_settings.approval_required` has `CHECK ("approval_required" = 1)`, so no code path, migration or hand-written SQL can disable approval; the probe runs that `UPDATE` against the live sim database and expects it to fail. Status columns carry their own `CHECK` built from `CONTENT_STATES`, so a status the transition graph cannot reach is rejected at insert rather than becoming a row no screen renders.

**§3's CSRF gate turned out to be a functional dependency of the runner, not just a control.** `csrfViolation()` fires only on cookie-bearing writes, so a bearer-authenticated runner is outside it — and that is the correct split, but it also meant the new admin routes had to be tested *through* the gate rather than around it. Probes: cross-origin `POST /admin/content/jobs/claim` and `…/transition {"action":"approve"}` with an admin cookie are **403 `csrf_blocked`**; an allowlisted same-origin approve reaches the session check (**401**, not 403), which is the negative control that keeps the gate from locking the panel out of its own editorial buttons. `scripts/deploy-worker.sh` carries the same probes for the live bundle.

**RN-S28 — a High data exposure this register did not find, because the feature did not exist yet.** §5's pattern is "the row exists and the predicate does not", and the automation reproduced it immediately: a generated draft writes `blog_posts` with status `Draft`, and `GET /api/blog-posts` — unauthenticated, `ACAO: *` — had no status filter whatsoever. Unreviewed model output, including text that failed validation on some checks the panel still surfaces as warnings, is public on both origins and readable by slug. Fixed as §5 recommended for properties: filter `LOWER(TRIM(status)) = 'published'` unless the caller is an admin, and report `drafts_included: true|false` in the payload so a client can distinguish "no posts" from "posts you are not allowed to see". A draft slug 404s anonymously and 200s for an admin session. **The deployed Worker still serves the pre-fix bundle**, so this remains live until `bash scripts/deploy-worker.sh`; that script now fails the deploy if a draft row appears in the live feed.

**RN-S29 — a correctness finding with a security shape.** `admin-server`'s transition map had no `REVISION_REQUESTED → DRAFT` edge, so the panel's own "request revision → revise" flow could not complete, and `FAILED_VALIDATION` had no outgoing edge at all. A state nobody can leave is not merely broken: it makes the reject path the only available answer, and a reviewer who wants to fix two sentences instead of discarding a draft will reach for the generic row API or the database console — which is precisely the bypass `ADMIN_TABLES` exclusion exists to prevent. Both edges are legal now (`REVISION_REQUESTED → DRAFT|READY_FOR_REVIEW|REJECTED`, `FAILED_VALIDATION → DRAFT|GENERATING`) and the title/body edit that constitutes a revision is written through the reviewed handler, with a `content_article_revisions` row attributed to the human.

Verification, again local-simulation only — no remote D1 write, production never contacted (`scripts/content-db-migrate.sh` refuses any database whose name contains `prod`, and the runner refuses a `restnest.ca` origin unless `RUNNER_ALLOW_PRODUCTION_ORIGIN=1`):

| area | probes | result |
|---|---|---|
| `worker/scripts/content-automation.test.mjs` (pure engine: transitions, prompt, parse, validate, domain matching) | 33 | pass — **88/88** across `worker/scripts` |
| `scripts/content-runner/runner-core.test.mjs` (config clamps, `redact`, `childEnv` token stripping, retry classification) | 17 | pass |
| `scripts/qa-content-check.sh` on a copied sim state, disposable `qa-*` identities and content rows | **152** | **0 failures**; every qa row deleted and counted back to zero, `content_*` objects back to 0 in the base state |
| TypeScript / bundle | `tsc --noEmit` (Worker), `npm run build` (SPA), `wrangler deploy --dry-run` | clean, clean, clean; ESLint unchanged at 2 pre-existing errors |

What the probe covers that a unit test cannot: 401/403/503 on every new route, the CSRF split above, the ADR-004 live `UPDATE` refusal, settings clamps and `normalizeDomain` folding, unapproved sources stored `pending` and absent from the claimed prompt, generate's idempotency (`reused`, one `queued` job only), 422 re-queue with `attempt_count` reaching the 3-attempt cap, a valid draft landing at `READY_FOR_REVIEW` while `blog_posts` stays `Draft`, RN-S28 both directions, approve→publish writing `approved_by`/`approved_at`/`published_at` + review row + `content_publication_jobs`, the RN-S29 paths, `generation_enabled`/`weekly_target` gating, and `table_not_allowed`.

Still open in this item:

- ~~Nothing is live~~ — **applied and deployed 2026-12-04.** Migration 0008 ran against `restnest-staging` remotely (21 queries, 41 rows written, 9 tables, 0 data rows outside the settings seed), the ADR-004 `CHECK` refusal was re-verified on the remote database, and `restnest-staging-api@0f867a14` serves `/admin/content/*`. Live probes confirm 401 on the editorial routes, 503 `runner_not_configured` on the queue, and 403 `csrf_blocked` on the cross-origin claim/approve. RN-S28 measured directly: the public feed went from 39 rows including 2 Drafts to 37 all-Published rows with `drafts_included: false`, and both draft slugs 404 anonymously while a published slug returns 200.
- **Deploy-time probes can lie, and one did.** The first run of `scripts/deploy-worker.sh` immediately after `wrangler deploy` returned reported 2 failures — a cookie write with no `Origin` at 401 and `POST /admin/content/jobs/claim` at 404 — in the same run where four other probes proved the new gate was answering 403. Both are precisely the previous bundle's behaviour, and both passed unchanged ~60 s later: Cloudflare activates a version across its edges *after* the upload is acknowledged, so an immediate probe set straddles two versions. The script now waits for a new-bundle marker (`/admin/analytics/overview` → 401, ≤120 s) and retries any mismatch once after 15 s before counting it as a failure. Treat a green `SKIP_DEPLOY=1 bash scripts/deploy-worker.sh` as the authoritative post-deploy state.
- RN-S30's token has no rotation story and identifies "the runner", not "which runner". A second staging box, a leaked journal line, or a compromised Hermes user all hold the same write access; there is no per-runner secret, no expiry, and revocation means a `wrangler secret put` plus an EnvironmentFile rewrite.
- ~~The runner is a new host-level actor with network access and its own user (the account Hermes configured)… deliberately not `ProtectHome`~~ — **closed in the installer 2026-12-04, see RN-S31 below.** The queue-facing process no longer runs as the Hermes account at all.
- Drafts can carry unverified factual claims into `READY_FOR_REVIEW`. Validation checks structure (length, sources cited, links allowlisted, figures worth flagging) and turns numeric claims into `validation.warnings`, but nothing establishes that a number is *true*. The human step is the control, so its UI has to show warnings prominently — and that panel has not been walked in a browser by an agent, which is why it is stated as a gap rather than a pass.

### RN-S31 — the runner got its own account, and the Hermes surface turned out not to be what this register assumed (2026-12-04)

Installing the runner was the first time the box's AI surface had to be *verified* rather than described, and the description was wrong. `scripts/content-runner/` was written against a loopback "Hermes API" at `127.0.0.1:57427/api/v1/chat/completions`. That endpoint does not exist:

- `GET http://127.0.0.1:57427/openapi.json` lists **358 paths**, and none of them accepts a prompt — the dashboard's webapp drives the agent over `/ws` (`grep` of the served bundles for `chat/completions` returns nothing, and `/api/auth/ws-ticket` exists precisely because the transport is a socket).
- Every path under `/api/` answers **401 before routing**, so a probe cannot distinguish a real route from an invented one: `/api/definitely-not-a-route`, `/api/v1/chat/completions`, `/api/v1/messages` and `/api/v1/responses` all return the same `{"detail":"Unauthorized"}`. This is the reason "the self test got a 401, so the API is there" would have been a false confirmation.
- Outside `/api/` the app is the SPA: `POST /v1/chat/completions` → 405, `GET /v1/models` → `index.html` titled "Hermes Agent - Dashboard".

The OpenAI-compatible surface is a different Hermes feature — `hermes proxy start`, which the CLI describes as *"a local HTTP server that forwards OpenAI-compatible requests to an OAuth-authenticated provider… External apps can point at the proxy with any bearer token; the proxy attaches your real credentials"*. Confirmed on the box by running it for 30 s against `127.0.0.1:8645` and then stopping it: `GET /v1/models` returned the upstream catalogue (`qwen/qwen4-35b-a3b`, `google/gemini-4-hydrogen`, `anthropic/claude-fable-5.2:batch`, …) and `hermes proxy status` reported `[nous] Nous Portal — ready`, `[xai] not logged in`. **No credential value was read, copied or recorded during that check**, and nothing was left listening (re-checked: no process on 8645).

What changed in code, and why each item is a security change rather than a preference:

- **Two units, two trust zones.** `restnest-content-runner.service` runs as a new dedicated `restnest-runner` system account (`useradd --system --no-create-home --shell /usr/sbin/nologin -U`) with `ProtectHome=true` and `InaccessiblePaths=/var/run/docker.sock`; `restnest-hermes-proxy.service` runs as `hermes` and is the only process that keeps that account's identity. The reason is §1's own logic applied at the host layer: the runner is the component that receives text from a queue and hands it to a model, and `hermes` is in `sudo` *and* `docker`, so running as it made a prompt-injection target into a root-equivalent process. `NoNewPrivileges=true` on the proxy unit stops that process using the group it is in to escalate.
- **The sandbox cannot be conditional on an operator's memory.** `install-runner.sh` defaults to the dedicated user + proxy mode, and when `hermes` + `cli` is chosen it *drops* `ProtectHome` and the socket rule and prints why (the CLI reads its config from that home; hiding it turns every run into a "model failure"). Half-applying the cage would have produced a unit that reads as hardened in review and cannot run.
- **The self test runs inside the cage.** It is a transient `systemd-run` unit carrying the same `ProtectHome`/`InaccessiblePaths`/`ProtectSystem`/`PrivateTmp` as the service, so an install cannot pass a test and then die on the first claim. It also has to be *startable* on a box that has been installed before: a transient unit keeps its fragment in `/run/systemd/system` while systemd holds it, so the original fixed name (`${UNIT}-selftest`) made every re-install fail with "was already loaded or has a fragment file" — and since a failed self test exits before `systemctl restart`, the unit ended up enabled and permanently unstarted. The name now carries the pid and epoch, fragments left by earlier runs are cleared (never one that `is-active` reports live), and an `EXIT` trap removes the current run's fragment if the test is interrupted.
- **Model resolution moved to the runner.** `resolveHermesModel()` makes `RUNNER_HERMES_MODEL` authoritative, because the Worker's `payload.model` is the constant `hermes-agent` (`buildGenerationPayload` default, no caller overrides it) — a persona label, not an upstream id. Sent as-is it would fail every job identically; the row then records the model the response names, so `content_articles.model` is what actually wrote the draft.
- **The installer is now testable without touching the host.** `scripts/content-runner/dry-run-installer.sh` drives the real script through both shapes with `useradd`/`chown`/`systemctl`/`systemd-run`/`curl` stubbed and `ENV_FILE`/`INSTALL_DIR`/`WORK_DIR`/`UNIT_FILE`/`PROXY_UNIT_FILE`/`RUN_SYSTEMD_DIR` redirected to a temp dir: **40 checks** — both templates render with no `@PLACEHOLDER@`, the EnvironmentFile is `0600` with exactly the intended keys, a re-run keeps the token and the bearer (rotating either on reinstall would break the Worker secret and the queue), cli mode records no proxy URL and wants no proxy unit, an invalid `RUNNER_MODE` exits non-zero having written nothing, and two consecutive installs get self-test units they can actually start. The `systemd-run` stub enforces the one-fragment-per-name rule and is seeded with both leak shapes (the legacy fixed name, a pid/epoch leftover), so the purge and the unique name are tested rather than asserted in prose. Cases take the service user as an argument and use a synthetic `dryrun-runner`, because `id` is deliberately not stubbed and the create-user question — which shifts every later answer by one — only exists on a host where the account is missing.

- **The catalogue the proxy serves is now read at install time, not discovered at generation time.** `inspectModelCatalogue()` turns the `/v1/models` response the self test already fetches into three facts: is the configured id offered, is it priced, and which ids cost nothing. Measured against the live proxy: the default that shipped in `ae13500` (`qwen/qwen4-35b-a3b`) answers `404 {"code":"insufficient_credits_for_paid",…}` on this account's balance, and of **416** catalogue entries exactly **two** carry zero-priced prompt and completion. So the default is now a free-path id, an unknown id **fails** the self test with the free ids named, and a priced id passes with a warning that it needs credits — a typo in `RUNNER_HERMES_MODEL` becomes an install-time sentence instead of three burned attempts and a `last_error` nobody can act on.
- **An answer with no text says which fix applies.** `describeEmptyResponse()` distinguishes the case measured on `stepfun/step-3.7-flash:free` — `finish_reason: "length"`, `content: null`, the entire budget spent in `reasoning_content` — from plain truncation and from a contract change, because the first two need a bigger `max_tokens` and the third needs code.

Verification: `node --test scripts/content-runner/runner-core.test.mjs` → **23/23** (6 new since the last entry: proxy defaults, model precedence, catalogue URL, free-path default, catalogue inspection, empty-answer diagnosis); `node --experimental-sqlite --test worker/scripts/*.test.mjs` → **88/88** unchanged; `bash -n` clean on both scripts; the dry-run suite green on the box.

**The model call itself is now measured, not assumed.** With `hermes proxy` running on `127.0.0.1:8645` for a few minutes and stopped afterwards, `scripts/content-runner/run-drafts.mjs --once` was run unchanged against a throwaway queue stand-in on loopback whose claim payload came from the real `buildGenerationPayload()`. It claimed the job, POSTed the brief, and posted back a draft that `parseDraft()` accepted and `validateDraft()` passed: **2322 characters, 295 words against a 300-word brief, `provider=hermes-api`, `token_usage=763`, `estimated_cost=0`**. The same run with a reasoning model at a 90-token budget produced the opposite outcome through the same code path — the job went back to the queue with the reasoning-budget sentence in `last_error` instead of a bare "no content". The self test's three catalogue cases (free / unknown / priced) were run against the live proxy and returned offer-and-free-path, failure-naming-two-free-ids, and offer-with-credit-warning respectively. **The install has been performed and the shape above is what runs.** `sudo bash scripts/content-runner/install-runner.sh --no-worker-secret` on the staging VPS created `restnest-runner`, kept the existing token, rewrote both units and `/usr/local/lib/restnest-content-runner`, and started `restnest-content-runner.service` only after the sandboxed self test reported `checks=4 failures=0` — `worker reachable` (401 `unauthenticated`, which only the Worker can say), `runner token accepted` (the impossible-job-id probe returned `job_not_found`, i.e. `requireContentRunner` let this token through), `work directory`, `hermes proxy reachable` (200, 416 models, the configured id on the free path). Both units are `active`; the runner journal shows `mode=http origin=https://staging.restnest.ca production=no poll_seconds=20 model=upstage/solar-mini-4-5:free` and has logged nothing but `runner_start` since, which is the expected silence for a poll loop against an empty queue. `scripts/deploy-worker.sh` re-ran at **26/26** with the runner probes now reading 401 `runner_unauthorized` where they had read 503.

**What the cage does not cover, and was found while installing:** `/var/lib/restnest-content-runner` had to be `chown`ed to the runner account by hand, because an earlier verification had run `--self-test` from a root shell and left `usage/` owned by root — the self test then failed on `EACCES … /usage/.write-probe`, which is the check working as intended (a runner that cannot write its usage directory must not be started). Re-running the installer converges the ownership (`install -d` + `chown` + `chmod 700`), so this is a hazard for anyone who probes the installed paths as root between installs, not a fault in the unit.

**~~Still not verified~~ — done 2026-12-04, and it is what closed the gap: a draft travelling through the *deployed* Worker's queue into D1 is described in the next item.** No credential value was read at any point in this work; the proxy accepts any bearer string, and the probes' were literal placeholders.

Residual, and deliberately not closed by this change: `hermes proxy` has no authentication of its own by design ("any bearer token"), so the boundary of `127.0.0.1:8645` is loopback plus whichever local accounts exist on a box that also runs the admin SPA's host processes. Any of them can spend the Hermes account's quota and append sessions to its history. Keeping `--host 127.0.0.1` (never the documented `0.0.0.0`) is what makes that local-only; closing it properly needs either a separate credential for content generation or a unix socket restricted to a group the runner joins. Related: this is a second reason RN-S30's shared bearer matters — the runner is now unprivileged, but its gateway is the Hermes account.

### RN-S30 — the deployed queue handed out its first real job, and what killed the draft was a newline (2026-12-04)

The gap above was not closed by a code change but by a run: `scripts/qa-first-draft.sh` drives one topic through the *deployed* staging Worker end to end, as a human editor would, and then removes itself. What it does, in order — preflight that the queue routes answer (a wrong bearer must still be 401, not 503), a disposable `super_admin` built with direct D1 writes, a session cookie minted through `/auth/login`, a settings snapshot, `approved_source_domains=["gov.bc.ca"]` + `generation_enabled=true`, a topic whose two research sources were `curl`-verified from the box before the row claims they are live, one `POST /admin/content/generate`, a poll until the systemd runner claims it, then the assertions and the teardown.

Design points that matter to this register:

- **No stored credential is read, anywhere.** `POST /admin/users` needs an admin session, and the point is not to borrow a real one, so the identity is three `INSERT OR REPLACE` rows (`users`, `user_credentials`, `admin_user_roles`) with a password hashed by the Worker's own `hashPassword()` and held only in shell memory — never printed, never written to a file. Teardown logs out, deletes the four identity tables, and restores the settings snapshot, on every exit path including `refuse` and `Ctrl-C`. Rehearsed four times against a throwaway copy of the local database (`TARGET=sim`), final run **27 checks, 0 failures**.
- **ADR-004 was asserted against storage, not argued.** The passing simulation reads `blog_posts row is a Draft`, `published_at is NULL`, `approved_by` empty, topic no further than `PLANNED`. The failed staging run left *nothing* to check: a draft the Worker cannot parse writes no `content_articles` row and no `blog_posts` row, which is the designed outcome of `article_written:false`.
- **`generation_enabled` stays off.** `POST /admin/content/generate` deliberately does not consult it (only `generate-weekly` does), so the driver can queue one job on a host whose schedule switch is off, and restores the off position afterwards. Staging's settings are back at `generation_enabled=false`, `approved_source_domains=[]`, `preferred_word_count=1200`, `weekly_target=5`.

The run then failed, and the failure is the useful part. Three attempts, `attempt=1/2/3` inside 22 seconds, each answered **422 `provider output was not valid JSON`** with `draft_chars` of 2441, 2455 and 2494 — the right size, wrong shape — and the job landed in `failed` with no article. Nothing in the queue or the journal could say *why*, because both store only the rejection string.

So `scripts/content-runner/probe-draft-format.mjs` (new) asks the same proxy the same question, replaying `buildGenerationPayload()` with the driver's own topic, sources and migration-default settings, and reports what `parseDraft()` actually saw instead of a verdict. `brief_chars=2438` matched the runner's logged `brief_chars=2438` exactly, which ruled out a staging-versus-simulation prompt difference, and the answer came back on the second call:

```
candidate 0: Bad control character in string literal in JSON at position 305 (line 1 column 306)
  around: ettle before you arrive.","body":"## Why the written agreement matters\n\nWhen you book…
```

The model writes Markdown bodies with **real newline bytes** where JSON requires the two-character `\n` escape. Every field is present, the object closes correctly, and `JSON.parse` stops at the first blank line. Same prompt, same model, same temperature: across the seven pre-fix samples — four in the simulation rehearsals, three here — two came back this way, and staging's three happened to all be in that shape. That is a provider contract problem, not a queue or authorisation problem — and because the re-queue budget is three, a model that keeps answering this way burns the job in half a minute.

- **The parser now repairs that one defect and nothing else.** `escapeControlCharsInStrings()` walks the text with a string scanner, escaping control characters *inside* quoted values and leaving structural whitespace alone; `parseDraft()` tries strict JSON first and reports `repaired: true` when the second pass is what worked. Trailing commas and single quotes still fail — accepting them would mean guessing at content. The real rejected artifact replays as **ACCEPTED, 329 words, newlines preserved**.
- **The prompt now says it.** `PROMPT_VERSION` moved to `2026-12-04.2` with an explicit "a Markdown line break inside a JSON string must be written as `\n` … never as a real newline", which is what took live acceptance to **5/5** (brief 2438 → 2536 characters). Versioning it is what re-keys `idempotency_key`, so a topic that failed on the old prompt gets a fresh job instead of returning the failed one.

Verification: `node --experimental-sqlite --test worker/scripts/*.test.mjs` → **91/91** (was 88/88; 3 new cases cover the unescaped-body recovery, the no-op-on-valid-JSON guarantee including `\"` and `\\`, and the two shapes that must stay invalid); `node --test scripts/content-runner/runner-core.test.mjs` → **23/23**; `npx tsc --noEmit -p tsconfig.json` clean — `content-automation.d.mts` declares the new export, and the boundary test that compares declarations with runtime keys is what forces that to stay true; `bash -n` clean on the driver.

**Still open in this item, and it needs the operator:** the fix is in the repo, not yet on `restnest-staging-api`, so the accepted draft so far exists only in the simulation. `scripts/qa-first-draft.sh` gained `DEPLOY=1`, which publishes through `scripts/deploy-worker.sh` — reusing the single token prompt — refuses to continue if that suite fails, and only then queues the topic, so a passing staging run cannot be a run against a stale bundle.

**Closed 2026-12-05.** The operator ran `DEPLOY=1 bash scripts/qa-first-draft.sh`, the deploy half passed 26/26, and the queue produced its first real draft on the deployed bundle: `status=success attempts=1`, `model=upstage/solar-mini-4-5:free`, `provider=hermes-api`, 979 tokens, cost 0, `article=4b92ba89-6408-4884-a499-b5e133e8ec27` at **READY_FOR_REVIEW** with 254 words against a 320-word brief, six validation checks true, no warnings, both sources carried, `blog_posts` left `Draft` with `publish_date` NULL and `approved_by` empty. The journal's `brief_chars=2536` is the corrected prompt, so the three-attempt newline death of 2026-12-04 does not reproduce. What the run also proved is that ADR-004 is doing its job rather than being asserted in prose: the engine can write, and cannot publish. Details in `CHANGELOG.md` 2026-12-05 and the RN-S32 entry above.

**Re-run 2026-12-06 against the RN-S2/RN-S3 bundle — RESULT PASS, 0 failures.** Same driver without `DEPLOY=1`, on Worker `fa84ff9a`: topic `134e23be-e59a-4fb2-ada9-299c4b591696`, job `558dac1c-e237-4949-b70f-03be00925e58`, article `8636ca1e-0335-4262-b374-0d1b4ddc775d`, `success` on attempt 1 in 27 s, 326 words against the driver's short brief, 1 692 tokens, cost 0. **All eight validation checks true — including `internal_links_known` and `external_links_approved`, which is the 2026-12-05 reading-experience batch (`PROMPT_VERSION 2026-12-05.1`) exercised against a live model call for the first time** — 0 warnings, one revision recorded, 2 sources carried, `blog_posts` again left `Draft` with `published_at` NULL and nothing approved, topic stopped at `PLANNED`. The run then cleaned after itself: settings restored to the snapshot, disposable QA admin deleted (0 rows), content rows kept for the review item. Unverified by it, as before: the draft's `cover_image_url` has not been inspected, and a real production-length article (1 200 words) has still not been drafted.

### RN-S32 — the queue's second failure was its own index, and a 500 body quotes the database (2026-12-05)

The operator's console showed `POST /admin/content/generate` → **500** on a topic that had already produced three rejected drafts. It was not the model, the runner or the auth boundary: two parts of the same feature disagreed about what "one job per topic" means.

- `migrations/0008_content_automation.sql:66-68` created `idx_content_jobs_idempotency` UNIQUE over **every** row with a non-null key, while `queueGenerationJob` (`worker/src/index.ts`) treats a row as pending only when `status IN ('queued','running')`. A finished job satisfies neither the reuse branch nor a free key, so the insert collided and the route returned 500. The security-relevant part is *what* it returned: `contentError()` (`worker/src/index.ts:1392`) builds `{ error: label, message: error.message }`, and D1's message names the table and column — `UNIQUE constraint failed: content_generation_jobs.idempotency_key`. That is the RN-S2 class of disclosure (raw D1 text in an HTTP body) reached through a different route. It is admin-gated here — `requireAdminUser` runs first, and the QA probe suite shows an anonymous caller gets 401 `unauthenticated` rather than any of this — so it is a defect in what a *privileged* reader is told, not a leak to an unprivileged one.
- **Fixed at the schema rather than by hiding the symptom.** `migrations/0009_content_job_requeue.sql` re-creates the index with `AND "status" IN ('queued','running')`, which is the invariant the queue actually needs — one *live* job per topic per prompt version — and leaves terminal rows as history so `attempt_count`/`last_error` survive for review. `queueGenerationJob` now catches the insert and re-reads, so a double click returns the job the other click queued instead of racing the index. `scripts/content-db-migrate.sh` asserts the predicate out of `sqlite_master` (a table count cannot prove an index change), and a unit test reads both the created index and the handler's reuse query so the two cannot drift apart silently.
- **Deliberately not changed in this commit:** `contentError`'s `message` passthrough. It is what made this bug findable in one request — the panel quoted the constraint and the cause was identifiable without database access — and removing it is an RN-S2 decision for every admin route, not a one-route exception. Recorded here so the trade-off is owned rather than accidental: **internals-readable-to-admins now, uniform error-surface later.**
- Two other console messages from the same visit were traced and closed as *not findings*: the `/auth/me` 401 is `workerMe()`'s designed "who is signed in" probe (`src/lib/restnest-admin.ts:82` returns `null` on 401), and the QA driver's teardown deletes only rows scoped to its own `user_id`, so it cannot log anyone else out; the `unload` permissions-policy violation has no source in `src/` or in the published bundle (`dist/index.html` carries no tag-manager script, and the only `addEventListener('unload')` is in the unrouted `src/legacy-app/`).
- The `TypeError: Cannot read properties of null (reading 'from')` beside them was a correctness gap with a security edge: `useDashboardStats`/`useInquiries` still read the Supabase client that `src/lib/supabase.ts:138` sets to `null` on a staging build, which is the RN-S25 "legacy call sites still compiled" backlog showing up as a crash. They use `/admin/rows/{inquiries,properties}` now — the same admin-gated surface every other admin card uses — with `if (!supabase)` ahead of the legacy branch, so an unconfigured build states that instead of throwing. `fetchAdminRowsAll()` pages rather than assuming the first 500 rows are the table.
- Verification: **93/93** worker tests, **163 checks / 0 failures** in `scripts/qa-content-check.sh` (11 new), `TARGET=sim` driver rehearsal **PASS (0 failures)**, `tsc --noEmit` on the Worker and `tsc -b` on the SPA clean, admin SPA published and re-read from `https://staging.restnest.ca` (bundle `index-Cl8F9sYI.js` contains the worker branch ahead of the Supabase path).
- **Closed on staging the same day, which is what the 500 needed.** `scripts/content-db-migrate.sh` applied 0009 to `restnest-staging` (2 queries, 557 rows read, 2 written — the two statements are the DROP and the partial re-create over existing rows, and the predicate came back from the remote `sqlite_master`), and the ADR-004 `UPDATE … approval_required = 0` refusal was re-tested against the live database rather than the migration text. `DEPLOY=1 bash scripts/qa-first-draft.sh` then published Worker `0b34712c-1d70-48db-bac1-5d7d9c16f015` with all 26 boundary probes green — 401 on every editorial route anonymous, 401 `runner_unauthorized` on both queue routes, 403 `csrf_blocked` on cross-origin writes, 403 `origin_missing` on a cookie write with no `Origin` — and took the first draft through the deployed queue (`success`, attempt 1, 979 tokens, cost 0, READY_FOR_REVIEW, `blog_posts` left `Draft` with `approved_by` empty). That last part is the RN-S30 item closing, not a new one.
- **RN-S28 measured against a database that finally has something to withhold.** Staging now holds a real `Draft` blog post, and the anonymous feed still returns 37 rows, all `Published`, `drafts_included:false`, with the new slug absent and `GET /api/blog-posts/<slug>` → 404. Every earlier pass of that assertion — in the local suite and in `deploy-worker.sh` — was running against a database with no drafts, which is the §13 critique of the vacuous probe in the 2026-12-04 entry, now closed with real rows present.
