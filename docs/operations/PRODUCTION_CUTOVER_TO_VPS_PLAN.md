# Production cutover to VPS — plan

**Status:** **Approved by the owner (G0) on 2026-12-14 — phases 1–5 are authorized.** The four locked decisions below are confirmed (recorded as D-018 / D-019 / D-020); the DNS flip (phase 6) and the admin-email write (D-019) additionally need their own GO — **the D-019 GO came 2026-12-15**: the target row is `aseel@softylus.com`, the change to `info@restnest.ca` is authorized, and it is **executed 2026-12-15** (Supabase SQL editor): the address was held by a second `super_admin` row, renamed to `info-old@restnest.ca` first, then `aseel@softylus.com` → `info@restnest.ca` — one transaction, nothing deleted, roles intact. **Progress 22:31 CET:** the env public half is recovered from the live bundles (Supabase URL + anon key, checkout mode, bucket) and the G2 rehearsal builds are green on it — Next 214/214 rc=0, admin production-mode rc=0, no build step consumes a secret; G1 remains blocked on the secret half, whose sources are named in the env drafts' comments. **Plesk mail confirmed as staying by the owner 2026-12-14 ("PLEX MAIL STAYS").** **Tree stood up 2026-12-15 00:53 CET:** `/root/restnest-prod` is cloned from their `1f09ce7`, patched, env-seeded, built (Next and admin both rc=0) and node-side smoked (G3 first half PASS: `/` 200 with the production title, `/management` 200 with the rebuilt h1 on `127.0.0.1:3002`). **Staged to activation 06:42 CET:** the regenerable secrets are generated into the tree env files (vendor secrets still absent), `restnest-prod.service` is installed **disabled**, and both vhosts sit in `sites-available` **unenabled** with `nginx -t` rc=0 on a cert-swapped test config — activation is: fill the vendor secrets, drop the origin cert at `/etc/ssl/prod/`, enable + start the unit, symlink the vhosts and reload. **Phase 6 executed 2026-12-16 02:04 CET:** the flip ran with the scoped token — zone exported to /root/scratch/rn-zone-preflip.json (36 records, the rollback source), TTL 60 on the grey record, apex + www + admin proxied to 77.216.136.111 via scripts/flip-restnest-dns.py (the www grey CNAME became a direct proxied A); mail/MX/TXT untouched and byte-identical. Public smoke over real DNS: all surfaces 200 with the production title, rebuilt management h1, admin title + noindex, sitemap 162, staging 200. Rollback = python3 scripts/flip-restnest-dns.py rollback. The 48 h window is open; G6b closes it. **G6b closed by the owner 2026-12-16** (before the 48 h elapsed): the two phase-7 hostnames content.restnest.ca and media.restnest.ca were bound the same day per D-022, execution recorded in the phase-7 plan.
**Written:** 2026-12-14 (evening CET); the landing commit is recorded in `CHANGELOG.md`.

---

## 1. Goal and locked decisions

Move the production website `restnest.ca` **off the Plesk box** (`157.180.15.83`) and **onto the RestNest VPS** (`77.216.136.111`) so that the live site gains the analytics panel, the rebuilt `/management` page and the blog automation — while production data, mail and everything changed recently on the live side keep working unchanged.

Four decisions were confirmed by the owner on 2026-12-14 (via the scoping questions):

| ID | Decision | Status |
|---|---|---|
| D-018 | **The cutover moves the origin only.** `restnest.ca` leaves Plesk and is served from the VPS. **Supabase stays as the production database — zero data migration.** No rows are copied, converted or rewritten as part of this program (the one deliberate data write is D-019, below). | Confirmed |
| D-019 | The **main admin login account's email** is set to `info@restnest.ca`. This is a single-row change on production Supabase (`auth.users`), executed last, and it must not disturb the account's role (`admin_user_roles` keys on `user_id`, which survives an email change). | Confirmed — **executed 2026-12-15**: `aseel@softylus.com` → `info@restnest.ca` (SQL editor); the prior holder, a second `super_admin`, moved to `info-old@restnest.ca`; nothing deleted |
| D-020 | Blog automation on production uses a **new, isolated production D1** (plus its own Worker and R2 bucket) — never the staging D1. The published article lands in the existing production Supabase `blog_posts` table, because the live site's blog reads that table via server actions. | Confirmed |
| — | The owner provides a **scoped Cloudflare token** at flip time and gives an explicit GO; the flip itself is run with that token. | Confirmed |
| — | **Plesk keeps running**: it remains the mail fallback (MX priority 10) and the warm rollback origin for the whole window. | Confirmed |

Standing constraints still bind every phase: ADR-005 / D-005 / D-006 (production DNS, data and deployment changes require explicit approval — the GO gates below are that approval), D-016 (nothing is ever pushed to, or branched in, `RestNestHQ/restnest` — the VPS runs a local checkout instead), and the secret rule (values are never harvested or printed; the owner creates the env files themselves, see phase 1).

This program **supersedes** the patch-handoff path: `#121` (Plesk preflight), `#122` (delivery channel) and `#101` (deploy `/management` to production) are all answered by the flip — the site leaves Plesk, so there is nothing left to hand off to its administrator. `#116`'s durable-release-path question is answered the same way: after the cutover, production is served from a tree this project controls.

---

## 2. Current topology (recon-verified 2026-12-14)

| Surface | Today | Evidence |
|---|---|---|
| `restnest.ca` apex | Cloudflare-proxied (orange) → Plesk `157.180.15.83`, Next.js under Plesk + Phusion Passenger 6.2.0 | live read, `1f09ce7` |
| `www.restnest.ca` | grey A → Plesk nginx (direct, unproxied) | DNS read |
| `admin.restnest.ca` | grey A → Plesk, Vite admin SPA shell (200, 540 B) | live read |
| `mail.restnest.ca` | grey A → Plesk; MX 10 fallback, Google Workspace primary at 1/5 | DNS read |
| Public site build | **development-mode React** — live main chunk 246 KB larger than a clean production build, carries `validateDOMNesting` / `Warning:` strings | `#117` |
| Sitemap / robots | 160 URLs; robots disallows `/admin`, `/api/`, `/lodging-router` | live read |
| Data | Supabase (properties, owners, clients, guests, bookings, `blog_posts`, `page_views`, `seo_settings`, `admin_user_roles`, auth) | `#118` |
| Lineage | `RestNestHQ/restnest` `main` `1f09ce7` (2026-12-14 10:59 +0300); merge-base `ff83ddb`, theirs +10 / ours +219; no `worker/`, no CI workflows, 42 API routes of which 0 analytics | `#116` |
| Their +10 | guest portal (OTP, payments, history, guides, door codes), Stripe/Hostaway checkout, e-transfer, inquiry invitations, `supabase/migrations/*.sql` (7 files) | `#116` |

The 8-file port (`rn-prod-port-20261214T1851.patch`, 1,347,686 B, md5 `7a3c7f9777e145b81a94dc52839c8ec5`) carries the analytics panel (`src/App.tsx`, `FirstPartyAnalyticsPanel.tsx`, `useFirstPartyAnalytics.ts`) and the rebuilt `/management` page (`ManagementPageClient.tsx`, `page.tsx`, `globals.css`, two webp images). It was re-verified against a live fetch of their `main` on 2026-12-14 19:35 CET: tip unchanged, `git apply --check` rc=0, zero overlap with their 10 commits. It is Supabase-only: it reads the `page_views` table production already has.

**`#117` is resolved by the cutover itself:** the VPS build is a normal `next build` — production mode by construction — so the live site stops being a dev-mode bundle as a consequence of the move, not as a separate fix.

---

## 3. Target topology

```
                    Cloudflare (zone restnest.ca)
        apex orange · www orange · admin orange ──► VPS 77.216.136.111 :443
        mail grey ─────────────────────────────────► Plesk (unchanged)
        MX 1/5 Google Workspace · MX 10 Plesk (unchanged)

                    VPS
        nginx restnest-prod        :443 TLS (CF origin cert, SNI)
          ├─ restnest.ca, www.restnest.ca ──► 127.0.0.1:3002  restnest-prod (Next standalone)
          └─ admin.restnest.ca ──► static dist of the admin SPA (production-mode vite build)
        systemd: restnest-preview :3001 (staging, untouched) · restnest-content-runner ·
                 restnest-hermes-proxy · restnest-prod :3002 (new)
        code:   /root/restnest-prod — local checkout of RestNestHQ/restnest 1f09ce7
                + rn-prod-port-20261214T1851.patch applied + .env.production (0600, owner-created)
        blog automation (phase 7): new prod Worker + isolated prod D1 + prod R2 bucket,
                prod runner instance; publish step writes prod Supabase blog_posts
```

Naming is deliberate: the production app is a **separate** unit (`restnest-prod`, port 3002, its own tree and systemd unit) from the staging preview (`restnest-preview`, port 3001). Nothing about staging changes for this program.

---

## 4. What moves, what stays

| Moves | Stays (untouched) |
|---|---|
| Origin serving of `restnest.ca`, `www.restnest.ca`, `admin.restnest.ca` (Cloudflare A/AAAA → VPS IP) | Supabase: all data, auth, RLS, `blog_posts`, `page_views`, `seo_settings` — zero migration (D-018) |
| The public Next.js app: their `1f09ce7` tree + the 8-file port, built in production mode | Mail: MX/TXT/SPF/DKIM records and the Plesk mail host |
| The admin SPA: production-mode build, same Supabase auth + `admin_user_roles` | The Plesk box itself: mail fallback + warm rollback origin for the window |
| Blog automation pipeline: Worker/D1/R2 (new, isolated prod) + runner | The staging stack (preview, Worker, D1, R2, runner) — untouched |
| Analytics panel reading the existing `page_views` table | `RestNestHQ/restnest` — never pushed to or branched (D-016) |

One consequence to be explicit about: production's `seo.ts` emits the `canonical_url` column **verbatim** (no `toAbsoluteUrl`, unlike this repo's D-014). The prod `seo_settings` rows already hold absolute URLs and stay as they are — the cutover changes nothing about that column, and phase 4 verifies a sample of served heads against the live site.

---

## 5. Phases and gates

Every phase ends at a gate. **No phase after G0 starts without the owner's explicit GO.**

### Phase 0 — Decisions locked (done) · Gate G0: owner approves this plan
All four scoping answers are recorded (D-018…D-020). Approving this document is the approval for phases 1–5; the DNS flip (phase 6) and the data write (D-019) additionally need their own GO.

### Phase 1 — Credentials channel · Gate G1: env files exist with every key name; admin account confirmed; Plesk-mail **confirmed by the owner 2026-12-14**
The owner creates the environment files **themselves** on the VPS — values never pass through chat, logs or this agent:

```
ssh -t restnest
mkdir -p /root/restnest-prod
umask 077
nano /root/restnest-prod/.env.production
```

Paste the production values from the Plesk box's own env (or the Supabase/Hostaway/Mailgun dashboards), then save and close. The key names found by recon — the source of truth is the env examples in their repo, this list is the recon result, so add any name their example carries that is missing here:

- Public Next app: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GUEST_SUPABASE_URL`, `GUEST_GUIDE_SUPABASE_URL`, `GUEST_GUIDE_SUPABASE_ROLE`, `HOSTAWAY_CLIENT_ID`, `HOSTAWAY_CLIENT_SECRET`, `GUEST_PORTAL_OTP_SECRET`, `GUEST_PORTAL_ORIGIN`, `GUEST_PORTAL_FROM_EMAIL`, `MAILGUN_API_KEY`, `MAILGUN_DOMAIN`, `MAILGUN_REGION`, `RESEND_API_KEY`, `GUEST_REWARDS_SYNC_SECRET`, `GUEST_HOSTAWAY_SYNC_SECRET`, `CHECKOUT_MODE`, `CHECKOUT_ORIGIN`, plus the ~20 `NEXT_PUBLIC_*` feature flags their build expects.
- Admin SPA (second file, same way): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_STORAGE_BUCKET`, `VITE_REVALIDATE_SECRET`, `VITE_PUBLIC_SITE_URL`, `VITE_ENV=production`, and the Google Maps / Drive keys.

My verification reads **key names only** (`grep -c '^NAME='` prints a count, never a value) and never cats the files.

The owner also confirms at G1: (a) which account is "the main admin account" for D-019 — its current email, so the change targets the right row. **Answered and executed 2026-12-15: `aseel@softylus.com` → `info@restnest.ca` (SQL editor).** (b) Plesk-mail is **confirmed by the owner 2026-12-14** ("PLEX MAIL STAYS"): the box keeps running as mail fallback (MX 10, indefinitely) and as rollback origin for at least the 48 h window.

### Phase 2 — Build rehearsal in scratch · Gate G2: build rc=0, production-mode React, sane route table
In `/root/scratch/rn-prod-build` (never touching `/root/restnest-prod`): a clean detached checkout of their `1f09ce7`, `git apply rn-prod-port-20261214T1851.patch`, `npm ci`, then `next build` with the owner's `.env.production` referenced in place (the build consumes it; nothing prints it). Checks: build exit code, the route table (all current routes present, `/management` static), and the `#117` counter-test — the emitted main chunk carries `Minified React error` markers and **zero** `validateDOMNesting`/`Warning:` strings, i.e. production-mode React. Also `vite build` for the admin SPA with the admin env. This phase proves the tree builds before anything is installed.

### Phase 3 — Production instance on the VPS · Gate G3: internal smoke PASS
`/root/restnest-prod` is created the same way (checkout + patch + env), built, and run as systemd `restnest-prod` on `127.0.0.1:3002` (standalone output, same pattern as `restnest-preview`). **Three post-build steps are part of standing it up (measured 2026-12-15, `KNOWN_ISSUES.md` `#139`): copy `.next/static` and `public/` into `.next/standalone/` (standalone output carries neither; without them every asset 404s while all SSR checks stay green), copy `node_modules/@img/sharp-libvips-linux-x64/lib/` into the standalone tree's copy of that package (the trace drops the vendored `libvips-cpp.so.8.18.7`; without it `/api/guest/payments/summary` crashes and the image optimizer cannot resize), then start the unit.** nginx gains `restnest-prod` vhosts: `:443` TLS with a **Cloudflare origin certificate covering `restnest.ca` / `www.restnest.ca` / `admin.restnest.ca`** (owner generates it in the CF dashboard, or approves a `*.restnest.ca` origin cert) at `/etc/ssl/prod/` (installed 2026-12-16, wildcard SAN), serving both the Next app and the admin static dist by SNI. **The admin dist is copied to `/var/www/restnest-prod-admin` and the vhost serves from there — nginx reads it as `www-data` while `/root` is mode 0700 (measured 2026-12-16: the vhost answering from `/root/restnest-prod/dist` 500s with `stat() … Permission denied`).** Internal smoke against the local socket with `Host:` headers: `/` 200 + expected heading, `/management` 200 + rebuilt copy, `/admin` shell 200, sitemap 200.

### Phase 4 — Parity checklist · Gate G4: zero unexplained diffs
Before any DNS change, the VPS origin is compared against the live site with `curl --resolve` (requests hit the VPS, hostname intact): the sitemap URL set equals the live set **re-captured at G4 time** (the sitemap is build-time static and drifts as properties are added — local 162 vs live 160 on 2026-12-15, benign), `robots.txt` byte-equal, a sample of `<head>` blocks (title, canonical — verbatim, per their `seo.ts`) equal, the 42 API routes return the same status the live site returns for the same method **with two pre-explained deltas (`#139`): `/api/guest/payments/cards` 404 until G1's Hostaway values land (live 401), and `/api/guest/payments/summary` 401 where live 500s on a broken sharp load — the VPS behaviour is the correct one**, and the property page (force-dynamic) renders. Any other diff is explained or the phase does not pass.

### Phase 5 — Dress rehearsal · Gate G5: read-only rehearsal PASS
Full read-only flows through `curl --resolve`: home, property page, guest-portal entry, checkout page render, `/management`, analytics panel boot (reads `page_views` — read-only), blog list from live Supabase. **No POSTs** — no test bookings, inquiries or webhook deliveries are fired at production data before the flip; live-fire writes start only after G6. At the same time the pre-flip zone export and the rollback commands (phase 6) are prepared and reviewed.

### Phase 6 — The DNS flip · Gates G6 (owner GO + token) and G6b (owner closes the window)
Owner hands over the **scoped Cloudflare token** (Zone → DNS edit on `restnest.ca` only) and says GO. Sequence: export the zone records to `/root/scratch/rn-zone-preflip.json` (the rollback source), set the three records' TTL to 60, then flip apex, `www` and `admin` to the VPS IP (proxy on; `mail.restnest.ca` and all MX/TXT stay). Then the **48 h verification window**: live smoke of every surface, real bookings/inquiries/guest-portal flows (first live-fire writes), webhook receipt, analytics accrual. Plesk is untouched throughout, so rollback is a DNS-only move. G6b: the owner declares the window closed.

### Phase 7 — Steady state and the two remaining items · each with its own gate
(a) **Blog automation on production** (D-020): new prod Worker + isolated prod D1 + prod R2 + a prod runner instance, with the publish step writing approved articles into production Supabase `blog_posts` (recommended path: the VPS runner POSTs to Supabase REST with the service key already in `.env.production`, keeping prod Supabase credentials in exactly one place — ADR-004's human approval is unchanged). This is its own mini-plan with its own GO.
(b) **D-019 admin email**: the single `auth.users` row's email becomes `info@restnest.ca` (Supabase dashboard → Authentication → Users keeps the `user_id`, so `admin_user_roles` survives), **executed 2026-12-15 via the SQL editor**: a second `super_admin` row held the address, so it was renamed to `info-old@restnest.ca` first, then `aseel@softylus.com` → `info@restnest.ca` — one transaction, nothing deleted, both roles intact.
(c) A documented rollback drill against the phase-6 export (live-fire only with owner approval), then the record-keeping sweep: close `#101`/`#116`/`#117`/`#121`/`#122` in the docs, update `PROJECT_STATUS.md`, and keep Plesk as the mail host.

---

## 6. Owner-supplied items checklist

1. **Env files** (phase 1): everything derivable is already filled on the VPS by the agent — the six remaining values (`SUPABASE_SERVICE_ROLE_KEY`, `HOSTAWAY_CLIENT_ID`/`HOSTAWAY_CLIENT_SECRET`, `RESEND_API_KEY`, `GUEST_REWARDS_SYNC_SECRET`, `GUEST_HOSTAWAY_SYNC_SECRET`) are listed with their dashboard locations and hand-over rules in `docs/operations/PRODUCTION_CREDENTIALS_REQUEST_2026-12-15.md`, forwardable to Waseem as-is. The owner fills the two files on the VPS; the agent never receives the values (key-name-count verification only).
2. **Scoped CF token** (phase 6): Zone.DNS-edit on `restnest.ca` only, handed over at GO time.
3. **Admin account identity** (G1): the current email of the account to rebrand to `info@restnest.ca`, and who executes it (dashboard vs authorized SQL).
4. **Plesk-mail confirmation** (G1): **confirmed by the owner 2026-12-14** ("PLEX MAIL STAYS") — the box stays up for mail (MX 10) and as rollback origin.
5. **Origin certificate** (phase 3): generate the CF origin cert (or approve `*.restnest.ca`) — a CF-dashboard action.
6. **Proxy-mode choice** (G6 prep): apex is already orange; the plan makes `www` and `admin` orange too (recommended — the origin cert only works through the proxy). Grey would require a public CA cert on the VPS instead.

---

## 7. Verification

Per-phase gates are the verification: G2 build markers (rc=0, production-mode React, route table), G3 internal smoke, G4 sitemap/robots/head/API parity with zero unexplained diffs, G5 read-only rehearsal, G6 live smoke + first live-fire writes + webhook receipt + analytics accrual through the 48 h window, G6b owner sign-off. Evidence discipline from the rest of this project applies unchanged: fresh log names with real mtimes, echoed exit codes, hashes compared across hosts.

## 8. Rollback

The zone export in `/root/scratch/rn-zone-preflip.json` is the source of truth; the rollback is restoring the three A/AAAA records to the Plesk IP with the same scoped token (one command, live-fire) and, if ever needed, `systemctl stop restnest-prod`. Because Supabase never moved and Plesk never changed, a flip-back is complete by itself — no data restore exists or is needed. TTL is lowered before the flip so the rollback propagates in minutes.

## 9. What we will not do

- No Supabase data migration, copy or rewrite (D-018) — the one exception was the `auth.users` email of D-019, executed 2026-12-15 (SQL editor; the prior holder renamed to `info-old@restnest.ca`).
- No mail changes: MX, TXT, SPF, DKIM and `mail.restnest.ca` are untouched; Plesk stays the mail host.
- No push, branch or PR to `RestNestHQ/restnest` (D-016) — production runs from a local VPS checkout with the port patch applied.
- No secret harvesting: env values never enter chat or logs; verification checks key names only.
- No writes to production before their gate: no live-fire POSTs before G6, no flip without GO + token, no email change without G1 confirmation.
- Staging is untouched by this program.
