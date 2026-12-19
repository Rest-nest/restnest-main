# Production Owner CRM Phase 1 — plan (D-024, Path A)

**Status:** authorized by the owner on 2026-12-18 — **Path A** (the CRM runs on the production Worker + the production D1, as it does on staging) at **full Phase 1 scope** (public `/owners` form, admin screens, agents). **Nothing has been executed against production.** Phases P0 and P1 are authorized as read-only / additive by this document; each later write has its own GO line.

This plan is the production half of D-024. It **narrows D-020** (the production D1 is no longer content-automation-only: it also holds `crm_clients`, `crm_agents`, `crm_agent_cities`) and it **supersedes the "staging only" half of D-023**. D-018 is untouched: production site data — properties, owners, bookings, blog — still reads Supabase, and no row of it moves.

---

## 1. Why this is a program and not a deploy

The staging build cannot be shipped by pushing our `main`, because production is a different lineage. Since the phase-6 flip (2026-12-16 02:04 CET) production is served from `/root/restnest-prod` on this VPS — a checkout of `RestNestHQ/restnest` at `1f09ce7` plus port patches, with the admin SPA built to `/var/www/restnest-prod-admin` and the Next site on `127.0.0.1:3002`. It has no `worker/` directory of its own, and its `src/lib/restnest-admin.ts` is the deliberately trimmed phase-7 variant: pinned to `content.restnest.ca`, no `/admin/rows` CRUD, because the prod blog and stats stay on Supabase.

So Owner CRM reaches production as four separate acts, in order: a schema, a Worker, two patched frontends, and a gate.

## 2. Starting state

Repo-verified today, before any production read:

| Fact | Evidence |
|---|---|
| Production D1 `restnest-prod-content` was migrated with `0001`–`0010` | `scripts/deploy-worker-prod.sh` step 2 |
| `0001` already creates `users`, `activities`, `admin_user_roles`, `owners`, `rate_limits` — so the CRM's dependencies exist and only the three `crm_*` tables are missing | `worker/migrations/0001_initial.sql`, `0002_auth_and_sessions.sql` |
| The production Worker answers `ALLOWED_ORIGINS = "https://admin.restnest.ca"` only; the public site origin is not on the list | `worker/wrangler.prod.toml` |
| The bridge admits only `app_metadata.restnest_panel = "super_admin"` — extended to `crm_agent` by this program (code landed, unstaged until P2) | `worker/src/supabase-bridge.mjs`, `handleBridge` |
| The Next enquiry route only proxies to a Worker and defaults to the **staging** host when `RESTNEST_API_ORIGIN` is unset | `restnest-nextjs/src/app/api/owner-enquiries/route.ts`, `src/lib/restnest-api.ts:12` |
| The Supabase CRM migration is **not applied and will not be applied by this program** — its RLS is `FOR ALL TO authenticated USING (true)` on the project the guest portal authenticates against | `supabase/migrations/20261219000000_create_owner_crm_tables.sql` |

P0 ran on the box at 22:24Z on 2026-12-18 (`/tmp/crm-prod-preflight-1797632654.log`, rc=0, 19 notes) and confirmed: the prod tree is `1f09ce7` with **46 uncommitted paths** and carries no `worker/` directory, no CRM path and no `supabase/migrations`; `restnest-prod-content` holds **58 tables with no `crm_*`**, while `activities`, `owners`, `users`, `admin_user_roles`, `rate_limits` and `d1_migrations` do exist; the live bundle answers every `/crm/*` route **404**, `/health` 200, CSRF 403 on a cross-origin cookie write, `allow-origin` only for `https://admin.restnest.ca`; `restnest.ca/owners` is 404, the served admin bundle contains no CRM chunk, `restnest-prod.service` is active and 3002 answers 200; `.env.production` has 38 filled / 10 empty keys and `RESTNEST_API_ORIGIN` is **not defined there**.

P0 **v2** ran at 23:00:54Z (`/tmp/crm-prod-preflight-v2-1797634854.log`, 7,472 B, rc=0, 17 notes) and closed most of that list. The prod tree has 142 files under `src`, 109 under `src/components`, 18 under `src/hooks`, `src/App.tsx`, and 104 under `restnest-nextjs/src/app` — so the port merges into real source roots; the dirty paths inside them are **1 / 5 / 2 / 0 / 15**, which is the collision set the patch must stay clear of. `restnest-prod-content` records **migrations 1–11** by name (`0001_initial.sql` … `0011_auto_publish.sql`) with **no 0012**, so P1 has a clean base. Its row counts are the answer to `#142`: `owners` **0**, `activities` **0**, `inquiries` **0**, `bookings` **0**, `users` **1**, `admin_user_roles` **1**, `properties` 42 — the tables the CRM writes to are empty apart from the single bridged identity, so a production CRM lands on a fresh schema rather than entangling live content. Env: `restnest-nextjs/.env.production` holds **48 keys** and **`RESTNEST_API_ORIGIN` is defined nowhere** — not in any of the four Next files and not in the file the unit injects — which is precisely the hazard: the enquiry route would take the module default.

One finding the v1 script could not have surfaced, because it probes a path rather than a name: **`restnest-nextjs/src/lib/restnest-api.ts` does not exist in the production tree** (section 1's staging-host check printed no line for it at all, and neither did the file's presence check). Their Next code reaches its API differently, so P3 cannot copy the enquiry route and expect its import to resolve. The port therefore brings its own client module, **defaulting to `https://content.restnest.ca` and refusing to fall back to any staging host** — the staging default that is safe on staging is a data-leak path in production, and that choice belongs in the ported module rather than in an env file someone might forget to set.

**Closed 2026-12-19 (00:35 → 01:05Z).** The port survey was read and re-measured (`/tmp/crm-prod-port-survey-1797634869.log`, plus `survey2`/`survey3`), which corrected three assumptions: their `Sidebar.tsx` already ships a committed `crmItems` group, so the CRM takes **one line** there rather than a new nav block; their `tsconfig.app.json` has no `resolveJsonModule`, so `src/lib/crm/pipeline.json` needs the flag patched and becomes a 21st file (`#148`); and two symbols the first pass called absent were only invisible to a line-based grep. `scripts/crm-prod-port.sh` is authored, rehearsed **11 scenarios / 65 assertions / 0 failures** on a prod-shaped fixture (`.local/crm-port-h/`, run on the box as well as the laptop), and its **dry run against the real tree passes at 0 failures** (`/tmp/crm-prod-port-dryrun-ok-1797640716.log`, rc=0; `/root/restnest-prod` measured unchanged afterwards). What remains before P3 is not knowledge but authorization: `PROD_PORT_GO=1 PROD_PORT_DIRTY_OK=1 bash scripts/crm-prod-port.sh` writes the owner's working tree, and that is their call.

## 3. Target topology

| Surface | Today | After this program |
|---|---|---|
| `restnest.ca/owners` | 404 | the public enquiry form, posting server-side to `content.restnest.ca` |
| `content.restnest.ca/api/owner-enquiries` | not deployed | live; rate-limited, honeypot-guarded, city-routed; the caller is the Next server, so no browser origin is involved |
| `content.restnest.ca/crm/*`, `/admin/crm/*` | not deployed | live, session-gated, agent-scoped |
| `restnest-prod-content` | content tables only | + `crm_clients`, `crm_agents`, `crm_agent_cities` |
| `admin.restnest.ca` | Content Studio, analytics, `/management`-adjacent screens | + Today / Clients / Client-detail |
| Supabase | production data, unchanged | unchanged — no CRM table, no new policy |

## 4. Gates

### P0 — read-only preflight (no GO needed, nothing is written)
`bash scripts/crm-prod-preflight.sh`. It exports no secret, prints env by key name only (the single exception is the `RESTNEST_API_ORIGIN` hostname, which is the point of that check), and makes one refused POST so the enquiry route's presence is measured rather than assumed. Its only residue is one limiter window on the box's IP for 10 minutes.

v1 ran and its notes became v2: v1 counted uncommitted paths without naming the collisions, reported "present" for D1 tables without row counts, probed three env key names copied from the staging scripts that do not exist in the production file (it reported all three missing against a file with 38 keys), and resolved `RESTNEST_API_ORIGIN` against the wrong precedence. v2 adds the colliding dirty paths, the port destination sizes, the D1 row counts and `d1_migrations` readout, the full key-name list, the unit-environment override check, and a staging-host count in the prod `restnest-api.ts`. Rehearsed against a fixture D1/HTTP/env tree: **8 scenarios, 43 assertions, 0 failures**, logs `/tmp/crm-preflight-fx/out-*-1797633724.log`. The rehearsal earned its keep twice: a `break` in the precedence loop handed the answer to the *lowest*-priority file, and `sed 's/^EnvironmentFile=-//p'` matched only systemd's optional-dash form — a plain `EnvironmentFile=/path`, which is what the production unit declares, produced **no line at all** instead of a wrong one.

**Exit:** the note list is the work order for P1–P4. **Rollback:** none needed.

### P1 — the schema
`PROD_CRM_GO=1 bash scripts/crm-db-migrate-prod.sh`, run from `/root/restnest-main` (the box's clone of this lineage — `worker/wrangler.prod.toml` with `database_name = "restnest-prod-content"` and `worker/migrations/0012_owner_crm.sql` both live there; `/root/restnest-prod` has no `worker/` at all). Order inside the script is fixed: **dump first** — `wrangler d1 export --remote` to `/root/scratch/restnest-prod-content-before-crm-<stamp>.sql`, then refuse to continue if the dump was refused, is **empty**, is **not mode 0600**, or carries **no `CREATE TABLE` line** — then apply `0012_owner_crm.sql` by file name (idempotent), then read back: three tables, ≥7 `idx_crm_%`, the partial unique first-call index, and three CHECK probes whose rows are deleted and re-counted before the script ends.

Four facts measured on the box, not assumed: wrangler 4.170.0's `d1 export` writes **SQL** whatever the extension ("Export the contents or schema of your database as a .sql file"), so the artefact is named `.sql`; both `sha256sum` and `shasum` exist there, and the script now prefers whichever is present; `d1 execute` carries `-y`, which every write call in this script passes so a run over ssh can never hang on a prompt; and the dump is production rows, so it is created under `umask 077` and `chmod 600`-verified rather than left at 0644 for the box to read (KNOWN_ISSUES #143).

Rehearsed against a fake `wrangler` in `/tmp/crm-prod-mig-h`: **9 scenarios, harness failures 0**, `harness-final`…`harness-final-2.log`. `stgrefuse` rc=1 / 0 calls, `nogate` rc=1 / 0 calls, `dumponly` rc=0 / 1 call, `fullclean` **9 `[ok]`, 0 fail, rc=0, 19 calls**, `already` (idempotent re-run) 9/0/rc=0, `exportfail` rc=1 / 1 call, `emptydump` rc=1, `nosql` rc=1, `filefail` rc=1 naming the dump. Two mutation controls: deleting only the `chmod` still yields a 0600 dump because `umask 077` covers it (so the guard did not fire, correctly), and deleting **both** defences makes the run stop at the dump with `the dump is mode -rw-r--r--, not 0600` at rc=1 and exactly **1 wrangler call — the export, no apply**. A stale `.json` name and a macOS-only `shasum` were the two defects this rehearsal replaced.

**Exit:** `[ok]` ×9, rc=0, and a printed dump path + mode + `CREATE TABLE` count + sha. **Rollback:** `DROP TABLE crm_clients; DROP TABLE crm_agent_cities; DROP TABLE crm_agents;` (children first). Restoring the dump is the belt, not the undo: it re-applies rows and schema, it does **not** drop what this script added — the script now says so on the line that prints the restore command.

### P2 — the Worker
`bash scripts/deploy-worker-prod.sh`, which now carries the `crm_agent` claim. It runs its own 19 probes; this program adds the CRM ones as a separate script rather than editing that gate. The bridge anon-key secret, the runner token and the D1 binding are already in place.

**Exit:** deploy rc=0, existing probes green, and `GET /crm/steps` answering 401 rather than 404 against `content.restnest.ca`. **Rollback:** `wrangler rollback` on the recorded version id (the deploy prints it), which restores the pre-CRM bundle without touching the schema.

### P3 — the frontends
Two port patches applied inside `/root/restnest-prod` (never pushed to `RestNestHQ/restnest` — D-016 holds):
- **admin SPA:** `src/lib/crm/*`, `src/hooks/useCrm*`, `src/components/crm/*`, the `App.tsx` routes and the sidebar entries, against the prod variant of `restnest-admin.ts` (already pinned to `content.restnest.ca`, already `credentials:'include'`), built in production mode and published to `/var/www/restnest-prod-admin` with stale chunks pruned.
- **Next site:** `src/app/owners/`, `src/app/api/owner-enquiries/`, `src/lib/owner-enquiry-options.ts`, and `RESTNEST_API_ORIGIN=https://content.restnest.ca`. **Where that key is set is a three-layer question, not one:** `@next/env` takes the first file that defines a key in `['.env.production.local', '.env.local', '.env.production', '.env']` — so a staging host in `.env.local` beats a correct `.env.production` — and a variable already in the process environment beats all four files. The **installed** unit at `/etc/systemd/system/restnest-prod.service` declares `EnvironmentFile=/root/restnest-prod/restnest-nextjs/.env.production` (re-measured this session: lines 8–13, `WorkingDirectory=…/restnest-nextjs/.next/standalone`, `Environment=NODE_ENV/PORT/HOSTNAME`, and no `RESTNEST_API_ORIGIN` among them), which is the same file P0 reads. That is the convenient case and the dangerous one at once: writing the key into `.env.production` sets it for the build *and* the runtime, but a `RESTNEST_API_ORIGIN` in `.env.local` would silently win at build time while systemd injects the `.env.production` value into the process — two different origins in one deployment. P0-v2 measures all three layers; P3 writes the key in `.env.production` **and** greps the other three files for it first. **The built bundle is grepped for the staging hostname as a negative control.**

Both rebuilds run the existing parity check (`scripts/compare-prod-parity.sh`) so nothing unrelated moves.

**Exit:** both builds rc=0, the served admin bundle contains a chunk referencing `crm/clients`, `restnest.ca/owners` answers 200, and `/management` + `/api/inquiries` are byte-comparable to before. **Rollback:** the previous `dist` and the previous `.next` standalone are kept beside the new ones and restored by symlink swap; the Next env change is reverted by restoring the env file it edited.

### P4 — the production gate
`scripts/qa-crm-prod-check.sh` — written, and deliberately **not** a copy of the staging gate. The original P4 sketch assumed staging-style probe identities (`qa-crm-*@restnest.local`), a credential swap and a teardown; against production that design is unacceptable rather than merely untidy: the agent rows are the team's live working set, a credential swap that dies mid-run locks a colleague out of their own panel, and any created client is a fake lead someone has to delete. So this gate proves the deployment **by observation and never by use**: no D1 statement that is not a SELECT or the read-only `pragma_table_info`, no wrangler write, no file created, no credential minted, typed, swapped or read, and no login at all.

Sections A–H: the Worker's own `/health` identity (and an unknown `/crm` path observable as 404, so a 401 later means *mounted and guarded* rather than *401 for everyone*), migration 12 + the three `crm_*` tables + the single first-call index, twelve anonymous CRM routes each refusing, the CORS/CSRF echo for `admin.restnest.ca` and the absence of any echo for a foreign origin, three **rejected** enquiry POSTs whose bodies the Worker turns away before inserting (invalid JSON, a filled honeypot, an out-of-enum value), `/owners` rendering with the production origin compiled into the API route and no staging fallback, the served admin bundle agreeing with the bundle on disk, and finally a re-read of every row count from section B.

It needs `QA_PROD_GO=1` to run, refuses a staging-shaped database name, and skips its D1 sections cleanly when no token is present so a first look is possible without one. Its footprint, measured rather than assumed: twelve anonymous CRM requests — **five of them POSTs** to `/crm/*` routes that the router answers 404 before any handler runs — plus two OPTIONS preflights, and, when section E is not skipped, the three rejected enquiry POSTs that consume this box IP's rate-limit window (10 per 10 minutes). `SKIP_ENQUIRY_PROBES=1` gives even those up. Rehearsed **15 scenarios / 61 assertions / 0 failures** in `.local/crm-prod-gate-h/` against a stub `curl` and a stub `wrangler` that refuses any non-SELECT (`#149`, `#150`).

**Exit:** 0 FAIL and rc=0. Skips are allowed only for a stated reason (no token → B/E-readback/H; `SKIP_ENQUIRY_PROBES=1` → E); a green run with skips is not P4 complete. A third class exists and is printed as such: F8/F9 and G9 are **not evaluated** when their subject (the compiled route module, the built CRM chunk) is absent, and the summary names how many of the skips are that — they cannot reach PASS because F7/G1 fail in the same breath (`#150`). Section H's equality across the B ledger *is* the proof that the QA footprint is zero.

**Baseline, measured before any of this ships (2026-12-19 01:14 UTC, `/tmp/crm-prod-gate-live3-1797642879.log`, 7,897 B, sha256 `a7b71aca…`, rc=1, 23 FAIL / 24 skip):** production today answers `/health` as `restnest-prod-api`/`production`, an unknown `/crm` path as 404, `/auth/me` as 401, echoes CORS only for `admin.restnest.ca` and nothing for a foreign origin, serves an admin index whose entry chunk hash equals the file on disk, contains no staging hostname in any chunk, and emits `.bg-gold` as `rgb(172 149 118)`. It fails C1–C12/D7 (routes not deployed), F1–F4/F6/F7 (`/owners` and its API route absent) and G1–G4 (no CRM chunk; **18** dead `*-restnest-gold` occurrences in the bundle it does serve). Two earlier runs of the same script — 25 and 22 failures — are what surfaced `#150`'s two defects, so the number that moves when the gate is corrected is expected and recorded, not smoothed over.

### P5 — the owner-facing verification (the owner's own 20 minutes)
1. In the Supabase dashboard, set `app_metadata = {"restnest_panel":"super_admin"}` on the admin logins and `{"restnest_panel":"crm_agent"}` on each agent.
2. Sign in at `admin.restnest.ca` and walk Today / Clients / Client-detail at 1440, 768 and 390 — **this is also the first time anyone has seen those screens rendered, on staging or in production** (see `KNOWN_ISSUES.md`).
3. Submit one real enquiry from `restnest.ca/owners` and confirm it appears in the routing queue with the right city and no agent identity in the response.

## 5. Identity model

| `app_metadata.restnest_panel` | What the bridge writes | What the SPA sees |
|---|---|---|
| `super_admin` | `users` (role `admin`) + `admin_user_roles` | full admin, as today |
| `crm_agent` | `users` (role `authenticated`), a `crm_agents` row if none exists, **and deletes any `admin_user_roles` row** | an agent: only their own cities, no Content Studio |
| anything else / absent | nothing | `403 panel_denied` |

Deliberate limits, recorded rather than hidden: an agent's cities stay empty until an admin assigns them in the routing screen, so a newly claimed login sees an unassigned queue rather than the pipeline; `is_active` is never flipped by the bridge, so an admin who deactivates an agent stays decisive; a `super_admin` → `crm_agent` change revokes on the next bridge, while `crm_agent` → `super_admin` grants on the next bridge (an account that never signs in is not refreshed). Production has no Worker-password agents, so there is nothing to seed and no credential to snapshot: the CRM's identities *are* the Supabase accounts.

## 6. What this program knowingly costs

**A second store for the pipeline.** Owner enquiries and their history live in D1 while the properties and owner contracts they reference live in Supabase. The `crm_clients.owner_id` link therefore points at **D1's own `owners` table**, which production migrations create but nothing on the live site writes to or reads from. A win on production creates a D1 `owners` row that the public site never sees. Phase 1 accepts this (it mirrors staging behaviour exactly, keeps the CRM's "linked" state honest inside the CRM, and the Worker holds no Supabase service key — D-020 — so it cannot write the real table). Phase 2 must reconcile it: either publish wins into Supabase through the Next server, or move the pipeline onto Supabase and retire the D1 tables.

**PII now lives in the content D1.** `crm_clients` holds names, emails, phones, addresses and licensing notes. Whatever backup cadence `restnest-prod-content` has becomes the CRM's backup cadence — worth confirming with the owner at P1, since that database was created for blog automation.

**The gate is proven code, not a re-proving.** The 136 staging probes exercise the same `crm.mjs` against the same statements, so P4 is a smoke test of the production wiring (identity, origins, limiter, routing to real agents) rather than a re-derivation of the pipeline rules.

**Dead code.** The `supabase*` branches in `src/lib/crm/api.ts` remain unreachable while `restnestAdminEnabled()` returns `Boolean(API_ORIGIN)` and `API_ORIGIN` always resolves to the page origin. This program does not delete them (they are the Phase 2 Supabase path if the owner ever reverses D-024), but nothing in it depends on them either — recorded in `KNOWN_ISSUES.md`.

## 7. What this plan does not do

It does not apply `20261219000000_create_owner_crm_tables.sql`, change any Supabase policy, move any row between stores, touch `restnest.ca` DNS, alter `/management` or `/api/inquiries`, or open any Phase 2 surface (Sales overview, Team UI, photographer directory, preparer handoff, stages 7–10).
