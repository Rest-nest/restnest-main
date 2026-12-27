# Production source handover — response to the RestNestHQ request

**Prepared:** 2026-12-23 18:56 UTC
**For:** Waseem / RestNestHQ (`github.com/RestNestHQ/restnest`)
**Subject of the measurement:** `/root/restnest-prod` on host `vmi3794435` (`77.216.136.111`)
**Method:** read-only inspection over SSH. No production write, no deployment, no restart, no migration, no credential read, and no push, branch or pull request against `RestNestHQ/restnest`.

---

## 1. Your three requests, answered

| You asked for | Answer |
| --- | --- |
| The latest production source from `/root/restnest-prod`, including uncommitted changes | **Available, and it is not a clean checkout.** The tree sits on a detached HEAD from 2026-12-14 with **58 uncommitted paths**. Full inventory in §3 and Appendix A. |
| The required environment variables (`.env`) | **We cannot transmit these.** Standing policy in §4. Names, sizes, permissions and mtimes are listed so you know exactly what exists; the values have to move through a channel you and the owner control. |
| Any additional service configurations | **Available, and there is more than services.** §5 covers 7 systemd services, 1 timer, 5 nginx vhosts, 1 log-format include, 3 static docroots and 2 build outputs. |

---

## 2. Read this before rebuilding anything

Your merge **`4c0db83cc364e22259d5434cd9b196a1839858df`** (2026-12-23 09:27 +03:00, parents `22df1a2` — your previous tip, 2026-12-22 09:59 +03:00 — and `c12d928`, our `main`) does contain our entire lineage, and `c12d928` is a verified ancestor of it. You also pushed `import/restnest-main` at `c12d928` and `integration/restnest-main` at `4c0db83`; your `staging` branch is still at `c9286e6` (2026-12-02 14:57 +03:00).

So the worry behind your message — "production changes may not be in GitHub" — is now mostly resolved. **But it is not fully resolved, and the part that remains is not a missing feature. It is a missing *variant*.**

The admin SPA that production runs today is a third implementation that exists in **neither** repository. Four files carry the difference, and they are not stale copies of the same program — they route to different section ids and authenticate through different providers.

#### 2.1 `src/App.tsx` — box 7,169 B / 186 lines, your tip 9,967 B / 249 lines, 135 differing diff lines

| | Deployed on the box | Your merged tip |
| --- | --- | --- |
| Session | `supabase.auth.getSession()` + `supabase.auth.onAuthStateChange` | `getAdminUser()` / `onAdminAuthChange()` from `@/lib/admin-auth`, plus `restnestAdminEnabled()` |
| Role | direct read of `admin_user_roles`, commented *"No row (or table not migrated yet) means super admin"* | `getAdminRole(user)`, with `.catch(() => setRole('super_admin'))` |
| Role type | `AdminRole = 'super_admin' \| 'admin'`, used as the state type | `AdminSessionRole` for state; the two-tier `AdminRole` survives only as an export |
| Agent tier | **absent** | `AGENT_SECTIONS = ['today', 'clients']`, agents bounced to `today`, plus a deny screen |
| Password reset | **absent** | `ResetPasswordPage` on a `/reset-password` deep link |
| CRM routing | `case 'owner-crm'` → `<CrmAccessGate><CrmPanel /></CrmAccessGate>` | `case 'today' \| 'clients' \| 'overview' \| 'team'` → `<CrmPanel view={…} onViewChange={…} isAdmin={role === 'super_admin'} />` |
| Analytics section | `<AnalyticsManager />` **and** `<FirstPartyAnalyticsPanel />` | `<AnalyticsManager />` only — `FirstPartyAnalyticsPanel` has **zero occurrences** in the tip's `App.tsx` |

**The routing keys are disjoint.** The deployed file has no `today|clients|overview|team` case and the merged file has no `owner-crm` case. Put one against the other and every CRM navigation falls through to `default: <Dashboard />`. The box is also the only place that mounts the first-party analytics panel.

#### 2.2 `src/lib/restnest-admin.ts` — box 5,780 B / 150 lines, your tip 14,773 B / 424 lines, 426 differing diff lines

The deployed file's own header states it is *"deliberately smaller than the staging port of this file: no `/admin/rows` CRUD, no `parseJsonArray`, no admin-user management"*, and that the base is *"pinned to `https://content.restnest.ca` … rather than `window.location.origin`, because `admin.restnest.ca` serves only the static SPA and proxies no Worker routes."*

```ts
const API_ORIGIN = (import.meta.env.VITE_RESTNEST_API_ORIGIN || 'https://content.restnest.ca').replace(/\/+$/, '');
```

Your merge makes the variable opt-in instead, and it has **three** distinct outcomes (`4c0db83:src/lib/restnest-admin.ts:7-13`, `:38-39`):

| `VITE_RESTNEST_API_ORIGIN` | `API_ORIGIN` | Behaviour |
| --- | --- | --- |
| unset | `''` | `restnestAdminEnabled()` returns **false** and `restnestFetch` throws `RestNest API origin is not configured` **before any request** — the Worker path is disabled and the panel stays on Supabase |
| the literal `/` | `window.location.origin` | same-origin |
| any other value | that value | points there |

So the hazard is not the unset case, it is the `/` case: **a production build with `VITE_RESTNEST_API_ORIGIN=/` sends every `/auth/*` and `/crm/*` call to `admin.restnest.ca` itself, where nginx proxies none of those locations** (§5.2, `restnest-prod-admin`), and each one 404s. Set it to `https://content.restnest.ca`, or add the proxy locations, and the merged tree's file works as is.

*Correction, 2026-12-27:* an earlier draft of this paragraph said unset meant same-origin and that a build from the merged tree would therefore 404. Re-reading the merged file shows unset **disables** the Worker path rather than misrouting it; the 404 needs an explicit `/`.

#### 2.3 `src/components/admin/Sidebar.tsx` — box 10,802 B / 253 lines, your tip 16,376 B / 375 lines, 238 differing diff lines

The deployed sidebar has three separate structures:

- `navigation` — 11 items: Dashboard, Analytics, Properties, Amenities, Blog, Content Automation (`adminOnly`), Experiences, Inquiries, SEO Manager, Accounting (`adminOnly`), Users & Permissions (`adminOnly`).
- `crmItems` — **Owners, Guests, Bookings, Re-Engagement**, i.e. the pre-existing Supabase-backed managers, rendered inside a collapsible gold `CRM` group with `crmExpanded = useState(false)`.
- An **emerald `Owner CRM` button at the top of the sidebar**, outside both groups, with the section id kept as `owner-crm`. Its comment reads: *"owner request 2026-12-20: its own section, outside the CRM group, at the top of the sidebar, in its own colour. The CRM group below stays gold; this one is emerald so the owner-facing pipeline is never mistaken for it."*

Your tip's CRM group is the pipeline instead, and `Sales overview` carries `adminOnly`. There is no `owner-crm` section id in it.

#### 2.4 `tailwind.config.js` — one line, and it is the only pure box edit

Base and tip agree; the box differs by a single added colour key:

```diff
         'gold': '#ac9576',
+        'restnest-gold': '#ac9576',
```

The deployed `Sidebar.tsx` uses `text-restnest-gold` and `bg-restnest-gold/10`. **That key does not exist in your tip**, so without this line those classes emit zero rules and the CRM group renders unstyled. It is the smallest possible production-only change and the easiest one to lose in a merge.

These are not four unrelated edits. **"Ensure everything works exactly as previously deployed" and "build from GitHub" are currently mutually exclusive**, and that is the decision that has to be made before any redeploy (§6, item 1).

---

## 3. What is uncommitted in `/root/restnest-prod`

Measured 2026-12-23 18:45 UTC (`prod-dirty-20261223T184513Z.log`, SSH rc 0).

```
HEAD      1f09ce78149d4df2c9137134c1142bd48ca55978   (detached)
subject   feat: extend guest invitations to confirmed stays
date      2026-12-14T10:59:12+03:00
status    58 paths — 21 deleted, 14 modified, 23 untracked
```

`1f09ce7` is an ancestor of your `4c0db83`, so the box's base commit is inside your history.

### 3.1 The 48 overlay paths, compared against your merged tip

Untracked *directories* were expanded to individual files, giving 48 paths (14 modified + 34 untracked files). Each was compared by blob hash against `4c0db83`:

| Result | Count | Meaning |
| --- | --- | --- |
| **Identical** | 16 | Already in GitHub through your merge. Nothing to hand over. |
| **Differs** | 25 | Needs a per-file decision. Broken down below. |
| **Not in GitHub** | 7 | Exist in no repository. §3.2. |

The 25 differences, by direction:

| Direction | Count | Paths |
| --- | --- | --- |
| Box edit only (base and tip agree, box differs) | 1 | `tailwind.config.js` — one added colour key, §2.4 |
| Both sides moved (3-way merge needed) | 9 | `restnest-nextjs/next.config.js`, `src/app/layout.tsx`, `src/app/management/page.tsx`, `src/app/sitemap.ts`, `src/components/Footer.tsx`, `src/App.tsx`, `src/components/admin/BlogManager.tsx`, `src/components/admin/Sidebar.tsx`, `tsconfig.app.json` |
| Box addition whose content differs from the merged version | 15 | `.env.production`, `src/app/api/owner-enquiries/route.ts`, `ContentAutomationManager.tsx`, `FirstPartyAnalyticsPanel.tsx`, `CrmClients.tsx`, `CrmPanel.tsx`, `CrmToday.tsx`, `crm-shared.tsx`, `useContentAutomation.ts`, `useFirstPartyAnalytics.ts`, `src/lib/crm/{api.ts,pipeline.json,steps.ts,types.ts}`, `src/lib/restnest-admin.ts` |

The last group is the one to look at hardest: the CRM and content-automation files that arrived in your merge are **not byte-identical** to the ones production is running.

### 3.2 The 7 paths that exist in no repository

Verified absent from `c12d928` (our `main`), `4c0db83` (your tip) and `1f09ce7` (your base). Measured 2026-12-23 18:47 UTC (`boxonly-stat-20261223T184749Z.log`).

| Path | Bytes | Mode | mtime (+01:00) | Blob (12) |
| --- | --- | --- | --- | --- |
| `src/components/crm/CrmAccessGate.tsx` | 2,565 | 644 | 2026-12-19 18:31:40 | `e919d8502c9c` |
| `restnest-nextjs/src/lib/restnest-crm-api.ts` | 1,631 | 644 | 2026-12-19 18:31:40 | `f03c3fcd74d3` |
| `restnest-nextjs/src/lib/analytics-track.ts` | 3,999 | 644 | 2026-12-16 04:50:09 | `2b67a7d5ac3d` |
| `restnest-nextjs/src/lib/analytics-track.test.mjs` | 3,290 | 644 | 2026-12-16 04:50:09 | `6c185be7495b` |
| `restnest-nextjs/src/components/AnalyticsBeacon.tsx` | 2,537 | 644 | 2026-12-16 04:50:09 | `fc65696a2acb` |
| `restnest-nextjs/src/app/api/analytics/pageview/route.ts` | 1,902 | 644 | 2026-12-16 04:50:09 | `754d3cc8fc05` |
| `restnest-nextjs/.env.production` | 2,859 | **600** | 2026-12-19 18:37:17 | `49768dc7297e` — **not transmitted, §4** |

Two of these carry real architectural weight:

- **`CrmAccessGate.tsx`** resolves the panel role by asking the Worker instead of reading Supabase `admin_user_roles`. Its header explains why: the Supabase read *fail-opens to `super_admin` when no row exists*, which would show the CRM to every login, and Owner CRM agents have no Supabase row by design because their identity arrives as the `crm` payload from `/auth/me`. It is presentation-only — the Worker still 403s `/crm/*` — and fails closed to a notice when the Worker is unreachable. It deliberately does not touch `workerMe()`, because `ContentAutomationManager` consumes that. Your merged tree has no equivalent; it gates the CRM through section lists instead.
- **`restnest-crm-api.ts`** is the Next.js side of the same bridge.

The four analytics files are a self-contained first-party measurement path: a tracking lib, its test, a beacon component and a `pageview` route handler. None of it is reachable from any route in the merged `App.tsx`.

### 3.3 The 21 deletions — files GitHub has that the box does not

All 21 exist in both `1f09ce7` and `4c0db83`, so **a rebuild from GitHub restores them**:

- 12 × `restnest-nextjs/public/assets/journey/JO_logo-RGB*` PNGs (TERN ICON / HORIZONTAL / PRIMARY × baguette beige / passport blue / slate black / white)
- 5 × `restnest-nextjs/public/assets/journey/journey-{logo-beige,logo-navy,logo-stacked,icon-black,icon-navy}.jpg`
- `restnest-nextjs/src/app/journey/JourneyPageClient.tsx` and `journey/page.tsx`
- `restnest-nextjs/src/app/collective-rentals/CollectiveRentalsPageClient.tsx` and `page.tsx`

Whether the `/journey` and `/collective-rentals` routes and the Journey logo set were deliberately retired or lost is an owner decision, not a code question (§6, item 5).

---

## 4. Environment variables — what we can send and what we cannot

Measured 2026-12-23 18:45 UTC (`prod-services-20261223T184546Z.log`). **Names, sizes, permissions and mtimes only. No contents were read, and no contents will be transmitted.**

| File | Bytes | Mode | mtime | Transmittable |
| --- | --- | --- | --- | --- |
| `/root/restnest-prod/.env.example` | 1,747 | 644 | 2026-12-15 | Yes — example file, no live values by convention |
| `/root/restnest-prod/.env.production` | 982 | **600** | 2026-12-15 | **No** |
| `/root/restnest-prod/restnest-nextjs/.env.example` | 2,231 | 644 | 2026-12-15 | Yes |
| `/root/restnest-prod/restnest-nextjs/.env.production` | 2,859 | **600** | 2026-12-19 | **No** — and not in any repository |
| `/root/restnest-prod/restnest-react/.env.example` | 581 | 644 | 2026-12-15 | Yes |

The two `.env.production` files hold live Supabase and Worker credentials. Our standing rule, which we will not waive for a rebuild:

1. Secrets are never committed to any repository, never sent through chat, email, issue trackers or pull requests, and never read by an automation agent.
2. The values must be transferred by the owner through a channel both sides control — a password-manager share, or the provider's own dashboard.
3. The receiving side must not commit them, and must not echo them into build logs.
4. If a value has been shared anywhere it should be **rotated**, not forwarded.

One content note that is not a secret and is worth acting on: your `.env.example` line 51 reads

```
# Optional Worker API origin. Leave unset for the existing Supabase deployment.
VITE_RESTNEST_API_ORIGIN=
```

That guidance is correct for a Supabase-only deployment and **wrong for this one**, because production's `src/lib/restnest-admin.ts` does not leave it unset — it falls back to a hardcoded `https://content.restnest.ca` (§2). Whoever writes the production `.env.production` needs to know that "leave unset" does not mean "same origin" here. Our own `.env.example` does not mention the variable at all.

---

## 5. Service and serving configuration

All measured 2026-12-23 18:45–18:52 UTC. **On this box**, nginx 1.24.0 (Ubuntu) binds `0.0.0.0:80` and `0.0.0.0:443` and serves all five vhosts below; `apache2` is `inactive` and `/var/www/vhosts` does not exist, so there is no Plesk vhost tree here. If a second host also terminates these names, its configuration is not visible from here and is outside the scope of this handover — say so and we will measure it.

### 5.1 systemd

| Unit | State | Active | MainPID | ExecStart | WorkingDirectory |
| --- | --- | --- | --- | --- | --- |
| `restnest-prod.service` | enabled | active | 2808574 | `/usr/bin/node server.js` | `/root/restnest-prod/restnest-nextjs/.next/standalone` |
| `restnest-preview.service` | enabled | active | 2707808 | `/usr/bin/node server.js` | `/root/restnest-main/restnest-nextjs/.next/standalone` |
| `restnest-image-api.service` | enabled | active | 2686342 | `…/venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 7860 --timeout-keep-alive 30` | `/opt/restnest-image-api` |
| `restnest-hermes-proxy.service` | enabled | active | 2138223 | `/home/hermes/.local/bin/hermes proxy start --provider nous --host 127.0.0.1 --port 8645` | — |
| `restnest-content-runner.service` | enabled | active | 2437259 | `/usr/bin/node /usr/local/lib/restnest-content-runner/run-drafts.mjs` | `/var/lib/restnest-content-runner` |
| `restnest-content-runner-prod.service` | enabled | active | 2802038 | `/usr/bin/node /usr/local/lib/restnest-content-runner-prod/run-drafts.mjs` | `/var/lib/restnest-content-runner-prod` |
| `restnest-properties-sync.service` | static | inactive | — | timer-driven | — |
| `restnest-properties-sync.timer` | enabled | enabled | — | next 2026-12-27 20:06 CET, last 2026-12-20 20:09 CET (passed) | — |

Three things to carry across:

- **`restnest-preview.service` runs from `/root/restnest-main`, not from the production tree.** That is our staging lineage. Stopping or restarting "the RestNest services" as a group takes staging down with it.
- The unit files carry `Environment=` values. The table above deliberately excludes them, and the same §4 policy applies to the unit files themselves.
- A transient unit `restnest-content-runner-prod-selftest-2602349-1797438633.service` is loaded from a self-test run. It is not enabled and can be ignored, but it is there.

Port mapping, confirmed by PID rather than assumed (`box-ports-20261223T185201Z.log`): `restnest-prod` → `127.0.0.1:3002`, `restnest-preview` → `127.0.0.1:3001`, `restnest-image-api` → `127.0.0.1:7860`, `restnest-hermes-proxy` → `127.0.0.1:8645`. All four are loopback-only.

### 5.2 nginx

`/etc/nginx/sites-enabled/` holds five symlinks into `sites-available/`, plus `/etc/nginx/conf.d/restnest-transport-log.conf` which defines `log_format rn_transport`.

| Vhost | Listen | `server_name` | Behaviour |
| --- | --- | --- | --- |
| `restnest` | 80, `default_server` | `staging.restnest.ca 77.216.136.111 _` | `root /var/www/restnest-admin`; proxies `/auth/`, `/admin/`, `/api/`, `/health`, `/media/`, **`/crm/`** to `$rn_upstream`; SPA fallback for `/`; ACME challenge location |
| `restnest-tls` | 443 ssl http2 | `staging.restnest.ca` | Same root and the same six proxy locations as above |
| `restnest-preview` | 8443 ssl http2 | `staging.restnest.ca 77.216.136.111` | `proxy_pass http://127.0.0.1:3001` |
| `restnest-prod` | 80 → 301 https; 443 ssl http2 | `restnest.ca www.restnest.ca 77.216.136.111` | `proxy_pass http://127.0.0.1:3002`. **No `/crm/`, `/auth/` or `/admin/` proxy locations.** |
| `restnest-prod-admin` | 443 ssl http2 | `admin.restnest.ca` | `root /var/www/restnest-prod-admin`; `/assets/` and SPA fallback. **No Worker proxy at all.** |

The last row is the reason §2 matters. `admin.restnest.ca` serves static files only, so a production bundle that resolves its API origin to same-origin has nowhere to send `/auth/me` or `/crm/*`. The staging vhosts do proxy those paths; the production vhosts do not.

Certificates live at `/etc/ssl/prod/origin.crt` and `/etc/ssl/staging/origin.crt`.

### 5.3 Docroots and build outputs

| Path | mtime (+01:00) | Notes |
| --- | --- | --- |
| `/var/www/html` | 2026-12-03 16:51 | Debian default page only |
| `/var/www/restnest-admin` | 2026-12-22 15:52 | Staging admin SPA |
| `/var/www/restnest-prod-admin` | 2026-12-21 17:10 | Production admin SPA; `index.html` 526 B |
| `/root/restnest-prod/dist` | 2026-12-21 18:18 | Vite build output in the production tree |
| `/root/restnest-prod/restnest-nextjs/.next` and `.next/standalone` | 2026-12-19 18:37 | What `restnest-prod.service` runs |

There is **no `wrangler*.toml` anywhere in `/root/restnest-prod`** (searched to depth 3, excluding `node_modules`). The Cloudflare Worker is not deployed from this tree, so nothing in the production source describes the Worker side of the CRM.

---

## 6. Open items that need an owner decision before anything is rebuilt

1. **Which admin SPA is authoritative for production** — the deployed variant on the box, or the merged variant in your tree? They are different programs: different session providers, different role tiers, disjoint CRM routing keys, and a different API-origin default (§2.1–2.2). This is the blocking question, and it decides items 2 and 3.
2. **`CrmAccessGate.tsx` and `restnest-crm-api.ts`** — commit them into the repository, or replace them with the section gating the merged tree uses? The gate exists because the Supabase role read fail-opens to `super_admin`.
3. **The first-party analytics quartet** (`analytics-track.ts`, its test, `AnalyticsBeacon.tsx`, `api/analytics/pageview/route.ts`) and `restnest-nextjs/.env.production` — in no repository. The deployed `App.tsx` is the only caller of `FirstPartyAnalyticsPanel`. Commit the four source files (never the env file), or drop the feature?
4. **`tailwind.config.js`'s `restnest-gold` key** (§2.4) — one line, no repository has it, and its absence silently unstyles the CRM group. It should go into whichever tree becomes authoritative.
5. **The 21 deleted Journey / Collective-rentals paths** — restore from GitHub, or keep them removed?
6. **`VITE_RESTNEST_API_ORIGIN`** — reconcile the `.env.example` guidance with the pinned production default (§4).
7. **The two `.env.production` files** — owner-led transfer, and rotation if they have been shared anywhere.

We are happy to produce a patch series or an archive for items 2, 3 and 4 on request. We will not push to `RestNestHQ/restnest` ourselves; that has been a standing constraint on our side throughout.

---

## Appendix A — all 48 uncommitted overlay paths

Blob hashes are the first 12 hex characters of `git hash-object` on the box, compared against `4c0db83`. `modified` means the path is tracked and differs from `1f09ce7`; `untracked` means git reported it as new (directories expanded to files).

| Path | Status | Blob | vs `4c0db83` |
| --- | --- | --- | --- |
| `.env.production` | untracked | `6006f296db0f` | differs (new file here) |
| `restnest-nextjs/.env.production` | untracked | `49768dc7297e` | **not in GitHub** |
| `restnest-nextjs/next.config.js` | modified | `24f59b84115e` | differs (both sides moved) |
| `restnest-nextjs/public/restnest-lake-view-interior.webp` | untracked | `09289072c934` | identical |
| `restnest-nextjs/public/restnest-pool-twilight.webp` | untracked | `062f0107996a` | identical |
| `restnest-nextjs/src/app/api/analytics/pageview/route.ts` | untracked | `754d3cc8fc05` | **not in GitHub** |
| `restnest-nextjs/src/app/api/owner-enquiries/route.ts` | untracked | `0b766d49a088` | differs (new file here) |
| `restnest-nextjs/src/app/contact/contact-form.tsx` | modified | `569a655fcb3c` | identical |
| `restnest-nextjs/src/app/globals.css` | modified | `9f3b6dd7e174` | identical |
| `restnest-nextjs/src/app/layout.tsx` | modified | `6a7f6497edd3` | differs (both sides moved) |
| `restnest-nextjs/src/app/management/ManagementPageClient.tsx` | modified | `8918aba6a83e` | identical |
| `restnest-nextjs/src/app/management/page.tsx` | modified | `b83dc948a48c` | differs (both sides moved) |
| `restnest-nextjs/src/app/owners/owners-form.tsx` | untracked | `5f5d39ea1a9b` | identical |
| `restnest-nextjs/src/app/owners/page.tsx` | untracked | `24c525b8ec59` | identical |
| `restnest-nextjs/src/app/sitemap.ts` | modified | `81bd7d20303e` | differs (both sides moved) |
| `restnest-nextjs/src/components/AnalyticsBeacon.tsx` | untracked | `fc65696a2acb` | **not in GitHub** |
| `restnest-nextjs/src/components/Footer.tsx` | modified | `7acf89601f75` | differs (both sides moved) |
| `restnest-nextjs/src/lib/analytics-track.test.mjs` | untracked | `6c185be7495b` | **not in GitHub** |
| `restnest-nextjs/src/lib/analytics-track.ts` | untracked | `2b67a7d5ac3d` | **not in GitHub** |
| `restnest-nextjs/src/lib/owner-enquiry-options.ts` | untracked | `bd364c8ed587` | identical |
| `restnest-nextjs/src/lib/restnest-crm-api.ts` | untracked | `f03c3fcd74d3` | **not in GitHub** |
| `src/App.tsx` | modified | `49d3a9c14ea6` | differs (both sides moved) |
| `src/components/admin/BlogManager.tsx` | modified | `3f4d9bb2634a` | differs (both sides moved) |
| `src/components/admin/ContentAutomationManager.tsx` | untracked | `579c601f554f` | differs (new file here) |
| `src/components/admin/FirstPartyAnalyticsPanel.tsx` | untracked | `1bd56fa136ab` | differs (new file here) |
| `src/components/admin/SEOManager.tsx` | modified | `18da897b4393` | identical |
| `src/components/admin/Sidebar.tsx` | modified | `6e839c25374f` | differs (both sides moved) |
| `src/components/crm/CrmAccessGate.tsx` | untracked | `e919d8502c9c` | **not in GitHub** |
| `src/components/crm/CrmAddClientDialog.tsx` | untracked | `590c37ba8049` | identical |
| `src/components/crm/CrmChecklist.tsx` | untracked | `433b35fdc4f1` | identical |
| `src/components/crm/CrmClientDetail.tsx` | untracked | `193c2070900a` | identical |
| `src/components/crm/CrmClients.tsx` | untracked | `adf0a5ab7fd4` | differs (new file here) |
| `src/components/crm/CrmPanel.tsx` | untracked | `643eccb9d74f` | differs (new file here) |
| `src/components/crm/CrmScriptPanel.tsx` | untracked | `b40ade729a8b` | identical |
| `src/components/crm/CrmToday.tsx` | untracked | `39dec785017d` | differs (new file here) |
| `src/components/crm/crm-shared.tsx` | untracked | `be0f7566eac8` | differs (new file here) |
| `src/hooks/useContentAutomation.ts` | untracked | `ecc5539556c5` | differs (new file here) |
| `src/hooks/useCrmAgents.ts` | untracked | `00c5fd8c002b` | identical |
| `src/hooks/useCrmClient.ts` | untracked | `e5edf2d01cf8` | identical |
| `src/hooks/useCrmClients.ts` | untracked | `9f16781de83e` | identical |
| `src/hooks/useFirstPartyAnalytics.ts` | untracked | `268b626f369e` | differs (new file here) |
| `src/lib/crm/api.ts` | untracked | `0b477a77208e` | differs (new file here) |
| `src/lib/crm/pipeline.json` | untracked | `a423eb20c49e` | differs (new file here) |
| `src/lib/crm/steps.ts` | untracked | `0fc51182147a` | differs (new file here) |
| `src/lib/crm/types.ts` | untracked | `bde9744b0d8a` | differs (new file here) |
| `src/lib/restnest-admin.ts` | untracked | `ff211801f805` | differs (new file here) |
| `tailwind.config.js` | modified | `6d96a7b5cb67` | differs (box edit only) |
| `tsconfig.app.json` | modified | `0a5960a83f59` | differs (both sides moved) |

The 21 deletions are listed in §3.3 and are not part of this table, because they are absent from the worktree and have no blob hash to compare.

---

## Appendix B — evidence

Every figure above comes from a log written during this measurement. Filenames carry true UTC (stamped on the reporting machine, not the box). SHA-256 prefixes are the first 16 hex characters.

**Where the evidence lives in this repository:** every file named in the tables below sits in [`docs/operations/handover-evidence-2026-12-23/`](handover-evidence-2026-12-23/), and the four source copies are under `handover-evidence-2026-12-23/boxsrc/`. The bare filenames below are relative to that directory. Note that `.gitignore` line 3 ignores `*.log`, so the nine measurement logs were force-added with `git add -f` — they will not be picked up by a plain `git add`.

| File | Bytes | SHA-256 (16) | Measures |
| --- | --- | --- | --- |
| `prod-dirty-20261223T184513Z.log` | 1,765 | `bd5901230727e737` | HEAD, branch, porcelain counts, the 21 deleted paths, commit date |
| `prod-services-20261223T184546Z.log` | 1,719 | `98ea61754f7d7287` | unit states, env-file inventory, nginx grep, wrangler search |
| `prod-units-20261223T184606Z.log` | 2,493 | `e48aa1b295389cdb` | unit descriptions, WorkingDirectory, ExecStart, timer schedule |
| `boxonly-stat-20261223T184749Z.log` | 767 | `99a5cd7a09dc54f8` | size, mode and mtime of the 7 box-only paths |
| `box-serving-20261223T184936Z.log` | 1,806 | `9d337a20b9ef786b` | `/var/www` contents, build outputs, listening sockets, nginx/apache presence |
| `box-nginx-20261223T184958Z.log` | 1,858 | `eba1868f40133860` | sites-enabled and conf.d listings, server_name sweep, Plesk absence |
| `box-nginx-directives-20261223T185017Z.log` | 2,862 | `09957ce0678e2923` | per-vhost listen, server_name, root, proxy_pass, location |
| `box-docroots-20261223T185115Z.log` | 600 | `b89dc533ea3e02a9` | docroot mtimes and listings, apache state, nginx version |
| `box-ports-20261223T185201Z.log` | 1,512 | `d0d348ae7f2b944a` | loopback ports mapped to service MainPIDs |
| `box-paths.tsv` | 4,059 | `c12ba57a07c1975d` | the raw 48-row inventory: status, blob sha, path |
| `appendix-table.md` | 4,435 | `c4b5f5eecbc23666` | the generated Appendix A table |
| `classify-run-20261223T184436Z.log` | 2,952 | `40752866f097308d` | the 16 / 25 / 7 split against `4c0db83` |
| `direction-run-20261223T184711Z.log` | 2,968 | `49aa9cf88d40c3dd` | the base-vs-tip direction classification |

Four production files were copied out for the §2 comparison. They are read-only copies of the deployed tree, held in `boxsrc/`:

| File | Bytes | SHA-256 (16) |
| --- | --- | --- |
| `boxsrc/src_App.tsx` | 7,169 | `d0f32254548de31b` |
| `boxsrc/src_components_admin_Sidebar.tsx` | 10,802 | `692a6f47c91d6467` |
| `boxsrc/src_lib_restnest-admin.ts` | 5,780 | `98b087c2072fe3d7` |
| `boxsrc/tailwind.config.js` | 2,583 | `09eec72bd2d82ed9` |

Repository references were read with `git ls-remote` against `github.com/RestNestHQ/restnest` (read-only) and resolved locally against `c12d928`, `4c0db83` and `1f09ce7`.

One correction worth recording: an earlier pass reported "no nginx vhost mentions restnest on this box". That was wrong — `grep -r` does not follow the symlinks in `sites-enabled`, so it scanned nothing. The corrected measurement is `box-nginx-20261223T184958Z.log` and `box-nginx-directives-20261223T185017Z.log`, and §5.2 reflects it.

A second correction, made 2026-12-27 against `4c0db83:src/lib/restnest-admin.ts:7-13`: §2.2 originally stated that an unset `VITE_RESTNEST_API_ORIGIN` means same-origin in the merged tree, so a build from it would send every `/auth/*` and `/crm/*` call to `admin.restnest.ca` and 404. It does not. Unset leaves `API_ORIGIN=''`, which makes `restnestAdminEnabled()` false and `restnestFetch` throw before any request; same-origin resolution requires the literal `/`. The §2.2 table above is the corrected statement.