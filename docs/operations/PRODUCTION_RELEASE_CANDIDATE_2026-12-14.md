# Production release candidate — /management rebuild + first-party analytics panel

**Prepared:** 2026-12-14 16:30 CET, on the staging VPS (`restnest`, box clock Europe/Berlin)
**Status:** CANDIDATE — not applied, not pushed, not deployed anywhere. Production was not written to.
**Approval needed before any of section D or E runs:** production deploy (AGENTS.md §3/§4, ADR-005) and one production `seo_settings` row write.

---

## A. Lineage (measured, not assumed)

Production is **not** built from `Rest-nest/restnest-main`. It runs from the private source repo
`RestNestHQ/restnest`, branch `main`:

| fact | value | how it was measured |
|---|---|---|
| their `main` tip | `1f09ce7` 2026-12-14 10:59 +0300 "feat: extend guest invitations to confirmed stays" | `git log -1 origin/main` after `git clone` |
| their `staging` tip | `c9286e6` 2026-12-02 14:57 +0300 | `git ls-remote --heads` |
| common ancestor with our `main` | `ff83ddb` 2026-12-02 17:09 +0300 "feat: manage live e-transfer requests from the dashboard" | `git merge-base origin/main ours/main` |
| their commits since the ancestor | 10 | `git rev-list --count ff83ddb..origin/main` |
| our commits since the ancestor | 219 | `git rev-list --count ff83ddb..ours/main` |
| their tree contains `worker/` | **no** | `ls worker/src` → No such file or directory |
| their `restnest-nextjs/src/lib/` | has `seo.ts`, `analytics.ts`; **no** `site-url.js`, `media-hosts.js`, `restnest-api.ts` | `ls` + `grep` |
| admin SPA has `src/lib/restnest-admin.ts`, `automation-api.ts` | **absent** (both are Worker-era) | presence check, both ABSENT |
| their Next app exposes any analytics API route | **no** — 42 routes listed, 0 matching `analytics` | `find restnest-nextjs/src/app/api -name route.ts \| wc -l` → 42, `grep -c analytics` → 0 |
| overlap between their 10 commits and this patch | **zero** | `git diff --name-only ff83ddb..origin/main \| grep -E "src/App.tsx\|management\|FirstPartyAnalytics\|useFirstPartyAnalytics\|public/restnest-(pool\|lake)"` → no output |

Consequence: shipping these two features to production means porting them onto the **Supabase**
lineage, which is what this candidate does. The 219 D1/Worker commits are not part of it and are
not required by it.

### Live production state, read at 2026-12-14 15:54–16:18 CET

| what | observed |
|---|---|
| `https://restnest.ca/` headers | `server: cloudflare`, `x-powered-by: Next.js, Phusion Passenger(R) 6.2.0`, `x-powered-by: PleskLin` → production is a Next app on a Plesk box, not this VPS |
| `https://restnest.ca/management` | 200, 97,561 B, `<title>Luxury Property Management BC \| RestNest Rentals</title>`, headings "Luxury Rental Management in BC" → the **old** page (698-line client, theirs, vs 1,329-line client, ours) |
| `https://restnest.ca/faq` | `canonical` and `og:url` both `https://restnest.ca/faq` → production head is correct and unchanged |
| `https://restnest.ca/robots.txt` | ends `Sitemap: https://restnest.ca/sitemap.xml` → unchanged |
| production public pages | `gtag` 4 hits, `G-` 2, `googletagmanager` 1, `fbevents` 1, `api/analytics` **0** → GA4 + Meta are present, first-party ingestion is **not called** |
| `https://admin.restnest.ca/` | Vite SPA shell, `assets/index-DQyh8aYd.js` (759,430 B), `supabase` 64 occurrences, `analytics/overview` 0, `page_views` 0 in the main chunk |
| `assets/AnalyticsManager-DgsprIrf.js` (464,545 B, lazy chunk) | `page_views` **2**, `daily_page_stats` 0, `analytics_events` 0, `analytics_daily_aggregates` 0, `rpc` 0 → production's Analytics screen reads Supabase `page_views` and nothing else |
| staging `/management` | 200, 100,284 B, headings "Vacation rental management, handled locally." → the rebuilt page exists only on staging |

### Which machine is production (measured 16:44–16:46 CET)

The apex is Cloudflare-proxied (`restnest.ca` → `104.21.66.193`, `172.67.163.233`), so it hides its
origin. The grey-clouded subdomains in the same zone do not:

| check | result |
|---|---|
| `dig +short A` for `admin`, `mail`, `webmail`.restnest.ca | all three → **`157.180.15.83`** — the Plesk box (`docs/security/MEDIA_COOKIELESS_ORIGIN_PLAN.md` §"the rest of the zone" already records these as "the Plesk box", unproxied) |
| `curl -D- https://admin.restnest.ca/` | **200**, `server: nginx`, `x-powered-by: PleskLin`, `last-modified: Mon, 14 Dec 2026 07:49:02 GMT` |
| my two ssh aliases | `restnest` → `77.216.136.111` (this VPS), `vps` → `62.171.137.90` (`vmi3098793`, no Plesk: `ls /var/www/vhosts` empty, `command -v plesk` → no). **Neither is `157.180.15.83`.** |

Two things follow. The production admin SPA was **rebuilt at 07:49:02 GMT today**, ten minutes before
their `1f09ce7` commit — that lineage is not a frozen snapshot, it is shipping. And I have **no route
to the production box**, which is why C1 is written for you to run and paste back rather than being
answered from here.

---

## B. What the patch contains

File: `/root/scratch/rn-prod-port-20261214T1630.patch` (1,344,669 B, 7 files, generated with
`git diff --cached --binary` on branch `rn-prod-port`).
Staged stat:

```text
 restnest-nextjs/public/restnest-lake-view-interior.webp        | Bin 0 -> 414990 bytes
 restnest-nextjs/public/restnest-pool-twilight.webp             | Bin 0 -> 546542 bytes
 restnest-nextjs/src/app/management/ManagementPageClient.tsx    | 1533 ++++++++++++++------
 restnest-nextjs/src/app/management/page.tsx                    |   13 +-
 src/App.tsx                                                    |    8 +-
 src/components/admin/FirstPartyAnalyticsPanel.tsx              |  198 +++
 src/hooks/useFirstPartyAnalytics.ts                            |  305 ++++
 7 files changed, 1600 insertions(+), 457 deletions(-)
```

1. **`restnest-nextjs/src/app/management/{page.tsx,ManagementPageClient.tsx}`** — the rebuilt page,
   copied from our `main` (`84774f6`). Its only three imports (`react`,
   `@/components/OptimizedImage`, `@/lib/analytics` with `trackContactSubmit`, `trackEmailClick`,
   `trackEvent`, `trackPageView`, `trackPhoneCall`) all exist in their tree and were verified there.
   Its two writes post to `/api/inquiries` (`type`, `name`, `email`, …) and `/api/sms` (`to`,
   `firstName`); their routes require exactly `name`/`email`/`type` and `to`/`firstName`
   (`src/app/api/inquiries/route.ts:9`, `src/app/api/sms/route.ts:8`), so both are satisfied with no
   route change. `page.tsx` passes a **relative** `image`; their `toAbsoluteUrl`
   (`src/lib/seo.ts:21-25`) resolves it against `SITE_URL`, which that file pins to the live origin.
2. **The two webp assets** — the page's hero and interior images are ours-only files; without them
   the page renders broken on production.
3. **`src/hooks/useFirstPartyAnalytics.ts`** (new) — the Supabase twin of the staging hook. Same
   exported `AnalyticsOverview` shape, so the panel ports without markup changes. It reads
   `page_views` for the window and computes page views, unique visitors, sessions, top pages,
   traffic sources and a daily series in the browser, the same way their existing
   `useAnalytics.ts:83-124` already does. `analytics_events`, `analytics_integrations` and
   `analytics_sync_jobs` are read in separate guarded blocks: a missing table (42P01 / PGRST205 /
   42703, or an "does not exist" message) is recorded in `meta.unavailable` and the card says so;
   any other error is surfaced as an error. Nothing is zero-filled to make a card look complete.
   `refresh` re-reads (there is no roll-up to rebuild) and `sync` returns the reason it cannot run
   (no sync route and no stored provider credential on this lineage).
4. **`src/components/admin/FirstPartyAnalyticsPanel.tsx`** (new) — the staging panel with three
   honest changes: the intro copy no longer describes staging, "Refresh aggregates" became
   "Reload", and the per-provider Sync buttons are gone because the endpoint does not exist here.
   Adds a Traffic sources card and an unavailable-sources read-out.
5. **`src/App.tsx`** — one lazy import and a mount **below** the existing screen:
   `case 'analytics': return <div className="space-y-6"><AnalyticsManager /><FirstPartyAnalyticsPanel /></div>;`
   Their 995-line `AnalyticsManager.tsx` is not modified, so nothing they have today moves or breaks.

### Deliberately not in the patch

- No `worker/`, no D1, no R2, no media-host change, no `src/lib/site-url.js`. Their `seo.ts` keeps
  its own `SITE_URL = 'https://restnest.ca'` constant; that is the D-013 defect class **only** for a
  build that serves another origin, and production serves this one. Harmonising it is a separate,
  approved change.
- No canonical rewrite. Their `buildMetadataFromSEO` passes `seo.canonical_url` through verbatim
  (`src/lib/seo.ts:31`), so production rows must keep **absolute** production canonicals — the
  opposite of the staging rule from #113/#114. Do not copy staging rows across.
- No first-party event collection and no consent banner: `sendFirstPartyEvent` has zero call sites
  in either tree and `AnalyticsConsentBanner` is mounted in neither. Wiring it is a production
  behaviour change you did not select.

### Verification actually performed on this candidate

| check | result | evidence |
|---|---|---|
| `npm ci` both apps | rc=0 | `/root/scratch/rn-port-npmci.log` (`spa_rc=0`, `next_rc=0`) |
| admin SPA typecheck `npx tsc -b` | rc=0, no diagnostics | `/root/scratch/rn-port-tsc-spa-1631.log`, mtime 16:28 |
| Next app typecheck `npx tsc --noEmit -p tsconfig.json` | rc=0 | `/root/scratch/rn-port-tsc-next-1631.log`, mtime 16:28 |
| admin SPA production build `npx vite build` | rc=0, "✓ built in 18.22s" | `/root/scratch/rn-port-vite-1629.log` |
| panel is really reachable in the bundle | `dist/assets/FirstPartyAnalyticsPanel-Bay4z_5d.js` emitted | `ls dist/assets/` |
| patch applies to their tip | `git apply --check` rc=0, `git apply` rc=0 on a clean detached worktree of `origin/main` | `/root/scratch/rn-verify-apply`, `git status` shows the same 7 paths |
| apply script is idempotent | second run prints both "skipped" lines, rc=0 | `/root/scratch/rn-port-apply.py` rerun |

**Not verified, and cannot be from here:** the Next app's `next build` (it queries Supabase at
build time for prerendered pages, and this box has no production Supabase access by policy), the
panel against real production data, and any rendering on the Plesk box. Those are section C/D.

---

## C. Preflight — read-only, run these first

Two questions decide whether the release is safe. **C1 must run on the Plesk box** — `157.180.15.83`,
the origin behind `admin`/`mail`/`webmail.restnest.ca`, as measured above — and **C2 in the Supabase
SQL editor**. Paste results back before applying. Every C1 block is **read-only**: nothing in section C
writes state.

C1 — identify the live app, its commit and how it restarts. Pasten at the box's root shell
(`ssh root@157.180.15.83`), and expect `hostname` to answer the Plesk box, not `vmi…`:

```bash
cd /var/www/vhosts
```

```bash
find / -maxdepth 6 -type d -name restnest-nextjs -not -path "*/node_modules/*" 2>/dev/null
```

Then, with that directory (`$APP_DIR` below means the path C1 printed, and every later block starts
by setting it to that literal value):

```bash
cd "$APP_DIR" && git rev-parse HEAD && git log -1 --format="%h %ad %s" --date=iso && git status --porcelain | head
```

```bash
cd "$APP_DIR" && grep -oE "\"(build|start|deploy)\"[^,]*" package.json; ls tmp/restart.txt 2>/dev/null; ps -eo pid,etime,cmd | grep -i passenger | head -3
```

C2 — Supabase, read-only. Confirms which analytics tables exist (that is what decides whether the
panel's extra cards render or report unavailable), the data volume, and the current `/management`
row that a later UPDATE would change:

```sql
SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('page_views','daily_page_stats','analytics_events','analytics_integrations','analytics_sync_jobs') ORDER BY table_name;
```

```sql
SELECT count(*) AS rows_30d, count(DISTINCT visitor_id) AS visitors_30d, min(viewed_at) AS oldest, max(viewed_at) AS newest FROM public.page_views WHERE viewed_at >= now() - interval '30 days';
```

```sql
SELECT id, page_path, meta_title, meta_description, og_title, og_description, og_image_url, canonical_url, noindex, nofollow FROM public.seo_settings WHERE page_path = '/management';
```

The last statement is also the rollback record for the row: keep its output before any UPDATE.

---

## D. Apply, build, restart, smoke

Run only after C1 and C2 come back and you approve. **This section writes state** — every block below
itself mutates the live box.

First get the patch onto the production box. The file exists at three places and all three are
identical at md5 `a7d5bcd1ec444215daa509535d6646de`, 1,344,669 B: the VPS
(`/root/scratch/rn-prod-port-20261214T1630.patch`), the Mac
(`~/Documents/Qoder/2026-12-03/ca655187/rn-prod-port-20261214T1630.patch`) and this document's copy of
it in the repo history. From the Mac's Terminal (zsh):

```bash
scp ~/Documents/Qoder/2026-12-03/ca655187/rn-prod-port-20261214T1630.patch root@157.180.15.83:/root/
```

```bash
ssh root@157.180.15.83 'md5sum /root/rn-prod-port-20261214T1630.patch; grep -c "^diff --git" /root/rn-prod-port-20261214T1630.patch'
```

The second line must print `a7d5bcd1ec444215daa509535d6646de` and `7`. A different md5 means a partial
transfer; `grep -c` printing `0` would mean an empty file, not an empty diff. Then, with `$APP_DIR`
from C1:

```bash
cd "$APP_DIR" && git rev-parse HEAD > /root/rn-prod-release-base-sha.txt && cat /root/rn-prod-release-base-sha.txt
```

```bash
cd "$APP_DIR" && git apply --check /root/rn-prod-port-20261214T1630.patch
```

```bash
cd "$APP_DIR" && git apply /root/rn-prod-port-20261214T1630.patch && git status --porcelain
```

```bash
cd "$APP_DIR/restnest-nextjs" && npm ci && npm run build
```

```bash
cd "$APP_DIR" && npm ci && npm run build
```

```bash
touch "$APP_DIR/tmp/restart.txt"
```

If C1 showed no `tmp/restart.txt`, restart the Node app from Plesk → Websites → the site → Node.js
app (or PHP/Node handler) rather than guessing at a shell command.

Smoke, each of which must be read, not assumed:

```bash
curl -s -o /dev/null -w "management=%{http_code} bytes=%{size_download}\n" https://restnest.ca/management
```

```bash
curl -s https://restnest.ca/management | grep -Eo "<title>[^<]*</title>|<h1[^>]*>[^<]*</h1>" | head -3
```

```bash
curl -s -o /dev/null -w "hero=%{http_code} type=%{content_type} bytes=%{size_download}\n" https://restnest.ca/restnest-pool-twilight.webp
```

```bash
curl -s https://restnest.ca/management | grep -Eo "rel=\"canonical\" href=\"[^\"]*\"|og:image\" content=\"[^\"]*\"" | head -4
```

```bash
curl -s -o /dev/null -w "home=%{http_code}\n" https://restnest.ca/
```

The page is the rebuilt one only if the `<h1>` reads "Vacation rental management, handled locally."
and the two webp paths answer 200 with `image/webp`. Then sign in to `https://admin.restnest.ca`,
open Analytics, and confirm the panel shows a non-zero Page views figure and the Traffic sources
card; if C2 reported the extra tables missing, "First-party events" must say *not present on this
deployment* rather than show 0.

---

## E. Rollback

Code, reverse-apply the same patch (it is the only change):

```bash
cd "$APP_DIR" && git apply -R /root/rn-prod-port-20261214T1630.patch && git status --porcelain
```

```bash
cd "$APP_DIR/restnest-nextjs" && npm run build && touch "$APP_DIR/tmp/restart.txt"
```

Data, restore the row captured in C2 — the statement is built from that read, never from the
staging values, and is guarded on both `id` and the value the UPDATE wrote.

---

## F. Decisions this release needs from you

1. Written approval to deploy to `restnest.ca` (code rebuild + Passenger restart) and, if you want
   the SEO copy to match the new page, one `seo_settings` UPDATE on production. Staging's row reads
   `meta_title = 'Luxury Property Management BC | RestNest Rentals'`,
   `og_title = 'Transform Your Luxury Property with RestNest'`, `og_image_url = NULL`,
   `canonical_url = '/management'`; on production the same values apply **except** `canonical_url`,
   which must be `https://restnest.ca/management`, because their `seo.ts` emits the column verbatim.
2. Confirm how production is deployed today (git pull on the box, a Plesk git-deploy, or a manual
   upload) — the runbook above assumes a git checkout, and C1 exists to prove that before anything
   is written.
3. Confirm the target branch: patch built against `RestNestHQ/restnest` `main` at `1f09ce7`. If the
   live build is older or comes from `staging`, rebase the patch before applying.
4. `git apply` is offered instead of a push because no branch or commit of mine goes to the private
   repo without you saying so.
