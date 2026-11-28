# RestNest — Canonical Commit & Push Log

**Repository:** `Rest-nest/restnest-main`  
**Branch:** `main`  
**Latest commit recorded here:** `b4a5ac51599cdc3d73889e301211768c7c084ae2` (`v0.2.2`)
**Scope:** Every commit and tag push made during this engagement. The private source repository `RestNestHQ/restnest` was reference-only and was never committed to or pushed.

## Policy evidence

- All commits were pushed to `origin/main` with normal fast-forward pushes.
- No force-push, history rewrite, branch deletion or amended published commit was used.
- No production deployment, DNS change or live provider call was performed.
- No secrets, `.env` files or macOS `._*` metadata files were committed.
- CI ran on every push after the workflow was introduced. One early run failed (`46171349028`) and was corrected by the next commit; all subsequent runs are green.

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
