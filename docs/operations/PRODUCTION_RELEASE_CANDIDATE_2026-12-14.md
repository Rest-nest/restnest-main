# Production release candidate — /management rebuild + first-party analytics panel

**Prepared:** 2026-12-14 16:30 CET, on the staging VPS (`restnest`, box clock Europe/Berlin)
**Status:** CANDIDATE — not applied, not pushed, not deployed anywhere. Production was not written to.
**Blocked on access, not on work (17:15 CET):** neither this session nor the repository owner has a shell on `157.180.15.83`, so section C is a question sheet to forward and section D needs the holder of that box. See **F.0**.
**Approval needed before any of section D or E runs:** production deploy (AGENTS.md §3/§4, ADR-005) and one production `seo_settings` row write.

---

## A. Lineage (measured, not assumed)

Production is **not** built from `Rest-nest/restnest-main`. It runs from the private source repo
`RestNestHQ/restnest`, branch `main`:

| fact | value | how it was measured |
|---|---|---|
| their `main` tip | `1f09ce7` 2026-12-14 10:59 +0300 "feat: extend guest invitations to confirmed stays" — **re-confirmed live at 19:35 CET, unchanged**: `git ls-remote --heads origin` → same sha, `git fetch --all --prune` rc=0, `git rev-list --count 1f09ce7..origin/main` → **0** | `git log -1 origin/main` after `git clone`, then re-read after a live fetch (`/root/scratch/rn-hq-lsremote-1935.log` mtime 19:35:15, `/root/scratch/rn-hq-fetch-1935.log` mtime 19:35:36) |
| their `staging` tip | `c9286e6` 2026-12-02 14:57 +0300 — 12 days behind `main` and carrying no newer work, so `main` is the only live lineage and the only valid delivery target | `git ls-remote --heads`, tip date from `git log -1 --format="%h %cI %an" c9286e6` |
| common ancestor with our `main` | `ff83ddb` 2026-12-02 17:09 +0300 "feat: manage live e-transfer requests from the dashboard" | `git merge-base origin/main ours/main` |
| their commits since the ancestor | 10 — re-counted 19:36 CET after the live fetch, still **10** | `git rev-list --count ff83ddb..origin/main` |
| our commits since the ancestor | 219 | `git rev-list --count ff83ddb..ours/main` |
| their tree contains `worker/` | **no** | `ls worker/src` → No such file or directory |
| their `restnest-nextjs/src/lib/` | has `seo.ts`, `analytics.ts`; **no** `site-url.js`, `media-hosts.js`, `restnest-api.ts` | `ls` + `grep` |
| admin SPA has `src/lib/restnest-admin.ts`, `automation-api.ts` | **absent** (both are Worker-era) | presence check, both ABSENT |
| their Next app exposes any analytics API route | **no** — 42 routes listed, 0 matching `analytics` | `find restnest-nextjs/src/app/api -name route.ts \| wc -l` → 42, `grep -c analytics` → 0 |
| overlap between their 10 commits and this patch | **zero** | `comm -12` of the sorted `git diff --name-only ff83ddb..origin/main` (69 files) against the sorted `git diff --cached --name-only` (8 files) → no output. Re-run 18:55 CET on the 8-file patch, and again **19:36 CET after the live fetch** — `/root/scratch/rn-their-files-1936.txt` (69 lines) against `/root/scratch/rn-ours-files-1936.txt` (8 lines), `comm -12` → **0 lines** |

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
their `1f09ce7` commit — that lineage is not a frozen snapshot, it is shipping. And the box is
unreachable from both ends, which is the next subsection.

### Nobody in this thread can open a shell on `157.180.15.83` (17:15 CET)

Confirmed twice, from both ends: my two aliases reach different machines (IPs above), and you tried to
log in and got *"ssh failed, i don't have access to that box"*. `RestNestHQ/restnest` is a private repo
I can read but not administer, and the Plesk panel belongs to whoever provisioned that VPS.

So section C is not a to-do for you. **It is the question sheet to forward** to whoever holds the box —
the client's sysadmin, or whoever pushed `1f09ce7` at 10:59 +0300 today. Every C block is read-only and
prints names and counts, never values, so it is safe to hand over as-is. For that, the three questions
and the patch identity have been cut into a standalone one-pager:
**`docs/operations/PRODUCTION_HANDOFF_BRIEF_2026-12-14.md`**. Section D and E stay unrun until that
person answers and you approve in writing.

That changes what this release is waiting on. The blocker is no longer a technical unknown I can close
from the staging VPS; it is a **channel**. See F.

### The live admin bundle is a development-mode build (measured 17:04–17:14 CET)

I built their tree three times on the VPS — `1f09ce7`, `154203b`, `d34fab5` — and compared the output
with what `https://admin.restnest.ca` serves today. **All three commits produce the same numbers**, and
none of them reproduces the live artifact:

| chunk | live production | `npm ci && vite build` of their tip | delta |
|---|---|---|---|
| `csvUtils-*.js` | 284,795 B — `csvUtils-Ch4blAaG.js`, fetched HTTP 200 | 284,795 B — **same name, same size** | 0 |
| `AnalyticsManager-*.js` | 464,545 B | 408,129 B | +56,416 live |
| `index-*.js` (main) | 759,430 B | 513,242 + 32,863 B | +246,188 live |
| lazy module set | 43 names | 43 names, **identical after normalising the hyphenated ones** | none |

The module set matching 43/43 and `csvUtils` being byte-for-byte the same file — **the same content hash
in the filename**, `Ch4blAaG` on both sides — rules out the two boring explanations: it is the same app,
with the same dependency graph and the same bundler, at the same version of that graph. The size gap is a
**mode** gap. Five strings settle it, recounted 17:15 CET against `/tmp/prod-admin-main.js` (live,
md5 `93f59b8894f84041317e7ef051987550`) and `/root/scratch/rn-probe-154203b/dist/assets/index-C1dzjkg4.js`
(mtime 17:09, 513,242 B):

| marker | in live `index-DQyh8aYd.js` | in my build `index-C1dzjkg4.js` |
|---|---|---|
| `Minified React error` | **0** | 1 |
| `validateDOMNesting` | **1** | 0 |
| `React.createElement: type is invalid` | **1** | 0 |
| `Download the React DevTools` | **1** | 0 |
| `Warning:` | **5** | 0 |

`Minified React error` is the production React build's only error text; the other three exist solely in
`react-dom` development. **The admin panel the client logs into is shipping development React** —
~246 KB of extra main-chunk payload, no error minification, and live `Warning:` strings (5 of them) in
the customer's console. Their `package.json` build script is `tsc -b && vite build`, which does not do
this, so the box is building with `NODE_ENV=development` in the Plesk Node.js application settings or an
explicit `--mode development`.

This matters for the release in three concrete ways, and it is why the apply step is not a bare
`npm run build`:

1. **A rebuild in production mode is a behaviour change, not a no-op.** It shrinks the bundle and
   removes dev warnings. That is almost certainly desirable, but it is a different artifact from the one
   that passed their own testing, so it belongs to you as a decision, not to a patch as a side effect.
2. **Whatever is on that box may not be in the repo.** Same module names, bigger chunks — if the extra
   size is unpushed work rather than mode, applying a patch to `1f09ce7` and rebuilding would drop it.
   C1 now has to answer that before anything is written.
3. **`csvUtils` matching byte-for-byte is the proof that the toolchain is comparable**, so a hash
   mismatch on `AnalyticsManager` is a real finding and not a version artifact. That is the test to
   repeat after any rebuild.

---

## B. What the patch contains

File: `/root/scratch/rn-prod-port-20261214T1851.patch` (1,347,686 B, 8 files, generated with
`git diff --cached --binary` on branch `rn-prod-port`). Regenerated at 18:51 CET from the
2026-12-14 16:30 candidate because the `/management` page changed after that one was cut; the
superseded file is `rn-prod-port-20261214T1630.patch` (1,344,669 B, 7 files, md5
`a7d5bcd1ec444215daa509535d6646de`) and must not be applied — it is missing `globals.css`.
Staged stat:

```text
 restnest-nextjs/public/restnest-lake-view-interior.webp        | Bin 0 -> 414990 bytes
 restnest-nextjs/public/restnest-pool-twilight.webp             | Bin 0 -> 546542 bytes
 restnest-nextjs/src/app/globals.css                            |   68 +
 restnest-nextjs/src/app/management/ManagementPageClient.tsx    | 1567 ++++++++++++++------
 restnest-nextjs/src/app/management/page.tsx                    |   13 +-
 src/App.tsx                                                    |    8 +-
 src/components/admin/FirstPartyAnalyticsPanel.tsx              |  198 +++
 src/hooks/useFirstPartyAnalytics.ts                            |  305 ++++
 8 files changed, 1702 insertions(+), 457 deletions(-)
```

1. **`restnest-nextjs/src/app/globals.css`** — the page's motion and typography, and the reason this
   patch exists. Both lineages' copy was byte-identical before the change (`bd13f2b1d2db5cb6ab1cb1436f9065c5`,
   7,955 B), so taking ours is not a merge: the diff is a single purely additive hunk
   `@@ -161,6 +161,74 @@` that appends the `kenBurnsIn`/`kenBurnsOut` keyframes, `.ken-burns` /
   `.ken-burns-reverse`, the `.management-heading .word` descender guard and a
   `prefers-reduced-motion` block. Nothing in their stylesheet is modified or reordered. Without this
   file the ported page renders correctly but statically, and its display headings clip descenders.
2. **`restnest-nextjs/src/app/management/{page.tsx,ManagementPageClient.tsx}`** — the rebuilt page,
   copied from our `main` (`84774f6` plus the 2026-12-14 owner-review revision). Its only three imports (`react`,
   `@/components/OptimizedImage`, `@/lib/analytics` with `trackContactSubmit`, `trackEmailClick`,
   `trackEvent`, `trackPageView`, `trackPhoneCall`) all exist in their tree and were verified there.
   Its two writes post to `/api/inquiries` (`type`, `name`, `email`, …) and `/api/sms` (`to`,
   `firstName`); their routes require exactly `name`/`email`/`type` and `to`/`firstName`
   (`src/app/api/inquiries/route.ts:9`, `src/app/api/sms/route.ts:8`), so both are satisfied with no
   route change. `page.tsx` passes a **relative** `image`; their `toAbsoluteUrl`
   (`src/lib/seo.ts:21-25`) resolves it against `SITE_URL`, which that file pins to the live origin.
3. **The two webp assets** — the page's hero and interior images are ours-only files; without them
   the page renders broken on production.
4. **`src/hooks/useFirstPartyAnalytics.ts`** (new) — the Supabase twin of the staging hook. Same
   exported `AnalyticsOverview` shape, so the panel ports without markup changes. It reads
   `page_views` for the window and computes page views, unique visitors, sessions, top pages,
   traffic sources and a daily series in the browser, the same way their existing
   `useAnalytics.ts:83-124` already does. `analytics_events`, `analytics_integrations` and
   `analytics_sync_jobs` are read in separate guarded blocks: a missing table (42P01 / PGRST205 /
   42703, or an "does not exist" message) is recorded in `meta.unavailable` and the card says so;
   any other error is surfaced as an error. Nothing is zero-filled to make a card look complete.
   `refresh` re-reads (there is no roll-up to rebuild) and `sync` returns the reason it cannot run
   (no sync route and no stored provider credential on this lineage).
5. **`src/components/admin/FirstPartyAnalyticsPanel.tsx`** (new) — the staging panel with three
   honest changes: the intro copy no longer describes staging, "Refresh aggregates" became
   "Reload", and the per-provider Sync buttons are gone because the endpoint does not exist here.
   Adds a Traffic sources card and an unavailable-sources read-out.
6. **`src/App.tsx`** — one lazy import and a mount **below** the existing screen:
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
| admin SPA typecheck `npx tsc -b` | rc=0, no diagnostics | `/root/scratch/rn-port-tsc-spa-1631.log`, mtime 16:28; re-run inside `npm run build` at 18:53 → rc=0 |
| Next app typecheck `npx tsc --noEmit -p tsconfig.json` | rc=0 | `/root/scratch/rn-port-tsc-next-1631.log`, mtime 16:28; **re-run 18:52:xx on the 8-file tree → `next_tsc_rc=0`, zero `error TS` lines** |
| admin SPA production build `npx vite build` | rc=0, "✓ built in 18.22s"; **re-run 18:53 on the 8-file tree → "✓ built in 14.38s", `spa_build_rc=0`** | `/root/scratch/rn-port-vite-1629.log`, `/root/scratch/rn-port-verify-1851.log` (mtime 18:53:03) |
| panel is really reachable in the bundle | `dist/assets/FirstPartyAnalyticsPanel-Bay4z_5d.js` emitted — **11,523 B, same hash after the rebuild, so the `/management` change does not perturb the admin bundle** | `ls dist/assets/` at 18:53 |
| `globals.css` is genuinely additive | one hunk `@@ -161,6 +161,74 @@`, 68 `+` lines, **0** `-` lines; the two lineages' pre-edit files hash identically at `bd13f2b1d2db5cb6ab1cb1436f9065c5` | `/root/scratch/rn-globals-additions.diff` |
| patch applies to their tip | `git apply --check` rc=0, `git apply` rc=0 on a clean detached worktree of `origin/main`, **re-run 19:35 CET against the freshly fetched tip — both rc=0 again, and `git status --porcelain` the same 8 paths** | `/root/scratch/rn-verify-apply-1851` (18:51, kept); the 19:35 run used a second detached worktree created 19:35:51 and removed afterwards — reproduce it with `git -C /root/scratch/rn-source-inspect worktree add --detach /root/scratch/rn-verify-apply-now origin/main` then `git apply --check /root/scratch/rn-prod-port-20261214T1851.patch` |
| apply script is idempotent | second run prints both "skipped" lines, rc=0 | `/root/scratch/rn-port-apply.py` rerun at 18:51 → `rc=0 both edits verified` |

**Not verified, and cannot be from here:** the Next app's `next build` (it queries Supabase at
build time for prerendered pages, and this box has no production Supabase access by policy), the
panel against real production data, and any rendering on the Plesk box. Those are section C/D.

---

## C. Preflight — read-only, run these first

Two questions decide whether the release is safe, and the build-mode finding above added a third.
**C1 must run on the Plesk box** — `157.180.15.83`, the origin behind
`admin`/`mail`/`webmail.restnest.ca`, as measured above — and **C2 in the Supabase SQL editor**. Neither
is reachable from this session or from your account, so treat section C as the thing you forward: it is
self-contained, every block is **read-only**, and none of them prints a secret or a value from an env
file — only names, counts, hashes and paths. Results come back before anything in D runs.

C1 has to answer, in this order:

1. Where is the live app directory, and is it a git checkout of `RestNestHQ/restnest`?
2. **Is that checkout dirty, and does its `HEAD` differ from `1f09ce7`?** The live bundle is 246 KB
   bigger than a build of their pushed tip with an identical module set, so either the mode explains it
   (measured true) or the box holds unpushed source. A patch applied over unpushed work would ship a
   build that silently drops it, and that is the one failure mode this preflight exists to catch.
3. What environment does the Plesk Node.js application set — specifically `NODE_ENV` — because that is
   what decided the dev-React result above.

Paste these at a root shell **on that box** — whoever holds its credentials runs them (see "Nobody in
this thread can open a shell" above). Expect `host=` to name the Plesk box; if it names `vmi3794435`
you are on the staging VPS and nothing below means anything:

```bash
echo "host=$(hostname) ips=$(hostname -I)"; ls /var/www/vhosts
```

```bash
find / -maxdepth 6 -type d -name restnest-nextjs -not -path "*/node_modules/*" 2>/dev/null
```

```bash
find / -maxdepth 6 -name "index-*.js" -path "*assets*" 2>/dev/null | head
```

```bash
ls -d /var/www/vhosts/*/httpdocs 2>/dev/null; ls /var/www/vhosts 2>/dev/null
```

Then set `$APP_DIR` **from the answer above** rather than typing it — this resolves the repo root from the
`restnest-nextjs` directory and prints what it chose, so a wrong guess is visible instead of silent:

```bash
APP_DIR="$(find / -maxdepth 6 -type d -name restnest-nextjs -not -path "*/node_modules/*" 2>/dev/null | head -1)"; APP_DIR="${APP_DIR%/restnest-nextjs}"; echo "APP_DIR=$APP_DIR"; test -d "$APP_DIR/.git" && echo "IS_GIT=yes" || echo "IS_GIT=no"
```

If `APP_DIR=` prints empty, the app is not under a directory named `restnest-nextjs` — that is where the
`find` for `index-*.js` above becomes the answer. Paste the remaining blocks **in the same shell**, which
is the only reason `$APP_DIR` still resolves; a new terminal loses it.

```bash
cd "$APP_DIR" && git rev-parse HEAD && git log -1 --format="%h %ad %s" --date=iso && git status --porcelain | head
```

```bash
cd "$APP_DIR" && grep -oE "\"(build|start|deploy)\"[^,]*" package.json; ls tmp/restart.txt 2>/dev/null; ps -eo pid,etime,cmd | grep -i passenger | head -3
```

C1b — settle the dev-build question on the box itself, and prove whether its source is the pushed tip.
These print counts and variable **names** only, never values:

```bash
cd "$APP_DIR" && ls -l dist/assets/index-*.js 2>/dev/null; grep -c "validateDOMNesting" dist/assets/index-*.js 2>/dev/null; grep -c "Minified React error" dist/assets/index-*.js 2>/dev/null
```

```bash
cd "$APP_DIR" && git log -1 --format="%H %ad" --date=iso; git status --porcelain | wc -l; git diff --stat HEAD | tail -3
```

```bash
for f in "$APP_DIR/.env" "$APP_DIR/restnest-nextjs/.env"; do printf "%s -> " "$f"; cut -d= -f1 "$f" 2>/dev/null | tr "\n" " "; echo; done
```

Read them like this: `validateDOMNesting` **1** with `Minified React error` **0** confirms the box built
in development mode and my measurement matches its artifact. `validateDOMNesting` **0** means the served
`dist` is older than this checkout or lives elsewhere — then the `find` for `index-*.js` above is the
answer. In the second block, `git status --porcelain | wc -l` **greater than 0** means unpushed local
work, and the patch must be applied over it, not by checking out `1f09ce7` cleanly. The third block
lists variable names so nobody has to paste a credential into this thread to tell me what is set.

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

**And run it from a shell you actually have.** As of 17:15 CET neither this session nor your account can
log in to `157.180.15.83`, so D is the instructions for whoever holds that box, delivered together with
the patch file — not something you can paste tonight. If the channel you pick turns out to be GitHub
(F.0 option c) then D's first two blocks disappear entirely: they review and merge the branch, and only
the build/restart half still happens on the host.

First get the patch onto the production box. The file exists at two places and both are
identical at md5 `7a3c7f9777e145b81a94dc52839c8ec5`, 1,347,686 B: the VPS
(`/root/scratch/rn-prod-port-20261214T1851.patch`) and the Mac
(`~/Documents/Qoder/2026-12-03/ca655187/rn-prod-port-20261214T1851.patch`). It is **not** committed to
any repository — a 1.3 MB binary-embedded diff does not belong in history — so this document records
its identity, not its bytes. From the Mac's Terminal (zsh):

```bash
scp ~/Documents/Qoder/2026-12-03/ca655187/rn-prod-port-20261214T1851.patch root@157.180.15.83:/root/
```

```bash
ssh root@157.180.15.83 'md5sum /root/rn-prod-port-20261214T1851.patch; grep -c "^diff --git" /root/rn-prod-port-20261214T1851.patch'
```

The second line must print `7a3c7f9777e145b81a94dc52839c8ec5` and `8`. A different md5 means a partial
transfer; `grep -c` printing `0` would mean an empty file, not an empty diff. Then, with `$APP_DIR`
from C1:

```bash
cd "$APP_DIR" && git rev-parse HEAD > /root/rn-prod-release-base-sha.txt && cat /root/rn-prod-release-base-sha.txt
```

```bash
cd "$APP_DIR" && git apply --check /root/rn-prod-port-20261214T1851.patch
```

```bash
cd "$APP_DIR" && git apply /root/rn-prod-port-20261214T1851.patch && git status --porcelain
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
cd "$APP_DIR" && git apply -R /root/rn-prod-port-20261214T1851.patch && git status --porcelain
```

```bash
cd "$APP_DIR/restnest-nextjs" && npm run build && touch "$APP_DIR/tmp/restart.txt"
```

Data, restore the row captured in C2 — the statement is built from that read, never from the
staging values, and is guarded on both `id` and the value the UPDATE wrote.

---

## F. Decisions this release needs from you

0. **The channel.** Neither of us can open a shell on `157.180.15.83` (measured 17:15 CET, section A),
   so the apply in D has to be executed by whoever administers the Plesk box. Pick one:
   (a) send them this document — sections C, D and E are complete and read-only until D's first write.
   For that route there is a one-page version written for a stranger to this project:
   `docs/operations/PRODUCTION_HANDOFF_BRIEF_2026-12-14.md`, which stands alone and needs nothing else
   from this repository to answer the three questions;
   (b) get me read-only or write access to the box, which is their call, not mine;
   (c) push the patch as a branch or PR on `RestNestHQ/restnest` so they can review and merge it in
   GitHub instead of on the host. (c) needs your explicit go-ahead — nothing of mine reaches that repo
   or that host without it (D-016).
   Until one of these exists, this candidate stays where it is: built, verified, unapplied.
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
   live build is older or comes from `staging`, rebase the patch before applying. **The remote half of
   this is already settled — re-read live at 19:35 CET (`ssh -T git@github.com` authenticates this box
   as `hudsonargollo`, `/root/scratch/rn-gh-ssh-probe-1935.log`), `origin/main` is still `1f09ce7`
   (0 commits
   since) and their `staging` has been untouched since 2026-12-02, so no rebase is pending on the repo
   side.** What remains unknown is the *box*: only C1/C1b can say whether the checkout on
   `157.180.15.83` sits on that tip and whether its `dist` was built from it.
4. `git apply` is offered instead of a push because no branch or commit of mine goes to the private
   repo without you saying so.
