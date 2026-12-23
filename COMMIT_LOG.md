# RestNest — Canonical Commit & Push Log

**Repository:** `Rest-nest/restnest-main`  
**Branch:** `main`  
**Latest code commit recorded here:** `4efe387c41606d3ab508ddaa8e9db076f12fc25e` (migrate accounting store to D1 worker admin API). Ledger-only commits that follow are not self-recorded; consult `git log` for current HEAD.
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
| `c33391b` | 2026-11-28 17:02 | docs: simplify checklist footer attribution | — | Pre-CI baseline |
| `a93c323` | 2026-11-28 17:14 | docs: record Phase 1 ADRs, static audit and build repairs | — | Pre-CI baseline |
| `2fd171b` | 2026-11-28 17:18 | docs: clarify canonical-only commit policy | — | Pre-CI baseline |
| `4d41e47` | 2026-11-28 17:27 | feat: import application source into canonical repository | — | Pre-CI baseline |
| `accda39` | 2026-11-28 17:29 | ci: add install, build, test and secret-hygiene workflow | — | Workflow introduced; first CI run on the next push |
| `154d495` | 2026-11-28 17:36 | ci: scope admin lint to its own source tree | `46171349028` | Failure — missing `lucide-react` declaration in legacy app |
| `bdb010f` | 2026-11-28 17:39 | fix: declare lucide-react in legacy app dependencies | `46171646831` | Success, 4/4 jobs |
| `9cc6754` | 2026-11-28 17:44 | docs: record green CI and dependency fix | `46172049917` | Success, 4/4 jobs |
| `13c2fd2` | 2026-11-28 17:45 | docs: clarify CI run terminology and record docs-only green run | `46172206941` | Success, 4/4 jobs |
| `d25a08e` | 2026-11-28 18:23 | feat: add first-party analytics and human-approved content automation | `46175631562` | Success, 4/4 jobs |
| `dea9e86` | 2026-11-28 18:25 | docs: record green CI run for automation commit | `46175782842` | Success, 4/4 jobs |
| `1c53969` | 2026-11-28 18:44 | feat: gate analytics on explicit consent and add retention helpers | `46177469466` | Success, 4/4 jobs |
| `a29cae2` | 2026-11-28 18:45 | docs: record green CI run for consent hardening | `46177572074` | Success, 4/4 jobs |
| `dfbd2c5` | 2026-11-28 18:48 | fix: remove hardcoded analytics pixel from legacy site | `46177800706` | Success, 4/4 jobs |
| `120a411` | 2026-11-28 18:49 | docs: record green CI run for legacy pixel removal | `46177902818` | Success, 4/4 jobs |
| `1301dd9` | 2026-11-28 19:00 | fix: clear Next.js lint errors and reduce admin lint debt | `46178916417` | Success, 4/4 jobs |
| `b15d70e` | 2026-11-28 19:02 | docs: record green CI run for lint fixes | `46179049322` | Success, 4/4 jobs |
| `d40047a` | 2026-11-28 19:38 | docs: add v0.2.0 phase 2 release notes | `46182237252` | Success, 4/4 jobs |
| `49c5ed5` | 2026-11-28 19:47 | fix: make Next.js lint fully clean | `46183001840` | Success, 4/4 jobs |
| `6fd3e24` | 2026-11-28 19:49 | docs: record v0.2.1 green CI run | `46183163612` | Success, 4/4 jobs |
| `de7b029` | 2026-11-28 20:33 | docs: add canonical commit and push audit log | `46187063214` | Success, 4/4 jobs |
| `eac479b` | 2026-11-28 20:57 | feat: harden sitemap generation and env-driven site URL | `46189079653` | Success, 4/4 jobs |
| `56101c8` | 2026-11-28 20:59 | docs: record sitemap hardening CI evidence | `46189257134` | Success, 4/4 jobs |
| `24d08cc` | 2026-11-29 14:57 | docs: admin-owned content engine refactor | `46275696279` | Success, 4/4 jobs |
| `9ad74ef` | 2026-12-01 08:37 | feat: add staging D1 scaffold and data parity evidence | `46608585535` | Success, 5/5 jobs |
| `7e7c917` | 2026-12-01 09:05 | docs: add D1 application rewrite plan (plan only) | `46613258880` | Success, 5/5 jobs |
| `9a26e48` | 2026-12-01 09:25 | feat: implement D1 auth and read API phase 1 (staging only) | `46615191980` | Success, 5/5 jobs |
| `dc79754` | 2026-12-01 09:45 | feat: add D1 admin, media and property-access phase 2 (staging only) | `46616789505` | Success, 5/5 jobs |
| `dc0272a` | 2026-12-01 10:05 | feat: add D1 guest OTP backend (staging only) | `46618340757` | Success, 5/5 jobs |
| `56e77ad` | 2026-12-01 10:25 | feat: add D1 remaining write APIs and realtime strategy phase 4 (staging only) | `46619724799` | Success, 5/5 jobs |
| `147a81f` | 2026-12-01 10:45 | feat: add normalized property read APIs to D1 Worker | `46620528243` | Success, 5/5 jobs |
| `c96e768` | 2026-12-01 11:05 | feat: add env-driven D1 property read adapter to Next.js (staging only) | `46621422435` | Success, 5/5 jobs |
| `6412eca` | 2026-12-01 11:25 | feat: migrate Next.js property/experience/blog reads to D1 adapter (staging only) | `46631161508` | Success, 5/5 jobs |
| `9926cc3` | 2026-12-01 11:45 | feat: migrate Next.js sitemap dynamic routes to D1 adapter (staging only) | CI pending | Success expected |
| `f1cdae1` | 2026-12-01 12:05 | feat: add D1 storage migration and reconciliation endpoints (staging only) | `46701981973` | Success, 5/5 jobs |
| `c27ff4c` | 2026-12-01 12:15 | docs: record storage migration and reconciliation evidence | `46702439481` | Success, 5/5 jobs |
| `c639fc8` | 2026-12-02 06:00 | feat: add booking/accounting reconciliation and owner-ledger sync (staging only) | `46821116293` | Success, 5/5 jobs |
| `3033c88` | 2026-12-02 06:10 | docs: clarify ledger sync verification on final staging version | — | Docs-only follow-up |
| `d3d7453` | 2026-12-02 06:45 | feat: add D1 admin adapter and change polling (staging only) | `46824978658` | Success, 5/5 jobs |
| `4efe387` | 2026-12-02 06:50 | feat: migrate accounting store to D1 worker admin API (staging only) | — | Build-verified locally; CI pending |

## Tag and release pushes

| Tag | Target commit | Push | Release | CI on target |
| --- | --- | --- | --- | --- |
| `v0.2.0` | `d40047a` | `origin/v0.2.0` created | https://github.com/Rest-nest/restnest-main/releases/tag/v0.2.0 | `46182237252` success |
| `v0.2.1` | `6fd3e24` | `origin/v0.2.1` created | https://github.com/Rest-nest/restnest-main/releases/tag/v0.2.1 | `46183163612` success |
| `v0.2.2` | `56101c8` | `origin/v0.2.2` created | https://github.com/Rest-nest/restnest-main/releases/tag/v0.2.2 | `46189257134` success |

## Verification sources

- Commit list: `git log --date=iso-strict --format="%h|%H|%ad|%s"` on `/root/restnest-main`.
- Run list: `gh run list --repo Rest-nest/restnest-main --json databaseId,headSha,conclusion,createdAt,displayTitle`.
- Release list: `gh release view <tag> --repo Rest-nest/restnest-main`.
- Branch state at the final sync: `## main...origin/main`, working tree clean.
