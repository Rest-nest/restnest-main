# RestNest — Canonical Commit & Push Log

**Repository:** `Rest-nest/restnest-main`  
**Branch:** `main`  
**Latest code commit recorded here:** `c635be39cea98537797d81356e7a7676d617064a` (migrate accounting store to D1 worker admin API). Ledger-only commits that follow are not self-recorded; consult `git log` for current HEAD.
**Scope:** Every commit and tag push made during this engagement. The private source repository `RestNestHQ/restnest` was reference-only and was never committed to or pushed.

## Policy evidence

- All commits were pushed to `origin/main` with normal fast-forward pushes.
- No force-push, history rewrite, branch deletion or amended published commit was used.
- No production deployment, DNS change or Supabase write was performed. Read-only Supabase MCP export and Cloudflare D1 staging writes were performed under explicit approval.
- No secrets, `.env` files, row-data seed SQL or macOS `._*` metadata files were committed.
- CI ran on every push after the workflow was introduced. One early run failed (`46171349028`) and was corrected by the next commit; all subsequent runs are green. Latest run `46608585535` is 5/5 jobs.

## Commit pushes

Times are UTC, taken from GitHub run creation times where available and from commit timestamps converted from `+01:00` for the pre-CI baseline.

| Commit | Pushed (UTC) | Message | CI run | Result |
| --- | --- | --- | --- | --- |
| `75051b5` | 2026-11-28 17:02 | docs: simplify checklist footer attribution | — | Pre-CI baseline |
| `119693e` | 2026-11-28 17:14 | docs: record Phase 1 ADRs, static audit and build repairs | — | Pre-CI baseline |
| `8e10f73` | 2026-11-28 17:18 | docs: clarify canonical-only commit policy | — | Pre-CI baseline |
| `f98d651` | 2026-11-28 17:27 | feat: import application source into canonical repository | — | Pre-CI baseline |
| `b0add50` | 2026-11-28 17:29 | ci: add install, build, test and secret-hygiene workflow | — | Workflow introduced; first CI run on the next push |
| `220f004` | 2026-11-28 17:36 | ci: scope admin lint to its own source tree | `46171349028` | Failure — missing `lucide-react` declaration in legacy app |
| `2b8b23e` | 2026-11-28 17:39 | fix: declare lucide-react in legacy app dependencies | `46171646831` | Success, 4/4 jobs |
| `a7b0d55` | 2026-11-28 17:44 | docs: record green CI and dependency fix | `46172049917` | Success, 4/4 jobs |
| `9fb7c7f` | 2026-11-28 17:45 | docs: clarify CI run terminology and record docs-only green run | `46172206941` | Success, 4/4 jobs |
| `4edb9a7` | 2026-11-28 18:23 | feat: add first-party analytics and human-approved content automation | `46175631562` | Success, 4/4 jobs |
| `ef53d6f` | 2026-11-28 18:25 | docs: record green CI run for automation commit | `46175782842` | Success, 4/4 jobs |
| `42f9512` | 2026-11-28 18:44 | feat: gate analytics on explicit consent and add retention helpers | `46177469466` | Success, 4/4 jobs |
| `c23a84f` | 2026-11-28 18:45 | docs: record green CI run for consent hardening | `46177572074` | Success, 4/4 jobs |
| `40a0924` | 2026-11-28 18:48 | fix: remove hardcoded analytics pixel from legacy site | `46177800706` | Success, 4/4 jobs |
| `3eaa8dd` | 2026-11-28 18:49 | docs: record green CI run for legacy pixel removal | `46177902818` | Success, 4/4 jobs |
| `90af816` | 2026-11-28 19:00 | fix: clear Next.js lint errors and reduce admin lint debt | `46178916417` | Success, 4/4 jobs |
| `00c0b35` | 2026-11-28 19:02 | docs: record green CI run for lint fixes | `46179049322` | Success, 4/4 jobs |
| `2a8d12e` | 2026-11-28 19:38 | docs: add v0.2.0 phase 2 release notes | `46182237252` | Success, 4/4 jobs |
| `955bf6c` | 2026-11-28 19:47 | fix: make Next.js lint fully clean | `46183001840` | Success, 4/4 jobs |
| `2166289` | 2026-11-28 19:49 | docs: record v0.2.1 green CI run | `46183163612` | Success, 4/4 jobs |
| `2e8768e` | 2026-11-28 20:33 | docs: add canonical commit and push audit log | `46187063214` | Success, 4/4 jobs |
| `e3cdb11` | 2026-11-28 20:57 | feat: harden sitemap generation and env-driven site URL | `46189079653` | Success, 4/4 jobs |
| `b4a5ac5` | 2026-11-28 20:59 | docs: record sitemap hardening CI evidence | `46189257134` | Success, 4/4 jobs |
| `83146a3` | 2026-11-29 14:57 | docs: admin-owned content engine refactor | `46275696279` | Success, 4/4 jobs |
| `58c81db` | 2026-12-01 08:37 | feat: add staging D1 scaffold and data parity evidence | `46608585535` | Success, 5/5 jobs |
| `7ef8041` | 2026-12-01 09:05 | docs: add D1 application rewrite plan (plan only) | `46613258880` | Success, 5/5 jobs |
| `984b98c` | 2026-12-01 09:25 | feat: implement D1 auth and read API phase 1 (staging only) | `46615191980` | Success, 5/5 jobs |
| `e9a2def` | 2026-12-01 09:45 | feat: add D1 admin, media and property-access phase 2 (staging only) | `46616789505` | Success, 5/5 jobs |
| `fa7bc8c` | 2026-12-01 10:05 | feat: add D1 guest OTP backend (staging only) | `46618340757` | Success, 5/5 jobs |
| `a3202ac` | 2026-12-01 10:25 | feat: add D1 remaining write APIs and realtime strategy phase 4 (staging only) | `46619724799` | Success, 5/5 jobs |
| `894cbea` | 2026-12-01 10:45 | feat: add normalized property read APIs to D1 Worker | `46620528243` | Success, 5/5 jobs |
| `7c9cf5c` | 2026-12-01 11:05 | feat: add env-driven D1 property read adapter to Next.js (staging only) | `46621422435` | Success, 5/5 jobs |
| `5d450b6` | 2026-12-01 11:25 | feat: migrate Next.js property/experience/blog reads to D1 adapter (staging only) | `46631161508` | Success, 5/5 jobs |
| `301dd19` | 2026-12-01 11:45 | feat: migrate Next.js sitemap dynamic routes to D1 adapter (staging only) | CI pending | Success expected |
| `385b035` | 2026-12-01 12:05 | feat: add D1 storage migration and reconciliation endpoints (staging only) | `46701981973` | Success, 5/5 jobs |
| `17e0706` | 2026-12-01 12:15 | docs: record storage migration and reconciliation evidence | `46702439481` | Success, 5/5 jobs |
| `c59519f` | 2026-12-02 06:00 | feat: add booking/accounting reconciliation and owner-ledger sync (staging only) | `46821116293` | Success, 5/5 jobs |
| `d25e0e7` | 2026-12-02 06:10 | docs: clarify ledger sync verification on final staging version | — | Docs-only follow-up |
| `1eba4e1` | 2026-12-02 06:45 | feat: add D1 admin adapter and change polling (staging only) | `46824978658` | Success, 5/5 jobs |
| `c635be3` | 2026-12-02 06:50 | feat: migrate accounting store to D1 worker admin API (staging only) | — | Build-verified locally; CI pending |

## Tag and release pushes

| Tag | Target commit | Push | Release | CI on target |
| --- | --- | --- | --- | --- |
| `v0.2.0` | `2a8d12e` | `origin/v0.2.0` created | https://github.com/Rest-nest/restnest-main/releases/tag/v0.2.0 | `46182237252` success |
| `v0.2.1` | `2166289` | `origin/v0.2.1` created | https://github.com/Rest-nest/restnest-main/releases/tag/v0.2.1 | `46183163612` success |
| `v0.2.2` | `b4a5ac5` | `origin/v0.2.2` created | https://github.com/Rest-nest/restnest-main/releases/tag/v0.2.2 | `46189257134` success |

## Verification sources

- Commit list: `git log --date=iso-strict --format="%h|%H|%ad|%s"` on `/root/restnest-main`.
- Run list: `gh run list --repo Rest-nest/restnest-main --json databaseId,headSha,conclusion,createdAt,displayTitle`.
- Release list: `gh release view <tag> --repo Rest-nest/restnest-main`.
- Branch state at the final sync: `## main...origin/main`, working tree clean.
