# Handoff: two features waiting to land on restnest.ca

**For:** whoever administers the Plesk box `157.180.15.83` (origin of `restnest.ca` /
`admin.restnest.ca` / `mail.restnest.ca`).
**From:** RestNest working repository `Rest-nest/restnest-main` (staging: `https://staging.restnest.ca:8443`
for the public site, `https://staging.restnest.ca` for the admin SPA). Contact: hudson@clubemkt.digital.
**Date:** 2026-12-14 17:20 CET.
**Nothing below has been applied.** No write has been made to that host, to `RestNestHQ/restnest`, or to
the Supabase instance at `supabase.restnest.ca`. Staging already runs both features and has been
verified there.

## What we are asking for

Two additions, isolated, on top of your current `main` (`1f09ce7`):

1. **A first-party analytics panel** in the admin SPA — new `src/hooks/useFirstPartyAnalytics.ts`
   (305 lines) and `src/components/admin/FirstPartyAnalyticsPanel.tsx` (198 lines), mounted inside the
   existing `case 'analytics':` in `src/App.tsx` next to your `AnalyticsManager`. It **only reads** the
   `page_views` table you already have; it adds no collector, no consent banner, no new write path, and
   touches GA4/Meta pixels not at all. If a table it would like does not exist, the card reports
   "unavailable" instead of showing a misleading zero.
2. **The rebuilt public `/management` page** — `restnest-nextjs/src/app/management/page.tsx` +
   `ManagementPageClient.tsx`, plus two `.webp` files in `restnest-nextjs/public/`, plus
   `restnest-nextjs/src/app/globals.css`. The stylesheet change is **purely additive**: your copy and ours
   were byte-identical before it (`bd13f2b1d2db5cb6ab1cb1436f9065c5`, 7,955 B), and the patch appends one
   68-line block after line 161 — two `@keyframes`, two classes, one descender guard, one
   `prefers-reduced-motion` rule. No existing selector is modified, reordered or removed. No head/SEO logic
   changed: your `seo.ts` still emits `canonical_url` verbatim, so the production `seo_settings` row must
   hold an **absolute** `https://restnest.ca/management` (this differs from staging, where the rule is
   relative paths).

Eight files, `1,702 insertions(+), 457 deletions(-)`. **Zero overlap** with your ten commits since
`ff83ddb` — none of the eight paths is touched by them, so there is nothing to merge.

**Artifact:** `rn-prod-port-20261214T1851.patch` — 1,347,686 B, md5
`7a3c7f9777e145b81a94dc52839c8ec5`, 8 `diff --git` headers, binary-safe (the two webp images are
embedded as base85). Generated with `git diff --cached --binary` against a clone of your `main` at
`1f09ce7`, and re-checked against your remote afterwards: your `main` is still `1f09ce7` and your
`staging` has not moved since 2026-12-02, so the patch has not drifted out of date. If you push before
applying it, `git apply --check` tells you in one line whether it still fits. Full runbook — preflight,
apply, build, restart, smoke, rollback:
`docs/operations/PRODUCTION_RELEASE_CANDIDATE_2026-12-14.md` in `Rest-nest/restnest-main`. If you do not
have read access to that repository, ask and we will send both files directly — the patch is a single
1.3 MB file, and this brief plus the patch is everything needed; nothing here depends on our staging
environment.

## Three questions before anything is written (read-only)

We have no access to that box, so these are for you. Each prints names, counts and paths only — no
secrets, no env values, no credentials.

**Q1 — where the app lives, and whether it is a git checkout.**

```bash
echo "host=$(hostname) ips=$(hostname -I)"; ls /var/www/vhosts
```

```bash
find / -maxdepth 6 -type d -name restnest-nextjs -not -path "*/node_modules/*" 2>/dev/null
```

```bash
APP_DIR="$(find / -maxdepth 6 -type d -name restnest-nextjs -not -path "*/node_modules/*" 2>/dev/null | head -1)"; APP_DIR="${APP_DIR%/restnest-nextjs}"; echo "APP_DIR=$APP_DIR"; cd "$APP_DIR" && pwd && git rev-parse HEAD && git log -1 --format="%h %ad %s" --date=iso && git status --porcelain | head
```

Each later block re-runs only the first two lines, so paste them in order in the same shell where you can
see what `APP_DIR=` printed. If it prints empty, the app is not under a directory named
`restnest-nextjs` — send us the `find` output instead of continuing.

Why we ask: we built your pushed tip three times and **cannot reproduce what `admin.restnest.ca` serves**.

**Q2 — is the served admin bundle a development build?** (`$APP_DIR` = the path Q1 printed.)

```bash
cd "$APP_DIR" && ls -l dist/assets/index-*.js; grep -c "validateDOMNesting" dist/assets/index-*.js; grep -c "Minified React error" dist/assets/index-*.js
```

What we expect, and why it matters: on the live site today the main chunk is `index-DQyh8aYd.js`,
759,430 B, containing `validateDOMNesting`, `React.createElement: type is invalid`, `Download the React
DevTools` and **zero** `Minified React error` — those four together are the signature of **development**
`react-dom`. Our clean `npm ci && vite build` of `1f09ce7` gives the inverse, 513,242 B, and the
byte-identical `csvUtils-Ch4blAaG.js` (284,795 B) plus a 43/43 module-name match prove it is the same app
and toolchain. So production appears to be serving development React: ~246 KB of avoidable payload and
live console warnings for your admin users. **If we rebuild after applying the patch, we change that
behaviour**, which is why we would rather you confirm the build mode (`NODE_ENV`, or a `--mode` flag in
the Plesk Node.js application settings) than have our patch decide it silently.

```bash
cd "$APP_DIR" && git status --porcelain | wc -l; git diff --stat HEAD | tail -3
```

If that count is **greater than 0**, the box holds source that is not in `RestNestHQ/restnest`. Tell us
before applying anything — a clean checkout of `1f09ce7` plus our patch would drop it.

**Q3 — Supabase, read-only** (SQL editor, `public` schema):

```sql
SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('page_views','daily_page_stats','analytics_events','analytics_integrations','analytics_sync_jobs') ORDER BY table_name;
```

```sql
SELECT count(*) AS rows_30d, count(DISTINCT visitor_id) AS visitors_30d, min(viewed_at) AS oldest, max(viewed_at) AS newest FROM public.page_views WHERE viewed_at >= now() - interval '30 days';
```

```sql
SELECT id, page_path, meta_title, meta_description, og_title, og_description, og_image_url, canonical_url, noindex, nofollow FROM public.seo_settings WHERE page_path = '/management';
```

The third result is also the rollback record for the one optional data step; keep it before any UPDATE.

## How we would apply it, if approved

```bash
cd "$APP_DIR" && git rev-parse HEAD > /root/rn-prod-release-base-sha.txt && cat /root/rn-prod-release-base-sha.txt
```

```bash
cd "$APP_DIR" && git apply --check /root/rn-prod-port-20261214T1851.patch
```

`git apply --check` must be silent (rc=0). Only then the real apply, the two builds, and the Passenger
restart — full sequence with expected output in section D of the runbook. Rollback is the same patch in
reverse (`git apply -R`) plus a rebuild, and the captured `seo_settings` row.

## What we will not do

No DNS, Cloudflare, mail, certificate or zone changes. No changes to your other pages, routes, tables or
credentials. No push to `RestNestHQ/restnest` and no deploy to that host without written approval from
the RestNest owner. If you would rather take this through GitHub than through the host, say so and we
will open a branch or PR against `main` instead — that route needs the owner's explicit go-ahead.
