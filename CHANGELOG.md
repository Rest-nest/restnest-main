# Changelog

## 2026-12-13 17:17–17:28 CET — the error inventory was hiding its own most severe lines, and a re-run confirms every fix so far

**The request was "thoroughly listed and fixed", so the listing tool got re-run — and it turned out to have a hole in it.** `scripts/staging-error-inventory.sh` section 5 grouped nginx's `error.log` with `grep -oE '\[error\].*'`: one level out of the seven nginx can log. Every `[crit]`, `[warn]`, `[alert]`, `[emerg]`, `[notice]`, `[info]` and `[debug]` line was dropped without a word. On the live box today that hid **four `[crit]` lines, the most severe thing in the file**, and the section printed 22 of the file's 26 lines as though that were all there were. Found by listing all 26 by hand after the fact, not by the tool.

**What the four were, and why they are not a defect.** `SSL_do_handshake() failed (SSL: error:0A0000E8:SSL routines::ssl3 ext invalid max fragment length) while SSL handshaking`, 10:40:25–10:40:26, **four attempts in 1.5 s from one client IP (`64.23.209.168`)**, twice against `0.0.0.0:443` and twice against `0.0.0.0:8443`. The wording is decisive: `while SSL handshaking` with no `to upstream` is nginx's **inbound** listener, not our egress, and `ssl3 ext invalid max fragment length` is a TLS 1.3 `max_fragment_length` extension carrying a value OpenSSL rejects — a scanner fingerprint, not a browser. Third-party noise, classified as such, and now visible rather than absent.

**The section now groups every level and prints a census first**, so a missing class is provable instead of silent: `lines in <file>`, then `by level:`, then `grouped lines`. Two details came out of rehearsing it against a fixture rather than the live log, and both are the reason the first version could hide a gap. The line count uses `grep -c ''` and not `wc -l` — `wc` counts newlines, so a file whose last line has no trailing newline reads one short, and then "lines in" and "grouped lines" **agree by coincidence while a line really was dropped**, which is the exact failure the census exists to catch; the fixture hit it, 14 content lines and `wc` said 13. And a line whose shape the census does not know now prints a NOTE naming the gap plus the exact `grep -vnE` to read it raw. All three log paths (`ACCESS`, `TRANSPORT`, `ERRLOG`) are env-overridable now so the script can be rehearsed at all — section 5's input was hardcoded, which is part of why the defect survived a day.

**Rehearsed on the Mac before it went up.** A 14-line fixture carrying one line per level, a continuation line with no timestamp, a seeded fake secret in a quoted string and two URLs: `lines in=14`, `grouped=13`, the NOTE fired, `by level` read `[alert]=1 [crit]=2 [emerg]=1 [error]=6 [info]=1 [notice]=1 [warn]=1`; a 19-line fixture printed `(17 distinct groups, showing the 15 largest)` at rc=0. Leakage audit over the output: **0 occurrences of each seeded client IP, of `https://`, of the upstream address and of the request line**. The boundary is documented in the script rather than assumed — a bare token in the middle of an unquoted message is **not** scrubbed, because the case-insensitive sed flag is GNU-only and would fail open on a Mac; the seeded `CLAVE-FALSA` value survives by design and the comment says so. `bash -n` rc=0 on both runtimes (BSD sed/grep on the Mac, GNU on the box).

**The live re-run after the upload:** `lines in /var/log/nginx/error.log: 26`, `by level: [crit]=4 [error]=22`, `grouped lines: 26`, no NOTE, and the four crit lines grouped as one entry with count 4 (`/root/scratch/rn-inventory-section5fix-20261213T1724Z.log`, 13,309 B, mtime 17:24). Committed as `c6d43247e302bc9e6ec908197dea4e401575a50d`, CI run **49133983690 = 6 jobs, 53 steps, 0 non-success** (`/root/scratch/rn-ci-jobs-inv.log`), secret-state-guard 1 file / 0 findings. **One thing this caught before it landed:** `scp -p` carried the Mac's 0644 mode and `git diff` opened with `old mode 100755 / new mode 100644`, which would have made the script non-executable in a fresh clone — `chmod 755` on both sides, md5 `47124c2d4980f4ba20cd9404c55ecd15` equal, and the diff header now reads `100755` with no mode change.

**The re-run itself confirms what the last four days fixed, and the confirmations are the useful part.** Section 7b, which is the only section that can see a D1 failure, reads **200 on every public path on both the box and the Worker origin**: `/api/properties?limit=1` 200 / 54,573 B / 0.501 s, `?limit=1&include=none` 200 / 16,039 B, `/api/amenities` 200 / 4,757 B, `/api/seo-settings?path=/` 200 / 48,992 B, `/api/locations` 200 `{"rows":[]}`, `/api/tenant-content/home` 200 `{"rows":[]}`, and a nonexistent slug 404 `{"error":"not_found"}` — so the midnight limit event has not recurred and the deployed classifier broke no read. Section 4 reads **IPv4 upstream addresses 19, IPv6 named 0**, so the pin holds. Section 5b's DNS class is **gone and stayed gone**: `error.log` holds 26 lines with mtime 15:19:48, split **17 before / 9 after** the 06:36:54 resolver apply, and **zero of the nine are DNS** — both DNS lines are at 02:33:20 and 02:33:22, before it. The runner's post-deploy journal (16:33:00→17:15:00) carries **0 `tick_failed` and 0 `claim_transport_retry`**, six `claim_idle reason=queue_empty queued=0` at 486–768 ms with gaps of 5 m 08 s to 5 m 11 s, which is the documented five-minute cadence and not a poll census.

**Three readings that would have been wrong, and are recorded so the next reader does not repeat them.** (i) The `wrong ident 25148 … expect 17958` line is **not a second DNS fault**: it is the same event as the 02:33:20 resolution timeout, two seconds later, from the same worker PID 2112934 — section 5b's own comment says the late reply arrives against a transaction id nginx no longer has, and the raw file confirms it, so counting the two as separate defects doubles one. (ii) `restnest-preview.service: Failed with result 'exit-code'` is **not a crash**: it is paired one line earlier with `Main process exited, code=exited, status=143/n/a`, i.e. SIGTERM from the known 06:24:30 restart, and the unit has been `active (running) … 10h ago` on Main PID 2137932 (`next-server (v16.2.1)`, 338.3 M) since. **But the inventory's section 6 filter (`error|warn|fail`) drops the `status=143` line that explains it**, so the report shows a failure with no cause — a second reporting defect in the same script, found and deliberately **not** fixed in this pass, because fixing section 5 and section 6 together would have made the commit unreviewable. (iii) Section 7's two `text/html` asset rows on `:443` are **not** the icon defect coming back: `nginx -T` puts `root /var/www/restnest-admin` on the `:443` block and no root on `:8443`, so `:443` is the *admin* origin and `:8443` is the *public* preview, and `/favicon.svg` and `/apple-touch-icon.png` are public-site assets — the 526-byte body is the admin `index.html`, which declares `/logo.svg` as its icon and that resolves correctly at `image/svg+xml` / 29,753 B. The genuinely red row is still `og:image` → `https://restnest.ca/restnest-pool-twilight.webp` **404**, which is #101 and needs written approval. One cosmetic trap: section 6 prints the Server Action error as `"NaNwN"` because its digit masking turns the real id `4a1w1` into `NaNwN`, so nobody should search the journal for the masked string.

**#94 is unchanged and still needs its 24 h.** Today's transport log holds 3,104 lines with 29 at `request_time >= 2 s`, 18 of which nginx retried an address, and the hourly table spans 00:00–17:00 — i.e. it is dominated by the **pre-resolver-fix** hours, so the day's 2.07-per-hour figure is not the post-fix rate and must not be quoted as one. The post-apply window (06:36:54→17:24) holds 9 `error.log` lines and 10 transport lines at `>= 2 s` across the hours 07, 08, 10, 11, 13, 15 and 17; at n=10 that is an interim observation only, and the sample runs to 06:37 CET on 2026-12-14. Section 6b's split is stable at 18 events today: A) nginx itself ≥2 s **6** (IPv6 named 0, nginx 499 **1**), B) nginx answered fast while the runner still waited **6**, C) no claim line within ±2 s **6**, with 9 aborts carrying a fresh-connection probe of which **7 were under 1,500 ms** (probe p50 651 ms, p90 4160 ms, max 4160 ms) — the same shape that pointed at a pooled socket rather than the path, which is what #107 removed.

## 2026-12-13 16:33–16:50 CET — the runner transport is live, and the journal's idle cadence is five minutes, not twenty seconds

**#107 is deployed to staging, and the proof that the new code is running is a field the old code cannot print.** The operator ran the copy-and-restart at 16:33:44 CET. `/usr/local/lib/restnest-content-runner/` went from two files to three and all three md5-equal the repo's — `run-drafts.mjs` `62c93e31d153688172fc502720d4b823`, `runner-core.mjs` `14e0a807e54c2cdd0bf6289568cd26e8`, `worker-transport.mjs` `d633aa8cf749d35ddf88a175c89fbd8c` — with the previous pair preserved at `/root/backups/runner-code-20261213T153341Z` (29,238 B and 22,677 B, both dated Dec 11 13:37, which is the measured "before" rather than an assertion about it). `systemctl show` reads `ActiveState=active SubState=running NRestarts=0 Result=success ActiveEnterTimestamp=Sun 2026-12-13 16:33:44 CET`. The first `runner_start` line carries **`connect_ceiling_ms=4000`**, and `grep -c connect_ceiling_ms` returns **0** in both backed-up files and **1** in the installed `run-drafts.mjs`, so that line is evidence of the new module and not of a config file. Three claims have been answered since the restart: **595, 527 and 510 ms**, all `claim_idle reason=queue_empty queued=0`.

**A correction to the "not verified" list, because the gap is narrower than it was written.** `peer=`, `transport=` and `timed_out_phase=` are emitted only on the three warn paths — `claim_transport_retry` (`run-drafts.mjs:244`, fields at `:251`), `claim_slow` (`:260`, `transport:` at `:264`) and the `tick_failed` handler (`:751`, fields at `:749`) — and never on a healthy `claim_idle`. Their absence from three clean polls is the expected output, not a missing signal, and the earlier note read as though a healthy poll were supposed to carry them. What remains genuinely unobserved is one thing: **whether the retry fires on a real dead socket**, which needs an ECONNRESET to happen. The queue was idle throughout, so no draft was interrupted by the restart.

**The cadence fact, recorded because it changes how the journal may be counted.** `claim_idle` appears every **five minutes**, not every twenty seconds. The loop still polls at `config.pollSeconds` (20 s — `run-drafts.mjs:757`), but `shouldLogIdle()` (`runner-core.mjs:530`, `everyMs = 300_000`) suppresses a repeat of an unchanged idle reason, and the observed gaps are 5 m 08 s, which is 15 × 20.5 s. Two cases are logged immediately: a *change* of reason, and any idle with `queued > 0` that is not `queue_empty`. So **the runner journal is not the poll census and must not be the denominator of a per-hour rate** — `restnest-transport.log` is, because nginx logs every claim under `location /admin/`. A rate taken from `claim_idle` lines would be out by 15×, which swamps the 3.41-versus-5.44 comparison #94 is arguing about. This predates the change: the same 5 m 08 s cadence is in the journal from 15:52 onward, before the restart.

**What is still not deployed.** The staging Worker at `7e2cfc7` (the D1 limit classifier) has no deploy on this box: no `wrangler deploy` log exists under `/root/scratch/`, and the only recent Worker gate run (`rn-deploy-gate-nulbyte2.log`, Dec 11 12:58) was `SKIP_DEPLOY=1`, verification only. It needs the operator's Cloudflare token, which is not read here. One negative finding came out of baselining that deploy: the probe suite was run read-only against the **current live** bundle and passed **54 `[ok  ]` / 0 `[FAIL]` / 0 `[warn]`** (`/root/scratch/rn-deploy-baseline-108.log`, closing line `all probes passed`, which the script prints only on the `FAILED == 0` branch) — the same suite passes unchanged before and after `7e2cfc7`, so **it carries no discriminator for the classifier** and a green post-deploy run will prove the bundle is not broken, not that the new code is live. Its rc was not captured because the run was backgrounded. *(That last clause was too strong and the 17:05 entry below corrects it: the probe suite still carries no discriminator, but the bundle's upload size does, and it was measured in both directions.)*

## 2026-12-13 16:58–17:05 CET — the staging Worker is deployed, and the bundle size turned out to be the discriminator I had said did not exist

**The deploy ran and is green.** The operator typed the token into the hidden prompt and `bash scripts/deploy-worker.sh` finished with **`rc=0`** — read through `${PIPESTATUS[0]}`, so it is the script's status and not `tee`'s. Log `/root/scratch/deploy-worker-108-20261213T155837Z.log` (7,076 bytes): **54 `[ok  ]`, 0 `[FAIL]`, 0 `[warn]`**, closing line `all probes passed`, identical in count to the read-only baseline taken against the pre-deploy bundle an hour earlier. wrangler **4.170.0**, `Total Upload: 222.39 KiB / gzip: 49.65 KiB`, **`Current Version ID: 34d8596b-a381-4667-b015-feeb22544abe`**, `new bundle answering after 0s`, and the binding table reads as intended — `ENVIRONMENT=staging`, `ALLOWED_ORIGINS` one host, `MEDIA_HOST=media-staging.restnest.ca`, `env.DB (restnest-staging)`, `env.restnest_staging_media`. No migration was needed; `7e2cfc7` touches `worker/src`, `worker/scripts` and docs.

**The correction, and the measurement that makes it.** An hour ago this file recorded that a green deploy run "will prove the bundle is not broken, not that the new code is live". That is true of the *probe suite* and wrong about the evidence available, because the upload size discriminates and can be measured in both directions. The before side was built rather than assumed: `git archive 2cf9fb5 worker` into a scratch tree — which contains **no `d1-error.mjs`**, its `worker/src` listing 16 files without it — dry-run with **wrangler 4.169.1**, rc=0, gives `Total Upload: 218.13 KiB / gzip: 48.50 KiB`, `index.js` 223,367 bytes, sha256 `120cde4c…`, and `grep -c database_limit_exceeded` = **0**. The after side is the dry-run bundle already on the box from 15:18:35 CET: `index.js` 227,731 bytes, sha256 `b30a27f7…`, that grep = **1**. The deployed bundle reports **222.39 KiB / 49.65 KiB** — equal to the new code's number to the decimal, and 4.26 KiB / 1.15 KiB gzip above the old one, with the *same* wrangler version (4.169.1) behind both sides of that comparison while the deploy itself ran 4.170.0. So the size match is not an argument that the numbers happen to agree; the counterfactual exists, was built, and differs.

**What is still not proven, and it is the half that matters.** The classifier's *behaviour* in production. No limit event has occurred since it landed, and exhausting a daily allowance on purpose is not a way to test it. So the 503 / `Retry-After: 60` / `database_limit_exceeded` contract rests on 196 Worker tests and on that string being present in the bundle — not on a live response. **Two of #108's items stay open and both still need the operator's Cloudflare token** — recording the account's actual D1 plan usage, and finding what consumed the allowance; `npx --yes wrangler@4.169.1 d1 info restnest-staging` is the read that would start the second, and nothing in this repo records the account's plan limits, which is why both limit events were unpredictable. They are named rather than numbered because `KNOWN_ISSUES.md` carries two separate (1)/(2)/(3) enumerations for this entry — what the event *was*, and what to do next — so a bare number names neither, and a bare number is how the three documents had begun to disagree about which item was the one that landed. This entry's own numbering follows the tracking task (its item 1 is the classifier, which is what deployed); `KNOWN_ISSUES.md` numbers the same fix as item (2) of its follow-up list.

**One harness trap, recorded because it is the same family as the last two.** The first grep of the before-bundle printed `rc=0` with no matching file, because the `rc` came from `head` at the end of the pipe and not from `grep` — a pipeline reports its last stage, which is the same mistake as `cmd | tee log; echo rc=$?` reporting `tee`. The form that cannot lie captures the count into a variable and echoes it (`n=$(grep -c … || true); echo "$n"`), which is what the numbers above are.

## 2026-12-13 ~16:05 CET — the runner stops guessing where its time went, and stops keeping sockets

**#107's runner-side half is landed in code: one round trip, one fresh socket, and the phases attributed on the request that actually failed.** New `scripts/content-runner/worker-transport.mjs` replaces the global `fetch` that every Worker call went through, on `node:https` with `agent: false`. Three things `fetch` could not do, all measured in this runner's own journal on 2026-12-13 rather than assumed: it reported **one number** for a round trip that may have spent it in DNS, TCP, TLS or waiting for the first byte, and getting phases at all required a *separate* socket probe afterwards — which opens its own connection and therefore measures the path rather than the request that failed; it **pooled**, and a peer that closed an idle keep-alive connection produces `read ECONNRESET` on the next reuse (13:53 UTC: `ms=517 cause="read ECONNRESET"` while a fresh-socket probe of the same path took 365 ms total — the socket was dead, the path was not, and because a claim is a POST undici does not retry it, so the error went straight to the queue and cost a 40 s backoff); and it could not say **which address family** it used, because the `via=` field printed the resolver's whole answer list rather than the socket.

**`agent: false` removes the pool instead of managing it.** There is nothing to recycle because nothing is kept. The cost is one TCP+TLS handshake per request — measured 24–48 ms on this path against a 20 s poll interval, about 0.2% of the budget — in exchange for a whole failure class. This was a decision made against a measurement rather than a preference: `undici` is not resolvable on the box and node's global `fetch` does not validate a `dispatcher` option, so pooling cannot be controlled without adding a dependency, and `agent: false` additionally delivers the two things `fetch` never could.

**A socket deadline now sits under the request ceiling, and a new journal field names the family.** `RUNNER_TRANSPORT_CONNECT_TIMEOUT_MS` (default **4000**, clamped 500–30000) covers DNS+TCP+TLS as one phase and is far under the 10 s claim ceiling, so a socket that never arrives is reported as one instead of eating the whole request; `timed_out_phase` says which of `connect`, `tls` or `ceiling` fired, and TCP-up-but-TLS-unfinished is reported as `tls` rather than `connect`. `peer=<family>/<address>` is captured on the socket's `'connect'` event — it has to be, because a destroyed socket's `remoteFamily` reads `undefined`. The runner resolves `staging.restnest.ca` on its own, independently of the nginx IPv4 pin: measured 2026-12-13, `dns.getDefaultResultOrder()` is `verbatim`, `getent ahosts` lists the two AAAA records ahead of the two A records, and three real requests all landed on IPv6. That is not a defect — all three answered in 92–235 ms — but the journal could not show it, and a family attribution is the difference between "the path is lossy" and "the path is lossy over IPv6", which have different fixes. Happy Eyeballs stays on (node 24: `net.getDefaultAutoSelectFamily()` true, 250 ms attempt timeout), so a black-holing family costs about a quarter of a second rather than the ceiling, which is why 4 s is generous rather than tight.

**The retry is a decision in a tested module, not a loop in the driver.** `shouldRetryTransport()` in `runner-core.mjs` allows exactly one immediate retry, and only for a failure that spent at most half the ceiling: 517 ms of 10 s is a dead socket, 9 s is a slow or gone path and retrying doubles the stall. Half the ceiling is stated in the code as a judgement rather than a measurement, because nothing in the journal separates the two at any other threshold. Repeating a claim is safe even when the first attempt reached the Worker — the Worker marks the job running at claim time, so a lost response cannot produce a second generation of the same topic — and `65ae5f8` already stopped counting an attempt for a claim whose response never arrived. `run-drafts.mjs` cannot be loaded by a test (it calls `main()` on import), so keeping the rule in `runner-core.mjs` is what makes it testable at all.

**The bug this pass found in itself, and the control that now prevents it.** `install-runner.sh` copies a fixed list of files out of the repo into `/usr/local/lib/restnest-content-runner/` and the service runs from there, because `/root` is not traversable by the service user. `worker-transport.mjs` was added to `run-drafts.mjs` without being added to that list — which would have installed a runner that **cannot start**, failing with `ERR_MODULE_NOT_FOUND` at its next restart, with the queue left unclaimed and nothing in any log until the drafts went late. The list is now one array (`RUNNER_CODE_FILES`) read by both the presence check and the copy loop, and a test derives the imports out of `run-drafts.mjs`'s source and asserts every one of them is on it. **This is the kind of bug a code review misses and a restart discovers**, so it is gated rather than merely fixed.

**Verification, and what is not claimed.** `node --test scripts/content-runner/*.test.mjs`: **49 tests, 49 pass, 0 fail, rc=0** on three runtimes — node 26.14.0 on the workstation, node 24.23.0 on the VPS (`/root/scratch/rn-runner-tests-107-node24.log`, 3,985 bytes), and **node 22.24.0** on the VPS (`/root/scratch/rn-runner-tests-107-node22.log`, 9,608 bytes) because CI pins 22 and a green local suite on a newer runtime proves nothing about it. No container runtime exists on the workstation, so node 22 was verified by downloading the official tarball into `/root/scratch/node22` rather than by building an image. `run-drafts.mjs --help` with three disposable env values: **rc=0**, 22 lines, and the new variable documented (`/root/scratch/rn-runner-help-107.log`) — which also proves the whole import graph resolves. Two negative controls, both run and both reverted with md5 equality: injecting `fetch(` into `workerRequest` fails the structural test with *"a pooled fetch is the failure class this replaced"*, and removing `worker-transport.mjs` from `RUNNER_CODE_FILES` fails with *"worker-transport.mjs is imported by run-drafts.mjs but never installed"*. A sixth CI job, `content-runner`, runs these tests on node 22 — they had **no gate at all** until now, which is how the installer list went stale. `scripts/content-runner/dry-run-installer.sh` was re-run after the `RUNNER_CODE_FILES` change because it drives the real installer through both shapes: **42 `[ok  ]`, 0 `[FAIL]`, rc=0** (`/root/scratch/rn-dryrun-installer-107-20261213T150709Z.log`, 3,541 bytes) — the 31 checks recorded in the 2026-12-04 entry are that day's count, not a current one. CI confirms the push at the job level: run **49126027285** on `d005d2952d08e93a1340d4d74b36ef39b085b4ed` is **completed/success**, **6 jobs, 53 steps, 0 non-success** (`/root/scratch/rn-ci-jobs-107.json`, read with `scripts/ci-jobs-summary.py`, which exits 1 on a body that parses to zero jobs so a rate-limit page cannot read as green), and the job that did not exist yesterday is in it: *Content runner — unit tests, installer file list*, 7 steps, `success`.

**Three things the test suite got wrong first, recorded because they are the reason it is shaped the way it is.** Four of its tests built their options without `modules` and therefore opened **real sockets** to a `.example` host instead of failing; they failed loudly here, but on a box with a route somewhere the same omission would have made the suite depend on the network, so every request now goes through a `run(modules, overrides)` helper that takes the modules as its first argument and makes the omission inexpressible. The `happy()` script delivered a response without emitting the socket events, so `peer` was never written and the test asserted against a field that did not exist. And the fake module handed back a `callback` argument that the real module never receives — `workerTransportRequest` calls `lib.request(options)` with no callback and listens on `request.on('response')` — so a test written against it would have been testing a contract the module does not have. The module itself also changed from throwing synchronously to being `async`, because a transport that throws sometimes and rejects other times is a trap for the next caller who writes `.catch()`; `assert.rejects` is what caught it.

**Not verified, and stated plainly:** the runner has **not** been restarted, so no live journal line carries `peer=`, `transport=` or `timed_out_phase=` yet — those fields are proved only by the injected-fake tests. The installed copy under `/usr/local/lib/restnest-content-runner/` is still the previous code, and that is now a measurement rather than an assertion: at 16:12 CET that directory held exactly two files, `run-drafts.mjs` (29,238 bytes) and `runner-core.mjs` (22,677 bytes), both dated Dec 11 13:37 — **no `worker-transport.mjs`**, which is the omission in its installed form, and the unit's `ExecStart` still points at the `run-drafts.mjs` that imports a module absent from the directory it runs from. Updating it plus restarting the service needs the operator. Whether the retry actually fires on a real dead socket is unobserved: the ECONNRESET that motivated it happened once.

## 2026-12-13 ~15:00–15:25 CET — the D1 limit finally has a name, and the classifier fails closed

**#108 item 1 is landed: a daily-limit failure is no longer the same string as a broken query.** Two layers were destroying the evidence before anyone could read it. `worker/src/adapter.ts` turned whatever D1 said into `new Error('D1 query failed')` and dropped `result.error` on the floor; `worker/src/public-rows.mjs` then turned that into a fixed body with no message at all. So on 2026-12-13, when every public D1 read returned `500 {"error":"query_failed"}` for about ten minutes and cleared on its own, "over allowance" and "the table is gone" were indistinguishable to anyone without the operator's Cloudflare token. New `worker/src/d1-error.mjs` classifies the failure, the adapter keeps the text, and every `query_failed` site — the three admin reads, `contentError()`, `/api/tables`, the seven public routes and the router catch-all — now answers a classified limit with **503, `Retry-After: 60`, `{"error":"database_limit_exceeded"}`** and a `console.error` the platform captures. Public bodies carry the code and no message, so RN-S2 still holds; admin and content bodies carry both.

**The repo already contained the exact wording, and it had been observed on this account.** `docs/database/D1_STAGING.md` has recorded since 2026-12-03 that `/auth/login` returned `500 D1_ERROR: Your account has exceeded D1's free tier daily row write limit` when the bulk import exhausted the account-wide daily write quota. That is the same sentence Cloudflare publishes for the read counter, which turns the classifier's pattern list from a guess into a match against something this account has actually produced. It also settles a shape question by inference: the response carried the *raw* D1 text, and the adapter's `run()` guard has been in place since `9ad74ef` (2026-12-01), so had the failure arrived as `{ success: false, error }` the route would have reported `D1 statement failed`. It arrived as a **thrown** error. `errorDetail()` reads that shape first and the returned shape second, so the behaviour does not depend on which one the runtime uses — but the first is the one expected here.

**Failing closed is the load-bearing decision, and a storage limit is deliberately excluded.** Matching too little leaves today's behaviour: a 500 that now at least carries the real D1 text. Matching too much would turn a missing table or a bad column into a 503 that says "try later", which is worse than the bug because it hides something that will never fix itself. A bare `D1_ERROR` prefix is excluded for the same reason — it prefixes every D1 error including our own. Storage exhaustion is excluded because the row counters reset at midnight UTC and storage does not, so a `Retry-After` there would be a lie and would invite a client to retry forever against a condition nothing can clear. Eleven near-miss strings are asserted unrecognised in the test file.

**Two controls make the fix un-losable, and a negative control proves they bite.** `worker/scripts/d1-error.test.mjs` adds 17 tests (**196 for the whole Worker suite, all passing, rc=0** on both the Mac and the VPS at node 24). One asserts that every line containing `publicQueryError()` is preceded by the guard *and* that the count is exactly seven, so an eighth public route cannot be added without it; another asserts the adapter routes all three failure paths through `d1FailureText` and uses `find` rather than `some` on a batch, because `some` answers "did any fail" and discards the element carrying the text. Running the same 17 tests against the pre-change `index.ts` and `adapter.ts` pulled from `HEAD` **fails 5 of them with rc=1**, so they detect the absence of the fix rather than merely passing. A behavioural check of the adapter itself (`/root/scratch/rn-adapter-behaviour.mjs`, node 24 type-stripping, md5 `6a40dc4b14d10f01d98206fc8167f30e` both sides) drives all three failure paths and both success paths with a fake binding: **6 groups, all assertions passed, rc=0**. It is not committed because CI pins node 22, where importing TypeScript needs a flag the committed suite cannot rely on.

**One gap fixed in passing, because the comment had already promised it.** The router catch-all said *"The code stays for the operator's own logs"* and no line wrote to any log — a public route that threw left nothing behind but a bare 500 and no way to find out why. It now writes `console.error('[restnest] unhandled public route error:', errorDetail(error))` while still returning `{"error":"internal_error"}` with no detail, and a limit that reaches it gets the 503 rather than landing as `internal_error`.

**Verification, and what is not claimed.** `tsc --noEmit` on the Worker: **rc=0, zero lines of output** (`/root/scratch/worker-tsc-20261213T1519.log`). Wrangler bundle dry-run: **rc=0**, 222.39 KiB upload / 49.65 KiB gzip, and the bundle contains `database_limit_exceeded`, `Retry-After` and the new log strings. Not claimed: no limit event has occurred since the classifier landed, so what it matches in production is unverified; the 503 and the 60 seconds are this Worker's choice, not a platform contract, since Cloudflare documents no status or error code for the failure. **#108 items 2 and 3 stay open and blocked on the operator's token** — the account's actual usage is recorded nowhere in the repo, which is why both events were unpredictable, and the unindexed `ORDER BY display_order` is conditioned on measured usage rather than added on a guess.

## 2026-12-13 07:12–07:26 CET — the residual stall is lost SYNs on the wire, and two probes nearly said otherwise

**The question this session left open was what the remaining ~1 s claim-poll stalls actually were. The answer is packet loss, measured rather than inferred, and it is not a software fault.** `scripts/rn-tcp-handshake.sh` opened **320 bare TCP connections** to the two addresses the Worker resolves to — no TLS, no HTTP, so the number it prints is the same quantity nginx logs as `connect_time`. Twelve of them were slow and **every one fell between 1.004 s and 1.059 s**, against a p50 of 0.005–0.008 s and a p95 no worse than 0.043 s. A cluster pinned one second above zero is a single lost SYN recovered by the kernel's initial retransmit (`TCP_TIMEOUT_INIT` is 1 s). It is not congestion, not a slow Worker, and not the TLS handshake — the earlier note in KNOWN_ISSUES called this class "a ~1 s TCP/TLS handshake" and that phrasing is corrected, because `header_time` only tracks `request_time` since the request cannot begin until the connect finishes.

**The second depth is what produces the retry class, and matching the two rates closed a loose end.** Two of the fifteen slow connects in the control run took **2.024 s and 2.042 s**: two SYNs lost in the same burst. `proxy_connect_timeout` is 2 s, so nginx abandons that address, logs `upstream_status=504` for the attempt, and tries the other A record — which is exactly the two RETRY lines in the post-fix window, e.g. `07:00:22 request_time=2.484 connect_time=-, 0.017 response_time=2.003, 0.481 upstream=172.67.159.208:443, 104.21.81.117:443 upstream_status=504, 200`. Two deep losses in fifteen against two retries in fourteen slow lines is the same rate, and it explains why a ~3.75% per-packet loss produced retries at ~1.2% without invoking independence: **the losses arrive in bursts inside one attempt.**

**Two probes gave a confident wrong answer and are recorded for that reason.** `ping -c 100` reported **8% loss to `172.67.159.208` and 0% to `104.21.81.117`** — the exact inverse of the TCP measurement, because Cloudflare's edge polices ICMP. Anyone stopping at ping would have named the wrong address and the wrong cause. And the first version of `scripts/rn-tcp-control.sh` measured each destination in its own block, producing rates that rose monotonically through the run (0, 0, 2, 7, 6, 11, 10) — which is what a loss burst looks like when only the late targets are inside it. Interleaving round-robin, so all seven destinations share one ~97 s window, gave self 0/100, `8.8.8.8` 0/100, `9.9.9.9` 0/100, `1.1.1.1` 3/100, `github.com` 2/100, **`104.21.81.117` 8/100**, **`172.67.159.208` 7/100**. The edge is worse than the other destinations in that window; the *shape* is identical everywhere, so the fault is the path and not Cloudflare's software.

**Nothing on this path is left to fix, and the structural cost of the IPv4 pin is now measured instead of assumed.** nginx already retries onto the other A record and both retries answered 200; the Worker answered 200 on every line of the 163-line window, which held **5xx=0** and **ipv6=0**. What remains is that every claim poll opens a fresh upstream connection and therefore pays the handshake every time — and `keepalive` works only inside an `upstream` block, which a variable `proxy_pass` with a `resolver` cannot use. #109 removed the pin's in-band lookup; the loss of connection reuse is its other price. One judgment call was left untouched: `proxy_connect_timeout` at 3 s would let the kernel finish its own retransmit (2.03 s instead of 2.4 s, and no 504 in the log) but would make a genuinely dead address cost 3 s. #98 chose 2 s deliberately and this evidence does not argue for reversing it.

**The sampler found a bug in itself on its first run, in the bug class this repo has already been bitten by.** `scripts/rn-window-sample.sh` died with `ValueError: could not convert string to float: '-,'` — it converted `connect_time` straight to float, and that field can be `-`, `-, 0.017`, or a list of attempts. The fix keeps the raw string and parses only the attempt it means, which is the same rule already recorded for `connect_time == "-"` missing every multi-attempt line. A window count from a script that crashes on the interesting rows is worse than no count.

**A second sample twenty minutes later is what turns the shape into a finding.** Re-running the identical window at 07:31:11 CET returned **220 lines** instead of 163 and **exactly the same counters** — `>=1s=14 >=2s=3 retried=2 slow-connect=9 ipv6=0 5xx=0`. The 57 requests logged between 07:11 and 07:31 contained no slow request at all; every one of the fourteen falls inside 06:44:20–07:09:51, a 25.5-minute span with clean air on both sides. That is the burst the TCP control showed, now visible in production traffic rather than in a probe. It also fixes how #94 has to be read: a 24 h average will be dominated by however many episodes land inside it, so the episode count and its spans belong next to the per-hour rate. Over the full 54.1 minutes the `>=2 s` rate is **3.33/hour**, against 3.41/hour post-fix and 5.44/hour untouched, and at n=3 neither can be separated from the other (λ=3.08 gives P(X≥3)≈0.58, λ=4.91 gives ≈0.90). No improvement or regression is claimed.

**And the restart twelve minutes before the reload was not a crash.** The runner's 06:24:30 CET restart was flagged earlier as unexplained, which matters because an unexplained restart adjacent to a config change is exactly what would make a before/after comparison worthless. The journal answers it: `Stopping restnest-content-runner.service`, the runner's own `runner_stopping signal=SIGTERM` and `runner_stopped` at 06:24:40, `Deactivated successfully`, `Started` at 06:24:42 with a fresh `runner_start … poll_seconds=20 max_jobs=1 claim_ceiling_ms=10000`, and `systemctl show` reporting **`NRestarts=0`** and **`Result=success`**. That is an explicit `systemctl restart`, not a failure, and the new process answered its first claim in 582 ms. Recorded and left alone — whose shell history ran it is not something to go looking for.

## 2026-12-13 06:36–07:00 CET — the resolver fix is applied, and the script that applied it failed by succeeding

**Applied 06:36:54 CET.** The operator ran `APPLY=1 bash scripts/harden-worker-resolver.sh`; the fallback nameserver answered on all three probes (18 ms, 0 ms, 12 ms) before anything was written, both site files took `resolver 127.0.0.53 195.179.224.53 valid=300s ipv6=off;` with `resolver_timeout 1s;`, `nginx -t` passed, the reload reported `active`, and `nginx -T` — the config actually loaded, not the files — showed resolver(new)=2, resolver_timeout=2, 30 s form left=0, variable `proxy_pass`=10, literal=0. Backup `/root/backups/worker-resolver-20261213T053654Z`; log `/root/scratch/resolver-apply-20261213T053654Z.log`. All seven route assertions passed on the first try and 25 probes produced 26 transport lines with **0 IPv6 upstreams**, so the pin did not regress.

**The script aborted one line before its own footer, and the healthy runner is the only reason it noticed.** Its closing check pipes `journalctl -u restnest-content-runner` into `grep -aiE 'tick_failed|fetch failed|timeout'`; `grep` exits 1 on no match, and a runner that is *working* produces no match, so under `set -euo pipefail` the success case terminated the script. The log is 39 lines and stops at `==> verify: the claim route answers`. Two separate things hid it: every assertion before that line had already passed, and the echoed `rc=0` belonged to `tee`, because the command was piped — `cmd 2>&1 | tee log; echo rc=$?` reports the pipe's last stage. Four pipelines carried the same shape (the 25-probe `curl` loop, the `grep -o 'upstream=…'` histogram, the claim-route `grep -F | awk | wc -l`, and the journalctl one) and all four are guarded now; a local harness reproduces both directions — unguarded `rc=1` with no footer, guarded `rc=0` with the footer — and re-running the fixed script against the applied config is refused by its own guards with `rc=1`, in dry-run mode, so nothing was reloaded.

**Verified independently, and the class it was meant to remove is gone.** In the `/admin/` population for 06:37:00→06:59:59 — 129 lines over four distinct paths, and `/admin/` is the *only* location the timed transport log covers, which is worth knowing before reading any absence as evidence — the window reads `n=129  >=1s=8  >=2s=0  retried=0  5xx=0  ipv6=0`, `error.log` carries **0 lines from 06:37 onward** with its mtime still at `06:22:56`, and today's pre-reload lines contain six `>=2 s` entries, two of them terminal (`05:04:25 status=504 … connect_time=-, - response_time=2.002, 2.002`, both addresses burning the connect timeout; `05:14:49 status=499 … response_time=2.001, 0.723`) and four of the retry class. What is left after the change is a different fault with a different signature: every slow line now has `connect_time ≈ request_time` with `header_time == request_time` and status 200 — a ~1 s TCP/TLS handshake to Cloudflare's edge. A paired 15-probe batch puts the same split on the client side (client max `1.094740s` vs origin max `request_time=1.047 connect_time=1.024`), so the client leg contributed ~0.05 s here; the runner's ~5 s client-leg gaps are therefore intermittent, not constant, which narrows #107. That same data closes a question that had been left open: `proxy_connect_timeout` stays at **2 s**, because three of the four 1–2 s lines connected in 1.011/1.067/1.089 s and answered 200, so a 1 s ceiling would convert successes into retries.

**A window filter that quietly returned the whole file, caught by cross-checking it.** The same measurement first came back as "2 DNS errors since the reload" from `awk -v b="2026-12-13 06:36" '($1" "$2) >= b' /var/log/nginx/error.log` — which returned 17 lines, the entire file, and matched `02:33:20` and `02:33:22`, four hours *before* the reload. The identical program in an isolated `BEGIN` block compares correctly (`typeof(b)=string`, result `0`), and on a three-line test file it filters correctly, so gawk and the comparison semantics are not the culprit; what differs is only what survives the ssh quoting, and that was not isolated. Three quoting-independent methods settle it instead — `stat -c %y` (mtime `06:22:56`), `tail -1` (newest line `06:22:56`), and `grep -cE "^2026-12-13 06:(3[7-9]|[4-5][0-9]):"` (`0`) — and re-running the transport window with a grep-anchored prefix instead of an awk threshold grew it from the 77-line snapshot to 129 lines with `>=2s=0` still holding. **The conclusion survived the method change; the number did not.** `staging-error-inventory.sh` is unaffected — it filters on status and path shape, never on a timestamp window.

**The apply run's one outlier is not the resolver's.** `warm 200 2.143838s` on `/health`, immediately after `cold 200 0.116397s`, cannot be a cold lookup — that would make the *first* probe slow — and `/health` has no origin-side timing at all because `location = /health` does not match the `/admin/` prefix that carries the timed log. Twenty fresh `/health` probes give `min=0.088 median=0.124 p90=0.198 max=0.331` with no outlier. One 3.505 s `/admin/counts` probe in the same batch never paired with an origin line ≥2 s, so its cost was on the Cloudflare/client leg.

**Production `restnest.ca` was not touched**: no DNS, data, Worker or deployment change, and the resolver edit is confined to the two staging nginx site files on `vmi3794435`.

## 2026-12-13 02:33–02:57 CET — the IPv4 pin was measured for what it removed, not for what it added

**The reload got checked for success and not for cost, and the cost turned up two hours and fifty minutes later.** `scripts/force-ipv4-worker-upstream.sh` moved the Worker name into a variable so that `resolver ipv6=off` would be consulted per request, and its own header reasoned that `resolver_timeout 3s` bounded such a lookup so "a DNS stall cannot become a new failure mode". At 02:33:20 CET the box disagreed: `error.log` recorded `restnest-staging-api.restnest.workers.dev could not be resolved (110: Operation timed out)` on `POST /admin/content/jobs/claim`, two seconds later `wrong ident 25148 in DNS response …, expect 17958` — the abandoned query's reply arriving after nginx had dropped the transaction — and `access.log` shows that same poll answered **502**. The transport line localises it completely: `request_time=3.003 connect_time=- upstream=- conn_requests=1`, three seconds spent on a lookup and no socket ever opened. The bound held; the failure mode arrived anyway, because a bound on a wait is not the same as not waiting.

**Counting the class across the archives is what makes it the change rather than the box.** `could not be resolved` and `wrong ident` appear **0 times** in `error.log.1` and in every rotated `error.log.N.gz` (182 historical lines reaching back to Dec 04) and **1 + 1 times** in the 2.9 hours after the reload. The resolver itself is not the suspect: `dig` through the stub answers in 0–1 ms and through systemd-resolved's own upstreams (`195.179.224.53`, `209.126.15.53`, read from `resolvectl status`) in 0–14 ms, and `systemd-resolved` logged nothing for 02:25–02:40. A variable `proxy_pass` re-resolves when `valid=30s` lapses, and the request that triggers it waits — so a single lost UDP exchange, roughly once per 1,500 lookups, became a failed job claim. The queue behaved: `claim_slow ms=8119 status=502` then `tick_failed … retry_in_seconds=40`, next poll fine, no wedge.

**The more uncomfortable finding is the rate, which contradicts the number this session has been quoting.** Recounting the whole post-reload window on one anchored rule (23:43:55 → 02:57:36, 552 claim polls, 11 at ≥2 s) gives **3.41/hour**, not the 1.0/hour IPv4-only floor the family split predicted: eleven events against a λ of 3.23 is p≈0.002, so the floor is rejected, while the untouched 5.44/hour (λ=17.6) survives the same eleven at p≈0.07 — a ~37% reduction, suggestive, not a floor. Naming each stall's shape says why: **seven** of the eleven read `connect_time=-, <n>` — the first IPv4 address timed out at the 2 s connect timeout, nginx retried the other A record, connected in 9–1,080 ms and returned a **200 after 2.4–3.4 s** — one connected slowly but within budget, two were the Worker taking 6.6 s and 7.8 s on sockets that connected in 17 ms and 309 ms, and one was the DNS 502. The pin removed the address family, which it did: no IPv6 upstream appears anywhere in the window. It did not remove the fault, because this box's connects to Cloudflare's edge fail on IPv4 too. (The rule that produced the first sample was itself wrong: a `HH:MM:SS`-only comparison across the midnight rotation pulled 45 rows of the previous day into the window, which is how 46 polls became 92. Both segments are date-anchored now.)

**Five of those eleven are invisible to any error count.** A 200 that cost 2.4 s appears in no status histogram, and `staging-error-inventory.sh` had a matching hole: its family table tested `connect_time == "-"`, so the retry-recovered lines — whose first token is `-` followed by a second attempt — were never counted as stalled. On the same log the section now reports 7 stalled lines where it reported 2, plus a ≥2 s count, a retry count and a per-hour rate, and a new **5b** counts the DNS class per rotated file and joins the failing request to the status its client actually received.

**Prepared and rehearsed, awaiting the operator's reload** *(applied the same day — see the section above; kept here as the record of what was prepared)*. `scripts/harden-worker-resolver.sh` sets `resolver 127.0.0.53 195.179.224.53 valid=300s ipv6=off;` with `resolver_timeout 1s;` — a nameserver to fall back to (worst case ~2 s, below the stall window, so the runner's 10 s ceiling is never spent on DNS) and tenfold fewer in-band lookups. It refuses to write a fallback it has not seen answer, and both dry runs exited 0 (`/root/scratch/resolver-dry-20261213T0253Z.log`, `resolver-dry-20261213T0256Z.log`): candidate config validated by `nginx -t`, backups restored, both live files afterwards md5-equal to their backups (`254aad998fd2f3c47b02c03b53795ee0`, `2f5c1f0fbe0e5e45af33320bb20b2461`) and `nginx -T` still showing the 30 s form. Its cost is stated rather than buried: the A record's own TTL is ~150 s, so `valid=300s` can hold a moved POP for a few minutes, traded against a 502 rate of about one per three hours.

**Landed and green:** `3ed8b66` carries the resolver script (md5 `13cd7b0b3b6054b6a2696bca340a3834`), the inventory’s section 5b and section-4 counters (md5 `ed38cece9cf9e59a31aed7b33497274a`) and the corrected rate across all three docs — run `49054305000`, 5 jobs / 46 steps, every step `success`. **It took a bug in the poller to confirm any of that:** the first poll printed `try 1: 0 |` and “settled”, because the guard compared the rendered sample against the literal `"0 |"` while an empty list renders as `"0 | "` with a trailing space. Fixed in `edacabd` (run `49054583559`, green) — the count is compared numerically, an empty or unparsable body retries, and a green settle now requires every run token to end `/success`; proven both ways on the box (an sha with no runs exits 1 after burning its attempts, a real one reads `in_progress` before settling). `3263dbe` stays green at run `49052608582`.

## 2026-12-13 — the post-apply smoke check found the public site reading nothing

**The sweep's verification step is what caught this, which is the argument for verification steps.** Thirty minutes after the IPv4 reload, the routine four-surface smoke check returned `/health` 200, `:8443` 200, media-host 404 (correct) — and **`/api/properties?limit=1` → 500**, where the apply's own probe had logged that same URL as 200 at 23:46. `access.log` puts the onset between **23:46:00 (last 200)** and **00:11:08 (first 500)**, and the body is the Worker's `{"error":"query_failed"}` (`worker/src/public-rows.mjs:124`), which is the deliberately detail-free public error RN-S2 introduced.

**Ruled out, in order, by measurement rather than by argument.** It is not nginx and not the address family: the identical request **straight to `restnest-staging-api.restnest.workers.dev`** returns the same 500, and three consecutive attempts landed on two different Cloudflare colos (`…-FRA`, `…-CDG`) with the same result. It is not a dead binding: `/health` answers `{"ok":true,"service":"restnest-staging-api","environment":"staging"}`, the runner's `POST /admin/content/jobs/claim` answers 200 every ~21 s, and **`/api/tenant-content/home` answers 200 `{"rows":[]}`** — the load-bearing one, because `getTenantContent` has no `try` of its own, so a failed statement there would fall to the route-level catch at `index.ts:3476` and read `internal_error`; a 200 is proof that `env.DB` is bound and that D1 is replying. It is not a deploy: the three commits since the reload are docs, CI's five jobs are install/build/lint/typecheck/dry-run only, no `wrangler` line exists in the shell history, no unit or timer on the box touches D1, and the access log between 23:46 and 00:11 holds nothing but my probes, scanner `POST` 405s and the runner's claims — so no traffic on this box burned a quota either. Production `https://restnest.ca` is a clean `200` / 186,883 bytes and does not use this Worker.

**What is left is table-scoped.** `properties` (at `limit=1`, at `limit=0`, with every `include` value, and for a **nonexistent slug** — which must reach `if (!row) return 404` before any relation query), plus `experiences`, `blog-posts`, `locations`, `amenities` and `seo-settings`, all fail; `tenant_page_content` and the content-queue tables do not. A missing relation returns "no rows", not an exception, so this is the D1 statements themselves failing for six named tables. Quota fits worse than schema drift for exactly that reason — a quota that trips `SELECT * FROM "locations" ORDER BY rowid DESC LIMIT 20` should also trip the queue's statements.

**The two tests that settle it, and what must not be done meanwhile.** (a) A re-probe after **01:00 CET / 00:00 UTC**, when D1's daily counters roll over — recovery there reopens the quota reading. A 5-minute-interval watch is running for that. (b) One read-only statement with the operator's token, which is also the only way to see the D1 error text at all (RN-S2's point is that anonymous callers cannot): `… npx wrangler d1 execute restnest-staging --remote --command "select name from sqlite_master where type='table' order by name"` — the presence or absence of `properties` answers it in one line. Meanwhile: **no re-import and no restore.** `convert-csv-to-d1.js` and the migration files would overwrite the current state, and until the cause is known that is a data decision rather than a repair — which is also why this is documented before it is fixed. Recorded as an open P0 for staging in `KNOWN_ISSUES.md` §"Staging error surface".

**It recovered with nobody doing anything, and that is the actual finding.** `access.log` bounds the outage exactly: last observed 500 at **00:21:34**, next request for the path — **02:36:10** — returns **200 with real rows**, and in that 2 h 14 m window no deploy, no config change and no D1 statement left this box. `/api/locations` and `/api/amenities` are 200 again and the `:8443` homepage no longer contains "No properties". So the schema-drift reading above was wrong, and the reasoning that produced it is worth keeping: it was the *0-row control succeeding while every row-returning read failed* that made a missing table look tidy, and the quota alternative was dismissed because a quota that trips `SELECT * FROM "locations" LIMIT 20` should have tripped the queue too. Whatever the precise counter, the failure is **capacity-shaped, self-clearing, and invisible from here** — `error.log` never moved, because nginx completed every one of those requests normally in 0.2–0.4 s and the Worker answered with a well-formed 500. **The recovery is sustained, not merely observed once.** A detached watcher sampled the same path every 5 minutes from 02:35 to 03:05 CET and printed `200 {"rows":[…]}` on all eight attempts (`/root/scratch/d1-watch-20261213T013536Z.log`), and the 03:02 inventory pass reads 200 on every path in section 7b, with the absent slug still answering a well-formed 404. One caveat that section 7b exposes on the way: `/api/locations` returns 200 with **zero rows** — the table exists in `0001_initial.sql` but was never imported, and no app calls it, so an empty dataset and a missing table are two different quiet failures. 

The three responses that make the next one cheaper to see are in `KNOWN_ISSUES.md`: section 7b probes the paths on both hosts, the Worker should stop flattening a quota failure into the same `query_failed` shape as a missing table (`adapter.ts:17` → `public-rows.mjs:124`, in-repo and sim-testable), and the account's D1 plan limits — the number that would have made this predictable — are recorded nowhere.

**The Next cache makes the outage look smaller than it is.** Re-checking the preview on the same path that served 99,912 verified bytes for #100 hours earlier: `/` 200 / 108,675 B carrying "No properties", but `/properties` 200 / 1,367,156 B and `/management` 200 / 99,504 B with the correct `<title>` — those two are prerender/ISR bytes written while D1 still answered. So a spot check of any cached route reads "fine", and only a route that revalidates shows the fault. Checking the API rather than the page is the only version of this that does not lie.

**Landed and green:** `e0ec96e4976b5a2cd83993c967bd69af7649badf` — 4 files (three docs + the inventory), pre-commit guard `4 file(s), 0 finding(s)`, run **`49039718137`** `completed`/`success` with 5 jobs / 46 steps and every step `success`. `scripts/ci-poll.sh` is added in the same pass: the same API query had twice failed by being smuggled through an ssh command line (nested quoting eats one level each time, and a zsh attempt died with `unmatched "`), so it is now a file that takes `SHA=` and treats an empty sample as "retry", because a rate-limit body and a no-runs body look identical from the outside.

## 2026-12-12 — staging error sweep: 950 4xx/5xx lines today, 790 of them somebody else's traffic

**The ask was "there are lots of errors in staging"; both halves are true and they pull against each other.** Staging does have errors, and most of what the logs show is not staging's doing. `scripts/staging-error-inventory.sh` is new and is the durable answer: read-only, seven sections, and it makes the noise/candidate call in **one tagged pass** so the two lists cannot disagree about which half a row belongs to. Report of record: `/root/scratch/staging-errors-final2-20261212T222101Z.log` (9,131 bytes, mtime 23:21 +01:00 — the box clock is UTC+1, the name is UTC), rc=0.

**Today's edge traffic, counted rather than described.** `access.log` holds 4,034 requests for 2026-12-12; 950 are 4xx/5xx; **790 of those match a scanner shape**, leaving ~160 rows that are this application's paths. The flood is one botnet family arriving with glued request targets (`/boaform/adminformLogout//boaform/admin/formSysCmd` — 179 lines; the five `formSysCmd`/`formTracert`/`formPing6`/`formTracert6`/`formSaveConfig` variants total 696 of the 708 405s), plus proxy-abuse 400s that treat the origin as an open relay (`ip.cypher.rest:443`, `http://httpbin.org/get`, `http://77.216.136.111/fakeurl.htm`) and VPN/appliance probes (`/dana-na/`, `/sslvpn_logon.shtml`, `/logon/LogonPoint/`, `/web-console/ServerInfo.jsp`). The classifier calls a row noise on four grounds only: a known probe prefix, a foreign extension (`.php`/`.jsp`/`.aspx`/`.exe`/`.env`/…), an absolute-form or authority-form request target, or a request target that is not origin-form at all (`*`, `LM`). Everything else stays in the candidate list even when it looks foreign, because a list that hides `/clients` to look tidy is worse than a short list of real defects.

**One defect explains most of the rest, and it has an address family.** nginx's `error.log` for today: **95 "upstream timed out while connecting to upstream", 6 SSL-handshake timeouts, 5 "upstream prematurely closed connection", 3 "peer closed connection in SSL handshake", 1 "no live upstreams"** — and split by the upstream the line names, **85 IPv6 against 22 IPv4**. The premature closes are not the Next preview: the 17:26:58 line is `POST /admin/content/jobs/claim` to `upstream: "https://[2606:4700:3030::6815:5175]:443/…"`, i.e. this box reaching its own Worker over IPv6. The transport log agrees: 44 stalled lines, **37 IPv6 upstream addresses against 4 IPv4**, 39 of the 44 on `/admin/content/jobs/claim`. The runner's journal for the same day carries 45 `tick_failed` and 59 `claim_slow` warnings. Cause is in the config, not the Worker: five literal `proxy_pass https://restnest-staging-api.restnest.workers.dev;` per listener, and a literal name is resolved once at config load — the name has two A and two AAAA records, so half of this box's requests to the Worker are pinned to a path that intermittently black-holes.

**A correction worth keeping, because it was this session's own near-miss.** The runner's `transport="… via=2606:4700:…"` field is **not** the address it attempted. `runner-core.mjs:463` prints `timings.address`, which `run-drafts.mjs:126-127` sets from `addresses.slice(0, 4).join(',')` — the DNS answer list, in resolution order. So the runner log cannot say which family a stalled attempt used, and any claim that "the runner stalls on IPv6" read out of `via=` is reading a resolution list as an attempt. The family evidence is nginx's, and it is origin-side.

**The fix is prepared and rehearsed, and was not applied.** `scripts/force-ipv4-worker-upstream.sh` rewrites both enabled files: `resolver 127.0.0.53 valid=30s ipv6=off;` plus `resolver_timeout 3s;` after the `server_name` line, and each literal `proxy_pass` becomes `set $rn_upstream "https://…workers.dev";` + `proxy_pass $rn_upstream;` — the variable form is the only one that consults `resolver` per request, and with no URI part it passes the original request URI exactly as the literal form does today. **It is dry-run by default**: it edits the files, runs `nginx -t` against them, then restores the backups without reloading, so the running config is never the candidate. Rehearsal `/root/scratch/ipv4-rehearsal-20261212T221248Z.log` rc=0 — `5 rewritten, 0 literal left, 1 resolver` in each file, `test is successful`, restored. Verified afterwards rather than assumed: live files read `literal=5 resolver=0 rnvar=0` and `md5 67e67a02e196802b6b8ede5f0ca2b4b1`, equal to the backup. Applying it is an operator decision (`APPLY=1 bash scripts/force-ipv4-worker-upstream.sh`); the rollback line it prints is concrete, with the backup stamp filled in.

**Approved and applied twelve minutes later: `APPLY=1` at 23:43:55 +01:00, rc=0.** `/root/scratch/ipv4-apply-20261212T224353Z.log` — `5 rewritten, 0 literal left, 1 resolver` in each file, `nginx -t` successful, reloaded, `active` — and the 25-probe window came back as `104.21.81.117:443` ×12 and `172.67.159.208:443` ×13 with **0 IPv6 upstreams**. Backup `/root/backups/ipv4-upstream-20261212T224353Z`. What the apply did *not* prove was checked separately, from the loaded config rather than the file: `nginx -T` has 2 resolvers, 10 `proxy_pass $rn_upstream;`, **0** literal passes, and its 20 mentions of the Worker host are 10 `set` lines plus 10 `proxy_set_header Host` — so the SNI/`proxy_ssl_name` default and the URI pass-through both had to be measured. They hold: `/health` 200 json on the CF path, origin `:443` and origin `:80`; anonymous `/admin/rows/guests` 401 from the Worker; `/media/` the Worker's own 404; and the query string survives the variable form (`?limit=1` → 54,573 bytes, `?limit=9` → 287,644). In the 48 transport lines logged after the reload there are **0 multi-attempt lines and 0 IPv6 upstreams**, and `error.log` gained **nothing** — its last line, 23:33:01, predates the reload by ten minutes. The runner is `active` with `claim_idle … ms=463` after (its last `claim_slow ms=5817` was 23:33:02, before).

**The apply's own verification block was the weak part, and saying so is the useful part.** It printed `000 application/json` for `/admin/rows/guests` while printing `401` was only a sentence in the output, so a failure could not fail. Two causes: `probe()` issued **three separate curls per check**, so the status came from a request that died while the content-type came from one that lived — and six immediate re-runs of the same URL returned 401 every time, which means the `000` was the harness, not the server. `want()` now runs one curl per probe, retries five bounded times before believing a failure (a graceful reload leaves old workers draining, so a single miss proves nothing), asserts every expected status, asserts the `nginx -T` counts, asserts that a larger `limit=` yields a larger body, asserts that ≥20 of the 25 probes were logged — a window with no evidence is not a pass — and asserts `error.log` stayed quiet; any miss prints `[FAIL]` and exits 1 without reverting, naming the rollback line.

**Then the measurement turned around and qualified the fix it was meant to confirm.** Joining today's 111 runner events to the *claim* lines in the transport log splits them by leg rather than by family: **55** where nginx itself took ≥2 s, **32** where nginx was fast and the runner still waited (median 5,787 ms), **24** where no claim line exists within ±2 s. So roughly **half the stalls happen in front of nginx**, on a hop this change cannot touch. The runner's own post-failure probe is sharper still: 49 of today's aborts carried one, and **35 of those 49 finished a brand-new request in under 1.5 s (p50 564 ms)** at the moment the in-flight request hit the 10 s ceiling — a routed-out path cannot do that, a dead pooled socket can. And class A did not vanish with IPv6: `23:49:25` (nginx 3.068 s) and `23:54:38` (2.462 s) are both `connect_time=-` against `172.67.159.208:443` healing on `104.21.81.117`, both IPv4. That is unsurprising once the addresses are decoded — `2606:4700:3032::ac43:9fd0` *is* 172.67.159.208 and `2606:4700:3030::6815:5175` *is* 104.21.81.117, Cloudflare's dual-stack form of the same POP — so "IPv6 vs IPv4" was measuring which transport failed, not which server. **What the change bought is proven (0 IPv6 upstreams in 66 post-reload lines) and what it did not is now proven too: **no rate reduction is visible yet, and the test is now arithmetic rather than a wish: the pre-reload day is 3,964 claim polls in 23.73 h with 129 ≥2 s (5.44/hour, 3.25%), 105 naming IPv6 and 24 IPv4-only, so removing that family should pull the rate toward the IPv4-only baseline of 0.60% ≈ 1.0/hour — the first 0.33 h gave 3 in 55 polls (9.21/hour, 0 IPv6), and n=3 decides nothing when the same day ranged 0.5–17/hour.** The next fix belongs in the runner's HTTP client — a per-request timeout under the ceiling plus socket recycling — which is code in this repo, testable against the sim. `scripts/staging-error-inventory.sh` gained section **6b** so the split is recomputed on every run instead of re-derived by hand; the first hand attempt matched a monitor's anonymous `GET /admin/counts` 401 (0.07 s) instead of the claim and produced a confidently wrong "nginx answered in 70 ms" table.

**Two icon defects on the public site, and the first fix for them was wrong.** `layout.tsx` declared `apple: [{ url: '/favicon.svg', sizes: '180x180' }]` — an SVG is not a valid apple-touch-icon — and neither `/favicon.ico` nor `/apple-touch-icon.png` existed, so both 404'd into Next's 65,555-byte 404 page. The first generated pair was rendered from `favicon.svg` and **every status code said success while the image was blank**: that SVG draws its mark as `<rect x="0.833374" y="0.5" width="48" height="48" fill="url(#pattern0)"/>`, sharp flattens the embedded pattern, and the 180×180 PNG came out a near-invisible white mark on white. Caught by reading the PNG back, which a 200 cannot catch. Regenerated from `public/assets/restnest-email-logo.png` (196×196) and viewed again: taupe RN monogram in a square frame, legible at 32 px. `favicon.ico` validated by parsing rather than trusting the extension — header `reserved=0 type=1 count=3`, entries 16/32/48, planes 1, 32 bpp, each entry's PNG signature present and its `offset+size` inside the file. md5 `7adf0f8dd76656e09491b73a5422e60c` (ico, 4,156 B) and `3617a7e029b122446c788dd41c15a8dd` (png, 8,137 B), equal on the VPS tree and in the mirror.

**Deployed and verified from the outside.** `deploy-preview.sh` rc=0 (`/root/scratch/deploy-preview-icons-20261212T220633Z.log`, mtime 23:07): `remotePatterns` still carries `media-staging.restnest.ca`, optimizer 200 on a real object, `==> PASS`. On `:8443` the two paths now answer `200 image/x-icon 4156` and `200 image/png 8137`, and the served `<head>` carries `<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" type="image/png"/>` with no SVG apple tag anywhere.

**The deployed admin bundle was six days behind `main`, and is not any more.** `/var/www/restnest-admin/index.html` was mtime Dec 6 14:57 and its `index-D8zkyE_L.js` still carried two `supabase.restnest.ca` strings — the state the media-host work had moved past. `deploy-admin.sh` run twice (`/root/scratch/deploy-admin-icons-20261212T220828Z.log`, `/root/scratch/deploy-admin-favicon-20261212T221621Z.log`, both rc=0) puts `index-BQZIoJQh.js` live with **0** `supabase.restnest.ca` occurrences; what remains are `@supabase/supabase-js` internals (the library is still a dependency), not a host. Every referenced chunk and the stylesheet return 200.

**The admin origin's `/favicon.ico` was the SPA shell wearing an icon's name.** `location / { try_files … /index.html; }` answered that implicit browser request with `200 text/html` 526 bytes, so the fix is to ship the file: `public/favicon.ico` added to the Vite app (same 4,156-byte asset, md5 `7adf0f8d…`). The origin now serves `image/x-icon` — proven twice, with `--resolve …:443:127.0.0.1` and with a cache-busting query, because the Cloudflare edge kept returning the old HTML 200 for the exact URL for several minutes after the origin changed. A cached wrong answer is not a failed deploy, and saying which one you are looking at is the difference.

**Six things that look like errors and are not, recorded so the next sweep does not re-open them.** `/admin/dashboard` 404: the SPA has no router — `src/App.tsx:89` is the only path it ever reads — and `/admin/*` is the Worker's API namespace, so a 404 JSON there is the correct answer to a URL no link produces. `/admin/counts` 401 ×11: the runner's deliberate unauthenticated probe, documented at `scripts/content-runner/run-drafts.mjs:99-108`, which writes nothing and cannot spend an attempt. `/health` 404 on `:8443`: Next has no such route; the Worker's `/health` lives on `:80`/`:443` and answers 200 JSON. `/favicon.svg` and `/apple-touch-icon.png` as `text/html` on `:443`: the admin SPA ships `/logo.svg` and nothing else, by design. Preview restarts at 18:38:11 and 23:07:36: both are `Stopping restnest-preview…` followed by `status=143/n/a`, i.e. SIGTERM from a deploy, not a crash. And the 120 sampled sitemap URLs, 12 preview pages with zero console errors, and all 19 referenced local assets were already clean before this pass.

**Still open after this sweep, and where each one belongs.** `og:image` for `/management` resolves to `https://restnest.ca/restnest-pool-twilight.webp`, which 404s on the apex — that is #101's release, not a staging bug, and the inventory prints it rather than hiding it. `/etc/nginx/sites-available/restrest-tls` is an unenabled typo copy of `restnest-tls` (diff: `proxy_connect_timeout 5s` against the live `2s`, and no `combined` access_log) — left exactly where it is, since deleting a file needs the owner to name it. `systemd-networkd-wait-online` still times out on boot. The root cause behind the family split — why IPv6 from this Contabo box to Cloudflare degrades — is unfixed and unfixed-on-purpose here: forcing IPv4 removes the symptom's path, and the box's v6 egress stays a separate question. Production `restnest.ca` was not read from, written to, or reconfigured during this pass.

## 2026-12-12 — #100: writing the /management SEO row needs a path the site does not have, and the script that goes looking found an admin one

The rebuilt page still serves the old title, because `getPageMetadata('/management')` → `getSEOByPath` → `getAllSeoSettings()` runs `SELECT * FROM seo_settings ORDER BY created_at DESC` and takes the **first** `page_path` match (`restnest-nextjs/src/app/actions.ts:108`, `restnest-nextjs/src/lib/restnest-api.ts:157`), so the D1 row outranks everything in `page.tsx`. #100 is that row. `scripts/update-management-seo.sh` is new (244 lines as landed, 248 after `50f7b47`) and is the only artefact the agent produced; **the agent did not write the row** — nothing in the repo lets it, see the access note below — the operator ran the script forty minutes later, and that write is recorded further down in this entry.

**What the row held before the write was read out of the served `<head>`, not out of D1 — and all three of those inferences turned out to be wrong, as recorded below.** `scratch/mgmt-ssr.html` (98,637 bytes, captured 13:27 from the loopback build) gives `meta_title` "Luxury Property Management BC | RestNest Rentals", the old marketing description, eight keywords, `og_title` "Transform Your Luxury Property with RestNest", an `og_description` carrying a typographic apostrophe and an em dash, and — because `robots` reads `index, follow` and the canonical is `https://restnest.ca/management` — `noindex`/`nofollow` 0 and an empty `canonical_url`. The empty `og_image_url` is the inference the previous entry recorded, and it is why the served `og:image` came from code.

**Correction to what was assumed yesterday: there is an in-app write path.** The Worker's public API is read-only for SEO (`worker/src/index.ts:3469` routes `GET /api/seo-settings` only), but `seo_settings` sits in `ADMIN_TABLES` (`worker/src/index.ts:1229`) and the generic `PATCH /admin/rows/<table>/<id>` handler accepts it (`worker/src/index.ts:3436` → `handleAdminUpdateRow:1338`, which skips `id`/`created_at`, drops unknown columns, and stamps `updated_at` with `nowIso()` when the caller omits it). The deployed admin SPA already uses it: `src/hooks/useSEOSettings.ts:81` → `src/lib/restnest-admin.ts:305`. So the owner can fix this row from the staging SEO panel without a token or a script; "the Worker has no update path" is true of `inquiries`, not of SEO. The script exists because a reviewable file beats clicking through a panel, not because the panel cannot.

**The script writes nothing it cannot undo, and refuses three cases.** It is staging-only (`*prod*`/`*restnest-ca*` database names exit 1), prompts for the token with `read -rsp` and says so when stdin is not a tty, and selects the row before touching it: the previous row is dumped as raw wrangler JSON to `/root/backups/management-seo-before-<stamp>.json`, and **it refuses unless exactly one row matches**, because with two `/management` rows the newest owns the page and the write would land on the wrong one silently. The UPDATE and its inverse are emitted by one python block from the row *as read*, so no marketing copy ever passes through bash quoting, and the rollback file restores every column the UPDATE changes — including `og_image_url` back to empty. Copy fields are overridable from the caller (`META_TITLE=…` etc.); `page_path`, `entity_*`, `created_at` and `canonical_url` are left alone. After the write it re-reads the row and compares the **eight content fields it wrote** (`meta_title`, `meta_description`, `keywords`, `og_title`, `og_description`, `og_image_url`, `noindex`, `nofollow`) and prints `updated_at` without comparing it — a nine-value read-back of which eight are assertions, then polls the preview for the new `<title>` for up to 3 minutes — 60 s of page ISR (`○ /management 1m 1y`) plus 60 s of `next: { revalidate: 60 }` on the SEO fetch (`restnest-api.ts:18`), which is why the last entry's code change was invisible.

**Values chosen to agree with the code, not to invent copy.** `meta_title`/`meta_description`/`keywords` are byte-identical to the fallbacks already committed in `page.tsx`, so the row and the file stop disagreeing. `og_title` ("Vacation Rental Management in Whistler & Kelowna") and `og_description` (condos, townhomes, cabins, family homes + pricing, bookings, guest support, property care, monthly owner reporting) are assembled from the page's own words — the hero eyebrow "Whistler · Kelowna & area", the three `servicePillars`, and the `propertyTypes` list at `ManagementPageClient.tsx:18` and the pillars at `:20-36` — with no revenue or performance claim added. `og_image_url` is stored **relative** (`/restnest-pool-twilight.webp`), which `toAbsoluteUrl` resolves against `SITE_URL = https://restnest.ca`; that file still 404s on the apex until #101 ships, and the script's own header says so rather than hiding it.

**Rehearsed against a local sqlite copy of the row, because D1 was not reachable.** `/root/scratch/wrangler-stub.py` answers the exact `wrangler d1 execute --remote` surface the script uses (`--json --command`, `--file=`), and `/root/scratch/make-seo-rehearsal-db.py` builds `seo_settings` from the `0001_initial.sql` column set with the old row as measured, plus a `/property-management` neighbour to exercise the LIKE report. Four scenarios, all on `/root/scratch/ums-rehearsal-*.log` (mtimes 19:29–19:30): single row → rc=0 with 9 `[ok  ]` and 0 `[FAIL]` — the eight field assertions plus `served <title>` matching on attempt 1 against a stub page; rollback file executed → the row returns to `'Luxury Property Management BC | RestNest Rentals'`, `og_image_url ''`, `updated_at '2025-06-04T18:22:31.482Z'`; two matching rows → rc=1, refusal text, row untouched; empty database → rc=1 `[FAIL] wrangler refused the read — nothing was written`. Two bugs came out of the rehearsal and are fixed: `noindex`/`nofollow` were being emitted as the *string* `'0'`, and `updated_at` was losing the stored row's millisecond + `Z` shape. `bash -n` rc=0, and `secret-state-guard.sh --check-file` returns "1 file(s), 0 finding(s), 0 warning(s)".

**Why the write was not performed here.** `CLOUDFLARE_API_TOKEN` is unset in both a non-login and a login ssh shell (`wrangler` fails with "In a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN…"), and the token files on the box are agent-off-limits by standing instruction, so harvesting one is not an option — the repo's own convention is an operator-typed token (`scripts/content-db-migrate.sh:54`, `scripts/deploy-worker.sh:62`). The stored admin session that would let the SPA do the same write is off-limits for the same reason. At the point the script landed, nothing had been deployed and no database — staging or production — had been modified by the agent. The staging write below was made by the operator, who typed the token; production `restnest.ca` was never written.

**Landing and one process slip worth recording.** The script was 244 lines at `7738207` (md5 `d68d7b07f7c770c8db67166b651aa6f2`, verified equal on both sides after every copy), and landed as `0d65bc0` with CI `49010799267`, plus `7738207` (which rewrites the printed undo line as a self-contained `ssh -t` one-liner that prompts for its own token, because the previous form told the operator to `cd` somewhere inside a session that had already ended) with CI `49011064452` — both `completed`/`success`, 5 jobs / 46 steps, 0 skipped. `secret-state-guard.sh --all` reports 862 files, 0 findings, 3 warnings (2 baseline-muted). **The first commit skipped the pre-commit hook**: it was issued with `-c core.hooksPath=.githooks`, and this repo's hook path is `hooks` (`git config core.hooksPath`), so `hooks/pre-commit` never ran on it. The same guard the hook executes passed over all three files, and `7738207` ran it normally (`secret-state-guard[staged]: 1 file(s), 0 finding(s)`) — recorded because an unrun hook is a claim that was not tested, whatever the result would have been. Rehearsal logs on the VPS: `/root/scratch/ums-rehearsal-1.log` (apply: 9 `[ok]` incl. served `<title>` on attempt 1), `-dup.log` (rc=1), `-noread.log` (rc=1), `-notoken.log` (rc=1), `-2.log` (re-apply from the restored row: 8 `[ok]`, 0 FAIL with `SKIP_LIVE=1`), all mtimes 19:29–19:37.


**Written live at 20:52:01Z, and the real row corrected three guesses.** One row matched out of the table's 47, id `9e6f6991-d759-409b-b398-dc368f283047`. Its `og_image_url` was **NULL**, not the empty string the served `<head>` had implied; its `canonical_url` was already `https://restnest.ca/management`, so omitting that column from the UPDATE was the difference between leaving a set value alone and blanking it; and its `updated_at` carried Postgres microseconds *with* a `+00:00` offset (`'2025-10-22T06:50:01.747765+00:00'`), because the staging table was imported from a Postgres export. The apply ran the wrangler import (`Executed 1 queries in 3.62ms (1 rows read, 1 rows written)`, database size 11.90 MB), the read-back printed 8 `[ok  ]` field assertions with 0 `[FAIL]`, and `served <title>` matched on probe attempt 2. Artifacts, all read back from disk after the fact: `/root/backups/management-seo-{before,update,rollback}-20261212T205157Z.{json,sql}` (the dry run's set at `204947Z` is identical in size), and the rollback is a full inverse — nine columns including `og_image_url = NULL` and the original timestamp, guarded `WHERE id = '9e6f6991-…' AND page_path = '/management'`. One thing to know when comparing: the VPS clock is `Europe/Berlin`, so those 20:49Z/20:51Z stamps carry 21:49/21:52 file mtimes.

**Verified from three vantage points, none of them the script itself.** The public endpoint the site actually consumes (`GET https://restnest-staging-api.restnest.workers.dev/api/seo-settings`) returns 47 rows of which exactly **one** is `/management` — id `9e6f6991-…`, the six rewritten copy fields in place, `noindex`/`nofollow` normalised to `False` by `normalizeSeoSetting`, `canonical_url` and `created_at` untouched, `updated_at 2026-12-12T20:52:01.742492`; loopback `:3001` renders the new title, description, keywords, `og:title`, `og:description` and `robots: index, follow`; and `https://staging.restnest.ca:8443/management` from another machine returns 200 / 99,912 bytes with the same head (`scratch/staging-mgmt-8443.html`). `og:image` is `https://restnest.ca/restnest-pool-twilight.webp` — the expected apex URL, still 404 there until #101 ships the asset.

**A defect the live write exposed, fixed in `50f7b47` (CI `49025538494`).** The applied timestamp is `2026-12-12T20:52:01.742492` — microseconds, no offset — because the suffix logic only carried a trailing `Z`. D1 stores text and the public site never renders `updated_at` (the match is by `page_path`, the ordering by `created_at`), so nothing visible is wrong; but a naive timestamp parses as *local* time in JS, which is how the admin panel's updated column would show this edit. The script now carries `Z` or `+HH[:MM]` from the stored value, rehearsed on a fixture re-seeded with the real row's stored shapes (`/root/scratch/ums-rehearsal-3.log`: 8 `[ok  ]`, `updated_at '2025-10-22T06:50:01.747765+00:00' -> '2026-12-12T20:58:37.581199+00:00'`, and the rollback file emitting `og_image_url = NULL` rather than `''`) — the fixture carries the live post-write copy in the fields this test does not exercise, so it proves the timestamp shape, not the original marketing row. Re-running the script once would normalise the stored timestamp; it has not been re-run, because the offset changes nothing the public site reads and a second write to fix a cosmetic column is the operator's call.

**The undo line is script-filled, and pasting the placeholder form from chat was inert.** My message showed `<stamp>` literally; bash read `<stamp>` as a redirection, so the `npx wrangler` command died before connecting and the rollback **did not run** — confirmed afterwards by reading the row back, and again at 21:07Z from the public API, which still returns the new copy. The concrete command for this write is `ssh -t restnest 'cd /root/restnest-main/worker && read -rsp "token: " CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN && npx wrangler d1 execute restnest-staging --remote --file=/root/backups/management-seo-rollback-20261212T205157Z.sql'`.

**Production did not change, and the reason is now on record rather than assumed.** At 20:59:45Z `https://restnest.ca/management` still served "Luxury Property Management BC | RestNest Rentals" (97,561 bytes, `scratch/prod-mgmt-20261212.html`) with `x-nextjs-cache: HIT`, `cache-control: s-maxage=31536000` and `x-nextjs-stale-time: 300` — a build-time prerender, not a live read. Whether that deployment even points at this database is unrecorded: `PROJECT_STATUS.md` still lists "Current production hosting and DNS configuration" as unknown, and the repo's default `RESTNEST_API_ORIGIN` is the staging Worker, so #101 has to establish which store production builds against before the rebuilt page ships. No production data or deployment was touched by #100.

## 2026-12-12 — the public /management page was rebuilt on the owner-review prototype, and the D1 SEO row turned out to own its title

`restnest-nextjs/src/app/management/ManagementPageClient.tsx` was rewritten to the structure of the owner-review prototype the client drafted elsewhere (+1082/−451, 698 → 1,329 lines), restyled onto this site's own tokens rather than the prototype's invented warm-paper palette. The previous page is kept at `scratch/ManagementPageClient.backup-20261212130533.tsx` (30,424 bytes) — it is outside the repo and is not a git object, so it survives only as long as that directory does.

**The palette remap was a substitution, not a new theme.** No token, CSS variable or Tailwind config entry was added: `globals.css` and `tailwind.config.js` are untouched. The prototype's `#222933` is already our `dark`, its `#ac9576` is already our `gold`, and its paper tones map onto `white`/`gray-50`/`gray-200`/`gold/10`/`gold/60`; its navy hover became the darker gold `#947b5c` that the rest of the site already uses. Eyebrows, solid and outline buttons reuse the conventions scraped from `about/`, `journey/` and `PropertyPasswordGate.tsx` (`text-xs uppercase tracking-[0.25em] text-gold`, `bg-gold … hover:bg-[#947b5c]`), and the headings keep the existing `.management-heading.reveal-text` SplitType + GSAP char reveal, which is why the class name survived the rewrite.

**Two of the prototype's claims were not portable, and the page is different because of it.** It sells an emailed revenue estimate, so the form now *requests* a review and says so — the estimate panel shows no numbers, and the received panel states that the range is prepared from the address, size and dates supplied. The sample calendar, owner statement and care report are kept but stay labelled "Sample", with the prototype's own disclaimer line ("Illustrative figures. Fees, expenses and tax treatment vary by property and agreement.") and the trust ledger closing at $0.00 against 1,842 + 2,310 + 920 = 5,072, −659.40 expenses, −1,268 fee, 3,144.60 payout. The 25% management fee in the FAQ is the client's own text from that prototype, not a figure invented here.

**The form writes real leads through the endpoint that already existed, and the questionnaire is a second row because the Worker has no update path.** `handleCreateInquiry` (`worker/src/index.ts:3110`) is insert-only and drops unknown fields, so the prototype's extra inputs are serialised into `message` (subject `property-management`, ≤5,000 chars) and the optional questionnaire posts its own linked row (subject `property-management-questionnaire`, `Related inquiry: <inquiryId>`) only when at least one answer is filled — a blank questionnaire is skipped locally rather than writing an empty row, which matters while #46 still owes a staging scrub. The lead is captured on step 1, so abandoning the flow loses nothing.

**Verified with a built server on the VPS loopback, reached over an SSH tunnel and driven by headless Chrome.** `npm run lint` rc=0 (only the four pre-existing `PropertyGallery.tsx` warnings), `npx tsc --noEmit` rc=0, `npm run build` rc=0 with no warning or error line in the log and `/management` back in the route table as `○ … 1m 1y`. Captured at 1440/1024/768/390/320: **0 horizontal overflow at every width** (`scrollWidth == clientWidth`), 0 broken images, 0 console errors and 0 uncaught exceptions, and all 7 `.fadeIn`/`.reveal-text` elements reached `.visible` — the only elements past the right edge are the shared header's off-canvas `menu-container` and the fixed `noise-overlay`, both pre-existing. The full panel walk ran with `window.fetch` **stubbed**, so no staging rows were written: the estimate POST body was captured as `{type:"contact", name, email, phone, subject:"property-management", message:"Vacation rental management — estimate request\n\nProperty address: …\nBedrooms: 3 bedroom(s)\nBathrooms: 2\nPhone: …", status:"new"}`, the SMS follow-up fired with `firstName:"Avery"`, choosing "I work with a manager" revealed the "Switching managers" fieldset, and the questionnaire POST carried `subject:"property-management-questionnaire"` with only the two filled answers. `details` open states were measured, not assumed: the FAQ plus sign computes `matrix(0.707107, 0.707107, −0.707107, 0.707107, 0, 0)` when open, i.e. `group-open:rotate-45` really applies. Both new public assets serve `200 image/webp` (546,542 and 414,990 bytes) and the optimizer returns a real image for `/_next/image?url=%2Frestnest-pool-twilight.webp&w=1280&q=75`. A validation probe — `POST /api/inquiries` with no email — returned `400 {"error":"Missing required fields"}`, which exercises the route without inserting a row.

**One finding that changes what "the page title" means: the code fallback is not what renders.** `getPageMetadata('/management', …)` prefers the D1 `seo_settings` row, so the served document still reads `<title>Luxury Property Management BC | RestNest Rentals</title>` with the old marketing description and `og:title` "Transform Your Luxury Property with RestNest", while the new copy in `page.tsx` is inert. The only field the fallback actually supplied is `og:image`, because that row's `og_image_url` is empty — and it now points at `https://restnest.ca/restnest-pool-twilight.webp`, which measured **404** (`text/html`, 66,115 bytes) while production `/management` still answers 200 with the old page (97,561 bytes). Updating that row is a data change and stays an owner decision; it is recorded here rather than done.

**Deployed to the staging preview only; production untouched.** The loopback verification above ran on a `next start` bound to `127.0.0.1:3123`, which is not a public listener, and that server is now stopped. The change landed as `34c7a6a` (6 files, +1,104/−456, two `create mode 100644` webp assets), pushed `6d77e08..34c7a6a`, tree clean and `0 0` ahead/behind, with the staged gate reporting `secret-state-guard[staged]: 6 file(s), 0 finding(s), 0 warning(s), 0 muted by baseline`. CI run **`49004429003`** is `completed`/`success`: 5 jobs, **46 steps, every one `success`**, nothing skipped, read from the VPS (`/tmp/rn-mgmt-cijobs-20261212.json`, 17,601 bytes — the first `head_sha=34c7a6a` query returned a legitimate `total_count: 0` because GitHub had not registered the run yet, which is the same "empty is not the same as absent" trap in a new form). `./scripts/deploy-preview.sh` then exited **rc=0** with `[ok] remotePatterns carries media-staging.restnest.ca` and `PASS — the public preview is live with media host media-staging.restnest.ca` (`/tmp/rn-mgmt-deploy-20261212.log`). Re-checked from the Mac through Cloudflare: `https://staging.restnest.ca:8443/management` → **200, 100,046 bytes**, the new `Vacation rental management, handled locally.` heading present in the served HTML, `page height 5831` identical to the loopback build, and both assets `200 image/webp` at their source sizes (546,542 / 414,990). **Production `restnest.ca` was not deployed to and needs written approval.** Screenshots and audit output are in `scratch/` (`desk-1440-*.png`, `mob-390-*.png`, `int-received/questionnaire/switching/complete.png`, `live-1440-*.png`, `mgmt-ssr.html`, `live-mgmt.html`).

## 2026-12-12 — the /admin/ connect timeout went to 2s, and the change disproved its own script's claim about logging

The follow-up the 2026-12-11 transport analysis recommended first, applied to `location /admin/` of `sites-available/restnest-tls`: **`proxy_connect_timeout` 5s → 2s, and one `access_log /var/log/nginx/access.log combined;` line**. The argument for the number is a single log line, not a theory: `status=499 request_time=9.931 response_time=5.002, 4.92` -- two consecutive failed connects at the 5 s ceiling ate the runner's entire 10 s budget, so a third edge was never tried and the client hung up. At 2 s, four attempts plus a healthy request at the measured p50 of 0.437 s fits inside that ceiling again. `scripts/instrument-staging-transport.sh` was rewritten to be the converge-capable source of truth for that block -- insert what is missing, rewrite what drifted, refuse unless the result holds exactly one of each directive -- rather than a one-shot patcher that skips once a box has been touched.

**The number came from the log, and reading the log correctly took two passes.** Over 4,413 recorded connects: p50 0.016 s, p90 0.061, p99 1.545, p999 3.321, max 4.686, with **39 samples (0.884%) above 2.000 s** -- those become a retry on another edge instead of a success, which is the cost being paid. My first parse reported **"0 lines with >1 upstream attempt" across 4,444 lines**, which flatly contradicted the 20 stalls measured hours earlier, and the regex was the cause: **a connect that times out is logged `connect_time=-`**, so filtering out non-numeric values discarded precisely the retries I was looking for. The elapsed time of a failed connect lands in `response_time` instead, which is why a stall reads `connect_time=-, - response_time=5.002, 4.92`. Anchored greps gave the real counts -- 67 retry lines, 64 involving a 504, 34 client `499`s -- and the pre-change baseline is now recorded at the switch timestamp: **34 `499`s in 4,457 polls = 0.76% of polls, 1.30/hour**.

**The script's own header was false about its own behaviour, and the box proved it.** It claimed the http-level `combined` access_log "keeps writing", so `access.log` measurements would stay valid next to the new timing file. A location-level `access_log` **replaces** the ones it inherits; measured against `/var/log/nginx/access.log.1` with the grep anchored to the request path, `/admin/` went from **2,395 requests before the 2026-12-11 13:34:56 reload to 0 after it**, which is why every poll count since had to come from the transport log. The restated line puts `access.log` back while the timings keep flowing. The grep almost fooled me in the other direction: an unanchored `grep -c '/admin/'` on today's file returned **463**, all of them `/boaform/adminformLogout` router-exploit noise hitting `location /`; anchored it is 6, and those 6 are `HTTP/1.0` scanner traffic reaching the **uninstrumented `:80` block**, which still logs combined. A substring grep on a path can therefore both invent traffic and hide the gap.

**The apply exited 1 on a change that was correct, because the verification raced the reload.** The tagged probe fired immediately after `systemctl reload nginx`, landed in `restnest-transport.log` at 15:47:17 and never appeared in `access.log` -- a graceful reload leaves old workers draining, and a request an old worker serves is still logged under the **previous** config. A probe issued after the drain was in both files at 15:48:19. Fixed by retrying the tagged probe until it actually lands (six bounded attempts, each tagged separately, reporting how many it took) and by deleting a check that grepped `rn_transport` for a User-Agent that format never writes. The re-run is **rc=0, attempt 1**.

**Verified, and bounded.** A second `REHEARSAL=1` diff is **0 hunks**, so the live box matches what the committed script writes and a re-run converges rather than diverges; `nginx -T` -- the loaded config, not the file -- carries `proxy_connect_timeout 2s` once; live diff against the pre-change backup is 3 changed lines (-1/+2), 3,956 → 4,011 bytes; backups `/root/nginx-backup-20261212154717/` (before) and `/root/nginx-backup-20261212154913/` (after), rollback printed by the script; `nginx` and `restnest-content-runner` both `active`; no regression -- `/media/…1.webp` `200 image/webp 212,616 B`, `/health` `200 application/json`, `/api/properties?limit=1` `200 application/json`. Logs: `/tmp/rn-transport-rehearsal-20261212154546.log`, `/tmp/rn-transport-apply-20261212154716.log` (rc=1, the race), `/tmp/rn-transport-reverify-20261212154913.log` (rc=0), `/tmp/rn-transport-idempotent-20261212154931.log`, `/tmp/rn-postcommit-20261212155806.log`, `/tmp/rn-2s-window-20261212155903.log`.

**Under two minutes after the verified apply the new ceiling was caught in the act, and the arithmetic above stopped being an assertion.** A 15:51:09 claim logs `status=200 request_time=4.423 connect_time=-, -, 0.019 header_time=-, -, 0.419 response_time=2.002, 2.002, 0.419 upstream=[2606:4700:3030::6815:5175], [2606:4700:3032::ac43:9fd0], 172.67.159.208 upstream_status=504, 504, 200` -- two IPv6 edges each dead for exactly the new 2.002 s, then the IPv4 attempt connecting in 19 ms and answering 200. The identical pattern at 5 s cost 5.005 + 5.005 + ~0.4 ≈ 10.4 s, which is past the runner's ceiling, so it ended as an abort; at 2 s the same fault is a 4.42 s slow claim. The two dashes are the `connect_time=-` finding above reproduced in one line. Across the **29** polls recorded since the verified apply at 15:49:13 there are 0 `status=499`s and 0 `tick_failed`/`claim_slow` in the journal, and the largest first-value `response_time` in the file is 2.002 where 5.00x was routine. That is a mechanism confirmed, not a rate: 29 polls is about a sixth of an hour at the 1.30/hour baseline, so the expected number of `499`s in a window that size is **~0.2**, and 29 x 0.76% agrees -- the emptiness proves nothing, and the figure is recorded so #94 compares like with like. (The `RESULT rc=1` at the end of `/tmp/rn-2s-window-20261212155903.log` is the trailing `grep -c` returning a count of zero, which exits 1; it is the value, not a failed check.)

**What this does not buy, stated before the next person reads a correlation into it.** No rate claim: 29 transport lines at 2 s cannot show a change in a 1.30/hour figure, and whether the `499`s actually stop is #94's sampling question over days, which is exactly why the baseline is recorded above rather than assumed. `RUNNER_CLAIM_TIMEOUT_MS` was deliberately **not** raised to 15 s: once four attempts fit inside 10 s the runner's own abort is the right signal to keep, and it would have meant editing the 0600 `EnvironmentFile` in `/etc/restnest/content-runner.env`, which the unit has no `Environment=` override for and which stays agent-off-limits. Forcing IPv4 for this upstream -- the root fix, since every recorded stall started on IPv6 -- is still open and still needs its own rehearsal, because a variable `proxy_pass` changes URI handling and `proxy_ssl_name` has to be re-checked with it.

**Landed as `fb784f8`** (4 files, +218/-72), pushed `6ce401a..fb784f8`, `0 0` ahead/behind and a clean tree. The staged pre-commit gate ran on the commit: `secret-state-guard[staged]: 4 file(s), 0 finding(s), 0 warning(s), 0 muted by baseline`, and `hooks/pre-commit` is present and 755 because `core.hooksPath=hooks` is set in this clone. CI run **`48988445171`** is `completed`/`success`: 5 jobs, **46 steps, every step `success`** (`{'success': 46}`), nothing skipped -- read from the VPS, since the anonymous API is rate-limited per IP and a throttle body parses as `total_count: None`.

## 2026-12-11 — /media on the staging host was the SPA too, and applying it disproved three of the script's own predictions

The `/health` false positive was not a one-off. A real object -- `https://staging.restnest.ca/media/properties/chateau-okanagan/gallery/1.webp` -- answered **200 `text/html`, 526 bytes**, the admin shell, while the same path on the Worker origin answered **200 `image/webp`, 212,616 bytes**. The staging blocks proxy `/auth/`, `/admin/` and `/api/` only, so every media path fell through to `location / { try_files $uri $uri/ /index.html; }`. Nothing requested the path that day: zero `" /media"` lines in `/var/log/nginx/access.log`, because rows store absolute media-host URLs and `media-staging.restnest.ca` is a proxied CNAME plus zone route that never reaches this nginx. The change is therefore defensive -- it removes the trap so a root-relative or hard-coded `/media` reference can never silently serve HTML at 200 to a browser or to a gate -- and it was worth doing precisely because nothing depends on it yet.

**Fixed by `scripts/add-media-location.sh`, one `location ^~ /media/` in each of the two blocks that serve the host**, carrying the same upstream and the same eight directives as the `/api/` neighbour (`X-Forwarded-Proto $scheme` on `:80`, hard-coded `https` on `:443`). `^~ /media/` rather than bare `/media`: it mirrors the Worker's own contract (`url.pathname.startsWith('/media/')` in `worker/src/index.ts`), and `^~ /media` without the slash would also match a future `/media-library` SPA route. Hosts come from `scripts/media-config.sh` rather than being hard-coded, for the reason that file gives -- a tool that pins a host measures a host nobody serves any more once a var flips.

**The rehearsal is a flag now, not an edit.** The `/health` rehearsal ran a scratch copy with its `nginx -t` section deleted, so what was rehearsed was not what ran. This script has `REHEARSAL=1`, `SITES_OVERRIDE` and `BACKUP_DIR_OVERRIDE`, so the bytes that get applied are the bytes that get rehearsed, stopping before `nginx -t`, the reload and the probes. The edited copies were then parsed by the real nginx with `nginx -t -c` over a temp `nginx.conf` whose `sites-enabled` include was redirected at them -- validation the `/health` rehearsal never performed at all. A second run skips both files and leaves them md5-identical to its own pre-run backup.

**Three predictions in the first draft were wrong, and the apply is what showed it.** (1) It predicted bare `/media` would stay `200 text/html`. It is a **301 to `/media/`, then the Worker's `404 not_found`**, and the 301 is nginx's own, not Cloudflare's (`server: nginx/1.24.0`, 178 bytes, on both listeners, while the control `/nope` is 200 from both). The mechanism turned out to be pre-existing and uniform: nginx 301s a bare URI that is a proper prefix of a configured `location X/`, measured identically for `/admin`, `/api`, `/auth` and `/assets`, so `/media/` joined that set and bare `/media` moved from "200 SPA shell" to "301 then 404" -- an improvement, not a regression. (2) Its discovery step looked for the image URL under `url`; the deployed envelope is `{rows, limit, offset}` with `property_images[].image_url`, so it would have found nothing and exited 1 having proved nothing. It now walks each row recursively and found 1,521 absolute media URLs across 33 rows. (3) The comment it wrote into the config said bare `/media` "is left to the fallback like any unknown path", which (1) disproves. The script's wording was corrected and the box converged onto it with a comment-only edit whose precondition was proved first -- every non-comment line identical between the rehearsal output and the live file -- backed up at `/root/nginx-backup-commentfix-20261211205349/`. The live files are byte-identical to what the committed script writes, re-checked by `cmp` after the final run. An earlier attempt to reach that state by restoring the pre-change backup and re-running was refused as a revert of verified work, which it was; converging forward is the narrower action.

**Verification, including the part that had never been verified before.** md5 equality across **three origins** -- media host, Worker origin, browser host -- for two real keys, a lowercase-ext `.jpg` (389,627 bytes, `d8949c485540f7d103303cbd2ff47e86`) and an uppercase-ext `.JPG` (129,294 bytes, `479e4e78a4da2622ca62b799842a6014`). Then the same object again from the origin's **own `:80` and `:443` listeners**, pinned with `--resolve` and `-k`: byte-identical both times. That is the first time the `:80` block has been verified live for anything, and it needs `--resolve` because the hostname resolves to Cloudflare edge IPs and the zone 301s plain HTTP to HTTPS, so a public `http://` probe cannot reach it. Headers survive -- `content-type: image/jpeg`, `cache-control: public, max-age=31536000, immutable`, an `etag`, `x-content-type-options: nosniff` -- and those expectations were measured from a direct-to-Worker fetch before being written into the script, not guessed: that fetch shows **no** `accept-ranges`, `content-disposition` or `last-modified`, so asserting them would have failed a correct proxy. `x-robots-tag: noindex, nofollow` and `accept-ranges: bytes` appear only on the Cloudflare path, and `cf-cache-status` goes HIT, so media fetched through the admin host is now edge-cached. A missing object answers the Worker's `404 not_found` (`text/plain`, 9 bytes), not the shell. Negative controls: `/mediafoo` still `200 text/html`, `/health` still the Worker JSON, `/` and `/api/properties?limit=1` unchanged. Re-confirmed from the Mac: `200 image/jpeg 389627 bytes`, the same md5. Evidence: `/tmp/rn-media-apply-20261211204625.log` and `/tmp/rn-media-final-20261211205403.log`, both rc=0 and ending `RESULT: all probes passed`; live diff **+19/-0** per file against `/root/nginx-backup-20261211204625/`.

**What this does not change: access control.** `handleMediaObject` (`worker/src/index.ts:780`) is unauthenticated and key-based, rejects `.`/`..`/empty segments, never sets a cookie and always sends the four headers above, so the objects are exactly as public as they already were on the media host and the Worker origin. The one real consequence is that **the cookieless-media property no longer holds for anything that uses the admin origin**: a browser subrequest to `staging.restnest.ca/media/…` carries the admin session cookie, which the handler ignores. Rows still store absolute media URLs, so nothing routes this way today.

**Four comments in the repo became false and were corrected rather than left.** `scripts/deploy-worker.sh` said staging "has no `location /media`" and that `/media` "still has none"; it now records the location, the md5 proof, and why the gate *still* probes `WORKER_ORIGIN` -- that origin runs the bundle, so a broken proxy cannot mask a Worker fault and a Worker fault cannot mask a broken proxy. `scripts/media-config.sh` lines 50-59 gave the same reason for deriving `MEDIA_ORIGIN` from the tracked toml; the stale clause is corrected and the rule it supports is unchanged. `scripts/content-runner/run-drafts.mjs` carried **two** comments saying staging's nginx "has no `location = /health`", left stale by the previous commit, and both are corrected -- including that the runner's `DEFAULT_API_ORIGIN` is `https://staging.restnest.ca`, so nginx really is in that request path. `/admin/counts` stays the probe: its 401 `unauthenticated` also proves the auth gate ran, which an unauthenticated 200 from `/health` cannot show. Historical records were cross-referenced rather than rewritten, because they are dated measurements: `KNOWN_ISSUES.md`'s RN-S5 rehearsal finding, `docs/security/MEDIA_COOKIELESS_ORIGIN_PLAN.md` §44 and §175, and `docs/security/SECURITY_REVIEW_2026-12.md:227` all measured this on 2026-12-07 and now say so.

**Landed as `b7b14fa`** (9 files, +465/-26, `create mode 100755 scripts/add-media-location.sh`), pushed `b59ddd5..b7b14fa`, tree clean and `0 0` ahead/behind. CI run `48864012309` is `completed`/`success` with 5 jobs and 46 steps, every job and step `success` and nothing skipped. One trap worth recording: the first read of that run came back as a **278-byte `API rate limit exceeded`** body, which a parser reports as `total_count: None, returned: 0` -- indistinguishable, in output, from "there are no runs". The same query two minutes later returned 53,623 bytes. A rate-limit body is not a result.

## 2026-12-11 — the staging host's /health was the SPA, and the fix needed a rehearsal to catch its own comment bug

`curl https://staging.restnest.ca/health` returned 200 and I was about to report the Worker healthy. The body was the admin SPA's `index.html`: the staging nginx blocks proxy `/auth/`, `/admin/` and `/api/` only, so `/health` fell through to `location / { try_files $uri $uri/ /index.html; }`. The Worker's real answer is `{"ok":true,"service":"restnest-staging-api","environment":"staging"}` from `restnest-staging-api.restnest.workers.dev/health`. This was already an open bullet in `KNOWN_ISSUES.md`, recorded with the exact fix and the reason it had not been applied -- it is a host config change, not a verification. It came back because the bullet was easy to read past and the probe was easy to run.

**Fixed by `scripts/add-health-location.sh`, to both blocks that serve the host.** `sites-available/restnest` on `:80` (the `default_server`, and the one cert issuance relies on) and `sites-available/restnest-tls` on `:443` (Origin CA, the path a browser and the Cloudflare edge take); the `:8443` preview block is untouched because it proxies everything to the Next.js app on `127.0.0.1:3001`. Each block gained one `location = /health` carrying the same upstream and headers as its `/api/` neighbour -- `X-Forwarded-Proto $scheme` on `:80`, hard-coded `https` on `:443`, matching each file's own convention. The script is idempotent, refuses unless it makes exactly one insertion per file, backs up to `/root/nginx-backup-<ts>/` and prints its own rollback.

**The rehearsal caught a defect in the fix, not in the config.** The first draft anchored on `location / {`, which in the `:80` block sits *below* a `# SPA history fallback.` comment, so the inserted block landed between the comment and its location and left the comment describing the health endpoint. The anchor is now whichever of the comment or the location comes first. Running the real script against copies in `/tmp/rn-health-rehearsal2` before touching the box is what showed it; the applied diff is +16/-0 per file, and the live files match that exactly against the backup.

**Verified on all three listeners, and the public http probe is not one of them.** Public `https://staging.restnest.ca/health` (Cloudflare edge → origin `:443`), origin `:443` and origin `:80` (both pinned with `--resolve`) each answer `200 application/json` with the Worker payload. A public `http://staging.restnest.ca/health` probe proves nothing about the `:80` block: the hostname resolves to Cloudflare edge IPs and the zone 301s plain HTTP to HTTPS, so the request never reaches the origin -- measured `301` → `https://staging.restnest.ca/health` before the change. Negative controls: `/healthz`, `/health/x` and `/health/` still answer `200 text/html` from the SPA, so the exact match is exact and did not become a prefix; `/` `200 text/html`, `/api/properties?limit=1` `200 application/json`, `/admin/rows/guests` `401 application/json`; the transport log took the `/admin/` request (1,176 → 1,177 lines); `media-staging.restnest.ca/health` is still `404`, so the media-origin gate's premise is unchanged. Evidence: `/tmp/rn-health-apply-20261211.log`, rc=0, `nginx -t` successful, one reload, backup `/root/nginx-backup-20261211202528/`.

**Two comments in the repo became false and were corrected rather than left.** `scripts/deploy-worker.sh` lines 31-35 said "nginx has no `location = /health`"; they now record that both blocks have one and explain why the gate *still* probes `WORKER_ORIGIN` -- that origin runs the bundle, so a broken nginx proxy cannot mask a Worker problem and a Worker problem cannot mask a broken proxy, and collapsing the two would turn one signal into two that agree by construction. The comment at line 462 ("the same trap as /health above") now names which of the two is fixed. The gate deliberately did not switch to `$BASE`.

## 2026-12-11 — the legacy CI job's red was an undeclared dependency, and the VPS build could not have shown it

Fixing the gallery was necessary and not sufficient. CI run `48850178874` (`389dec7`) still ended `failure`, and step-level detail says where: `npm ci --no-audit --no-fund` **succeeded**, `npm run build` **failed**, and the other four jobs were green. Reading the conclusion instead of the steps would have sent me back to the gallery.

**Reproduced faithfully, and the error is one line.** A pristine `git archive` of `389dec7` into `/tmp/rn-legacy-repro` -- no parent `node_modules`, exactly like a runner -- built in a `node:22` container, the same Node major and the same two commands `ci.yml` runs, exits **2** with a single diagnostic: `src/components/PropertyCard.tsx(3,42): error TS2307: Cannot find module 'lucide-react' or its corresponding type declarations.` (`/tmp/rn-legacy-build-node22.log`, 1,792 bytes, 19:47).

**That dependency was declared at `bdb010f` and the same two merges took it out again.** `git log --full-history bdb010f..HEAD -- restnest-react/package.json` names `d2812ae` and `ea4d9a0`. HEAD's `restnest-react/package.json` and `package-lock.json` are byte-identical to the import commit `4d41e47`, which never declared it -- the import resolved `lucide-react` from the sibling admin app's `node_modules`, which is precisely what `bdb010f` fixed on 2026-11-28. `git diff --stat bdb010f HEAD -- <both paths>` was exactly **11 deletions**, so `git checkout bdb010f -- <both paths>` is the whole repair: md5 `9126bf1b2261baa8b0f0f29eabd8d170` and `e8278f91738ae35a741ce94c49c20b1e`, matching `git show bdb010f:<path>` (`eb1002f`).

**Why the VPS build said "passes".** The root admin app declares `lucide-react@^0.446.0` at `package.json:53`, so `/root/restnest-main/node_modules/lucide-react` exists, and TypeScript walks up out of `restnest-react/src/` and finds it. `npm run build` in `/root/restnest-main/restnest-react` on Node v24.23.0 exits 0. That is a **false pass**, and it is the same masking recorded on 2026-11-28 as "the import was undeclared in `restnest-react/package.json` and had resolved locally from the root admin `node_modules`" -- the merge undid the declaration, and the sibling `node_modules` undid the evidence that would have caught the undo. The rule: **verify a sub-app build from an isolated copy, never from the monorepo tree.** A `node:22` container over `git archive` is two commands and costs three minutes; building in place costs a week of red CI and a wrong diagnosis.

**After the fix the same container exits 0** -- `✓ built in 5.88s`, zero `error TS` lines (`/tmp/rn-legacy-build-node22-fixed.log`, 5,997 bytes) -- and `postbuild` ran, printing `IndexNow notification skipped (set RESTNEST_INDEXNOW=true to enable).` That is the `dccf9c5` gate holding in a CI-faithful environment for the first time: eight production `restnest.ca` URLs stayed unsubmitted from a clean build.

**And the scan from the entry below is corrected, because it had a blind spot.** It asked "which files does HEAD now match the handover snapshot `9918387` on", which cannot find a repair made *after* the import commit: `bdb010f`'s fix post-dates `4d41e47`, so HEAD matched `4d41e47` (which also lacks `lucide-react`) and differed from `9918387` for unrelated reasons. The question that works is "what did the merges revert", answered by `git log --full-history <fix>..HEAD -- <path>`. Three files, two merges, nine days.

## 2026-12-11 — two of the three 2026-11-28 repairs were silently reverted by the 12-02 merges, and one of them re-armed a production side effect

`PROJECT_STATUS.md` records three repairs made on 2026-11-28 and imported at `4d41e47`. Two are not in the tree today. The merges `d2812ae` ("integrate D1 migration commits into main", 12-02 11:35) and `ea4d9a0` ("import RestNestHQ/restnest codebase to main repo", 12-02 16:21) resolved both files back to the pre-repair handover snapshot `9918387`, and nothing in the simplified history says so: `git log -- <path>` shows one commit for each, because history simplification drops the merge that undid the change, and `git log -S<string>` finds nothing, because the edit was resolved away rather than reverted in a commit. The repairs looked like they had never been made. `KNOWN_ISSUES.md` bullet 25 even recorded the wrong history -- "the file has exactly one commit in history (`9918387`)" -- which is what made the loss invisible for nine days.

**The dangerous one is `restnest-react/scripts/ping-search-engines.mjs`.** It hard-codes `SITE_URL = 'https://restnest.ca'` and POSTs eight production URLs (`/`, `/properties`, `/experiences`, `/blog`, `/about`, `/contact`, `/faq`, `/journey`) to `www.bing.com/indexnow`, `yandex.com/indexnow` and `api.indexnow.org/indexnow`. `restnest-react/package.json` runs it as an unconditional `postbuild`, so any successful build in that tree notifies production search engines. The 2026-11-28 repair gated the call behind `process.env.RESTNEST_INDEXNOW === 'true'`; the revert removed the gate. `.github/workflows/ci.yml:55` still carries "RESTNEST_INDEXNOW is intentionally unset: CI must never ping search engines" -- a comment describing a gate that no longer existed. **CI was protected by accident alone**: the legacy job's `tsc -b` failed on the reverted gallery below, so `postbuild` never ran. `npm` executes `postbuild` only when `build` succeeds, and that short-circuit was the only thing between a CI run and eight production pings -- a protection made of an unrelated bug.

**The second is `restnest-react/src/components/PropertyGallery.tsx`**, the cause of the red legacy CI job. The reverted file calls `openImageView` at lines 161 and 263 and `getCardImageUrl` at line 330, none of which are defined, and wraps a non-Swiper grid in `</SwiperSlide>` / `</Swiper>` closers at 272-274. `npm run build` exits **2** with `TS1005: ')' expected`, two `TS17002: Expected corresponding JSX closing tag for 'div'` and `TS1381: Unexpected token` (`/tmp/rn-legacy-build-before.log`, 456 bytes, 19:39). The file *does* define `openLightbox` at line 72 and uses it correctly at six other call sites, so two of the three defects are the wrong name for a helper already in scope -- which is why the earlier note that "someone must define the two missing functions" was the wrong framing.

**Both were restored verbatim from `4d41e47`, not rewritten.** `git diff --stat 4d41e47 HEAD -- <path>` is empty for each, and the md5 matches across the local mirror, the VPS working tree and `git show 4d41e47:<path>`:

| file | md5 | commit |
|---|---|---|
| `restnest-react/scripts/ping-search-engines.mjs` | `f86c7fa428f8e57a4aa50552f8a647c1` | `dccf9c5` |
| `restnest-react/src/components/PropertyGallery.tsx` | `01dcab17d18b72155ec529a8dc189033` | `389dec7` |

The order was deliberate: the gate had to land first, because restoring the gallery makes the build succeed and therefore makes `postbuild` fire. The after build is the first time `postbuild` has run in this repository's life, and it printed `IndexNow notification skipped (set RESTNEST_INDEXNOW=true to enable).` at line 65 of `/tmp/rn-legacy-build-after.log` (4,386 bytes, 19:40) beneath `✓ built in 6.17s`, exit **0** -- the gate proven in the exact context it exists to protect, rather than merely syntax-checked.

**Scope: the scan that found these two was measuring the wrong question, and a third loss slipped through it.** For every path differing between `4d41e47` and `9918387`, ask whether HEAD now matches `9918387`: 117 candidates, 2 hits -- `README.md` (intentional; the source README is preserved as `README.source.md`) and `PropertyGallery.tsx`. The IndexNow script no longer appears because it had already been restored. The scan lives at `/tmp/rn-revert-scan.sh` and its predicate is sound for what it asks, but it **cannot** find a repair that was made *after* the import commit, because such a file never matched the handover snapshot in the first place. That is exactly how the third loss hid: `lucide-react` was declared at `bdb010f`, four days after `4d41e47`, so HEAD's `restnest-react/package.json` is byte-identical to `4d41e47` (which also lacks it) and differs from `9918387` for unrelated reasons. The right question is "what did the merges revert", answered by `git log --full-history <fix>..HEAD -- <path>` -- which names `d2812ae` and `ea4d9a0` for all three files. See the entry above for that one.

## 2026-12-11 — five hours and fifty minutes of transport data: the stall has an address family, and three published claims about it were wrong

The instrument went in at 13:34:56 and ran to 19:25:13. **1,000 lines, 984 claim polls**, plus 10 credential-less `GET /admin/counts` probes and 5 scanner probes (`/admin/.env`, `info.php`, `phpinfo.php`, `nova`, `config.php` -- all 404). `/root/scratch/rn-transport-stats6.log`, rc=0. Three claims in the entries below are wrong and are corrected here rather than quietly edited out.

**Correction 1 -- `access.log` stopped seeing `/admin/` at the reload, so "zero claim 499s since 13:34:56" was measured on a file that no longer received the requests.** nginx's `access_log` *replaces* what it inherits: putting `access_log … rn_transport;` inside `location /admin/` (`sites-available/restnest-tls:47`) removed `/admin/` traffic from the http-level `access_log /var/log/nginx/access.log;` (`nginx.conf:40`) at the same moment it added the transport record. The entry below read `awk '$9==499'` over `access.log` and got zero, which was a blind spot, not an improvement. The transport log's own `status=` field shows **7 × 499 in 984 polls** -- one poll in 140, against the historical one in 311. Restoring `combined` for `/admin/` is one extra `access_log` line in that location and needs the same reload approval; until then every poll count has to come from the transport log.

**Correction 2 -- `$connection_requests` is the client connection, not the upstream.** The entry below cited `conn_requests=1` on every poll as evidence that nginx opens a fresh connection to Cloudflare per claim. That variable counts requests on the *client* connection; here it reads `{1: 850, 2: 122, 3: 21, 4: 3, 5: 1, 19: 1, 30: 1, 37: 1}` and says nothing whatsoever about the upstream side. The evidence for "nginx holds no keepalive to the Worker host" is that no `upstream {}` block exists anywhere in `/etc/nginx` -- a fact about the configuration, which the log cannot show. The connect phase is still worth timing; it was just never justified by that field.

**Correction 3 -- the one-in-311 rate was an artifact of the old measurement, not a milder version of this one.** It counted only stalls that ran past the runner's 30 s ceiling. With a 5 s connect bound and a 10 s claim ceiling the same path shows **20 retried requests in 984 polls = 1 in 49**, and 7 of those 20 ended in an abort instead of a heal.

**The finding: every one of the 20 stalls started on an IPv6 address, and no IPv4 attempt ever failed.** Over all 1,000 lines the attempt-1 address is evenly split -- `104.21.81.117` ×259, `172.67.159.208` ×251, `[2606:4700:3032::ac43:9fd0]` ×248, `[2606:4700:3030::6815:5175]` ×241 -- so nginx is not IPv6-first by configuration, and the retry set alone could not have shown this. Stall rate per address: **0/259, 0/251, 11/248 (4.4%), 9/241 (3.7%)**. All 20 stalls are on the two IPv6 edges; 0 of 510 IPv4 attempts stalled. Were the stall family-neutral, 20 of 20 landing on IPv6 would be about 0.49^20, one in a million. This retires the entry below's "it does not settle an address-family fault": `curl -6` connecting in 5 ms was true and irrelevant, because a single successful connect says nothing about a 4% intermittent blackhole.

**The two flavours of IPv6 failure, read per attempt rather than per request.** Attempt 1: **18 × 504** -- the connect never completed, 5.00x s, exactly `proxy_connect_timeout` -- and **2 × 502** after ~1.0 s, where the connect completed and the edge errored. Attempt 2: 7 landed on IPv4 and returned **200, seven for seven**; 13 stayed on IPv6 and returned 3 × 200, 3 × 502, and 7 × `-`, meaning still in flight when the client left. Attempt 3 exists on 3 lines, all IPv4, all 200 -- which also settles that nginx is not capped at two tries by default. **Every attempt that landed on IPv4 answered 200: 10 of 10.**

**The 7 aborts are the runner's ceiling, not nginx's.** All seven are two-attempt lines with `upstream_status=504, -` and `request_time` 8.108, 9.157, 9.669, 9.695, 9.715, 9.891, 9.895 s: 5.0 s burned on the dead IPv6 connect, then 3.1-4.9 s into the second attempt when `RUNNER_CLAIM_TIMEOUT_MS = 10000` fired. The runner journal agrees event for event -- **10 `tick_failed` since 13:30: 7 `AbortError` at `ms=10000…10007 timed_out=yes`, and 3 `read ECONNRESET` at `ms=426…448`** (`/root/scratch/rn-runner-journal-1918.log`) -- and the 7 AbortErrors pair one-to-one with the 7 nginx 499s. The clock difference (runner 10.0 s, nginx 8.1-9.9 s) is the runner's own handshake before nginx starts counting: `staging.restnest.ca` resolves to `2606:4700:3031::6815:42c1` and `2606:4700:3032::ac43:a3e9`, the same two addresses the probe's `via=` lists first, and `error.log` names the client as `172.70.243.168`, a Cloudflare address. So the poll path is runner → Cloudflare → nginx → Cloudflare → Worker, and nginx's `request_time` begins after the first two hops. One gap is unexplained rather than smoothed: the 8.108 s abort leaves ~1.9 s between the two clocks where the probe's handshake accounts for ~0.3 s.

**The probes were healthy while the polls stalled.** All 10 `tick_failed` lines carry a completed probe -- `dns=1-25ms connect=260-766ms tls=273-779ms ttfb=399-5012ms`, `probe_head="HTTP/1.1 401 Unauthorized"` -- a credential-less `GET /admin/counts` that proves the path works, writes nothing and cannot spend an attempt. Nine of the ten read `ttfb` under 1 s; one read 5012 ms, i.e. the Worker was momentarily slow too. Ten probes for ten failures is the instrumentation behaving as designed, and it is what makes "the path was fine, the claim stalled" a measurement rather than an inference.

**Keepalive is not the win the entry below predicted.** A *successful* connect costs p50 **0.016 s**, p90 0.039 s, p99 1.545 s, max 4.129 s (n=980; the 20 timed-out attempts carry no connect value at all). The healthy median `request_time` is 0.437 s and on clean lines it equals `response_time` to within a millisecond, so per-poll connection setup to Cloudflare is not a measurable share of the cost: an `upstream {}` block with `keepalive` would save about 16 ms of 437 ms and would not touch the tail. The tail is entirely "one IPv6 edge stops answering the TCP connect".

**What the data supports, in order of risk.** (a) `proxy_connect_timeout 2s` instead of 5s -- p99 of a successful connect is 1.545 s, so 2 s bounds the dead wait without failing honest ones, and the retry it frees healed 10/10 on IPv4; worst case four attempts × 2 s = 8 s still fits inside the 10 s ceiling. One directive, no change to URI or TLS semantics. (b) `RUNNER_CLAIM_TIMEOUT_MS` 10 s → 15 s -- no reload, just the unit's environment and a restart, and all seven aborts were within 1.9 s of the line. (c) forcing IPv4 for this one upstream is the root fix but carries config risk: `resolver … ipv6=off` needs a variable `proxy_pass`, which changes URI handling and requires `proxy_ssl_name` to be checked, while an `upstream {}` block of the two IPv4 anycast addresses goes stale as Cloudflare rotates them. The `resolver` rejection recorded below was about *staleness*; this is a different reason and does not revive that objection, but it needs its own rehearsal before it touches a live location. All three need the operator. **(a) was applied on 2026-12-12** -- see the entry at the top of this file; (b) and (c) remain open, and (b) turned out not to need doing, because the arithmetic that justified 2 s is the same arithmetic that makes the 10 s ceiling sufficient again.

**A tooling correction, because the numbers above were briefly wrong.** `/root/scratch/rn-transport-stats.py` (not committed -- a scratch analysis tool, like the wedge harness) had a fixed two-group regex, so the three lines carrying *three* upstream attempts were rejected as "unparsed" and it published 17 retries where the file held 20. It now captures every repeated field as a list and **prints** any line it cannot match instead of counting it silently: a summary that drops what it cannot parse is the same fiction as a test step that runs zero files, and this one had already produced a published rate three lines short. Verified against a six-line fixture built from real log lines plus one deliberately malformed line -- 6 scanned, 5 parsed, 1 unparsed and shown, attempts `{1: 2, 2: 2, 3: 1}` (`/root/scratch/rn-transport-stats-fixture.log`). The same work exposed two more instances of the class: `h2=` is empty for HTTP/1.1 requests and requiring `\S+` there had dropped five scanner probes; and a loop variable named `f` shadowed the script's `float()` helper and killed the run at the next stats call -- caught only because the command echoed its own `rc` (`rc=1`), which is the habit that has now caught four things today.

## 2026-12-11 — the admin CI job was red because three scripts it calls were never in package.json

`KNOWN_ISSUES.md` bullet 25 has recorded "CI red since 2026-12-04" for a week, and the diagnosis in it was right about the mechanism and stale about one of the three causes. Measured at step level on the VPS rather than inferred from the run conclusion: at `00bc14f` the admin job's `npm run build` **succeeded**, the step named `Admin helper unit tests` failed, and the three steps after it were `skipped` — the job was not red because the admin app broke, it was red because `.github/workflows/ci.yml` runs `npm test`, `npm run content-engine:typecheck` and `npm run content-engine:test` and the root `package.json` defined none of them. `npm test` dies on `Missing script: "test"`; the two engine steps never got to run at all. `admin-server/README.md` documents `content-engine:dev`, `content-engine:test` and `content-engine:typecheck`, so these were lost from `package.json`, not never written — and the workflow's own header comment ("Checks are deliberately honest") is what a step that cannot run violates.

**Restored, and each one verified against this tree before the commit** (`/root/scratch/rn-ci-scripts2.log`, with the exit code printed by the script itself rather than read off a pipe — the first verification run reported `rc=0` for a failing command because `$?` after a pipeline is `tail`'s):

| script | command | result |
|---|---|---|
| `test` | `node --test src/lib/*.test.mjs scripts/content-runner/*.test.mjs` | **29 pass, 0 fail** — `restnest-poll` 2 + `runner-core` 27, the suite today's transport work extended |
| `content-engine:typecheck` | `tsc --noEmit -p admin-server/tsconfig.json` | **rc 0** |
| `content-engine:test` | `find admin-server/src -name '*.test.mjs'` → `tsx --test` | **9 pass, 0 fail** |

The engine script guards its own input: if `find` returns nothing it prints `no admin-server engine tests found` and exits 1, because a test step that silently runs zero files is the same fiction as one that cannot run. That guard earned its place immediately — the first attempt was `tsx --test admin-server/src/content/`, and tsx resolves a directory argument as a module, throwing `ERR_MODULE_NOT_FOUND` on `index.json` rather than discovering the tests inside it. `content-engine:dev`, which the README also documents, is still missing and deliberately not guessed at: it starts a server, and an unverified script that binds a port is worse than an absent one.

**The CI outcome, measured at the run level as bullet 25 insists.** At `9805573` (run 48843961229): **admin app `success`** with every step `success` and none `skipped` — build, 29 helper tests, engine typecheck, 9 engine tests, advisory lint — and D1 Worker, Next.js public app and the secret guard still green. **Four of five jobs pass; the workflow still concludes `failure`** on the fifth.

**The fifth is a decision, not a fix, so it is left alone.** `restnest-react` does not compile, and bullet 25 already said the answer there is to delete the tree (RN-S15 / RN-S25 / RN-S33) or make the job advisory rather than restore a build for code scheduled for removal. What measuring added: the JSX breakage is only half of it. Balancing the two stray closers at `PropertyGallery.tsx:272`/`274` does clear `TS1005` and its three follow-ons — tried, verified, then **reverted**, because it cannot make the job green by itself and leaving a half-repair in a tree slated for removal is churn. The file also calls `openImageView` (lines 161, 263) and `getCardImageUrl` (330), **neither defined anywhere in it**, and it has exactly one commit in history: `9918387`, the 2026-09-29 handover snapshot. So making it build means inventing behaviour for a component nobody runs — no systemd unit, no nginx reference, and production `restnest.ca` serves `/_next/static`, i.e. the Next.js app. Two cautions recorded rather than acted on: the VPS's `restnest-react/node_modules` is missing most declared dependencies, so a local `tsc -b` there reports 46 errors of which only seven are real (CI's `npm ci` installs the declared plugins), and `admin-server/` — the engine the restored scripts test — is the **legacy** transport: `automationFetch()` throws 503 when `VITE_AUTOMATION_API_ORIGIN` is unset and no build sets it, while `useContentAutomation` picks `restnestFetch` in Worker mode, so on staging those nine tests cover dormant code paths.

## 2026-12-11 — the transport stall gets a clock, and the first slow sample is nginx connecting to Cloudflare

The operator approved the two changes that #93 had been waiting on -- an nginx reload and a runner restart -- and the instrument paid for itself on the eighth poll after it went in. Both sides of the path now time themselves.

**nginx.** `scripts/instrument-staging-transport.sh` (pattern borrowed from `add-forwarded-host.sh`: back up, patch, `nginx -t`, reload, print the rollback) adds a named `log_format` in a new `/etc/nginx/conf.d/restnest-transport-log.conf`, one `access_log` line inside `location /admin/` of the TLS site, and `proxy_connect_timeout 5s`. The http-level `combined` log is deliberately untouched -- every measurement taken from `access.log` so far, including the 24,598-poll count above, stays reproducible *(wrong from 13:34:56 onward: a location-level `access_log` **replaces** the inherited one, so `/admin/` traffic left `access.log` when the transport line went in -- see the 2026-12-11 "address family" entry, correction 1)* -- so timings land in a second file beside it, one record per request, rotated by the existing `/var/log/nginx/*.log` stanza. The insertion is checked to land exactly once before the file is moved into place, and the run is logged in `/root/scratch/rn-nginx-instrument.log` (backup: `/root/nginx-backup-20261211133456`).

**What was *not* changed, because it was measured first.** `resolver` plus a variable `proxy_pass` is the standard answer to "nginx pinned a Cloudflare IP that has since moved", and it was on this entry's list. It is wrong here: `ss -tnp` during live polls shows nginx's upstream peers are `104.21.81.117` and `172.67.159.208`, which is exactly what `getent ahostsv4 restnest-staging-api.restnest.workers.dev` answers now, so there is nothing stale to re-resolve -- and a literal `proxy_pass` ignores `resolver` anyway, so adding it would have been decoration. What the same capture did show is `conn_requests=1` on every poll: nginx opens a fresh connection to Cloudflare per claim, which is why the connect phase is worth timing at all. *(Retracted: `$connection_requests` counts the **client** connection, so it is not evidence about the upstream. The real evidence is that no `upstream {}` block exists in `/etc/nginx` -- and the connect phase turned out to cost p50 0.016 s, so it was never the thing worth timing. See correction 2 in the entry above.)*

**Runner.** `readConfig` gained `RUNNER_CLAIM_TIMEOUT_MS` (default 10 s, clamped 2-60 s) and `claimJob` now uses it instead of inheriting the 30 s report ceiling. Lowering it became safe at `65ae5f8`: before that, a claim whose response never arrived spent one of a topic's three attempts, so a 10 s ceiling on a 20 s poll could have killed a topic in a minute of bad routing; now it costs a retry. A failure line carries what it could not before -- `phase=claim|report`, `ceiling_ms`, `ms`, `timed_out`, `cause` (the `.cause` chain node hides behind `fetch failed`: `AbortError`, `connect ETIMEDOUT 104.21.81.117:443`, an `AggregateError` of `EAI_AGAIN`) -- and `transport="dns=… connect=… tls=… ttfb=… via=…"` from a probe that walks the same three socket phases and then times `GET /admin/counts` with **no** credential: it reads the hop, writes nothing, cannot spend an attempt, and cannot publish. It runs only after a failure that already cost the poll. The idle claim reason, which `tick()` used to discard, now reaches the journal as `claim_idle` -- throttled to a state change or five minutes by `shouldLogIdle`, never throttled when `queued > 0` and nothing was handed out, which is the wedge signature from the entry above. A claim that succeeds in half its ceiling logs `claim_slow` instead of waiting to fail. Suite **27/27** (was 23), `/root/scratch/rn-transport-tests2.log`, `node --check` clean on both files, installed to `/usr/local/lib/restnest-content-runner/` by the same two `install -m 0644` lines `install-runner.sh` uses, `diff -q` silent against the repo, service `active`.

**The first numbers, and what they say.** Twenty-four authenticated claim polls, timed from both ends at once:

```
nginx  request_time  p50 0.416s   p90 0.468s   max 4.570s   non-200: 0
nginx  connect_time  p50 0.014s   p90 0.022s   max 4.129s   connect > 0.5s: 1 of 24
nginx 13:37:42       request_time 4.570s  connect_time 4.129s  status=200  upstream=[2606:4700:3032::ac43:9fd0]:443
runner 13:37:42.703  claim_idle reason=queue_empty queued=0 ms=4953 ceiling_ms=10000
runner 13:42:50.588  claim_idle reason=queue_empty queued=0 ms=463  ceiling_ms=10000
```

So the healthy shape is: the Worker takes ~0.40 s, nginx's connect to Cloudflare takes 14 ms, and the runner's whole round trip reads 463 ms -- 40 ms of that is its own TLS to the app host, which is why `claim_slow` never fires at a 5 s threshold. The one outlier spent 4.13 s in nginx's connect and 0.44 s in the Worker: **the Worker's share never moved.** That is why **the attribution in the entry above is superseded.** Yesterday's reasoning ("nginx started answering as the runner's 30 s expired, so the wait was spent in front of nginx") was inference from `499 0` lines, and what a per-phase clock shows for a stall of this shape is the wait sitting *inside* nginx, on its way to Cloudflare. The facts it was built on stand -- `$time_local` is request start, those polls wrote zero bytes -- they simply did not locate the hop. One connect outlier in twenty-four is a rate, not a diagnosis, and `error.log` carries roughly three to four `peer closed connection in SSL handshake … to upstream` a day on this same route (23 of them on `jobs/claim`), so the tail is real and the new log is what will show its shape over days. The idle-reason line works as intended too: 24 polls produced exactly two `claim_idle` lines, five minutes apart, because `shouldLogIdle` prints a state change and then holds.

**A prediction the same log can falsify.** With `proxy_connect_timeout` at 5 s instead of the 60 s default, a connect that hangs should now end as nginx's own `504` inside the runner's 10 s ceiling -- a named failure with a `connect_time` attached -- rather than the runner giving up first and nginx recording a `499` with nothing said. If claim `499`s keep appearing at the old rate alongside no `504`s, the stall is not in this connect and this entry was wrong twice.

**That prediction got its first test nine minutes after it was written, and the result was better than predicted.** `claim_slow ms=5866 ceiling_ms=10000 status=200` at 13:46:00, and the same poll as nginx recorded it:

```
2026-12-11T13:46:00+01:00 "POST /admin/content/jobs/claim" status=200 sent=23
request_time=5.523  connect_time=-, 0.018  header_time=-, 0.518
response_time=5.005, 0.518  upstream_status=504, 200
upstream=[2606:4700:3030::6815:5175]:443, 172.67.159.208:443  conn=13036 conn_requests=1
```

Two upstreams in one line means nginx tried the first address, gave up, and tried the second. `error.log` has the matching entry for the same connection: `upstream timed out (110: Connection timed out) while connecting to upstream` -- the *connect* phase named by nginx rather than inferred from a duration, and 5.005 s is exactly the ceiling that went in this afternoon. `proxy_next_upstream`'s default (`error timeout`) then retried the IPv4 edge address, which answered `200` in 0.518 s. The runner got a normal claim in 5.866 s inside its new 10 s ceiling, the queue spent nothing, and nginx recorded a `200` with 23 bytes where this same stall used to leave `499 0`. One correction to the paragraph above: the `504` is real but it lives in `upstream_status`, not the client status, because the retry healed it before the runner ever saw a failure -- `claim_slow` is now the signal, not `tick_failed`. And the disappeared `499` is the effect: zero claim `499`s in `access.log` since the 13:34:56 reload, the last one at 13:24:19, thirteen minutes earlier. *(False negative: `access.log` had stopped receiving `/admin/` traffic at that same reload, so the zero was a blind spot. The transport log holds **7 × 499** in 984 polls -- see correction 1 in the entry above.)*

**What this sample does not say.** It does not settle an address-family fault. `curl -6` and `curl -4` against `/health` at 13:50 each connect in ~5 ms three times running, so the box's IPv6 route to Cloudflare is not broken; the first edge address nginx tried was simply unresponsive for five seconds. Two of the three historical `peer closed connection in SSL handshake … to upstream` lines in `error.log` do name IPv6 edge addresses (`[2606:4700:3030::…]`, `[2606:4700:3032::…]`), which is a pattern to watch in the new log rather than a conclusion one sample supports. *(The pattern was the conclusion: 5.9 h later all 20 stalls are on IPv6 and 0 of 510 IPv4 attempts stalled. The `curl -6` reasoning was the flaw -- three successful connects cannot rule out a 4% intermittent blackhole, and the probe hits `staging.restnest.ca` while nginx connects to `restnest-staging-api.restnest.workers.dev`, which are not the same endpoint. See the entry above.)*

## 2026-12-10 — the content queue stops spending an attempt on a claim nobody received

`tick_failed` in the runner's journal started as a transport question and ended as a correctness one. 250 are on record since 2026-12-04 and they reconcile against staging's nginx access log: **161** read `claim failed with 500` — the account-wide D1 write-quota freeze of 2026-12-07 (122) and 2026-12-08 (39), which clears at 00:00 UTC, and `POST /admin/content/jobs/claim` counted the same 161 500s — plus **82** `This operation was aborted`. Over the six complete days 2026-12-05 → 2026-12-10 the rotated logs hold **24,598** claim polls and **79** of them ended `499` with 0 bytes written: **one poll in 311**, about thirteen a day.

**The aborts are not the Worker hanging.** nginx's `$time_local` is the request **start** — proved with a throttled upload — and each of 2026-12-10's 20 claim aborts is logged within a second of a runner `tick_failed`, 19 of them to the second, with `499 0`: not one response byte had been written. Nginx therefore began answering as the runner's 30-second `RUNNER_REPORT_TIMEOUT_MS` expired rather than 30 seconds before it, so the wait was spent in front of nginx, on the node → Cloudflare → origin path. The two sources are not interchangeable and the gap is worth naming rather than smoothing over: that journal day holds 24 aborts against 20 claim `499`s, and one of the four leftovers is a claim that returned `502` with a body. Which hop stalls, and what the runner was doing when it gave up, is what the instrumentation deferred at the end of this entry is for. *(Superseded on the last point: the instrumentation went in the same day and the first stall it caught was nginx's connect to Cloudflare, inside nginx rather than in front of it -- see the 2026-12-11 entry above.)*

**The part that mattered is what an aborted claim leaves behind.** `claimJobQuery` wrote `attempt_count = attempt_count + 1` as part of the claim, so a claim that succeeded server-side and whose response never arrived spent one of `CONTENT_JOB_MAX_ATTEMPTS = 3` on a generation that never started. `oldestQueuedJob()` is `ORDER BY created_at ASC LIMIT 1` with no attempt filter, so after three of those the row is still the head of the queue on every poll, still `queued`, and permanently refused by the claim's own guard: the queue reports work, hands out nothing, and every healthy job behind that row starves. Nothing logs it. `/root/scratch/rn-runner-wedge/runner-wedge-proof.mjs` (not committed: it is a proof harness, the durable controls are in `worker/scripts/content-automation.test.mjs` and `scripts/qa-content-check.sh`) runs the Worker's real builders against the real migration DDL and shows exactly that — three lost claims, zero generations attempted, `claim_taken` forever after.

**Attempts are now counted by report, not by claim.** `claimJobQuery` no longer touches the column (its `attempt_count < ?` guard stays as a belt), and `reportOutcomeJobQuery` is the only writer: it increments once, clears `claimed_at`, stamps `completed_at` only for a terminal status, and is guarded on `status = 'running'` so a late report cannot resurrect a reaped row. Both report sites — the 422 unparseable-draft path and `POST /jobs/:id/fail` — now go through it with `attempts + 1 >= MAX`, which keeps "three generations maximum" meaning what it did before. The success write counts too, because the panel's attempts column has to keep telling the truth about a job that produced an article; it gained the same `status = 'running'` guard.

**Three things the poll could previously not see are now handled in one pass.** `hasStaleJobQuery` gates the 900-second reap, which until now was an unconditional UPDATE on a ~20-second poll (~4,100 writes a day) against the same account-wide quota that froze this database on 2026-12-07; the gate's predicate is the reap's verbatim, and the assertion that they cannot drift is in the unit controls. `terminaliseExhaustedJobQuery` retires a `queued` row that can never be claimed, inside a bounded loop (`CONTENT_CLAIM_PICKS = 5`) so a pathological queue is cleaned across polls rather than turned into a scan of writes. `claimableQueuedCountQuery` makes the idle figure mean "rows a claim can still take", and a poll that retired something says so (`retired_exhausted`, only on that poll). Being precise about the last one, because it is easy to overstate: that field is in the claim **response body**, and the runner logs nothing for an idle poll (`tick()` returns the reason, the loop discards it), so the condition is not yet visible in the journal — the sim asserts it at the route (`the poll reports what it retired`), and surfacing it there is a one-line runner change that belongs with the transport instrumentation below.

**Proof.** Worker suite **179/179** (was 173; six new controls, including one that asserts `attempt_count` is 0 immediately after a claim and one that reads `index.ts` to keep the increment from being re-added somewhere else), `tsc --noEmit` silent, the runner's own suite **23/23**, and `scripts/qa-content-check.sh` against its own sim — **246 `[ok  ]`, 0 `[FAIL]`, `content automation checks passed`**. Each ran against the tree this entry is committed from: `/root/scratch/rn-queue-fix-tests3.log`, `-tsc3.log`, `-core3.log`, `-qa4.log` (2026-12-11 02:16 +0100). The harness's three attempt assertions moved with the semantics, and it gained a section that the first run wrote wrong and the second one corrected: the handler does not need two polls to clear a dead head, it retires it and hands out the healthy job in the same call.

**Deliberately not done.** The stall itself, and the two ways to see it — a `RUNNER_CLAIM_TIMEOUT_MS` below the runner's 30 s ceiling with dns/connect/ttfb on the failure line, and `resolver` + a `proxy_connect_timeout` + `$request_time $upstream_response_time` in the staging nginx config, which needs a reload and an explicit approval. One consumer had to move with the semantics: `run-drafts.mjs` reads `job.attempt_count` to label the generation in flight, and now derives `attempt_count + 1` from it. Deployed by the operator on 2026-12-11 — see the addendum below. Both halves of that deferral landed the same day, approved by the operator and measured live: see the 2026-12-11 entry at the top, including why `resolver` turned out not to belong in it.


## 2026-12-11 (addendum to the entry above) — the queue fix is live on staging, and the installed runner copy moved with it

`bash scripts/deploy-worker.sh` from `/root/restnest-main` at a tree reading `65ae5f8`. Wrangler 4.170.0 uploaded 218.13 KiB (gzip 48.50 KiB, Worker startup 4 ms), deployed the triggers, and reported **Current Version ID `514a59cb-9423-4325-aefc-9212b4261451`** at `https://restnest-staging-api.restnest.workers.dev`. The edge wait said `new bundle answering after 0s`, and every gate in the script passed (`all probes passed`): the four content-automation routes and the six public-content routes still answer 401 `unauthenticated` without a session, `POST /admin/content/jobs/claim` and the report route still refuse an anonymous runner with 401 `runner_unauthorized`, the RN-S6 allowlist still echoes only `https://staging.restnest.ca`, RN-S5's 12 sampled objects still arrive as images under the sandbox CSP with no credentialed CORS, and the media origin still refuses `/health` and a login POST with 404. The binding table confirmed the vars this batch did not touch are still set — `MEDIA_HOST=media-staging.restnest.ca`, `ALLOWED_ORIGINS=https://staging.restnest.ca`, `ENVIRONMENT=staging` — which is where a dropped `.dev.vars` migration would have shown up first.

**The runner needed a second command, and that is worth recording as a trap.** The service does not execute the repo file: `restnest-content-runner.service` has `ExecStart=/usr/bin/node /usr/local/lib/restnest-content-runner/run-drafts.mjs`, an installed copy that was still the 2026-12-05 build. `install -m 0644` of the committed file plus `systemctl restart` took it to `active`, and `diff -q` against the repo file is silent, so the running code and `65ae5f8` are the same bytes. The journal's `runner_start` line after the restart reads `mode=http origin=https://staging.restnest.ca production=no poll_seconds=20 max_jobs=1 model=upstage/solar-mini-4-5:free` — the same topology as before, which is the point.

**What is proven live and what is not.** The auth, CORS and media gates above are live assertions against the new bundle. The wedge-clearing path is not: `retired_exhausted` only appears on a poll that actually retires a `queued` row at the attempt cap, and there is no evidence such a row existed in staging D1 at deploy time — the agent cannot read the queue without the Cloudflare token, and the runner logs nothing for an idle poll, so the absence of a journal line proves nothing either way. That behaviour rests on the sim: `scripts/qa-content-check.sh`'s two blocks (dead head with a follower behind it, dead head alone) plus `the job behind a dead head runs` / `the poll reports what it retired` are what stand behind it. The next real wedge, if one comes, will be visible in the panel as a job that reads `failed` with `attempts exhausted without a report` while the job behind it generates.

**The gate printed a warning, and it was the script's own.** `scripts/deploy-worker.sh: line 91: warning: command substitution: ignored null byte in input` in that deploy log is not staging misbehaving: `probe()` used one `$(curl -s -w '\n%{http_code}')` for both the status and the body, so RN-S5's JPEG response went through a bash command substitution, and bash discards NUL bytes in that position — with a complaint on stderr — rather than keeping them. It also meant the status was parsed off the last newline of a body that can contain newlines, and the same preview bytes went to the log, which is why a grep on the deploy output answers *binary file matches*. Both are fixed the same way: the body now goes to a `mktemp` file that an `EXIT` trap removes, curl's stdout carries only `%{http_code}`, and the preview is the first 512 bytes reduced to printable ASCII — a preview of what the endpoint said, not a dump of what it transferred. Verified read-only with `SKIP_DEPLOY=1 bash scripts/deploy-worker.sh` (the mode documented at the top of the file, so no Cloudflare token and no deploy) at `8381155`: `/root/scratch/rn-deploy-gate-nulbyte2.log` — 54 `[ok  ]`, 0 `[FAIL]`, 0 retries, `all probes passed`, `rc=0`, and zero lines matching `null byte` or `warning`; `file -b` now calls it UTF-8 text. `bash -n` clean under GNU bash 5.2.21. The change is to a tool that runs at deploy time from the repo, so nothing needs restarting.


## 2026-12-08 (later still) — the wildcard is deleted: `*.restnest.ca` is gone and every phantom name now `NXDOMAIN`s

Executed with the owner's `Zone → DNS → Edit` token scoped to this zone alone. `DELETE …/dns_records/64e71ce329b4576b1bdd33adb930caa8` returned `{"result":{"id":"64e71ce329b4576b1bdd33adb930caa8"},"success":true,"errors":[],"messages":[]}`. That is the weakest available evidence — the endpoint asked to delete saying it deleted — so it was followed by four independent checks, and the zone went **37 → 36 records**.

| check | result |
| --- | --- |
| zone re-read | 36 records, `wildcard_rows 0`, `dead_ip_rows 0`, all 11 keep-names present |
| authoritative NS, 5 phantom names | `media.`, `api.`, `cdn.`, an invented name, `dev.` — all **`NXDOMAIN`**, no answer |
| authoritative NS, 8 real names | apex, `www`, `staging`, `media-staging`, `supabase`, `mail`, `admin`, `send` unchanged |
| served traffic | `restnest.ca` 200, `www` 200, `staging` 200, `staging:8443` 200, `/properties` 200, and a real object through `media-staging` **200 `image/jpeg` 389,627 bytes** — byte-identical to the earlier measurement of the same object |

§9's failure mode is now closed by measurement rather than argument: a mistyped hostname under the zone fails loudly at the authoritative NS instead of resolving past the edge, its WAF and its TLS to a dead IP that `proxied=false` was pointing straight at. §14 carries the full 37-record inventory that made the single delete safe, including the correction that `65.108.145.78` is probably the owner's own retired staging server rather than a stranger's — the rDNS that implied otherwise is generic Hetzner naming and proves only that it is someone's Hetzner instance.

**Still open, flagged with record ids and deliberately untouched:** two apex SPF rows (`fdd63e51ff9115f2cd489071e18f5c55`, `f93adfcb5302028a88b654b34987d3f5`), which RFC 7208 §4.1 makes a `permerror` so SPF is *inert* rather than weak and the intended `-all` never runs anywhere; and three `_dmarc` policies. Merging them has to account for the `send`/`rsend` + `resend._domainkey` path as a third mail system. Production mail, outside the requested scope, and both need a DNS write.

**The same typo twice, and the second one is the lesson.** The first verification loop contained `api.restrest.ca` and printed an empty line indistinguishable from a deleted record; nothing caught it because the loop's fourth name was *deliberately* nonexistent. Then the same misspelling recurred in the post-delete check (`staging.restrest.ca:8443` → `code=000`), caught only because `000` is visibly not a plausible pass. The difference between the two is worth keeping: a `dig` loop whose expected value *is* empty cannot fail on a misspelling, while an HTTP check fails loudly on one. The corrected verification asserts an expected value per name and carries a positive control — `staging.restnest.ca`, which must keep answering — so the negative results are only believed after the loop is shown to work.

## 2026-12-08 (later still) — the legacy DNS cleanup was one record, not four, and the zone file said so

Plan §14 followed the read of the `restnest.ca` zone through the owner's credential, and it overturned two things the plan had carried since 2026-12-03. §9 described retiring "`media.restnest.ca`/`api.restnest.ca`/`cdn.restnest.ca` and the wildcard"; the zone's 37 records contain **no `api`, `media` or `cdn` row at all** — those three were always one wildcard record counted three times, so the whole cleanup is a single delete of `A *.restnest.ca` → `65.108.145.78` (`64e71ce329b4576b1bdd33adb930caa8`), which is also the **only** row in the zone carrying that IP.

**§2's "a Hetzner box that is not ours" was not supported by its own evidence.** It came from rDNS, and `static.78.145.108.65.clients.your-server.de` is the generic reverse name Hetzner assigns to any customer IP — it proves "a Hetzner box", not whose. `docs/database/D1_STAGING.md:132` says this same IP is where the *old* `staging` record pointed, so it is most likely the owner's own retired staging server. That changes the risk's shape rather than removing it: `proxied=false` on the wildcard means every phantom name under the zone resolves **straight to that IP today**, past the edge, its WAF and its TLS, so if the IP has been released and Hetzner reassigns it, the zone is pointing a stranger at every `*.restnest.ca` with nothing in between.

**The read also showed how much a `dig`-only picture misses.** Inference had found 23 of 37 records. It had missed `ipv4`, `ns1`, `ns2`, `webmail`, `www.admin`, the `ftp`/`send`/`rsend` CNAMEs, `_acme-challenge`, `_domainconnect`, `resend._domainkey` and all three SRV rows, and undercounted MX — i.e. a keep-list written from resolution alone would have omitted a transactional email sending domain and two DKIM selectors. The table §14 now carries is the authoritative one, and no row in it depends on the wildcard, so the delete cannot orphan anything the zone references.

**Two production-mail defects, flagged with their record ids and deliberately not touched.** The apex has **two** SPF rows (`fdd63e51ff9115f2cd489071e18f5c55`, `f93adfcb5302028a88b654b34987d3f5`), and RFC 7208 §4.1 tells a checker to treat that as `permerror` — so SPF is not weak here, it is *inert*, and the `-all` the owner intended never runs. `_dmarc` has **three** policies, two `p=none` and one `p=quarantine; adkim=s; aspf=s`. Merging them has to account for the `send`/`rsend` + `resend._domainkey` path as a third mail system. Both are production mail, both are outside the requested scope, both need a DNS write.

**The first write was refused, and that was the handover's error.** A `DELETE` returned `10405 Method not allowed for this authentication scheme` — the handover had asked for a `Zone → DNS → Read` token and then handed over a write, which cannot work; the delete needs `Zone → DNS → Edit`. Confirmed unchanged afterwards from the authoritative NS: all three legacy names still answer `65.108.145.78`, and apex / `www` / `staging` / `staging:8443` still 200 and `media-staging` still 404 on `/health`. *(Superseded by the entry above: the owner then minted an Edit-scoped token and the delete ran.)* Also recorded as a lesson: the first handover's verification loop contained a typo (`api.restrest.ca`) that printed an empty result, and because the loop's fourth name was *deliberately* nonexistent nothing in the output distinguished a correct empty from a typo's empty — a check that accepts an empty answer without asserting the expected value is not a check.

## 2026-12-08 (later) — step 9b is live, the census is clean, and the flip broke the public site's image allowlist

`MEDIA_PUBLIC_BASE_URL` moved onto `https://media-staging.restnest.ca/media` as Worker version `92dd4742-858b-45eb-8f28-0d2832e0a171` (`e4c664c`), in a separate commit and deploy from 9a so a broken media page could be traced to one var rather than two. The catalog rewrite is the assertion that matters, because it is the only thing the browser is told: **1,659** media URLs on the new host from `/api/properties?include=images&limit=50`, **20** from `/api/blog-posts?limit=20`, **55** from `/api/experiences?include=images&limit=20`, identically through `staging.restnest.ca` and through the Worker origin, with **0** legacy Supabase-prefix URLs and **0** old workers.dev URLs left. `media-host-gate-check.sh live` ran **48 `[ok  ]`, 0 `[FAIL]`, rc=0** and its header now names two hosts — `media host https://media-staging.restnest.ca   api host https://restnest-staging-api.restnest.workers.dev` — because after this commit the two are no longer the same place (`/root/scratch/rn-s5/bind/gate-live-9b-20261208-205049.log`).

**The tooling trap §12 predicted was real, and §12's proposed remedy was wrong.** `scripts/media-config.sh` derived `MEDIA_ORIGIN` from `MEDIA_PUBLIC_BASE_URL`, so three consumers would have started probing the media host, where `/health` is a 404 by design. The fix it proposed — derive from `PUBLIC_ADMIN_ORIGIN` — would have been worse: that is `https://staging.restnest.ca`, nginx has no `location /media` there, and every media path answers with the admin SPA's `index.html` at 200 `text/html`, which would have made the gate's "the API host still serves the object" assertion pass vacuously. It now derives from the tracked toml's `name` plus the account's workers.dev subdomain, with `RN_WORKERS_DEV_SUBDOMAIN` as the override.

**Step 10's re-census is clean, and it is clean on the new host.** 1,649 of 1,649 objects, **all answering 200**; 928 `image/jpeg`, 566 `image/webp`, 155 `image/png`; the extension × type table consistent with no unclassified case drift (846 `jpg`, 58 `JPG`, 24 `jpeg`, 566 `webp`, 155 `png`); **0** `Content-Disposition`, **1,649** carrying a CSP, **0** script-capable types inline, **0** inline media types without the sandbox CSP. Across the whole bucket a foreign origin was granted `Access-Control-Allow-Origin` on **none** of them — the script's own verdict, `RESULT: 0 objects readable by every origin from a script` (`/root/scratch/rn-s5/bind/census-step9b-20261208-205114.log`, `CENSUS_RC=0`). That the census probed the new host is measured, not assumed: `cut -d/ -f3` on its URL list returns 1,649 × `media-staging.restnest.ca`. Separately, from the Mac rather than the VPS, through the Cloudflare edge that actually terminates the hostname: `HTTP/2 200`, `image/jpeg`, 389,627 bytes, the admin origin echoed, `immutable`, sandbox CSP, `nosniff`, `server: cloudflare` — and **0** ACAO headers for `https://attacker.example`.

**Then the flip broke the public site, and nothing in the Worker was wrong.** Step 9b changes the host the browser is told to fetch, and the Next preview had been compiled before that host existed — `NEXT_PUBLIC_MEDIA_HOST` empty at build time, so `images.remotePatterns` compiled to six patterns without `media-staging.restnest.ca`. Pages rendered 200 and then asked `/_next/image` for bytes from a hostname the optimizer refuses. The same object through the same running server is the diagnosis: **400 `"url" parameter is not allowed`** on the new host, **200 `image/jpeg` 63,021 bytes** on the old one. It was a silent half-break rather than an outage because the admin SPA renders `<img>` tags and never touches the optimizer, and the old-host URLs still resolved while step 10's transition window is open. Step 5 of the plan is the allowlist pair, and §11 records it verified in a headless-Chrome pass — against a build where the host had been set by hand. The deployed preview never had it.

**`scripts/deploy-preview.sh` now reads the host instead of repeating it**, sourcing `scripts/media-config.sh` and exporting `NEXT_PUBLIC_MEDIA_HOST` from `MEDIA_HOSTNAME`, so the build and the Worker cannot disagree and the value follows the var flip on its own; an operator export still wins and an empty `MEDIA_HOST` exports empty, which is the pre-step-9 behaviour. Two detectors came with it (`b79631a`): the compiled `remotePatterns` is asserted **before** the restart so a build lacking the host never goes live, and the running optimizer is probed with a real object afterwards. `scripts/preview-allowlist-rehearsal.sh` rehearses both, asserting the invariant *between* them rather than a fixed outcome — before a rebuild it reproduces the 400, after it confirms the 200, and a mismatch is a defect either way — with a negative control that strips the host from a copy of the compiled config and requires the pairing to disagree, so it is falsifiable. Three runs stored under `/root/scratch/rn-s5/preview-rehearsal-20261208-205939/`.

**After the rebuild** (`/root/scratch/rn-s5/preview-rebuild-20261208-210028.log`, `DEPLOY_RC=0`): seven patterns including the new host, the optimizer serving a real new-host object, local and public both 200, and every public route referencing only the new host — `/` 299 media URLs and 88 loader requests, `/blog` 37 and 555, `/properties` 1,659, `/properties/chateau-okanagan` 136 and 30 — with step 5's preconnect pair finally emitted by a deployed build rather than a local one. Three rendered loader URLs fetched through the running server: `200 image/jpeg 2476b`, `200 image/png 9311b`, `200 image/jpeg 3270b`.

**Still open:** §5 step 10's decision about the *old* host (it keeps answering `/media/*`; §7's rule is that an old-host URL must never 404 while caches hold it); the invoice → Google Drive read as a click-through with a real admin session, which no script on this box can do; and the access-control half of RN-S5, which this plan explicitly does not buy. See §13 of `docs/security/MEDIA_COOKIELESS_ORIGIN_PLAN.md`.

## 2026-12-08 — the media origin exists: step 8 bound, 9a live, and the gate stopped skipping

RN-S5's last half spent three sessions waiting on one owner action. That action happened today, by a different route than the plan assumed, and `MEDIA_HOST` is no longer empty — so the cookieless origin for `/media/*` is live on staging as Worker version `11a437b5-6bbb-4ad4-9139-0b2d9b5353cb` (`8e38bae`).

**The dashboard dialog created nothing, and the custom-domain API would not create it either.** After "Connect your domain" was completed for `media-staging.restnest.ca`, all three listings were still empty and the name still resolved through the `*.restnest.ca` wildcard to `65.108.145.78`, refusing 443. Reading the API with the operator's token showed the same: zone `2c4a4777a70e739abe11bae1ed3af619` active on the Free plan, the Worker present in the same account, zero custom domains, zero routes, zero DNS records for the name. Probing the create endpoint with a hostname that *cannot* be created (`example.com`, not in the account) established the field names — `hostname` is parsed, `host` and `name` are not, `zone` is ignored, `zone_id` is recognised — and then `10091 Missing required url parameter 'name'` fired for every form once the zone resolved, including the script-nested `PUT …/workers/scripts/<name>/domains`, which returns `success:true` with an empty result and creates nothing. That probe was checked across four listings afterwards so nothing stray was left behind.

So the binding is the documented pair, run by the owner on the VPS: proxied CNAME `media-staging` → `restnest-staging-api.restnest.workers.dev` (dns `93245cff29674480d1d479a0a06ef7b7`) plus zone route `media-staging.restnest.ca/*` → `restnest-staging-api` (route `e24eef8a206f4ed18db9e5a5e1486a37`). The account's workers.dev subdomain is `restnest`, which is what the CNAME target is derived from — measured, not guessed. Nothing else in the zone moved: apex, `www`, MX and the existing wildcard are untouched and `restnest.ca` plus `www.restnest.ca` still answer 200. Resolution moved onto Cloudflare edge and TLS completed.

**The window between those two facts is worth recording, because it is the argument for 9a following immediately.** With the binding live and `MEDIA_HOST` still empty, the new hostname served the *ordinary* router: `/health` 200, `/api/properties?limit=1` 200, `/admin/rows/guests` 401, bare `/media` 404. A proxied route is a second entry point to the whole API, so the binding alone is not the end state.

**9a sets `MEDIA_HOST` and nothing else.** `MEDIA_PUBLIC_BASE_URL` stays on workers.dev on purpose: every stored media URL resolves exactly as it did an hour ago, so the change is strictly additive and rollback is one var. Step 9b — the base flip — is a separate commit and a separate deploy, because the two change different things and doing both at once means a broken media page cannot be traced to either.

**What proved it.** The deploy's media-origin section stopped printing `[skip]` and reported `media origin gate answering after 0s (/health -> 404)` plus four green probes — the sampled object served 200, `/health` and a login POST both refused with `{"error":"not_found"}`, and no cookie on a refused route. Then `bash scripts/media-host-gate-check.sh live` ran **48 `[ok  ]`, 0 `[FAIL]`, rc=0** (`/root/scratch/rn-s5/bind/gate-live-20261208-202655.log`). 48 rather than the 51 stored from the sim run, because the `MEDIA_HOST`-unset control section is sim-only and prints its header with no body in live mode — the difference is accounted for, not ignored. The key it sampled was a real bucket object (`properties/chateau-okanagan/chateau-okanagan-0-1764367332168-jinnye.jpg`), so these are assertions about the deployed bundle and live R2: `image/jpeg`, `nosniff`, sandbox CSP, `immutable`, ETag, conditional 304, HEAD 200, no `Set-Cookie`; all seven non-media paths 404 with no cookie, including under a forged `restnest_session`; `POST /auth/login` a plain `not_found`; the admin origin echoed and `https://attacker.example` refused; preflight 204 without `Allow-Credentials` while preflight on a non-media path is 404; and the API host still 200/200/200 with login at 401, i.e. the transition window is open.

**`wait_media_gate()` is §6's lesson applied a third time, and this time it was not needed.** Those three probes are the only ones in `scripts/deploy-worker.sh` whose expected answer depends on a var that was *empty* in the previous bundle, so a stale edge (`/health` → 200 from the ordinary router) and a broken flip read identically — and `probe()`'s two attempts are a 15-second floor, shorter than activation took on `8480ac74`, where the script printed "new bundle answering after 0s" while a retired origin still echoed 60 seconds later. It now polls that one discriminator to 404 under a 90-second bound, treating 200 and 000 as "not yet" rather than as answers. On this publish the gate answered on the first poll, so the honest reading is that the wait is insurance rather than a measurement — which is also why it was rehearsed by reading rather than by stub: the branch that matters is the one that did not fire.

**Verified before committing:** Worker suite 173/173 rc=0 (`/root/scratch/rn-s5/bind/tests-20261208-195315.log`), `npx tsc --noEmit` rc=0, `bash -n scripts/deploy-worker.sh` rc=0, pre-commit secret guard 2 files / 0 findings. One cosmetic wart left in place and named here rather than fixed silently: `probe()` captures the JPEG body through command substitution, so bash prints `warning: command substitution: ignored null byte in input` on the first probe that fetches real image bytes. Harmless, and the assertion is on the status code.

**Still open:** step 9b and step 10. 9b has a trap that must be fixed in the same commit — `scripts/media-config.sh` derives `MEDIA_ORIGIN` from `MEDIA_PUBLIC_BASE_URL`, and `rn-s5-media-census.sh`, `rn-s5-media-check.sh` and the gate's live API side all read that as the *API* origin, so after the flip they would silently start probing the media host where `/health` is a 404. It has to derive from `PUBLIC_ADMIN_ORIGIN` instead. Then 10: the 1,649-object re-census against the new origin and the invoice → Google Drive cross-origin read. See §12 of `docs/security/MEDIA_COOKIELESS_ORIGIN_PLAN.md`.

## 2026-12-07 (evening) — RN-S6 goes live, and the gate admits that one edge is not activation

The operator published `615d284` + `ee08f59` as Worker version `8480ac74-fec2-4356-9c21-83c5b3d3168b`, and `wrangler`'s
own binding dump is the first evidence: `env.ALLOWED_ORIGINS ("https://staging.restnest.ca")` and `env.MEDIA_HOST ("")`.
So the two `localhost` ports and another client's domain no longer hold a credentialed grant on a deployed Worker, and
the media-origin code is on the bundle without changing one byte of served behaviour — its own gate line says
`[skip] MEDIA_HOST is empty … no media origin exists yet (plan step 8)`. 50 assertions rc=0 on the re-run
(`/root/scratch/rn-s6/live-verify-195643/live.log`).

**One probe failed on the publish, and it was the gate lying rather than the config being wrong.** The run showed
`[ok  ] http://localhost:5173 no longer gets a preflight grant` and, seconds later,
`[FAIL] https://restnestnew.clubemkt.digital is still allowlisted`. `preflight_h()` waited on the *first* retired origin
as if it were a global marker of edge activation and then fetched the other origins without waiting — but
`wait_for_bundle` had cleared on a single request ("new bundle answering after 0s"), and Cloudflare flips edges one at a
time, so a probe that reached a second edge still on the old bundle reported a wide allowlist that had already been
narrowed. Re-probing 36 times minutes later gave **zero** echoes for all three retired origins while staging kept its
echo and `Allow-Credentials: true`, which is the shape of the mistake: the assertion was right, its patience was aimed
at the wrong subject.

**Fix: every origin waits on its own answer.** `preflight_h <origin> <refuse|grant>` retries each probe against what
*that* probe expects for the same 60s bound — including the listed origin, which previously could have silently failed
because its echo was absent rather than its grant revoked — and `wait_for_bundle` is now labelled a floor, not proof, in
its own comment. Rehearsed against a stub that echoes every origin (`/root/scratch/rn-s6/stub-perorigin/old.log`):
**20 wait lines, 5 for each of the four refuse-expecting origins where the old code produced waits for one, then four
`[FAIL]`s and a non-zero exit**, so the added patience does not soften the assertion. This is the third time this month
that a marker clearing once was mistaken for a global state (`8736a9a`'s `/media` CORS probes taught it first, and the
RN-S6 rehearsal saw it again); the difference now is that the gate refuses to conclude in that window in *both*
directions.

## 2026-12-07 — RN-S5's last code half: a media origin with no routes to exploit

RN-S6 closed with a sentence pointing here — tightening the origin list is "strictly easier while the media host is
still the API host". That was the ordering; this is the batch it ordered. Plan §5 steps 1–7 are code (`ee08f59`) and
`MEDIA_HOST` ships **empty**, so the deployed site is byte-for-byte what it was an hour ago. That is the design, not a
caveat: the code has to be reviewable and mergeable weeks before the owner adds a DNS record, and the only thing step 9
will do is set two variables.

**What the gate is.** `mediaHostDecision()` compares `new URL(request.url).hostname` with `MEDIA_HOST` — never `Host`,
never `X-Forwarded-Host`, because a direct caller of `…workers.dev` can set either (RN-S1's lesson, kept). On a match
the Worker answers `GET|HEAD /media/<key>` and its preflight and nothing else: every other path is a 404 built before
`corsHeaders()`, before the CSRF check and before routing, so it cannot carry a `Set-Cookie` whatever the router grows
later. Two details chosen rather than defaulted. The media read gets `mediaOnlyAdapter`, an adapter whose four methods
throw, so a future edit that adds a D1 query to image serving fails loudly instead of quietly importing RN-S10's
quota-day failure class into the gallery. And the preflight answers from `mediaCorsHeaders()` only, never
`corsHeaders()`, because the latter sets `Access-Control-Allow-Credentials` — a media origin that echoes credentials
would undo the reason it exists. `rewriteMediaUrls()` also grew from one prefix to an ordered list that maps the
*previous absolute* media base and `https://$MEDIA_HOST/media/` back to the configured base, which is what makes
rollback a var change rather than a data repair.

**Step 3 was the finding the review named and nobody had closed:** nine response paths rewrote media URLs and the admin
reads were not among them, so the panel kept loading owner documents from a host this migration retires — invisible
only because `supabase.restnest.ca` still answers. Seven routes now return `jsonMedia` (`handleAdminProperties`,
`handleAdminRows/Create/Update`, `handleMediaList`, `listInvoices`, `handleChanges`). `handleChanges` matters more than
it looks: the realtime delta path hands changed rows to the SPA verbatim, so a `property_images` update would have kept
serving legacy URLs after the list routes were fixed. And `accounting_invoices` is *not* in `ADMIN_TABLES` — its media
column leaves through `/admin/accounting/invoices`, which is why the plan names the handler, not a fourth row route.

**Two measurements that changed how the sim is used.** `worker/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/` holds
two D1 files, and the one `wrangler dev` binds is schema-only — 0 `property_images`, 0 `blog_posts`, 0
`accounting_invoices` — while the 2,250 legacy values behind the plan's §2 figure live in an older file that no longer
matches the binding id. So an assertion that reads snapshot media rows reports on which file wrangler happens to open,
not on the code; the new phase-b section seeds instead. Seeding then failed quietly, because D1 enforces foreign keys
and the helper discards output: an image row with a dangling `property_id` is rejected and the admin read then looks
clean because the table is empty. The seed creates its parent `properties` row and asserts the cleanup.

**Proved in both directions, as usual.** `scripts/media-host-gate-check.sh` (new, `sim`/`live`) is rc=0 with **51
`[ok  ]` assertions and 0 failures**, stored in `/root/scratch/rn-s5/final-verify-20261207-140312/verify.log`, and, run
against the previous tip in a `git worktree`, exits 1 having executed **zero** checks — its premise guard asks
the media hostname for `/health` and refuses to measure anything unless that is a 404, because the sim's trick is one
port answering two hostnames and a silent Host normalisation would make every assertion below it a false pass. The
phase-b admin-read section is rc=0 now and rc=6 against the previous tip, failing *exactly* those six assertions and
nothing else — a step-3 detector, not a health check. Suite 173/173, `tsc --noEmit` clean, Next 40/40 (incl. the new
`test:media-hosts`), `qa-content-check.sh` rc=0, both builds rc=0. `scripts/media-config.sh` (new) reads the tracked
toml so the census, the media check and the deploy gate follow step 9 instead of pinning a host; it was checked against
`normalizeMediaHost()` in the Worker on every hostname shape tried, and the deploy script's new section was extracted
into a stub harness to prove all three branches (`[skip]` unset, `[FAIL]` set-but-unsampled, correct probes set). The
render pass found something worth keeping: the new SPA build's login page is **byte-identical** (same md5) to the
deployed one even though the deployed one still fetches its logo from the legacy host and the new one reads a vendored
SVG — the retirement is visually exact — and `/journey` now emits the `preconnect` + `dns-prefetch` pair from the same
file that feeds `remotePatterns`, so the drift that caused the 2026-12-03 image outage is structurally gone. One
observation, not a regression: the journey hero's two copy lines clip at 390 px; the diff there touches only image
`src` values, so it predates this batch.

**Not done, and not doable from this box:** step 8 (the Cloudflare custom-domain / DNS binding for
`media-staging.restnest.ca`), then the var flip and the live gate. The session check is still open on purpose — this
code makes the media origin credential-free, which is the prerequisite that makes signed URLs or a session read on
`/media/*` safe to add afterwards, not a substitute for either. Deploy of RN-S6's `615d284` is likewise still pending
the operator's token; nothing here was published.

## 2026-12-07 — RN-S6: `ALLOWED_ORIGINS` is one validated origin, and measuring who needs it was the work

The entry above closed with "the media grant is only as tight as `ALLOWED_ORIGINS`, which still carries two
`localhost` ports and an unrelated client's domain… the cheap follow-up". It was cheap to edit and not cheap to
justify, because that one Set is the same variable behind three decisions — `corsHeaders()`, `csrfViolation()`
since RN-S1, and `mediaCorsHeaders()` since `8736a9a` — so removing an entry is a revocation, and the interesting
question was who would notice. The consumer map answers it: the admin SPA is same-origin through nginx and needs
the list only so the CSRF gate recognises its own `Origin` (`src/lib/restnest-admin.ts` defaults to
`window.location.origin`); every Next.js browser fetch is relative and reaches the Worker server-side through
route handlers; `:8443` proxies only to Next; and `http://77.216.136.111` was never listed, so its writes were
already blocked by RN-S1. Nothing but `https://staging.restnest.ca` needs a grant, and
`https://restnestnew.clubemkt.digital` is another client's site on the shared ClubMKT box.

**The alias was live, not dormant.** `index.ts` read both `ALLOWED_ORIGIN` and `ALLOWED_ORIGINS`, and a sim
configured with *only* the singular name still handed `http://localhost:5173` a credentialed preflight
(`/root/scratch/rn-s6/sim-alias.log`) — so "unused" described the tracked file, not the code. Same run after the
deletion denies it (`sim-alias-dead.log`). **And `wrangler dev` treats `.dev.vars` as a replacement rather than a
merge**: toml listing staging plus `.dev.vars` listing localhost produced staging-denied, localhost-granted
(`sim-devvars.log`), which is why `worker/.dev.vars.example` is now committed, says so in its own comment, and
`**/.dev.vars` is git-ignored.

Code: `parseAllowedOrigins()` in `worker/src/request-security.mjs` accepts only a bare `http(s)` origin — path,
query, fragment, userinfo or a `*` is dropped and named in a `console.warn` instead of silently widening the set —
`allowedOrigins()` caches on the raw string, the singular alias is gone from source and `types.d.ts`, and
`wrangler.toml:16` is staging alone. Tests: +10 controls, **158 total**, including one that reads the *tracked*
toml and pins the deployed grant set to exactly `['https://staging.restnest.ca']` (widen it in a commit and the
suite fails, not the deploy), one that reimplements the pre-fix parser and asserts divergence, and
`assert.doesNotMatch(source, /env\.ALLOWED_ORIGIN(?![A-Z])/)`. `tsc --noEmit` clean, guard 10 files / 0 findings.

**The gate section, rehearsed in both directions first.** `deploy-worker.sh` gained nine checks — three retired
origins denied a preflight, staging still echoed with `Allow-Credentials`, foreign origin granted nothing, no
`*`, `Vary: Origin`, and the retired dev origin's **cookie-bearing** write expected at `403`. That last detail is
the part that would have made a fake green: `csrfViolation()` ignores `GET/HEAD/OPTIONS` and returns null with no
session cookie, so an anonymous POST cannot distinguish a listed origin from a revoked one — both reach auth and
both answer `401`. Against today's live bundle the new section exits 1 with four RN-S6 failures and six
`[…] edge still on the pre-RN-S6 bundle` waits (`gate-oldlist-170747.log`); against the fixed code on a sim it is
**9/9** with `retired dev origin write blocked 403 {"error":"csrf_blocked","reason":"origin_not_allowed"}`
(`gate-newlist-171607.log`). Two bugs fell out of doing that rehearsal: the probe script's first version killed
the `npx` parent and left `workerd` holding the port, so the next run "started in 1s" and measured the *previous*
config (now: abort on a busy port, kill the listener PID from `ss -ltnpH`, mandatory ASSERT lists so a run that
measured nothing cannot pass); and `deploy-worker.sh` reads **`STAGING_BASE`**, not `BASE`, so aiming it at the
sim silently left it probing live staging — visible only by correlating the gate log against the sim's own
access log. Landed as `615d284`, pushed, deploy pending (same hidden-token `bash scripts/deploy-worker.sh`).

**One consequence to carry into the production cutover:** the list fails closed. A production deploy that does not
add its own admin origin does not leak anything — every admin write returns `403 origin_not_allowed` and the panel
is dead. That is why RN-S6 stays → PROD in the register rather than closing with this commit.

## 2026-12-07 — RN-S5's other header: `/media` now answers the allowlist

This morning's header dump ended with `access-control-allow-origin: *` on `/media/*`, listed as the open half
with the note that dropping it was "testable after the deploy". It stayed that way for a day because the
question nobody had asked is *who reads media from a script* — and the answer turns out to be one line of
code, not a gallery. Measured across the three deployed apps: no `crossorigin` attribute anywhere in the
tree; the two canvas sites never touch remote bytes (`GuidePhotoField.tsx` resizes the `File` the operator
just picked, the guest-portal invoice stamps a logo read from `public/assets` server-side); and every browser
use of a media URL is a **subresource** — `<img>`, CSS background, the Next image optimiser,
`<iframe src="…pdf#view=FitH">`, `<a href>` — which CORS does not gate at all. The exception is
`src/components/admin/accounting/InvoicesTab.tsx:177`: `fetch(inv.fileUrl)` copies an uploaded invoice into
Google Drive, a CORS-mode GET from the admin SPA's own origin, which `ALLOWED_ORIGINS` already lists. So the
wildcard was never what that flow needed; an echo is. `mediaCorsHeaders()` now sends the requester's origin
when it is listed and nothing when it is not — never `*` (not even if `*` is put in the allowlist), never
`Access-Control-Allow-Credentials`, `Vary: Origin` on every answer, fail-closed when `ALLOWED_ORIGINS` is
empty, which costs the Drive copy and not the gallery.

**The cache question was measured too**, because a header that depends on `Origin` is exactly how a shared
cache starts handing one origin's grant to another: three repeats of the same object on
`restnest-staging-api.restnest.workers.dev` return no `cf-cache-status` and no `Age`, while
`staging.restnest.ca` answers `cf-cache-status: DYNAMIC` — the Worker's media route is not CDN-cached, so the
answer is computed per request today and `Vary: Origin` is what keeps that honest if a cache rule ever goes in
front. One consequence worth naming: the media grant is now only as tight as `ALLOWED_ORIGINS`, which still
carries two `localhost` ports and an unrelated client's domain (RN-S6). Tightening that variable is the cheap
follow-up, and it gets less cheap the day `/media` grows a session.

**Proved in both directions, in the order that could actually falsify it.** The new `deploy-worker.sh`
section was run against the bundle deployed *right now* — four targeted failures (`/media still sends
Access-Control-Allow-Origin: *`, `https://attacker.example was granted`, the SPA origin got `"*"` instead of
an echo, no `Vary: Origin`) with every type, cache and `304` check still green and rc=1
(`/root/scratch/rn-s5/live-cors-before-1422.log`). Against the fixed code, on a sim with real staging bytes,
rc=0 and 28 checks green including all six CORS ones — unknown origin and no-Origin both get no grant, the
admin origin and the invoice PDF are echoed, no credentialed CORS — with jpeg inline, PDF inline, `immutable`,
`304`, `HEAD` and the `415` refusals untouched (`/root/scratch/rn-s5/sim-cors-142651.log`). `rn-s5-media-check.sh`
grew the same six checks, plus one in phase a that records the pre-fix reading; 22 unit controls in
`media-type.test.mjs`, Worker suite 148/148. Landed as `8736a9a`, guard `0 finding(s)`, deploy pending —
the same `bash scripts/deploy-worker.sh` as this morning (token at a hidden prompt), and its verification
section now has to pass the CORS five before it says `all probes passed`.

**Published the same afternoon — Worker version `e83122d9-4d09-481b-a6a9-77d0d5ce32ad` — and the first run
against it failed two of those five, for a reason the gate had to learn.** Everything else in that run was
green (auth, the CSRF refusals, the runner, RN-S3/RN-S2, the RN-S5 type section: 12 inline images all carrying
the sandbox CSP) and the section contradicted itself: `staging.restnest.ca is echoed`, `media sends no
credentialed CORS` and `media varies on Origin` all passed *in the same run* where `/media still sends
Access-Control-Allow-Origin: *` and `attacker.example was granted` failed. Two requests, two bundles: Cloudflare
activates a version across its edges over seconds to minutes, so an Origin-carrying request can land on the new
code while its neighbour a second earlier lands on the old one. Re-running minutes later confirms it — rc=0, all
five CORS checks `[ok]`, `all probes passed` (`/root/scratch/rn-s5/live-cors-after-152200.log`), and again after
the gate change below (`/root/scratch/rn-s5/live-cors-gate-153619.log`, zero wait lines). `probe()` already
retried a *status* mismatch; header assertions had nothing that waited, so `deploy-worker.sh` now has a
`media_head()` loop — six 10-second passes until the wildcard stops answering — for the foreign origin only,
since a stale edge is visible there and nowhere else, and letting both origins wait would double the worst case
to two minutes for nothing. Rehearsed against a stub that serves the pre-CORS headers forever: six
`[....] /media still grants every origin; edge still on the old bundle (10s…60s)` lines, then the same three
failures and rc=1 (`/root/scratch/rn-s5/stub-rehearse3-153344.log`). The wait buys time, not a pass — which is
the only property worth having in a gate that is allowed to sleep. One implementation note the rehearsal forced:
the progress line first went to stdout inside a function whose *stdout is its return value*, so it disappeared
into a variable; `>&2` is load-bearing there.

**Then the CORS rule was measured at the same scale the content-type rule was.** `scripts/rn-s5-media-census.sh`
grew a foreign-`Origin` probe as column 7 — appended, never inserted, because the summary reads older TSVs by
position (`cut -f`, awk `$2/$4/$6`) and a silent mis-parse is worse than a missing column — and re-ran over every
referenced object: **1,649 of 1,649 `200`, and `none` for all 1,649** — not one object on this bucket grants
`https://attacker.example` from a script. This column has no "before" of its own: the pre-publish wildcard was
proved on the gate's 12-object sample (`live-cors-before-1422.log`), so the census is the same rule at bucket
scale rather than a second measurement of the old bundle. The type
mix and cache behaviour are untouched by it (`image/jpeg` 928 / `image/webp` 566 / `image/png` 155, 1,649 with the
sandbox CSP, 0 without, 0 script-capable types, no `Content-Disposition` anywhere), and the 58 uppercase `.JPG`
and 24 `.jpeg` keys still resolve inline, which is the case that breaks when someone "simplifies" the extension
fallback. `/root/scratch/rn-s5/census-cors-live.{tsv,summary}`.

**What this did not do:** `/media/*` still has no session check, so a known key is still public whatever the
origin — that half needs the cookieless host (DNS + certificate, owner action). What it did do is remove the
property that made an unguessable key a *world-readable* one: with the wildcard, a leaked key in someone
else's browser was a scripted read of an invoice or a passport scan, cached `immutable` for a year.

## 2026-12-07 — RN-S5 is live on staging, and the bucket measured itself before and after

The operator ran `bash scripts/deploy-worker.sh`. Published: **Worker version
`c84e79c8-933f-4c34-93c7-c48232faf4dd`**, 210.20 KiB, and the verification section that had failed that
morning on the old bundle now reads `[ok] 12 object(s): 12 inline images all carry the sandbox CSP, 0
neutralised to attachment, 0 script-capable types` — with `all probes passed` for the whole suite, which is
also the first time the CSRF gate, the column allowlist and the draft filter have been re-asserted *after* a
publish rather than only in the run that shipped them.

Verified beyond the transcript, because a log a person pasted is not an independent check: one live gallery
object answers `image/jpeg` + `content-security-policy: default-src 'none'; sandbox` + `nosniff` +
`immutable` + ETag, and a conditional GET returns `304`. Then the census got the one column it was missing —
it measured type, disposition and status but not the CSP, i.e. it could not have distinguished the two
bundles — and re-ran over the whole referenced bucket: **1,649 of 1,649 objects `200`, type mix identical to
before (jpeg 928 / webp 566 / png 155), 1,649 carrying the sandbox CSP, 0 inline objects without it, 0
script-capable types.** Same population, new header. That is the before/after the finding needed, and the
missing column in the "before" run is the lesson: an instrument built to measure the vulnerability kept
measuring only its consequence.

**Two probes added, both cheap, both honest about their limits.** `POST /admin/media` anonymously now has to
answer `401` rather than `404` — the marker that the route shipped and the session gate runs before the
bucket is touched. It is not the `415` refusal: that needs a session, and this box neither holds nor reads
one, so the write half stays sim-proved (`scripts/rn-s5-media-check.sh` phase b refuses `evil.html` and
`logo.svg` with `unsafe_type`). Saying which half is proved where matters more than a green line.

**What this deploy did not close, in one header dump:** `/media/*` is still unauthenticated and still sends
`access-control-allow-origin: *`, so an owner document at a known key is public. The remaining half is now
smaller than it sounded, though: `mediaBase()` (`worker/src/index.ts:100-104`) already builds absolute media
URLs from `MEDIA_PUBLIC_BASE_URL`, and `rewriteMediaUrls()` rewrites the legacy Supabase prefix at read time
— so a cookieless origin is a variable plus the same read-time rewrite for existing rows, not a copy of
2,115 objects. DNS and a certificate are still owner actions. (Superseded the same afternoon for the CORS
clause: `ACAO: *` was narrowed in `8736a9a`, see the entry above. The session check is not.)

## 2026-12-07 — RN-S5: the deploy script now checks the media rule on the machine that serves it

Yesterday's RN-S5 work was verified everywhere except where it counts. `scripts/deploy-worker.sh` is the gate
that runs after a Worker publish, and it probed the CSRF gate, the column allowlist and the draft filter — but
said nothing about `/media/*`, so the type fix could have deployed and nobody would have noticed a revert. It
now classifies every sampled media response: an allowlisted inline type **must** carry the sandbox CSP, an
inline PDF **must not**, anything else must be `octet-stream` with `Content-Disposition: attachment`, and any
script-capable type fails outright.

The CSP presence is what makes the probe worth having. The pre-fix handler sent no `Content-Security-Policy`
at all, so "images carry the sandbox CSP" is a statement about *which bundle is deployed* — and asserting only
"no script-capable type appears" would have been the vacuous kind on a bucket the census measured as
jpeg/webp/png. Both directions were measured, not assumed: against live staging, which is still the pre-fix
bundle, **12 of 12 sampled inline images have no sandbox CSP** and the run exits 1 with every other probe
green; against the fixed code on a local sim, pointed at the objects `scripts/rn-s5-media-check.sh` leaves
behind, the same section reports 1 inline image with the CSP, **2 legacy html/svg objects neutralised to
`attachment`**, 0 script-capable types, `immutable` cache and the conditional-GET `304` intact.

**The first rehearsal found a routing fact instead of the fix.** It asked `staging.restnest.ca/media/…` and got
back twelve `text/html` responses — which my new code dutifully reported as script-capable. They were the
**SPA's own `index.html`**: `restnest-tls` proxies `/auth/`, `/admin/` and `/api/` to the Worker and has no
`location /media`, so `try_files $uri $uri/ /index.html` answers every media path on the browser host with a
`200`, `content-type: text/html`, `cf-cache-status: HIT`. That corrects two things. The RN-S5 exposure is
confined to the Worker origin (`restnest-staging-api.restnest.workers.dev`) — it is still the origin
RN-S19's direct-Worker mode would mint cookies on, so the finding stands, but the attack URL is a `workers.dev`
one. And media resolves at all only because D1 rows store **absolute Worker-origin URLs**: a root-relative
`/media/…` is a cached HTML page and a silently broken image. The probes fetch from `$WORKER_ORIGIN` for that
reason, which is the same trap the `/health` probe at the top of the file already warns about.

Two smaller notes, both load-bearing. `MEDIA_PROBE_PATHS` and `MEDIA_MIN_INLINE` exist because the sim D1 has
no published property rows to discover keys from — a rehearsal needs to name the objects its own bucket holds.
And the first live run died with **rc=141 between two sections**: under `set -euo pipefail`, `sort -u | head`
leaves `sort` holding a closed pipe, and `pipefail` promotes that SIGPIPE into a failed command substitution
that `set -e` takes as a fatal error. The `|| true` that fixes it is not decoration, and a verification script
that exits before it prints its verdict is the worst kind of green.

Deploy remains an owner action: `bash scripts/deploy-worker.sh` prompts, with hidden input, for a Cloudflare API
token with `wrangler publish` scope. The run now answers the question that matters on its own — after the
publish, that RN-S5 section has to flip from *12 without the CSP* to *all inline with it*, and
`scripts/rn-s5-media-census.sh after` is the wider re-measurement.

## 2026-12-06 — RN-S5: an uploaded file stops being able to decide what kind of page it is

`/media/*` is unauthenticated and answers with `object.httpMetadata?.contentType || mediaContentType(key)`
— and `handleMediaUpload` had stored `file.type`, the browser's own string, verbatim. With
`X-Content-Type-Options: nosniff` on the response, that header is not a hint but an assertion: sniffing is
what a browser would otherwise do to a mislabelled file, so disabling it is exactly what makes an
uploader-declared `text/html` a page on the Worker origin. The review said this; it was worth seeing.
`scripts/rn-s5-media-check.sh` phase a runs the **pre-fix** source against a copied miniflare state with a
disposable seeded admin, uploads `uploads/owner-documents/…-passport-scan.html` and
`uploads/branding/…-logo.svg`, and reads them back: `text/html` and `image/svg+xml`, inline, no download
hint, no CSP. Reproduced, not inferred — and via two independent paths, because even with empty metadata the
old extension map turned any `.svg` key into a document.

Then measured the other direction, so the severity rests on data rather than on the shape of the code:
`scripts/rn-s5-media-census.sh` walks every media URL the public API references and reads the headers it
gets today — **1,649 objects, all 200, `image/jpeg` 928 / `image/webp` 566 / `image/png` 155, 0 with a
`Content-Disposition`, 0 script-capable types served.** On staging this was the write path's capacity, not
an exploited object, and the fix is preventive.

**The policy lives in one new module, `worker/src/media-type.mjs`, as two pure functions — one per boundary.**
`mediaResponseMeta()` is the authoritative half, because the bucket holds 2,115 objects this change did not
write and cannot rewrite (no R2 token on this box, and no reason to touch real data): nine types render
inline, everything else is `application/octet-stream` with `Content-Disposition: attachment` plus
`Content-Security-Policy: default-src 'none'; sandbox`. `uploadMediaType()` is the write half: declared
script-capable types and script-capable extensions are refused with `415` and a `reason` the UI can name,
and anything accepted is stored as exactly the type the read path will emit, so `media_objects.content_type`
becomes a statement about behaviour instead of intent. The Supabase backfill's own raw write
(`index.ts:2601`) goes through the same helper — **a second write site the review had not listed.**

Three decisions in it are worth more than the diff:
- **`application/octet-stream`, `binary/octet-stream`, `content/unknown` and empty mean *unknown*, not *type*.**
  They fall back to the key's extension. Treating them as claims to honour would have turned the backfilled
  gallery into downloads — the failure mode a naive allowlist produces, and the one that would have shipped
  green on every unit test that only checks the attack cases.
- **SVG is excluded from both boundaries** even though the admin pickers use `accept="image/*"`, which offers
  `.svg`. An SVG in `<img>` is already script-free; the same bytes navigated to are a script; the only
  difference is what the visitor does with the URL. 1,042 measured public URLs were jpg/webp/png/jpeg only,
  so nothing breaks today and the refusal is a named reason rather than a silent one.
- **The sandbox CSP is withheld from inline PDFs.** The HTML spec's sandboxed flag disables plugins, the
  built-in viewer is a plugin, and owner-document review is the flow the upload path exists for. PDF also
  cannot become a script on this origin, so the header bought nothing there and would have cost a feature.

**Verification.** 17 controls in `worker/scripts/media-type.test.mjs` — charset and case smuggling, the
backfill-metadata cases, `INLINE_MEDIA_TYPES ∩ SCRIPT_CAPABLE_TYPES = ∅` as a structural invariant that
survives the next person editing either list, `safeFilename`'s inability to emit `"` or CR/LF, and one
control that reimplements the pre-fix rule and asserts the divergence — plus the whole Worker suite at
**143/143**, `tsc --noEmit` silent, and **phase b of the probe: 28 checks, 0 failures** run against the *same*
sim bucket phase a wrote, so the neutralised html/svg are genuinely legacy bytes: `octet-stream` + `attachment`
with MD5-identical content, new html/svg uploads refused `unsafe_type`, and no regression — real staging jpegs
(uppercase `.JPG` included) still inline with `immutable`, ETag, `304` on a conditional GET, `HEAD`, and PDFs
still inline with their viewer. CI agrees on the part it can see: `D1 Worker — typecheck, tests, bundle
dry-run` and the RN-S4 guard are both `success` at `dcc6b11`.

**Open, on purpose: the authorization half.** `/media/*` still has no session check and still sends `ACAO: *`,
so a passport scan is readable by anyone holding its unguessable key. That needs a cookieless media origin —
DNS plus a certificate, i.e. an owner action — which is precisely why type-pinning shipped first: it removes
the XSS class without touching either. Dropping `ACAO: *` is separately testable after the deploy, because
`<img>` loads do not need CORS. Deploy is pending: `bash scripts/deploy-worker.sh` prompts for the Cloudflare
token, and `scripts/rn-s5-media-census.sh after` is the live re-measurement. *(Superseded the next morning —
the publish happened and the re-measurement ran; see the 2026-12-07 entry above.)*

## 2026-12-06 — the CI workflow has been red for two days, and the reason is a verification mistake of mine

Checking this commit's pipeline surfaced something the RN-S4 write-up had got wrong by omission: the run
concludes **failure** at `dcc6b11`, and at every one of the previous 30 runs back to 2026-12-04. Every claim
in this changelog of *"the run went green"* was about **one job** — `Secret, state and personal-data guard`,
which is green, still green — and the workflow around it was never read. That is the same bug class the RN-S4
gate was written to catch, sitting one level up in my own verification, and the fix is procedural: **assert at
the run level, then name the jobs.**

Three causes, each reproduced on the VPS rather than read off a red tick:
- `Admin app — install, build, lint` — `npm run build` **passes**; the next step runs `npm test`, and the root
  `package.json` has no `test` script at all (`dev/build/lint/preview`). The one admin test file,
  `src/lib/restnest-poll.test.mjs`, has never run in CI.
- `Next.js public app — install, test, lint, build` — same shape: the package has `test:checkout` and no
  `test`, so 17 test files under `restnest-nextjs/src/lib/*/` are invisible to CI. Whatever the "22 tests, 22
  pass" line in `PROJECT_STATUS.md` measured, it was not this script.
- `Legacy public app — install, build` — the only genuine breakage: `restnest-react` does not compile
  (`src/components/PropertyGallery.tsx:272` `TS1005 ')' expected` plus three JSX follow-ons, and
  `vite.config.ts` importing `vite-plugin-sitemap` / `vite-plugin-imagemin`, neither of which is declared).
  That tree is already the documented deletion candidate under RN-S15 / RN-S25 / RN-S33, so repairing a build
  for code slated for removal is the wrong fix — deleting it, or making the job advisory until then, is the
  right one, and both are owner decisions.

The first two are package/CI drift, not broken code, and are a two-line change; the third is a decision about
`restnest-react`. Nothing in this finding touches the Worker, and the guard job's green runs stand.

## 2026-12-06 — RN-S4 step 5 ships, because the #54 letter promised CI scanning and it was not yet true

The removal request says *"we are adding secret/state scanning to CI."* That sentence was a promise
about work not yet done, so the work came before the send. **RN-S4 step 5 is now closed** as
`scripts/secret-state-guard.sh` + a `pre-commit` hook + a CI gate, and the letter's tense has been
changed to match what exists.

- **The old job could not have caught RN-S4, and said so in its own design.** `secret-hygiene` grepped
  five key-shaped strings with `*.md` excluded, plus files named exactly `.env`, and printed matched
  lines into the log. The leak was a 12 MB binary SQLite state directory: not named `.env`, not
  key-shaped, and its personal data was not text. The replacement checks **path, size, personal-data
  density and credential shape** in one pass over every tracked file and prints only path, rule id,
  match count and first line — a scanner that echoes secrets turns a CI log into a second copy of the
  leak, which is the mistake it exists to prevent.
- **Thresholds are measurements.** Busiest tracked text file: 17 address-shaped strings → fail at 40.
  The binary rule is **conjunctive** (addresses *and* numbers) because `waterfront-park-generated.png`
  measures 84 digit runs with 5 address shapes — numbers alone would have failed a legitimate asset,
  addresses alone would have missed a dump. Calibrated against the real thing without re-downloading
  it: `--check-file` on the surviving snapshot (`worker/.wrangler/…6bf359b3….sqlite`, 11,943,936 bytes,
  the same content as served blob `7fc8b12e…`) reports **934 address shapes and 70,311 phone-shaped
  runs** and refuses it on three independent rules. The trace-store and R2 metadata databases refuse
  too; the PNG passes. That is the end-to-end proof the letter's claim rests on.
- **The guard reproduced the exact bug class it was written to stop — three times, all caught.** First
  run: `--all` printed *"0 file(s), 0 finding(s)"* as a clean result, because `MODE` held `--all` while
  every reader compared against `all`; the same vacuous pass as the 2026-12-05 revocation run. Then
  `--self-test` failed twice more: the env rule matched only basenames *starting* with `.env`, so
  `config/deploy.env` scanned clean, and **`PEM-PRIVATE-KEY` never fired at all** because a pattern
  beginning with `-` is handed to grep as an option — a silently dead credential rule in a script whose
  whole purpose is credential rules. A fourth arrived on the first hook run: the guard refused **its own
  source** — `CREDENTIAL:PEM-PRIVATE-KEY` and `CREDENTIAL:ASSIGNED-SECRET` fired on the two `--self-test`
  lines that spell the fixture data, which made the gate uncommittable through the hook it installs and
  would have failed CI's `--all` on the day it landed. The fix builds the fixture strings at write time
  from pieces instead of exempting the file: a path exemption is a hole in the one file whose job is to
  notice values, and anyone could put a key behind it. All four fixed, each with its own control now.
  **Then the real runner found a fifth, which no local run could have surfaced:** `report()` emitted
  `::error file=…` *instead of* `[FAIL] RULE: path` whenever GitHub's `GITHUB_ACTIONS` was set, and every
  control decides with `grep '\[FAIL\]'` — so on the runner all seven "must refuse" fixtures read as
  passes and the job exited 1, while "Guard every tracked file" passed green on that very commit because
  the scanner was fine and only the output shape had moved. The switch is additive now (human line
  always, workflow command additionally) and the variable behind it is called `ANNOTATE`, because it
  shadowed the `CI` every runner exports while meaning something narrower. A detector whose output
  changes shape with the environment is the vacuous pass one level up. `--self-test` has a control for it
  — 19 now, run with `GITHUB_ACTIONS=true`, requiring both markers — and a failing control emits
  `::error::` so CI names the control instead of leaving exit 1 behind an unreadable log: job logs on a
  public repository need admin rights to download, so this was diagnosed through the annotations API,
  from the findings the `[BAD]` branch had echoed. This is why the CI job runs `--self-test` as a gate
  rather than only the scan: a rule that stops firing looks exactly like a clean repository.
- **Muting is possible, dated and loud.** `scripts/secret-state-guard.baseline` takes
  `rule⇥path⇥expiry⇥reason`. A past date turns the finding back into a failure; an entry that stops
  matching anything fails as `BASELINE-STALE`; the summary prints how many findings were muted. The
  first version reported every live mute as stale, because the match helper ran inside a command
  substitution and lost its "used" flag in the subshell — caught by the same controls.
- **RN-S33: what it found on the real tree.** Three tracked files carry a JWT of exactly **169
  characters** — the length §7 of the review records for the publishable `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  (`restnest-react/vite.config.ts:152`, `restnest-react/scripts/generate-sitemap-routes.mjs:9`,
  `.claude/settings.local.json:17`). Two of them are the same value; the third is a **different** key,
  so there are two keys in source, not one. §7 had called that shape the anon key **on length alone**, so
  the claim was checked rather than repeated: `role=anon, alg=HS256, iss=supabase, exp 2125-11-26`, read
  from the base64url payload of both tracked occurrences by a script that prints the claims and never the
  token (`/root/scratch/rn-s5/rn-s33-role-check.py`, one line of output, run outside the repository). It
  is the publishable key, not a service-role secret, so no rotation follows — and the far-future `exp` is
  why deleting the dead tree is the fix rather than swapping the value. The third key stays **unconfirmed
  by me**: it lives in machine-local agent config, off-limits by standing rule, and its owner can read the
  role with the one command recorded in `KNOWN_ISSUES.md`.
  `.claude/settings.local.json` is now untracked (referenced by nothing, still on disk); the legacy pair
  sits in the baseline until that dead tree goes with RN-S15/RN-S25.
  Widening the rule to `**/.claude/settings.local.json` then exposed a second tracked copy —
  `restnest-react/.claude/settings.local.json`, 608 bytes, `--check-file` → **0 findings**, so not a
  second leak but still agent state in source — because a gitignore pattern with an interior slash is
  anchored to the repository root. RN-S14, in a different filename.
- **Not claimed.** `core.hooksPath` is per-clone and `git commit --no-verify` is not preventable from
  inside a hook, so the hook is the fast local half and CI is the part nobody can skip by pushing. The
  guard is a shape detector, not an entropy model: a short or unusual credential can still pass, which
  is why the path and density rules carry the weight RN-S4 needed.
- **Verified, this session:** `--all` on the repository → **841 files, 0 findings, 3 warnings, 2 muted by
  baseline** (exit 0, re-run after the gate was committed); `--self-test` → **PASS, 19 controls, 0
  failures** (exit 0); `--check-file` refuses
  the real snapshot and accepts the PNG (above); `.github/workflows/ci.yml` parses with the replaced
  job; and the hook was proven end to end in a throwaway clone — **17 checks, 0 failures**
  (`/root/scratch/rn-s5/hookproof-final.log`): a force-added `.wrangler` snapshot, `backups/*.sql.gz`,
  `config/.dev.vars`, `worker/tmp.sqlite`, `deploy.env`, a 60-row address export and a private key are
  each refused with no commit created, a plain documentation edit commits, `hooks/pre-commit` is
  **100755 in the tree** (and staging the same file from a 644 upload reproduces the 100644 that makes a
  hook silent, which is why CI asserts the tree mode), and a `--no-verify` bypass lands locally and is
  then refused by the `--all` mode CI runs. Getting that proof honest cost two invalid runs: the first
  "refusals" came from `.gitignore`, not the hook, and the second cleaned up with an unconditional
  `git reset --hard HEAD~1` that deleted the commit holding the hook, after which every case "passed"
  because nothing ran. One local command can still bypass all of it, and that command is documented
  rather than hidden. **Landed as `94367b4`** — the commit itself ran through the new hook for real
  (`secret-state-guard[staged]: 9 file(s), 0 finding(s)`) — pushed to `main`, and re-read through GitHub's
  own API: 1,002 tree entries, not truncated, **841 blobs**, `hooks/pre-commit` mode **100755** in the
  served tree, **0** objects under `worker/.wrangler`, and `.claude/settings.local.json` gone from the tip.
  **The first CI run of the new job failed, and it failed honestly:** at `06efa3b` (run 47684149764) step
  3 "Guard every tracked file" completed green while step 4 "--self-test" exited 1, which is how the
  `GITHUB_ACTIONS` output switch above was found — the scanner was never in question on that commit, only
  the controls' ability to read its output. **The run after the fix is green:** at `b2aa916` (run
  47702898194, job 146250766166) the conclusion is `success` with all three checks completed — step 3
  scan, step 4 self-test, step 5 hook-mode (which had been `skipped` behind step 4's failure). Read back
  through the API because the job log needs admin rights: 4 annotations, of which one is GitHub's own
  Node 20 deprecation notice for `actions/checkout@v4` and three are the guard's baseline mutes naming
  `.env.production` and the two `restnest-react/` JWTs. No error annotation. The three other failing jobs
  on that commit (legacy, admin-advisory, nextjs) fail identically at the previous tip `06efa3b` and the
  D1 Worker job is `success` on both, which is the comparison that makes "unrelated to this change" a
  statement about evidence rather than about intent.

## 2026-12-06 — the #54 removal request is drafted, and drafting it corrected four of our own numbers

RN-S4's last open item is a letter, and a letter has to be right about the data it names. Everything in
it was re-measured today against GitHub's public API and the surviving local snapshot rather than copied
from the register. **Nothing has been sent: filing it through the privacy portal is an owner action**, and
until GitHub confirms the objects are gone, #54 stays open.

- **What is actually still retrievable, measured without credentials.** The repository is **public**
  (`id 1474828391`, `R_kgDOV-gYZw`, `forks_count: 0`, `network_count: 0`), the commit page for
  `786c599eff85df3cead0fee669da9d37203d294f` answers **200**, and `GET …/git/commits/` for `786c599…`,
  `2baa142e…` and `16ec9c98…` answer **200** — after a rewrite that left `git ls-remote` advertising
  only the current `refs/heads/main` and three tags. The fork question that `gh` could not answer on
  either host is closed by the same unauthenticated call, and Software Heritage returns **404** for the
  origin, so there is no third-party git mirror to chase. The branch is clean on both sides of the
  measurement: the recursive tree of `860f88d…` through the anonymous API holds 999 objects, not
  truncated, **0** under `worker/.wrangler`, and at the current tip `5858138…` the local tree is 838 files
  with 0 under that path and `git rev-list --objects HEAD` matching it 0 times. Those readings exhausted
  the unauthenticated 60/hour REST quota, which is worth knowing before anyone re-checks them. Only the
  unreachable objects are left.
- **"45 files" was wrong and the docs were right.** My first inventory indexed that recursive listing by
  SHA, so it counted the 17 subtree (directory) objects as files, collapsed eight byte-identical
  `metadata.sqlite` files into one SHA, and reported 45 files at 13.3 MB. Counted by path: **28 files,
  21 distinct blob SHAs, 13,285,403 bytes**, which is the "28 files" the register already said. The
  letter now distinguishes them — 45 *git objects*, 28 *files* — and `github-removal/blobs.tsv` was
  regenerated from the tree rather than from a local `find`, with `trees.tsv` added for the 17 subtree
  objects that have to be pruned with them.
- **317 emails does not reproduce; 307 does.** Re-counting the snapshot through `PRAGMA table_info` plus
  value-shape checks gives owners 117, inquiries 103, guests 75, users 5, admin_user_roles 5, subscribers
  1, tenants 1 = **307**, which is what the per-table breakdown in `KNOWN_ISSUES.md` has always summed to.
  The original sweep hit a SQLite trap worth remembering: in a WHERE clause, `"email"` is the *string
  literal* `'email'` when the table has no such column, so a column-name sweep reports every row of that
  table as a match. The phone total, 209, reproduced exactly. Corrected in `KNOWN_ISSUES.md` (both the
  import line and RN-S4) and §RN-S4 of the review, each with the old figure quoted alongside it rather
  than quietly removed.
- **The inventory measures the served object, not a look-alike.** `git hash-object` over the local
  `worker/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/6bf359b3…sqlite` returns
  **`7fc8b12ea4f368d8101bccc2fdbf4f98b0bda83c`** — the SHA that tree lists for that same path at
  `786c599…` — so the letter's data counts are byte-identical to what GitHub still hands out. Re-counted
  read-only, per column, from `PRAGMA table_info` (`github-removal/count-snapshot.py` on the operator's
  machine; values never printed): **44 tables / 17,648 rows**, emails **307**, phones **209**,
  `password_hash` 1, `token_hash` 4, `ip_hash` 4, `identifier_hash` 11, `inquiries.message` 72,
  `owners.mailing_address` 105, `owners.postal_code` 88, `page_views` 11,934, `daily_page_stats` 1,910,
  `property_images` 1,965, `accounting_invoices` 40. Two more register figures did not survive that: the
  request's draft said **49 tables** (44 is what `type='table'`, excluding `sqlite_%`, counts — I did not
  recover where the 49 came from, so it is gone rather than explained) and **"5 owner notes"** (there is no populated owner-note column; the only non-empty `note` values are 2 invoice
  notes). Both were fixed before the letter reads as final.
- **Two other things the draft forced into the open.** `2baa142e…` is the *untrack* commit — its own tree
  measures 0 objects under the path — so the request names `786c599…` and its ancestors as the leaking
  trees rather than the tip. And the review's "not done here" list still said the revocation and the two
  backups were outstanding; that is now marked with its 2026-12-06 status instead of reading as current.
- **The draft lives outside the repository, deliberately.** `github-removal/request.md` (plus
  `blobs.tsv`, `trees.tsv`, `oldshas.txt`, `count-snapshot.py`) stays on the operator's machine: this is a
  **public** repository, and an incident letter that enumerates its own PII inventory — table by table,
  blob by blob — is exactly the document that must not become a tracked file in the repo it describes. It
  is attached to the support ticket, not committed. Nothing in it prints a value.
- **What the request asks for.** Forced pruning of those objects, confirmation that the commit page and
  the `git/commits`/`codeload`/`raw` routes stop serving them, an answer on GitHub-side caches and any
  Actions/Codespaces artifact built from a pre-rewrite commit, a ticket number for our incident record,
  and — if the platform cannot prune on request — which of private/delete-and-recreate/escalation they
  can do instead. Framed as personal data under BC's PIPA, as the data controller, not as a copyright
  takedown: **DMCA is the wrong form and will close this as out of scope.**

## 2026-12-06 — RN-S2 and RN-S3 are live on staging, and the negative control went green

`scripts/deploy-worker.sh` published the bundle the operator ran it against, then
`scripts/deploy-admin.sh` rebuilt the SPA in the order the previous entry asked for.
Worker `restnest-staging-api` version **`fa84ff9a-7b46-4100-b357-1cc393c7a6aa`**
(206.87 KiB / 45.42 KiB gzip, 4 ms startup, bindings unchanged: D1
`restnest-staging`, R2 `restnest_staging_media`, `ENVIRONMENT=staging`), answering at
the edge within the first poll. The SPA is published to `/var/www/restnest-admin` as
`assets/index-D8zkyE_L.js`. Every probe in the gate passed, including the two new
sections — 28 checks, 0 failures.

- **The four FAILs taken against the old bundle on 2026-12-05 are the marker, and all
  four flipped.** They were: a staff-only column in the anonymous payload, `/admin/properties`
  answering 404 instead of 401, `/api/tables` answering 200 without a session, and the
  anonymous `/api/tables` body still carrying counts. Live now: `/api/tables` → **401**,
  `/admin/properties` → **401**, and the anonymous property list carries **0** of the eight
  staff columns.
- **Measured on the deployed route, not in a test.** `GET /api/properties?limit=100`
  returns **33 rows, every one `status: 'Published'`, every `hidden` false, 33 distinct
  keys** — down from 42 rows / 40 keys. Both draft slugs (`the-alder-and-birch-house`,
  `campbell-rd`) now **404** rather than 200, and the surviving detail route
  (`catbird-house`, 200) carries no `street_address`, `owner_email`, `maps_link` or `pid`.
  The 42 − 33 = 9 removed rows are the 2 drafts and 7 hidden listings the register counted;
  they match exactly, which is the arithmetic check that the predicate filtered rows rather
  than the allowlist having eaten data.
- **The columns kept on purpose are still there, and still load-bearing.** `license_number`
  ships on 16 of the 33 rows (`H009481935` on `catbird-house`) and the public preview's
  property page renders that value, so the allowlist narrowed the payload without breaking
  the guest-facing registration line. `updated_at` ships too, which is what
  `app/sitemap.ts` needs. The Next preview on `:8443` was re-fetched after the deploy:
  `/`, `/properties` and one detail page all 200, 39 property links on the listing, **0**
  draft slugs in its HTML, `7190 Brent Rd` absent.
- **A probe of my own was caught overstating its result, and is fixed.** The RN-S3 section
  counted `"slug":` occurrences and printed "320 rows" for a list of 33, because every
  property carries an `image_category_config` array with one slug per photo category (287).
  It did not affect the verdict — the column and status greps are per-key and the row-count
  guard only needed `>= 10` — but a printed count off by 10x is a bad way to notice a real
  shrink, so `row_count()` parses `.rows` with python3 and falls back to the key count.
  Guarded against the same `set -euo pipefail` trap that aborted this suite on 2026-12-05:
  a non-JSON body (an HTML error page) now prints 0 and the suite keeps going. Unit-tested
  before installing: 33 on the live payload, 1 on a nested fixture, 0 on HTML, 0 on empty.
  Re-running the whole gate read-only against live staging after the fix prints
  **33 rows** and still exits 0.
- **The 2026-12-05 reading-experience batch went out in the same bundle**, because it lives
  in `worker/src/content-automation.mjs` and `worker/src/index.ts` — the same files this
  deploy carried. So `PROMPT_VERSION 2026-12-05.1`, the `internal_links_known` validation
  rule, Markdown-at-the-write-seam and the R2 property-photography covers are now what
  staging actually runs. `docs/content-engine/IMPLEMENTATION_STATUS.md` said otherwise and
  has been corrected.
- **The live draft under the new prompt happened the same day, and it passed.** `bash scripts/qa-first-draft.sh`
  against the deployed Worker: topic `134e23be-e59a-4fb2-ada9-299c4b591696` → job
  `558dac1c-e237-4949-b70f-03be00925e58` → article `8636ca1e-0335-4262-b374-0d1b4ddc775d`,
  **`success` on attempt 1 after 27 s**, 326 words, 1 692 tokens, cost 0, model
  `upstage/solar-mini-4-5:free` through `hermes-api`. All eight validation checks true,
  including the two the 2026-12-05 batch added — `internal_links_known` and
  `external_links_approved` — with 0 warnings, and the ADR-004 invariants held at the far
  end: `blog_posts` row left `Draft` with `published_at` NULL, nothing approved it, the topic
  stopped at `PLANNED`. The runner's own log lines (`generating … brief_chars=4794 held_sources=0`,
  then `draft_returned … status=READY_FOR_REVIEW draft_chars=2458`) are what make that a queue
  run rather than a fixture. **RESULT PASS (0 failures)**, settings restored to the snapshot,
  the disposable QA identity deleted (0 rows), and the content rows kept for a human — which is
  what the pending review item below is now about. One honest limit: this draft was written
  against the driver's short `WORD_COUNT` (326 words, not the 1 200 staging prefers), and nobody
  has inspected its `cover_image_url`, so the R2-photography cover path is verified by the sim
  and by the code, not by this row.
- **`scripts/revoke-leaked-credentials.sh` ran against staging and found nothing to revoke:
  RESULT PASS.** Staging holds 11 `auth_sessions` rows and **0** of them match any of the 4
  session token hashes in the purged snapshot; **0** accounts still carry the 1 `pbkdf2-sha256`
  hash it leaked. So the leaked credentials were expired or rotated before this ever ran, and
  the follow-up password reset for the affected account is hygiene rather than a live exposure —
  which is why the register's "still unrevoked until it is re-run with a token" wording in the
  RN-S4 entry is now closed. Re-checked on the served history in the same session:
  `git log --full-history -- worker/.wrangler` prints **nothing** (0 commits), 0 files tracked.
  What remained after that run was the two local copies still holding the snapshot —
  `/root/backups/restnest-main-all-refs-2026-12-05.bundle` (27 MB) and
  `/root/backups/wrangler-state-pre-rns4` (22 MB) — both deleted later the same day, and the
  GitHub data-removal request, since GitHub can still serve the unreachable commit by SHA
  until it garbage-collects.
- **What this deploy does not prove, stated plainly.** Nobody has logged into the admin panel
  since the SPA rebuild — the Properties screen reaching `/admin/properties` is verified by the
  route's 401 for an anonymous caller and by the client bundle hash changing, not by a session
  I am not entitled to use. And `RN-S9` throttling, `RN-S5` media headers and the rest of the
  open register are untouched by any of this.
- **The two backup copies are gone, so the leak has no local residue on this box.** `/root/backups/restnest-main-all-refs-2026-12-05.bundle` (27 MB) and `/root/backups/wrangler-state-pre-rns4` (22 MB) were deleted after the revocation passed; `/root/backups` now lists nothing, and a fresh `git fsck --unreachable` in `/root/restnest-main` reports **0 unreachable objects** — which is the check that matters, because rewriting refs without pruning would have left the same blobs one `git cat-file` away. The only remaining local copy of real data is `worker/.wrangler` (19 MB), and that one is deliberate: it is the miniflare sim database every `TARGET=sim` run asserts against, gitignored since `f9b4672`.
- **Still open, in priority order:** the GitHub data-removal request (the unreachable commit is still fetchable by SHA until the platform garbage-collects), a human pass over
  the staging drafts the queue produced (three now), the GitHub data-removal request, and the
  deferred register items.

## 2026-12-05 — RN-S2 and RN-S3 closed in code: the public property API was `SELECT *`

The two findings the register called the most urgent live exposures are now fixed
server-side. Neither is deployed yet — this Worker bundle needs the operator's
Cloudflare token — and the negative control below is the proof that the new
assertions are about the deployed behaviour and not about the code I wrote.
*(Deployed 2026-12-06 as Worker version `fa84ff9a-7b46-4100-b357-1cc393c7a6aa`; the
negative control in this entry is green — see the entry above.)*

- **What was actually being served, measured before the change.** An anonymous
  `GET /api/properties?limit=100` on the deployed Worker returned **42 rows: 40
  `Published`, 2 `Draft`, and 7 with `hidden=true`** (33 rows survive the new
  predicate). Every row carried 40 keys including `owner_name`, `owner_email`,
  `owner_phone`, `owner_documents`, `street_address`, `postal_code`, `maps_link`
  and `pid`. Only one row had a door address in it today — `catbird-house`,
  "7190 Brent Rd" — and `maps_link` was populated on 21 rows, `license_number` on
  16, `hostaway_listing_id` on 20. A draft also resolved by slug with a 200.
- **A spot check could easily have missed this, and did.** The default `limit` is
  20 and the first 20 rows in `display_order` happen to be public, so reading the
  endpoint casually returns a clean-looking page. Worth writing down, because "I
  looked at it and there were no drafts" is not evidence about a paginated route.
- **The contract moved out of the handler into `worker/src/public-rows.mjs`:** a
  31-column allowlist, an 8-column staff-only list, and
  `status = 'Published' AND (hidden IS NULL OR hidden = 0)`. 31 + 8 = 39 = every
  column in `migrations/0001_initial.sql`, and a test asserts the two lists are
  disjoint *and* exhaustive against the DDL text — so a column added by a future
  migration is invisible to anonymous callers until someone classifies it. The
  NULL branch in `hidden IS NULL OR hidden = 0` is not decoration: the import left
  NULLs, and `NULL = 0` is NULL, which would have emptied the route.
- **`license_number` and `hostaway_listing_id` stay public, on purpose.** The
  finding names `license_number` in its column list, and the temptation was to
  drop the whole `owner_*`/address/registration cluster. It is not one decision: a
  short-term-rental licence number is a registration the property page *shows* so
  a guest can verify it (`properties/[slug]/page.tsx:561`), and
  `hostaway_listing_id` is required to build the checkout quote
  (`checkout-quote/route.ts:54,71`). Dropping either buys privacy nobody asked for
  and costs a working page. `created_at`/`updated_at` stayed for the same reason —
  the list sorts on one, `app/sitemap.ts:109` puts the other in `lastModified`.
- **Before dropping a column, count who reads it.** Grep over
  `restnest-nextjs/src` for all eight: 0 references each. That is what makes the
  allowlist a hardening change rather than a breaking one, and it is the first
  question the module header answers.
- **The admin panel needed the columns back, not a bypass.** The Properties
  manager, bookings form, SEO manager and dashboard all read properties through
  `fetchAdminProperties()`, and narrowing the public route would have silently
  emptied it of every draft and hidden listing and blanked the owner/street
  fields. So this ships `GET /admin/properties` — `requireAdminUser` first, then
  `SELECT *`, every row — with the relation attachment extracted into
  `withPropertyRelations()` so the two endpoints cannot drift into different
  shapes for `property_images`. One-line client change. **Order matters on
  deploy: Worker first, then rebuild the SPA.** A new SPA against an old Worker
  gets 404s; an old SPA against a new Worker gets a short list. Deploying the SPA
  first is the worse of the two.
- **`/api/tables` is a gate, not a payload tweak.** `handleAdminTables()` runs
  `requireAdminUser` before the first query and reports a failing table as
  `query_failed` instead of embedding D1's text. It could be gated rather than
  narrowed because nothing calls it: grep finds the path in docs and the README
  only. The counts themselves were the leak (117 owners, 404 guests, 104
  inquiries, and the *membership* of the list telling a stranger that
  `admin_user_roles` and `property_access_passwords` exist).
- **Same class, seven more doors.** Every public handler interpolated
  `error.message` — `listProperties`, `getPropertyDetail`, `listExperiences`,
  `listBlogPosts`, `getBlogPostBySlug`, `listRows`, `listSeoSettings`, and the
  router's own catch-all. All now answer `publicQueryError()`. Admin handlers keep
  their detail on purpose: that passthrough is what made the
  `content_generation_jobs` index bug in §13 of the review findable in one request,
  and stripping it everywhere is a separate, uniform decision.
- **Deleted: `getBySlug()`,** a second unguarded `SELECT * FROM properties
  WHERE slug = ?` helper no route pointed at. Dead code that re-leaks the exact
  data the section above closes is not dead, it is a live wire in a drawer. A test
  now fails if it comes back.
- **Verification.** `worker/scripts/public-rows.test.mjs` — 14 assertions,
  including the predicate executed by SQLite against fixtures for Published /
  hidden / NULL-hidden / Draft / lowercase-`published` / blank / NULL status, and
  static guards on the handler text. Worker suite **126/126** (was 112), `tsc
  --noEmit -p worker/tsconfig.json` clean. `scripts/qa-content-check.sh` — **238
  probes, 0 failures** (was 198): it seeds a Draft *and* a Published row with all
  eight private columns populated, because a probe that only excludes a row by
  status would pass even with a broken column list. The sim's own `properties`
  table is empty (`SELECT count(*)` → 0 in `worker/.wrangler/state`), which is
  stated in the script rather than assumed — these probes assert the handler's
  shape, not production data.
- **The part that says the fix is real.** The same probe expressions run against
  the **deployed** Worker today fail on all twelve counts (2 Draft, 7 hidden,
  42/42 rows carrying each private key), and `SKIP_DEPLOY=1 bash
  scripts/deploy-worker.sh` against staging prints 4 FAILs for exactly that
  reason: a staff column in the payload, `/admin/properties` 404, `/api/tables`
  200 with counts. Against the patched sim the same section prints 6 ok. Those
  four flipping to green is the marker that the bundle shipped.
- **Two bugs found by rehearsing, both pre-existing.** `deploy-worker.sh` runs
  under `set -euo pipefail`, and its `grep -o … | wc -l` row-count guards abort
  the whole suite between sections when the payload has no rows — the RN-S28
  section died on an empty sim instead of reporting it. Wrapped in
  `{ grep … || true; }`. And `worker/README.md` still described `/api/tables` as
  public, with "Mutation routes are intentionally absent" above sixty routes.
- **Not verified, stated plainly.** Nothing here is live: the deployed Worker is
  unchanged, so staging still leaks until `scripts/deploy-worker.sh` runs with the
  operator's token. The Properties manager's rendered behaviour against
  `/admin/properties` has not been exercised in a browser — that needs the deploy
  plus the user's own admin login. The Next preview on `:8443` was not rebuilt,
  because its `RESTNEST_API_ORIGIN` points at the deployed Worker; the
  public-site safety argument is the 0-reference grep plus the redundant
  client-side filter at `restnest-api.ts:61`, not a rendered page.

## 2026-12-05 — Four content-quality asks, and the article typography had never been applied at all

The request was about the reading experience: generated images on posts, well-formatted text, prose that
sounds written rather than produced, and links to real listings. Three of those were engine work; the
second turned out to be a bug that had nothing to do with the engine and made every previous fix to it a
no-op.

- **The typography rules were being emitted, and never matching.** `ClientBlogPost.tsx` styles the article
  body with `<style jsx>`, and styled-jsx compiles a descendant selector like `.blog-content h2` into a
  hash-qualified one (`jsx-206` in the served bundle). The body itself is author HTML injected through
  `dangerouslySetInnerHTML`, so none of its elements carry that hash class, so no rule can reach them.
  Measured on the live page before the change: the injected markup had zero `jsx-` classes while the
  stylesheet was full of them, and the computed style of a body `<p>` was Tailwind preflight's, not the
  `margin-bottom: 1.25rem` written two lines above it. The block is now `<style jsx global>`, which is safe
  here for one reason only: all 31 selector lines in it are prefixed `.blog-content`, and that class appears
  on exactly one element in the whole app (`grep` over `restnest-nextjs/src` → `ClientBlogPost.tsx:167`).
- **After the change, the same measurement reads the other way.** One `<style data-styled-jsx>` tag in the
  live DOM, **zero `jsx-` tokens in it**, and `.blog-content a{`, `.blog-content ul{`,
  `.blog-content li::marker` present verbatim. Computed styles on `/blog/monthly-luxury-rentals-in-kelowna-a-complete-guide`:
  `<p>` 17px / 31.45px line-height / 20px below, `<h2>` 28px weight 300 with 40px above, `<ul>` `padding-left:
  24px` with `list-style: disc`, `<li>` marker `disc` at 5.6px. Desktop and mobile screenshots in `shots/`
  show the four-item list as four bullets instead of four unindented sentences.
- **This is the part the ask was actually about, and it applies to the 37 posts already published, not to
  drafts.** Reading `content` back through `/api/blog-posts` gives 904 `<p>`, 152 `<h2>`, 99 `<ul>` and 340
  `<li>` across those rows — every one of them was rendering with preflight list styles until now. The
  engine inherits the fix; it does not need to earn it.
- **Mobile needed a different capture than the one that looked like a bug.** `--window-size=390,H` renders
  this page 435px wide, so text appeared cut off at the right edge in both the before and after shots —
  an artefact, not a regression. `scripts/mobile-measure.py` drives CDP with
  `Emulation.setDeviceMetricsOverride` (real device mode) instead, and the honest numbers are: viewport 390,
  paragraph box 358px, headings 30.4/28px, lists bulleted. It also reports `docScrollWidth 435` against
  that 390 viewport: 45px of horizontal overflow contributed by the off-canvas menu's
  `fixed inset-0` overlay, clipped by `overflow-x-hidden` on `<body>` (`layout.tsx:172`) and absent at 768.
  Pre-existing, not user-visible, and left alone rather than "fixed" as a drive-by.
- **Generating images is not available on this path, so covers are real photography.** `hermes proxy` answers
  404 `path_not_allowed` for `/v1/images/generations`; only completions are exposed. `selectCoverImage`
  therefore picks from `properties.featured_image_url` — R2 objects the business owns — and records the row in
  `content_media` with `license_status = 'owned'` and attribution 'RestNest property photography'. That is a
  better outcome than a synthetic cover: an AI lobby is a claim about a home that does not exist, and this
  blog recommends bookable properties.
- **Publishing no longer repaints a post a person already dressed.** The publish branch used to write
  `presentation.cover.url` unconditionally, which silently overrode whatever `BlogManager` had set. It now
  reads the row first and fills only a missing cover. `qa-content-check.sh` proves both halves: a
  human-chosen cottage cover survives publish on `blog_posts` while the article keeps its own picked loft
  cover on `content_articles`.
- **The voice rules are negative, and the list came from the corpus.** 793 paragraphs across the published
  posts have 651 distinct three-word openings — the repetition is in phrasing, not in openers — so the brief
  names what may not appear: 'This is where' (15), 'For those who' (10), 'In places like' (9), "There's a
  quiet" (7), 'seamless' (23), 'whether you' (10), 'nestle' (3), 'tapestry' (2), 'elevate your stay' (1).
  Asking a small model for warmth produces the travel copy it trained on; forbidding specific strings is
  checkable. `temperature 0.65`, `PROMPT_VERSION = 2026-12-05.1`, and `max_tokens` now scales with the
  brief (`wordCount * 1.9 + 400`, clamped to 2000–8000) instead of a fixed budget.
- **Property links are allowed, bounded, and refused when invented.** The old brief forbade property talk
  outright, which also forbade mentioning a place a reader could book. Now: link 2–4 of the *supplied*
  properties as `[Exact name](/properties/slug)` using the `url` field exactly, never any other slug — and a
  topic that says not to mention properties outranks the instruction, which is a rule with its own test
  (`a topic that excludes properties outranks the link instruction`). `validateDraft` gained
  `internal_links_known`, which fails a draft naming a slug that is not in D1 and reports the slug in its
  `detail` field; `CONTENT_PROPERTY_COLUMNS` grew `bedrooms` and `max_guests` so the shortlist the model
  sees is described truthfully.
- **Bodies stay Markdown where they are authored and become HTML only at the write seam.**
  `markdownToHtml` + `isHtmlBody` + `hardenHtml` + `contentHref` run on draft create, approve and publish, so
  `content_articles.body` keeps the Markdown a human can edit (`body LIKE '## %'` is asserted) while
  `blog_posts.content` gets the markup the page injects (`content LIKE '<h2>%'`, zero literal `## `, exactly
  3 `<li>` counted by string length, `href="/properties/qa-lakeside-loft"` present).
- **The sim harness had to grow real property rows to test any of this.** `qa-content-check.sh` now seeds
  four `qa-%` properties — featured loft, cottage, a cabin in another city, and a hidden villa that must
  never surface — which is what makes the shortlist, the cover pick, the media ledger and the invented-slug
  path assertable rather than theoretical. Probes went **163 → 198**; the fixture was validated through the
  module before spending a run (440 words, 3 `<li>`, 2 `<h2>`, `validateDraft` clean, cover = loft).
- **One fixture defect was pure shell, and it cost a debugging cycle.** A JS array literal inside
  `node -e '...'` used single quotes, which terminated the enclosing single-quoted argument and posted an
  empty body → 400. Every string inside those fixtures is double-quoted now, and the file is checked for
  `'` inside `node -e` before it is run.
- **Three comments in `content-automation.mjs` were citing numbers I had not measured.** The "twenty
  consecutive paragraphs" line and the earlier 20-row/113-`<h2>` counts were invented; they now carry the
  figures read back through `/api/blog-posts` on 2026-12-05, including that all 37 rows open with a block tag
  (23 `<h1>`, 13 `<p>`, 1 `<h2>`) — which is why `isHtmlBody` can be that simple. They also turned out to
  already carry author 'RestNest Team', so `DRAFT_AUTHOR_PLACEHOLDER = 'AI Draft — awaiting human approval'`
  is a Draft-row concern only.
- Verification: `node --experimental-sqlite --test worker/scripts/content-automation.test.mjs` → **57/57**;
  the whole `worker/scripts/*.test.mjs` glob → **112/112** (the **93/93** cited in
  `docs/content-engine/IMPLEMENTATION_STATUS.md` predates this batch); `bash scripts/qa-content-check.sh` →
  **198 checks / 0 failures**; `npx tsc --noEmit -p worker/tsconfig.json` clean; `bash scripts/deploy-preview.sh`
  → local 200 / public 200; computed styles and screenshots above, desktop 1440 and mobile 390.
- **Not verified, stated plainly.** Nothing here is deployed — `wrangler whoami` on the VPS is not
  authenticated, so the Worker still runs the previous bundle and `scripts/deploy-worker.sh` needs an
  operator-supplied `CLOUDFLARE_API_TOKEN`. No model has produced output under `2026-12-05.1` yet, so the
  voice and link rules are proven against fixtures, not against solar-mini. And **0 of the 37 published posts
  contain a `/properties/` link**, so the "Where to stay" aside has never rendered with real data on
  staging; the first approved engine draft is what will show it.
- **A process note worth keeping.** `scripts/mobile-measure.py` initially hardcoded debug port 9333, which a
  *different* session's headless Chrome already owned — it navigated that browser's tab to this page before
  the mistake was visible, and the first "mobile" screenshot came back showing an unrelated site. Both probe
  scripts now take an OS-assigned free port, refuse to attach if anything already answers on it, and assert
  `location.href` before measuring or screenshotting. A screenshot of the wrong page looks exactly like a
  screenshot of the right one.

## 2026-12-05 — The repository had been carrying a copy of the live database since the source import

RN-S4 was the one item on the list that was still bleeding. It is closed on this repository, and the interesting part is how much the finding itself had understated the file.

- **What `worker/.wrangler/state/v3/d1/6bf359b3…ac634.sqlite` actually turned out to be.** The register said "1 password hash, 4 session token hashes, 123 guests and 117 owners", which is the auth-table view of it. Reading every table with counts only gives: 4 `auth_sessions` rows with 64-hex `token_hash` **and** `ip_hash`, 1 `user_credentials` `pbkdf2-sha256` hash, 11 `property_access_attempts.identifier_hash`, **317 email values and 209 phone values** (re-counted 2026-12-06 against the blob itself: **307** emails — the list in parentheses below has always summed to 307; see the entry at the top of this file) across seven tables (117 owners, 103 inquiries of which 98 have phones, 123 guests with 75 emails and 107 phones, 5 users, 5 admin-role rows, 1 subscriber, 1 tenant), plus 11,934 `page_views`, 1,910 `daily_page_stats`, 1,965 `property_images`, 40 accounting invoices and an R2 blob. Credentials can be rotated; the personal data cannot, which is why step 4 of the finding — staging holding a production export — is now a measured question rather than a hypothetical one.
- **The churn stopped first, because it was also the reason the file kept changing.** `.gitignore` gained a global `.wrangler/` rule — not `worker/.wrangler/`, since `restnest-nextjs` and `restnest-react` can grow their own — and the 28 files went out of the index while staying on disk, where `qa-content-check.sh` and `qa-first-draft.sh` copy them for every sim run. `git status --porcelain` has been quiet on this box since, for the first time in three days.
- **History was rewritten against four gates, not against the tool's exit code.** `git filter-repo --path worker/.wrangler --invert-paths` rewrote **111 of 184 commits**; before pushing, the checks that had to hold were: the path matching **0 objects** in `git rev-list --objects --all`, `git fsck` clean, the introducing merge still carrying **two** parents so nothing was flattened, and — the one that actually proves the rewrite is lossless — **all 184 commits byte-identical outside `worker/.wrangler`**, compared per commit against a clone of a verified all-refs bundle rather than taken on trust. The store went 46.25 MiB → 23.84 MiB. `main` then moved `2baa142` → `9697c40` by `--force-with-lease`, with the three `v0.2.x` tags forced too, because filter-repo re-serialized the annotated tag objects along with the commits.
- **145 commit references in the docs were dead the moment that push landed.** Every markdown file in the repo was remapped through `filter-repo`'s own commit map (`scripts` excluded, six files changed), preserving each author's abbreviation length. The guard that mattered is the delimiter: a bare `[0-9a-f]{7,40}` match would have rewritten fragments of job UUIDs and CI run ids, so a token is only remapped when it is bounded by non-hex, non-hyphen characters and resolves to exactly one commit. Zero ambiguous cases.
- **Purged from history is not the same as unavailable, and this is now measured.** `git fetch origin 786c599eff85df3cead0fee669da9d37203d294f` **still succeeds** from this box and hands back a tree containing all 28 files. GitHub serves an unreachable commit by SHA until its own garbage collection runs, so the honest claim is "no new reader finds it by browsing the branch" — closing the rest needs a data-removal request naming `d2812ae` and its descendants. `git ls-remote` advertises only `refs/heads/main` plus three tags, which rules out PR refs but not a fork network, and `gh` is authenticated on neither host here. The verification fetch was itself cleaned afterwards — `FETCH_HEAD` dropped, reflog expired, `gc --prune=now`, back to 0 matching objects — because proving the leak had put it back on disk.
- **`scripts/revoke-leaked-credentials.sh` exists because deleting the file does not expire a session.** It reads the snapshot on this host, deletes the matching `auth_sessions` rows by hash equality, re-reads to prove none survive, and names the single account whose stored hash is still the leaked one so `scripts/set-user-password.sh` can rotate it. It prints counts and that address, never a hash.
- **Its first staging run reported a clean target without ever reading one.** The script had no token prompt, so `wrangler d1 execute --remote` failed silently, every `COUNT` came back as an empty string, and empty compared equal to *"0 leaked sessions live here"* and *"the password has moved on since the snapshot"*. One FAIL line out of six was the only hint. This is the same class of defect as the `/health` probe that passed on the SPA's index.html and the RN-S28 check that passed on an empty feed: a read that cannot fail is not evidence. Now `TARGET=staging` prompts for the token the way `content-db-migrate.sh` does, and every count goes through `need_number`, which exits with *"nothing has been revoked"* instead of a green line.
- **`TARGET=sim` rehearses the real path, not an empty one.** The local state directory holds whichever database the last sim run created, so the copy the script works on is overwritten with the committed snapshot first — then the rehearsal matches 4 sessions, deletes 4, re-reads 0, finds the credential live and reaches the rotate handover. Six checks, `RESULT PASS`, no staging row touched. **The revocation has therefore still not run against `restnest-staging`; until it does, those four sessions and that password have to be treated as live.**
- **Two local copies of the leak survive this on purpose, and both are listed for deletion**: `/root/backups/restnest-main-all-refs-2026-12-05.bundle` (the verified rollback for the rewrite, which therefore contains the snapshot) and `/root/backups/wrangler-state-pre-rns4`. Delete them once the staging revocation passes. One smaller consequence of the purge: the 12,670-row sim database is no longer recoverable from git, so a fresh clone rebuilds it with `scripts/content-db-migrate.sh` before any `TARGET=sim` run has anything to assert on.
- Verification: `bash -n` on the script; the three-way check above (no token and no stdin → refuses before touching D1; sim → 6 checks pass; staging → refuses for the right reason); **93/93** `worker/scripts/*.test.mjs` and **23/23** `runner-core.test.mjs` run *from the rewritten tree*, which is what proves no code was collateral damage; `git fsck` clean after the gc; the served branch re-read with a fresh `git fetch` showing 0 `.wrangler` paths in `git ls-tree -r origin/main` and nothing in `git log --full-history -- worker/.wrangler`. Commits: `f9b4672` (untrack), `9697c40` (the script), `3b21b28` (its guards).

## 2026-12-05 — A second press of Generate answered 500, and the Dashboard was reading a client this build does not have

Four messages came out of the Content Studio console. Two of them turned out to be explained and harmless, one was a schema bug, one was the same migration gap seen from the React side.

- **`POST /admin/content/generate` → 500 was the idempotency index, not the queue.** 0008 created `idx_content_jobs_idempotency` UNIQUE on `idempotency_key WHERE idempotency_key IS NOT NULL` — unique across *every* row — while `queueGenerationJob` reuses a row only when `status IN ('queued','running')`. A topic whose job had already ended matched neither branch, so the code inserted and the index refused: `UNIQUE constraint failed: content_generation_jobs.idempotency_key` → `contentError` → **500 `enqueue_failed`**. Every topic the engine had drafted once — including the one whose three drafts were rejected yesterday — became permanently un-pressable, which is precisely the topic a person wants to retry.
- **`worker/migrations/0009_content_job_requeue.sql` scopes the index to pending work:** `DROP INDEX IF EXISTS` and the same UNIQUE with `AND "status" IN ('queued','running')`. The invariant the queue needs is *one live job per topic per prompt version*; terminal rows are history, so `attempt_count` and `last_error` stay readable for review instead of being overwritten by a requeue. Idempotent, like every file in that directory.
- **The rule is written twice on purpose, and a test keeps the two copies equal.** `queueGenerationJob` wraps its INSERT: if two clicks both pass the reuse read, the index is the arbiter and the loser returns the job the other one queued (`reused: true`) rather than a 500 the panel cannot use. `the unique index and the reuse query agree on what pending means` then reads the created index out of `sqlite_master` **and** greps `src/index.ts` for the reuse predicate, so widening either side alone fails the suite. `a finished job frees its key, so a topic can be queued again` proves the behaviour end to end: `failed` → re-queue accepted, the old row still reads `failed` with its error, a third insert collides while the retry is live, and `success` frees the key too.
- **Tooling, because a fix nobody can apply is a rumour.** `scripts/content-db-migrate.sh` runs both content files by default (a `MIGRATIONS` array; `MIGRATION_FILE` still applies exactly one, and now resolves relative to the caller's directory rather than to `worker/`) and asserts the index *predicate* from `sqlite_master` — a table count cannot prove an index change, which is exactly how a half-applied 0009 would have read as success. `scripts/qa-content-check.sh` applies 0009 to its sim copy and gained 11 probes: the shipped predicate, the re-queue through the real routes (202, a different job id, the success row still present, both rows sharing one key, a press while pending reusing the new job, nothing left pending), and `/admin/rows/inquiries` + `/admin/rows/properties` answering 200 to an admin session. `scripts/qa-first-draft.sh` has the same section, and on `TARGET=staging` it deliberately asserts the storage fact only: a second accepted queue entry would be claimed by the installed runner inside one poll and spend a model call nobody asked for.
- **One pre-existing check went red during this and was worth having.** `qa-content-check.sh` asserted `prompt version is stamped 2026-12-04`, which yesterday's `PROMPT_VERSION = 2026-12-04.2` bump had already made false — the suite had no coverage of the bump it motivated. It reads the constant out of `src/content-automation.mjs` now, so a bump cannot turn the queue probes red while a missing stamp still can.
- **`Dashboard stats error: TypeError: Cannot read properties of null (reading 'from')` was `useDashboardStats` calling a Supabase client the staging build does not contain.** `src/lib/supabase.ts:138` exports `null` when `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` are absent, which is every staging build, and `useDashboardStats` plus `useInquiries` were the two admin hooks still without the Worker branch `useAdminCounts`/`useGuests` use — so the call threw on null, and the `catch` logged the TypeError instead of a reason. Both take `restnestAdminEnabled()` first and put `if (!supabase) → 'No data backend is configured'` in front of the legacy branch. `useInquiries` also needs what it was losing in the port: `/admin/rows` has no joins, so where Supabase returned `properties (title)` it now reads `properties` alongside and attaches `properties.title` by `property_id`, because InquiriesManager searches on that title and prints it in the row, the detail drawer and the export. New `fetchAdminRowsAll()` in `src/lib/restnest-admin.ts` pages `/admin/rows` the way `fetchAdminBookingsAll()` already pages bookings, so a card counts its table rather than its first 500 rows.
- **`GET /auth/me` → 401 is the app asking who is signed in, and the answer is handled.** `App.tsx` and `Header.tsx` call `getAdminUser()` → `workerMe()`, which returns `null` on 401 by design (`src/lib/restnest-admin.ts:82`) — the browser logs the failed resource regardless. It is not fallout from the QA run: that driver's cleanup deletes `auth_sessions`, `user_credentials`, `admin_user_roles` and `users` scoped to *its own* `user_id`, so it cannot have expired anyone else's cookie.
- **`Permissions policy violation: unload is not allowed in this document` did not come from this app.** `unload` appears nowhere in `src/` or in the published bundle, and `index.html`/`dist/index.html` carry no gtag/fbq/GTM/Clarity/Hotjar script — the one writable `addEventListener('unload')` in the repo is inside `src/legacy-app/`, which is not what `/admin` serves. It is a third party or an extension in the page, recorded rather than chased.
- Verification: `node --experimental-sqlite --test worker/scripts/*.test.mjs` → **93/93** (was 91/91); `bash scripts/qa-content-check.sh` → **163 checks / 0 failures** (was 152); `TARGET=sim bash scripts/qa-first-draft.sh` → **RESULT PASS (0 failures)**, new section green; `bash -n` clean on all three scripts; `npx tsc --noEmit -p worker/tsconfig.json` and `npx tsc -b` both clean; `bash scripts/deploy-admin.sh` published, and `https://staging.restnest.ca` now serves `index-Cl8F9sYI.js`, whose body contains the worker branch (`Ou("inquiries",{order:"created_at",direction:"desc"})` and the title map) ahead of the Supabase path.
- **Applied on staging while this entry was being written, and the queue produced a draft.** `scripts/content-db-migrate.sh` ran 0009 against `restnest-staging` (2 queries, 557 rows read, 2 written; the predicate read back from the remote `sqlite_master`, the ADR-004 `approval_required = 0` refusal re-tested on the live database, settings still `generation_enabled=0 / weekly_target=5 / en`), then `DEPLOY=1 bash scripts/qa-first-draft.sh` published the Worker — version `0b34712c-1d70-48db-bac1-5d7d9c16f015`, 186.88 KiB / 39.94 KiB gzip, **all 26 deploy probes green**, both runner routes 401 `runner_unauthorized` — and filed one topic. **202**, the runner claimed it, and the first draft ever written through the *deployed* path came back `status=success attempts=1 model=upstage/solar-mini-4-5:free provider=hermes-api tokens=979 cost=0` → `article=4b92ba89-6408-4884-a499-b5e133e8ec27`, **READY_FOR_REVIEW**, 254 words against a 320-word brief, all six validation checks true with zero warnings, both verified sources carried, one revision, `blog_posts` left `Draft` with `publish_date` NULL and `approved_by` empty. The journal line reads `brief_chars=2536`, which is the corrected prompt: the same topic that died three times on a newline yesterday parsed on attempt 1.
- **RN-S28 has teeth on staging now.** For the first time that database holds a real `Draft` blog post, and the anonymous feed still answers **37 rows, all `Published`, `drafts_included:false`**, with the new slug absent and `GET /api/blog-posts/<slug>` → **404**. Before this run the rule was only ever true of a database with nothing to hide.
- **One defect came out of the run, and it was the driver's, not the queue's.** `the job sits in the queue` asserted `queued` one statement after the 202 — and the installed runner, polling every 20 s, had already claimed it, so a healthy queue read as a failure and the run exited **1** on an otherwise perfect draft. It asserts *live* now (`queued` or `running`) and prints which; the wait loop below already handled both.
- Staging keeps one thing for review: topic `c09266d9-0193-4aed-ba8b-d50fa7703ea3`, job `91d99f39-e25d-4591-a93c-2e18af27c98a` (success) and `content_articles`/`blog_posts` rows for that draft, alongside yesterday's `cff4ae37`/`f105f76d` failed pair — which is now *re-queueable*, the exact behaviour 0009 exists for. Settings were restored to the snapshot and the QA identity deleted (`[ok] the QA identity is gone 0`). `SCRUB=1 bash scripts/qa-first-draft.sh` clears the content rows.

## 2026-12-04 — The deployed queue handed out its first job; three drafts came back and all three died on a newline

- **`scripts/qa-first-draft.sh` (587 lines) walks one topic through the real staging Worker and removes itself afterwards.** Preflight that the queue routes answer (a wrong bearer must read 401 `runner_unauthorized`, not 503), a disposable `super_admin` built from three `INSERT OR REPLACE` rows because `POST /admin/users` needs an admin session and the point is not to borrow one, a password hashed by the Worker's own `hashPassword()` and held only in shell memory, a settings snapshot, `approved_source_domains=["gov.bc.ca"]` + `generation_enabled=true`, two `www2.gov.bc.ca` sources `curl`-verified from the box *before* the row calls them verified, one `POST /admin/content/generate`, a poll until the runner claims it, the ADR-004 assertions, then logout, identity delete, settings restore and sim-process teardown on every exit path. Rehearsed four times against a throwaway copy of the local database (`TARGET=sim`, this script acting as the runner via `--once`), final rehearsal **27 checks / 0 failures**: a 310-word `READY_FOR_REVIEW` draft, `blog_posts` left `Draft` with `published_at` NULL, `approved_by` empty, topic no further than `PLANNED`, cost 0.
- **Staging proved the part nothing had proved before.** `POST /admin/content/generate` → **202**, the topic moved `IDEA → PLANNED`, and within one 20 s poll the *installed* runner claimed the job and called Hermes three times — `attempt=1/2/3`, 22 seconds, 1015/1038/1026 tokens, cost 0, `provider=hermes-api`. All three were refused: **422 `provider output was not valid JSON`**, job `failed`, `article_written:false`, no `content_articles` row, no `blog_posts` row, settings restored, QA identity gone. The failure path is the designed behaviour, and it is why the run left nothing to clean up.
- **The re-queue is quick enough to be a problem of its own:** `CONTENT_JOB_MAX_ATTEMPTS = 3` with no backoff between claims, so one badly-shaped model burns a whole job in under half a minute and `last_error` — a single stored string — is all that survives.
- **Why was unobservable, so it is now.** Neither the job row nor the journal kept the model's text, only the verdict. `scripts/content-runner/probe-draft-format.mjs` (new) rebuilds the brief with the Worker's own `buildGenerationPayload()` and reports what `parseDraft()` saw: `JSON.parse`'s message, the offset, and 70 characters either side. Its `brief_chars=2438` matched the runner's logged `brief_chars=2438`, which killed the staging-versus-simulation prompt theory on the spot, and the second call produced the answer: **`Bad control character in string literal in JSON at position 305`** — `"body":"## Why the written agreement matters` followed by real newline bytes. Hermes writes a Markdown body with literal line breaks where JSON requires `\n`, so a complete object with every field present dies at its first blank line. Two of the seven pre-fix samples came back that shape; staging's three happened to all be in it.
- **`parseDraft()` now separates "the model was wrong" from "the model was unparseable".** `escapeControlCharsInStrings()` walks the text with a string scanner and escapes control characters *inside* quoted values only, leaving structural whitespace alone; `readJsonObject()` tries strict first and reports `repaired: true` when the second pass is what worked. Trailing commas and single quotes still fail, because accepting them means guessing at content. The system message states the rule too, and `PROMPT_VERSION` moved to `2026-12-04.2` — which re-keys `idempotency_key`, so a topic that failed under the old prompt gets a fresh job instead of returning the failed row. Live after the change: **5/5 accepted**, and the exact artifact staging rejected replays as accepted with its paragraph breaks intact (329 words against a 320-word brief).
- Also in this commit: `run-drafts.mjs` records `first_error` alongside the retry's status, so a 409 `job_is_not_running` no longer reads as an expired claim when the real cause was the 422 before it — proven in the journal above, where `first_error` is the only line that explained anything; the driver's duplicated `==> wait for the installed runner` header is gone; and `DEPLOY=1` publishes the Worker through `scripts/deploy-worker.sh` on the same token prompt before queueing anything, so a passing staging run cannot be a run against a stale bundle.
- Verification: `node --experimental-sqlite --test worker/scripts/*.test.mjs` → **91/91** (was 88/88: unescaped-body recovery, the no-op-on-valid-JSON guarantee including `\"` and `\\` and pretty-printed structural newlines, and the two shapes that must stay invalid); `node --test scripts/content-runner/runner-core.test.mjs` → **23/23**; `npx tsc --noEmit -p tsconfig.json` in `worker/` → clean, with `content-automation.d.mts` declaring the new export and `DraftParseResult.repaired` — the declarations/runtime boundary test is what makes that non-optional; `bash -n` on both scripts; the runner unit is idle against an empty queue and `restnest-hermes-proxy` is `active`. **Not yet done:** the deploy itself, which needs the operator's Cloudflare token — see `KNOWN_ISSUES.md` AI content.

## 2026-12-04 — The runner is installed and running; the reason a re-install could not start it was the installer itself

- **`restnest-content-runner.service` is now `active`, enabled, and idle against the real queue.** `journalctl` reads `runner_start mode=http origin=https://staging.restnest.ca production=no poll_seconds=20 max_jobs=1 hermes=http://127.0.0.1:8645/v1/chat/completions model=upstage/solar-mini-4-5:free`, and the sandboxed self test that gated the start reports **`checks=4 failures=0`**: `worker reachable` ("`https://staging.restnest.ca` -> 401 `unauthenticated`, which only the Worker can say"), `runner token accepted` ("the gate passed and the probe job was not found"), `work directory` (`/var/lib/restnest-content-runner/usage` writable), `hermes proxy reachable` ("200, 416 models; `upstage/solar-mini-4-5:free` is offered on the free path"). That `runner token accepted` line is the first time anything has proved the deployed Worker holds the same `HUDS_RUNNER_TOKEN` the EnvironmentFile does — anonymous `POST /admin/content/jobs/claim` moved from 503 `runner_not_configured` to **401 `runner_unauthorized`**, and `scripts/deploy-worker.sh` re-ran at **26/26** with the two runner probes now expecting and seeing 401.
- **Why the operator's install had stopped at "installed but not started": the self-test unit name was fixed.** `systemd-run --unit=restnest-content-runner-selftest` leaves its fragment in `/run/systemd/system` for as long as systemd holds the unit, so the *second* install on the same box could not create the transient unit at all — `Failed to start transient service unit: Unit restnest-content-runner-selftest.service was already loaded or has a fragment file.` — and because a failed self test exits before `systemctl restart`, that error alone left the runner enabled and never running. `install-runner.sh` now names it `${UNIT_NAME}-selftest-$$-$(date +%s)`, purges any fragment matching the legacy fixed name or that pid/epoch shape before starting (guarded by `systemctl is-active`, so a concurrent run is left alone), and installs an `EXIT` trap that stops and removes its own fragment when the test is interrupted. `RUN_SYSTEMD_DIR` is overridable for the same reason as `UNIT_FILE`. Proven on the box: the successful run's unit was `restnest-content-runner-selftest-234697-1796416142`, and nothing matching `restnest-content-runner-selftest*` remains in `/run/systemd/system`.
- **`dry-run-installer.sh` went 31 → 40 checks, and two of the new ones only pass because of the fix.** Its `systemd-run` stub now enforces the rule that broke the install (one fragment per unit name, left behind on success, as a real unit in `inactive` state is), a seeded legacy fragment stands in for the leak, and a second seeded `<pid>-<epoch>` fragment stands in for an interrupted run; `systemctl` now answers `is-active` with systemd's exit status 3 instead of the generic `echo` stub's 0, which had read as "still running" and skipped every purge. Assertions: the stale units are gone, the run's own fragment is cleaned on exit, and two consecutive runs pick **different** `--unit=` names and both reach `done. Follow it with`.
- **Two harness defects surfaced while doing that, and both were real.** The case answers were positional against a prompt set that includes `create it? [y/N]`, which only exists when the service account is missing — so on this box, *after* the first install created `restnest-runner`, every later answer shifted up by one and the api-origin prompt received the proxy `y`. `run_case`/`drive_installer` now take the user and mode as arguments, inject the create answer only when `id` fails, and run case 1 under a synthetic `dryrun-runner` so the create branch is exercised identically on any host. And an unanswered prompt is not benign: `ask` ends in a bare `read`, so EOF under `set -e` aborts the installer mid-run — the answer lists now cover the last prompt explicitly.
- **Which origin the runner uses is now measured, not assumed.** `POST /admin/content/jobs/claim` with a bearer that is not the token answers **401 `runner_unauthorized`** identically four ways: direct on `https://restnest-staging-api.restnest.workers.dev`, direct with `X-Forwarded-Host: staging.restnest.ca`, direct with `Origin: https://staging.restnest.ca`, and through nginx on `https://staging.restnest.ca`. The CSRF gate refuses writes that carry a cookie or a foreign origin (the deploy suite proves both: 403 `origin_not_allowed`, 403 `origin_missing`), so a bearer-only runner is not constrained by it and could use either hostname. `RUNNER_API_ORIGIN` stays on the proxied one because that is the address the admin SPA uses and the one a Worker-side rename cannot move. `/health` is the single path where the two differ — nginx has no `location = /health` — which is why the health assertions above go to the workers.dev origin.
- Fixed on the way: `/var/lib/restnest-content-runner/usage` was owned by root, because an earlier verification run executed `--self-test` from a root shell. The write probe failed with `EACCES`, which is the second reason the operator's self test reported `failures=2`. `chown -R restnest-runner:restnest-runner /var/lib/restnest-content-runner` (not a delete) closed it, and the re-install's own `install -d`/`chown`/`chmod 700` keeps it right. The installed copy of `run-drafts.mjs` also lagged the repo (`e8c62cd…` vs `4d4d0d7…`); after the re-install both trees match, as does `runner-core.mjs` (`6b08968…`).
- Verification: `sudo bash scripts/content-runner/dry-run-installer.sh` → **40 checks, 0 failures**; `node --test scripts/content-runner/runner-core.test.mjs` → **23/23**; `SKIP_DEPLOY=1 bash scripts/deploy-worker.sh` → **26/26**; `systemctl is-active` → `active` for both units. **Still unproven:** a claim against a *non-empty* queue — `generation_enabled` is off and `approved_source_domains` is empty, so every poll returns `queue_empty`, which the runner logs only as a summary line, and no draft has yet gone through the deployed queue.


## 2026-12-04 — Staging deploy re-verified: 26/26, after two of its probes were found to prove nothing

- **The two probe failures in the deploy transcript were propagation, as diagnosed, and they are gone**: `SKIP_DEPLOY=1 bash scripts/deploy-worker.sh` now passes **26/26** against `https://staging.restnest.ca`, including `cookie write with no Origin` → 403 `origin_missing` and `job claim as an anonymous runner` → 503 `runner_not_configured`. Re-checked independently: the live feed carries **37 rows, all `Published`**, `drafts_included:false`, with neither draft slug present; the published SPA chunk `ContentAutomationManager-CCaECF2s.js` answers 200 and still contains `/admin/content`; `restnest.ca` is untouched (200, and its own `/api/blog-posts` is a 404 because production is still Next).
- **`probe 'health' 200 "$BASE/health"` was a false confirmation.** nginx's `restnest` server block proxies `/auth/`, `/admin/` and `/api/` and has no `location = /health`, so that path falls through to `location /` and returns the **SPA's index.html** — `content-type: text/html`, body starting `<!DOCTYPE html>`. A 200 there proved the host serves files, never that the deployed bundle is alive. The Worker's own origin does answer JSON (`https://restnest-staging-api.restnest.workers.dev/health` → `{"ok":true,"service":"restnest-staging-api","environment":"staging"}`), so the script now asserts that: a `probe_body` helper (label, substring, URL — with the same one retry as `probe`) checks the service name and the environment, and the origin request is relabelled `origin serves the SPA` so it says what it measures. Status codes alone cannot distinguish an SPA index from a Worker JSON body, which is the reason every admin route below them is asserted on 401/403/503 — codes a static root cannot produce. *(Cross-reference, 2026-12-11: this was fixed the same day. `scripts/add-health-location.sh` added `location = /health` to both staging blocks that serve the host, so `$BASE/health` now answers the Worker's JSON on `:443` and `:80`. The deploy gate still probes `WORKER_ORIGIN` rather than `$BASE`, for the reason now recorded in `scripts/deploy-worker.sh` — the entry above is kept as written because it is the record of what the probe proved at the time.)*
- **The RN-S28 probe was vacuous in the same direction.** "no Draft rows" is equally satisfied by an empty feed, a 404 page or a JSON error; it passed on a body with zero rows during this very check. It now counts rows and **fails under 10** ("nothing to assert about drafts") before testing the status rule, and prints the count it asserted on — `37 rows, no Draft status, drafts_included:false`.
- **Not changed, deliberately:** the `/health` gap itself. Adding `location = /health { proxy_pass https://restnest-staging-api.restnest.workers.dev; … }` to the staging server block would make the public origin monitorable end to end, but that is a host config edit rather than a verification, and until it exists the honest rule is that origin-level monitoring of *the Worker* has to use the workers.dev hostname. Recorded in `KNOWN_ISSUES.md`.
- The runner install is **still not run**, which the suite confirms rather than assumes: no `restnest-runner` account (`id` → no such user), no `/etc/systemd/system/restnest-{content-runner,hermes-proxy}.service`, no `/etc/restnest-content-runner/`, nothing listening on 8645, and both queue routes answering 503. `scripts/content-db-migrate.sh SKIP_APPLY=1` could not be re-run to re-assert the D1 side because it authenticates through `wrangler d1 execute --remote`, and the Cloudflare API token is typed by the operator rather than stored anywhere the agent may read.


## 2026-12-04 — The runner's first real draft came back through `hermes proxy`, and the model default changed because of it

The entry below shipped the runner without ever calling a model. Calling one is the only test that matters for a component whose whole job is to move text, so `run-drafts.mjs` was run unchanged against a live proxy on this box. Two things came out of it.

- **One draft, end to end, cost nothing.** A throwaway queue stand-in on loopback served a claim payload built by the real `buildGenerationPayload()`, `RUNNER_MODE=http node scripts/content-runner/run-drafts.mjs --once` claimed it, POSTed the brief to `http://127.0.0.1:8645/v1/chat/completions`, and posted the answer back to `/complete`: **2322 characters, 295 words against a 300-word brief, `provider=hermes-api`, `token_usage=763`, `estimated_cost=0`**, accepted by `parseDraft()` (keys normalised to `meta_title`/`meta_description`) and passing all five `validateDraft()` checks with `approved_source_domains` empty and both research sources held. So the failure path was measured too: the same run with `qwen/qwen4-35b-a3b` went to `/fail` with the upstream error verbatim, and the Worker's three-attempt re-queue is what would have consumed it in production. The proxy was started with `timeout`, and after the run `ss -ltn` shows nothing on 8645 or on either probe port; the probe files are deleted. **No credential was read** — the proxy accepts any bearer string, and the probe's was a literal placeholder.
- **`qwen/qwen4-35b-a3b`, the default in the entry below, does not work on this account.** The proxy answered `404 {"code":"insufficient_credits_for_paid"}` — *"your account balance is too low to use paid models — add credits at portal.nousresearch.com or pick a free model"*. Of the **416** ids `/v1/models` offered, exactly **two** have zero-priced prompt *and* completion: `upstage/solar-mini-4-5:free` and `stepfun/step-3.7-flash:free`. So `DEFAULT_HERMES_MODEL` is the former — measured, not guessed — and `install-runner.sh` prompts to the same value. `RUNNER_HERMES_MODEL` remains the operator's knob: add credits and a paid id becomes correct again.
- **`--self-test` now reads the catalogue it was already fetching.** `inspectModelCatalogue()` answers three questions from the `/v1/models` response — is the configured id offered, is it priced, which ids are free — and the self test turns them into: unknown id **fails** with the free ids named (`offered 416 models and none is 'qwen/does-not-exist'; free ids on offer: …`), priced id passes **with a warning** that a zero-balance account returns `insufficient_credits_for_paid`, free id passes clean. Verified against the live proxy in all three shapes. Before this, a wrong id produced three identical job failures and a `last_error` nobody could act on.
- **A reasoning model that runs out of budget says so.** `stepfun/step-3.7-flash:free` at `max_tokens: 90` returned `finish_reason: "length"` with `content: null` and the whole answer in `reasoning_content` — a 200 with nothing to post. The old message was `hermes api returned no message content`; `describeEmptyResponse()` now separates "spent the whole token budget reasoning and sent no final content", "cut off at max_tokens before any content arrived", "reasoning only", and "no content field", because the first two need a bigger budget and the last needs code. Live, the `/fail` body carried the reasoning sentence. Related constraint, recorded in `KNOWN_ISSUES.md`: the Worker's payload fixes `max_tokens: 3000` (`content-automation.mjs:463`), and that same free reasoning model needed 2421 tokens to produce 187 words — fine against a 300-word brief, tight against the 1200-word default.
- Verified: `node --test scripts/content-runner/runner-core.test.mjs` → **23/23** (3 new: the free-path default, catalogue inspection incl. absent-pricing-stays-unknown, the four empty-answer shapes); `node --experimental-sqlite --test worker/scripts/*.test.mjs` → **88/88**; `sudo bash scripts/content-runner/dry-run-installer.sh` → **31 checks** green with the model assertion moved to the free id; `bash -n` and `node --check` clean.
- Still the operator's step, unchanged: `cd /root/restnest-main && git pull && sudo bash scripts/content-runner/install-runner.sh`. What this run did *not* do is install anything or touch the queue: `restnest-runner`, both units and `HUDS_RUNNER_TOKEN` do not exist yet, staging still answers **503 `runner_not_configured`**, and `approved_source_domains` is still empty — so the first *deployed* draft also needs a topic with verified sources on an allowlisted domain.


## 2026-12-04 — The runner installs as its own user against the Hermes *proxy*, not the agent account

- **The line in the entry below that says `RUNNER_MODE=http` means "the loopback API at `127.0.0.1:57427`" was wrong before it shipped.** The Hermes dashboard server has no completions endpoint: its own `/openapi.json` lists 358 paths and none of them takes a prompt (the webapp drives the agent over `/ws`), and every `/api/*` path answers 401 *before routing* — including paths that do not exist — so a reachability probe cannot tell "exists" from "invented". Probed on the box: `POST /api/v1/chat/completions` → 401 `{"detail":"Unauthorized"}`, `POST /v1/chat/completions` → 405 (the SPA catch-all `/{full_path}`), `GET /v1/models` → `index.html` for "Hermes Agent - Dashboard". **`hermes proxy start` is the OpenAI-compatible surface** — *"External apps can point at the proxy with any bearer token; the proxy attaches your real credentials"* — listening on `127.0.0.1:8645/v1`. Verified by starting it for 30 s: `/v1/models` returned the upstream catalogue (`qwen/qwen4-35b-a3b`, `google/gemini-4-hydrogen`, `anthropic/claude-fable-5.2:batch`, 40+ ids) and `proxy status` showed `[nous] Nous Portal — ready`. The process is gone; nothing was left running on the box.
- So `http` became the default mode, because it is the mode that makes a sandbox possible. `runner-core.mjs`: `DEFAULT_HERMES_URL=http://127.0.0.1:8645/v1/chat/completions`, `DEFAULT_HERMES_MODEL=qwen/qwen4-35b-a3b`, `RUNNER_MODE` fallback `http`. New `resolveHermesModel()` puts the runner's model first, because the Worker's `payload.model` is `hermes-agent` — a persona label from `buildGenerationPayload`'s own default that no caller varies — and the proxy resolves upstream ids, so sending it would fail every job the same way. The `content_articles.model` column then records what the *response* names, not what was asked for. `node --test scripts/content-runner/runner-core.test.mjs` → **20/20** (was 17/17); `node --experimental-sqlite --test worker/scripts/*.test.mjs` still **88/88**.
- **Two units, two trust zones.** `restnest-hermes-proxy.service` (new) runs `hermes proxy start --provider nous --host 127.0.0.1 --port 8645` as the account that owns the Hermes login — the only process here that needs a provider credential, exposing a loopback port and nothing else. `restnest-content-runner.service` runs as a dedicated `restnest-runner` system account (`--system`, nologin, `-U`, no supplementary groups, `ProtectHome=true`, `InaccessiblePaths=/var/run/docker.sock`), because `hermes` is in `sudo` **and** `docker` and `/var/run/docker.sock` is `srw-rw---- root:docker` — root-equivalent for any process allowed to *be* that user, and the runner is the process that parses article text arriving from a queue. The runner unit now `Wants=`/`After=` the proxy unit (`Wants`, not `Requires`: a down proxy re-queues jobs, which is recoverable; a runner that never starts is invisible).
- `install-runner.sh` now defaults to that shape. `hermes` + `cli` is still accepted, and there the two sandbox settings are **dropped with a printed reason** rather than half-applied — `ProtectHome=true` would hide the config the CLI reads and every run would fail as a "model problem". It also renders and starts the proxy unit and waits on `/v1/models` before self-testing; the self test probes the catalogue through new `modelsUrlOf()` (proves the proxy is up, costs no completion) instead of `HEAD` on a completions URL; `UNIT_FILE`/`PROXY_UNIT_FILE` became overridable and `--help` prints the header by pattern instead of a hardcoded line count; and the self-test `systemd-run` now carries the *same* `ProtectHome`/`InaccessiblePaths`/`ProtectSystem` as the unit, because a service tested outside the cage it lives in has not been tested.
- `scripts/content-runner/dry-run-installer.sh` (new) drives the real installer through both shapes with `useradd`/`chown`/`systemctl`/`systemd-run`/`curl` stubbed and every path redirected into a temp directory: **31 checks** — both templates render with no `@PLACEHOLDER@` left, the EnvironmentFile is 0600 and holds exactly the intended keys, a re-run keeps the token and the bearer instead of rotating them (which would break the Worker secret), cli mode records no proxy URL and wants no proxy unit, and an invalid `RUNNER_MODE` exits non-zero having written nothing. `id` is deliberately not stubbed, so the create-the-user branch runs against real account state.
- Still open: the install itself, `approved_source_domains` (empty ⇒ a queued job ships zero approved sources), and the first real Hermes draft. RN-S31 records the residual that this shape leaves behind: the proxy accepts any bearer token by design, so on this box anything that can reach `127.0.0.1:8645` can spend the Hermes account's inference quota.

## 2026-12-04 — Content automation applied and deployed to staging; RN-S1, RN-S13, RN-S28 now live

The token-gated half of the previous entry is done. Nothing in the code changed; what changed is which bundle and which database answer `staging.restnest.ca`.

- **Migration 0008 applied to `restnest-staging`** (`6db8f37a-565f-43dc-82fa-576ee5dfa620`) by `scripts/content-db-migrate.sh`: 21 queries, 41 rows written, database 11.86 MB. All 9 `content_*` tables present, index assertion passed, and the seeded settings row read back `weekly_target=5 | approval_required=1 | generation_enabled=0 | default_language=en`. The ADR-004 refusal was tested **on the remote database**, not just locally: `UPDATE content_automation_settings SET approval_required = 0` is rejected by the `CHECK`, and the column still reads 1 afterwards. Every content table except settings has 0 rows, so the migration created schema and no data.
- **Worker deployed**: `restnest-staging-api` version `0f867a14-50d4-4eaa-8227-9293fe4f1b64`, 185.20 KiB / 39.55 KiB gzip, 3 ms startup, bindings `DB (restnest-staging)`, `restnest_staging_media (R2)`, `ENVIRONMENT=staging`, `ALLOWED_ORIGINS`, `PUBLIC_ADMIN_ORIGIN`, `MEDIA_PUBLIC_BASE_URL`. `HUDS_RUNNER_TOKEN` is **not** set yet, which is why the queue probes correctly return 503 rather than 404.
- **Live probes: 24/24 pass** through `https://staging.restnest.ca`. RN-S1 is real on the deployed bundle now: cross-origin cookie writes (`/admin/users`, `/admin/rows/guests`, `jobs/claim`, an article `approve`) are **403 `csrf_blocked`**, a cookie write with no `Origin` is **403 `origin_missing`**, and the two negative controls hold — a same-origin write still reaches the session check (401, not 403, so the panel can still save) and a cookie-less `POST /auth/login` stays open. Failed login sets no `Set-Cookie` (RN-S13). All eight editorial content routes answer 401 without a session and both runner endpoints 503 for an anonymous caller.
- **RN-S28 closed on the public site**, measured directly: `GET /api/blog-posts` went from 39 rows including 2 `Draft` (`where-do-high-net-worth-travelers-stay-in-kelowna`, `kelowna-wine-country-getaway`) to **37 rows, all Published**, `drafts_included: false`; both draft slugs now **404** anonymously while a published slug still returns 200. `GET /admin/analytics/overview` answers 401 instead of 404, which is the marker that the analytics roll-up from the previous batch shipped with it.
- **`scripts/deploy-worker.sh` learned that a deploy is not instantly global.** The first run of the probe suite, seconds after `wrangler deploy` returned, reported two failures — `cookie write with no Origin` → 401 and `POST /admin/content/jobs/claim` → 404 — while four probes in the same run proved the new gate *was* answering 403. Both mismatches are exactly the previous bundle's behaviour, and both passed unchanged a minute later: Cloudflare activates a new version across its edges after the upload is acknowledged, so a probe can land on the old one. The script now waits for a marker only the new bundle answers (`/admin/analytics/overview` → 401, up to 120 s) before asserting anything, and retries a mismatching probe once after 15 s before calling it a failure, printing `[....] <label> <code>, retrying`. A genuine regression still fails: the retry re-evaluates the same expected set, and `FAILED` only clears on a match. **Operational rule for this repo: re-run `SKIP_DEPLOY=1 bash scripts/deploy-worker.sh` before believing a probe failure taken in the same second as a deploy.**
- `docs/content-engine/CONTENT_ENGINE_TECHNICAL_SPEC.md` and `IMPLEMENTATION_STATUS.md` now carry a superseded banner: their workflow and state semantics stay, their `admin-server/` routes, Supabase Bearer auth, RLS references and mock provider do not describe staging anymore (`6784ce6`).
- Still open: `sudo bash scripts/content-runner/install-runner.sh` (sets `HUDS_RUNNER_TOKEN`, enables the unit) and the first real Hermes draft; `approved_source_domains` is empty, so a job queued today ships zero approved sources; and the Content Studio tab has not been walked in a browser by the agent — it is now reachable with a real admin session, and the routes behind it are the ones the probe suite exercised.

## 2026-12-04 — Blog automation runs on the Worker and D1, with a Hermes runner on the VPS (RN-S28 / RN-S29)

- **The three stacked blockers in `KNOWN_ISSUES.md` §AI content were one migration, not three.** The engine that owned `/api/admin/content/*` was `admin-server/`, which is neither built nor running here and authenticates a **Supabase** JWT that a D1 login cannot produce; the SPA fetched an `/api/admin/session` nothing serves; and the tables did not exist in D1. The routes now live in the Worker at `/admin/content/*`, the credential is the first-party `restnest_session` cookie, and the rows are in `restnest-staging` — so the missing session route and the `VITE_AUTOMATION_API_ORIGIN` step disappeared rather than being patched around.
- `worker/migrations/0008_content_automation.sql` (new, **not yet applied to staging D1**): 9 content tables and 6+ indexes — topics, articles, research sources, generation jobs, article revisions, reviews, publication jobs, media assets, settings. `status` columns carry a `CHECK` listing exactly the `CONTENT_STATES` the engine can produce, so a value no transition leads to is a constraint failure rather than a row the panel cannot render, and **`approval_required` is `CHECK ("approval_required" = 1)`** — ADR-004 ("automation may prepare, a human approves") is now enforced by the schema, and no API call, migration or hand-written `UPDATE` can switch it off. Verified live against the local D1 copy: `UPDATE … approval_required = 0` is refused.
- `worker/src/content-automation.mjs` (new) holds the editorial rules as a pure module — no Worker globals, so `node --experimental-sqlite --test` covers them: `CONTENT_STATES`, `HUMAN_TRANSITIONS` / `AUTOMATION_TRANSITIONS`, `buildGenerationPrompt`, `parseDraft` (strict JSON, alias-tolerant on `metaTitle`/`meta_description`), `validateDraft`, `isApprovedUrl`, `normalizeDomain`, `PROMPT_VERSION = '2026-12-04'`. `content-automation.d.mts` types it for `index.ts`, which compiles `.mjs` under `allowJs` + `strict` without `any` leaking into the handlers. 33 new cases in `worker/scripts/content-automation.test.mjs`; **88/88** Worker tests pass.
- 13 routes, and **two deliberately different credentials**. Editorial (`topics`, `articles`, `article detail`, `settings`, `generate`, `generate-weekly`, `jobs`, `transition`) is `requireAdminUser` — 401 without a session, 403 for a plain user. Queue (`jobs/claim`, `jobs/:id/complete`, `jobs/:id/fail`) is `requireContentRunner`: a `Bearer` token equal to `HUDS_RUNNER_TOKEN`, **503 `runner_not_configured` when the secret is unset** so a half-configured deploy cannot open a write path, 401 on mismatch. The content tables stay out of `ADMIN_TABLES`, because `/admin/rows/<table>` takes arbitrary column writes and one `PATCH {"status":"PUBLISHED"}` would walk straight past ADR-004; the probe asserts `table_not_allowed` for all five.
- **Generation queues, it does not write.** `POST /admin/content/generate` returns 202 `{jobId, articleId: null, warnings}` and nothing more — a Hermes run takes minutes and the Hermes API is loopback-only, so a Worker cannot own it. A claim hands the runner the prompt plus `{expects, max_body_characters, stale_after_seconds: 900, prompt_version}`; an abandoned claim is re-queued after 900 s; `parseDraft` failing is a **422 with the job back in `queued`**, and `CONTENT_JOB_MAX_ATTEMPTS = 3` turns the third failure into `failed` with `last_error` kept for the panel. A parsed draft writes `content_articles` (`source_type='automation'`, `status='READY_FOR_REVIEW'`), a `content_article_revisions` row and the `blog_posts` Draft — never `APPROVED` or `PUBLISHED`, which only a human transition can reach (`AUTOMATION_TRANSITIONS.READY_FOR_REVIEW` is the empty set, and the handler answers 409 for an automation actor).
- **RN-S28 (High): the public blog feed served drafts.** `GET /api/blog-posts` had no status predicate, so `content_articles` written as `blog_posts` Draft rows — including unvalidated, unreviewed automation output — were public on both origins, and readable by slug. The list now filters `LOWER(TRIM(status)) = 'published'` for anonymous callers, reports `drafts_included` so a client can tell which view it got, and an admin's session cookie is what switches the wider view on; a draft slug 404s anonymously and 200s for an admin. `deploy-worker.sh` asserts the live feed contains no draft row, and fails the deploy if it does.
- **RN-S29: the Revise button was provably dead.** `admin-server`'s transition map had no `REVISION_REQUESTED → DRAFT` edge, so the panel's own "request revision → revise" flow could never complete, and a `FAILED_VALIDATION` draft — the ordinary outcome of a bad model run — had no way back into editing at all. `HUMAN_TRANSITIONS` now allows `REVISION_REQUESTED → DRAFT | READY_FOR_REVIEW | REJECTED` and `FAILED_VALIDATION → DRAFT | GENERATING`, and the probe walks both paths end to end (revise in place, edit title/body, re-validate, then reject with a stored reason).
- The settings and topic handlers now call the **unit-tested** helpers instead of re-implementing them: `isApprovedUrl` decides what may be cited (the inlined `host.endsWith('.' + domain)` it replaced let a bare TLD in `approved_source_domains` admit *every* second-level host under it), and `normalizeDomain` stores domains canonical and de-duplicated, so `https://www.Gov.bc.ca/terms` and `gov.bc.ca` are one entry. Word count clamps to 300–5000 and `weekly_target` to 0–50 in the handler as well as in the column `CHECK`.
- `scripts/content-runner/` (new) is the AI source: a VPS process that claims a job, runs the brief through **Hermes on this box** (CLI one-shot by default, `RUNNER_MODE=http` for the loopback API at `127.0.0.1:57427`), and posts the text back. `runner-core.mjs` is pure and has 17 tests of its own — config clamps, `redact()` of every secret it has seen, `childEnv()` stripping the runner token before Hermes starts, retryable-HTTP classification. `install-runner.sh` generates the Worker↔runner token itself, writes a `0600` EnvironmentFile, renders and enables the systemd unit (`NoNewPrivileges`, `ProtectSystem=full`, `UMask=0077`, own user because that is where Hermes keeps its config), pipes the token straight into `wrangler secret put` in one process without echoing it, and ends with `--self-test` that claims nothing. It **refuses a `RUNNER_API_ORIGIN` of `restnest.ca`** unless `RUNNER_ALLOW_PRODUCTION_ORIGIN=1` is set as well — a runner writes `blog_posts` rows, so production needs written approval.
- **The panel was mounted by nothing.** `ContentAutomationManager.tsx` compiled and was imported by no file, so `/admin/content` appeared **zero times** in the published bundle — the same dead-code shape as `FirstPartyAnalyticsPanel` in the analytics batch, found here by grepping the served artifacts rather than the source. `src/App.tsx` now lazy-routes `case 'content'` and `src/components/admin/Sidebar.tsx` has a "Content Automation" entry next to Blog. The hook gained the Worker-mode branch (`restnestFetch` + `/admin/content`, cookie) with the legacy `automationFetch` branch kept only for an admin-server build, plus a queue read (`GET /admin/content/jobs`) whose failure degrades to an empty list instead of blanking the screen; the manager shows pending jobs, the stale-claim and three-attempt rules, and the last `last_error`.
- Verified: `node --experimental-sqlite --test worker/scripts/*.test.mjs` → **88/88** (33 new); `node --test scripts/content-runner/runner-core.test.mjs` → **17/17**; `tsc --noEmit` clean for the Worker and for the SPA via `npm run build`; ESLint unchanged at 2 pre-existing errors (`App.tsx` `useState<any>`, `Sidebar.tsx` unused `BarChart3`), 0 on `ContentAutomationManager.tsx` and `useContentAutomation.ts`; `wrangler deploy --dry-run` succeeds. `scripts/qa-content-check.sh` (new) → **152 probes, 0 failures** on a *copy* of the local sim state: gating (401/403 for editorial, 503/401 for the queue, CSRF 403 for cross-origin claim and approve, same-origin write still reaching auth), the ADR-004 live refusal, settings clamps and domain folding, source holding, queue idempotency (`reused`, one queued job only), the claim payload's prompt and source filtering, 422 re-queue ×2 with attempt counting, a valid draft landing in `READY_FOR_REVIEW` with `blog_posts` still `Draft`, RN-S28 both ways, approve→publish with `approved_by`/`published_at`/review row/`content_publication_jobs`, the RN-S29 paths, the weekly gate, `table_not_allowed` for all five content tables, plain-user 403 — then every qa row deleted and counted back to zero. `npx tsc -b && vite build` published to `/var/www/restnest-admin`: `ContentAutomationManager-CCaECF2s.js` serves 200 and contains `/admin/content`.
- Not done: **nothing content-related is live yet.** Staging D1 has no content tables and the deployed Worker has no `/admin/content/*`, because both need the Cloudflare API token the VPS does not hold. Run, in order: `bash scripts/content-db-migrate.sh` (applies 0008 to `restnest-staging` only, refuses any database whose name contains `prod`, then asserts the 9 tables, the indexes, the seeded settings and the live ADR-004 refusal), `bash scripts/deploy-worker.sh` (deploys, then re-runs the RN-S1/RN-S13 probes plus the new content gating and RN-S28 feed probes), and on the box `sudo bash scripts/content-runner/install-runner.sh`. Until the Worker ships, the new Content Studio tab shows its error banner instead of data. Also open: one live end-to-end Hermes draft, `docs/content-engine/*` still describes the `admin-server` topology, and the panel's render path has not been walked in a browser — no admin session is available to the agent by policy, so UI proof here is the typecheck, the served chunk and the response shapes asserted by the probe.

## 2026-12-04 — Analytics overview aggregated in the Worker, and the screen that shows it pointed there

- Added `worker/src/analytics-overview.mjs` and `GET /admin/analytics/overview`. The Supabase-era overview read `analytics_daily_aggregates` — a table that was **never created in D1** and that nothing in this repository computes — so the panel had no data source even where its route existed. The new endpoint derives every number from the two tables the public site already writes (`page_views`, `analytics_events`): no roll-up table, no scheduled job, no D1 write, no new index. The module is separate from `index.ts` for the reason RN-D3 established for `changes.mjs` — the SQL is built in one file and executed in the other, so both are testable against an in-memory database without a Worker runtime.
- Eight bounded grouped passes: totals, daily series, top pages, raw referrers, countries, event totals, event names, and one cross-table `UNION` for distinct visitors. That last one matters — adding the per-table visitor counts would double-count every visitor who both viewed a page and fired an event, so `uniqueVisitors` is the union. `topPages` and `countries` carry their own distinct-visitor counts because the panel's tables show a visitors column per row.
- Window handling lives in `resolveRange()`: `?days=` or an explicit `?from&to` (UTC calendar days), reversed dates are swapped, malformed input falls back to the default 30 rather than turning the panel red, and the span is clamped to 365 days so a hand-edited URL cannot ask for every row ever recorded. `pageLimit`/`eventLimit`/`countryLimit`/`sourceLimit` all go through `boundedInt(..., 1, 50)`. Referrers group by URL in SQL and collapse to hosts in JS (one page on a busy referrer cannot crowd out every other source), with our own domains labelled `(internal)` so self-traffic is not mistaken for a source.
- Nothing is invented: each query runs independently and a failure is recorded in `meta.errors` instead of surfacing as a zero, `meta.unavailable` names `avg_duration_seconds`, `bounce_rate` and `city` because the tracker's INSERT omits `duration_seconds` and `ip_address` altogether and binds `city` to a literal `NULL` (index.ts:1866), `thirdParty.metrics` stays empty with a note, and country grouping is case-folded (`UPPER(country)`) because the column also holds hand-imported rows where `ca` next to `CA` reads as two countries.
- Authorisation: `requireAdminUser`, so 401 without a session and 403 for a plain user, while `page_views`/`daily_page_stats` **stay out of `ADMIN_TABLES`** — a generic `/admin/rows/page_views` read would have handed the admin SPA the raw per-visitor table. `scripts/deploy-worker.sh` gained a probe that the route answers 401 rather than 404, which is the marker that the roll-up is live.
- **The Analytics tab does not render the panel this hook was written for.** `src/App.tsx:119` mounts `AnalyticsManager`, which reads `useAnalytics`/`useTodayStats`, and those fetched `/api/admin/analytics{,/today,/entity}` — Next.js routes no staging deployment serves (404 on both origins). `FirstPartyAnalyticsPanel`, and with it `useFirstPartyAnalytics`, is imported by nothing: dead code. So `useAnalytics` now takes the aggregated route in Worker mode through a new exported `overviewToStats()`, and `useTodayStats()` reads today's bucket from a one-day window of the same endpoint, so the header cards and the chart cannot disagree about what a visitor is.
- That branch also removed two latent defects in `useAnalytics`: the custom date-range picker passed `from`/`to` into a hook that ignored both — and a `useCallback` dependency array that omitted them, so changing the range refetched nothing — and four unused `restnest-admin` imports. Both the Supabase and Worker paths now honour the range, and `avgDuration`/`avg_duration`/`city` map to 0/null, which the existing `formatDuration` already renders as `--` rather than a fake zero.
- `src/lib/restnest-admin.ts` gained `fetchAdminAnalyticsOverview()` with typed results; `useFirstPartyAnalytics` prefers it in Worker mode, where `refresh()` re-reads (there is no aggregate to recompute) and `sync(provider)` refuses with a stated reason instead of calling a route that does not exist.
- Verified: `node --experimental-sqlite --test scripts/*.test.mjs` → **55/55** (17 new cases in `worker/scripts/analytics-overview.test.mjs`, incl. union-vs-sum visitors, the `+00:00` bucket, window inclusivity on both edges, case-folded countries, the 365-day clamp and degradation when `analytics_events` is absent); `tsc --noEmit` exit 0 for the SPA and for the Worker; ESLint problem lines **8 → 2** on `useAnalytics.ts`, unchanged elsewhere.
- Added `scripts/qa-analytics-check.sh`: drives the real endpoint on the **local miniflare simulation only**, with a disposable QA admin, a plain user and 7 `qa-*` page views + 5 events planted in an isolated 2020 window (a fixed historical window is the only way to assert exact counts against a local D1 copy that may already hold traffic). **49 probes, 0 failures**, covering 401/403, the payload numbers, dedup, host folding, every parameter limit, the clamp's recent edge, `POST` refused by the CSRF gate, and that `page_views`/`daily_page_stats` still return `table_not_allowed`. Every QA row — users, credentials, sessions, roles, page views, events, rate limits — is deleted by the probe and counted back to zero.
- Built and published: `tsc -b && vite build` → `/var/www/restnest-admin` (`index-Dgzuo8ev.js`), and the served bundle now contains `/admin/analytics/overview`.
- Not done: **the live Worker still returns 404 `{"error":"not_found"}` for that route** — publishing needs a Cloudflare API token and the VPS has no cached wrangler auth, the same blocker as RN-S1, so the Analytics tab stays empty until `bash scripts/deploy-worker.sh` runs. `useEntityAnalytics` still targets `/api/admin/analytics/entity`, which has no Worker equivalent, and `useFirstPartyAnalytics`'s panel stays unrouted. Recorded in `KNOWN_ISSUES.md` §Analytics and §13 of the review.

## 2026-12-04 — D1 JSON columns decoded at the API and the client (BlogManager crash)

- Fixed `Uncaught TypeError: l.tags.map is not a function`, which blanked the Blog manager. D1 has no array or object type, so `blog_posts.tags` is stored as JSON **TEXT**: `coerceColumnValue` serializes on write (index.ts) but `handleAdminRows` handed the raw string back, and `'["Kelowna","Wine"]'.map` is not a function — the throw inside the render unmounts the whole React tree.
- Added `worker/src/row-codec.mjs`: one `JSON_COLUMNS` map of which columns are JSON and what shape they hold (`'array'` or `'any'`), with `parseJsonColumns()`/`parseJsonRows()` that leave non-JSON text untouched and never mutate the input row. The map records the shapes surveyed from the exported snapshot: `blog_posts.tags`, `experiences.inclusions`, `guests.tags`/`desired_features`, and `properties.{amenities,owner_documents,image_category_config,where_youll_sleep}` as arrays, `properties.location` as an object (42/42 rows hold a JSON object, so an arrays-only codec would have broken it).
- The Worker now decodes on **every** read surface, not just the admin list: `normalizeProperty`, `normalizeExperience` and `normalizeBlogPost` start from `parseJsonColumns()` (their inline `JSON.parse` loops are gone — one map instead of three copies, per RN-D3), and `handleAdminRows`, the create echo (201) and the update echo (200) return decoded rows, so a form that reuses the response no longer sees a string.
- The SPA got the same guarantee at its own boundary so the crash clears **without** waiting for a Worker deploy: `fetchAdminRows` takes `jsonFields` and maps them through the new `parseJsonArray()` in `src/lib/restnest-admin.ts`; `useBlogPosts` asks for `['tags']`, `useGuests` for `['tags','desired_features']` (GuestsManager/GuestDetails/GuestForm had the identical latent bug). `BlogManager` additionally guards with `Array.isArray(post.tags)`, prints `—` for a missing `publish_date`, and no longer dereferences a null `post.category`.
- `BlogManager`'s delete and `BlogForm`'s save were calling `supabase.from('blog_posts')` directly, i.e. the `null` client in the staging build, so both actions failed silently in Worker mode. Delete now goes through `deleteBlogPost()` (which uses `deleteAdminRow`), and save through `createAdminRow`/`updateAdminRow` with the Supabase branch kept only for builds that still configure it. `parseJsonArray` seeds the tag editor when editing an existing post.
- Verified: `node --experimental-sqlite --test scripts/*.test.mjs` → **38/38** (10 new cases in `worker/scripts/row-codec.test.mjs`, including "a JSON object column is decoded, not only arrays" and "the input row is not mutated"); `tsc --noEmit` clean; ESLint problem counts identical to HEAD; `tsc -b && vite build` published to `/var/www/restnest-admin`.
- Behaviour proven against the local miniflare simulation (migrations applied locally, **remote D1 untouched**, every QA row deleted by the probe): a created blog post echoes `tags: ['Kelowna','Wine']` while the stored column stays `'["Kelowna","Wine"]'`; PATCH echoes the new array; experience `inclusions` and guest `tags`/`desired_features` decode; `/api/blog-posts` returns a list. The `normalizeProperty` regression check confirms the public API still returns `location` as an object with the four list columns as arrays, on both the list and the by-slug route.
- Live check of the published bundle: the crashing chunk `BlogManager-Di4r4UqX.js` is gone (404) and `BlogManager-DmNUyA57.js` serves 200 with `Array.isArray(l.tags)&&l.tags.map` in place. **The Worker half needs `bash scripts/deploy-worker.sh`** (same token blocker as RN-S1), which is why the client-side decode is not optional.
- Not done: the Analytics and Blog automation panels are still empty, and this batch is not the reason — `page_views` holds 11,935 rows but no deployed endpoint aggregates it (`/api/admin/analytics/overview` is 404 on the Worker origin, 503 on the preview, and reads a table staging D1 does not have), and `automationFetch` needs an `/api/admin/session` that nothing serves. `page_views`/`daily_page_stats` stay out of `ADMIN_TABLES`, so a fix has to be an explicit `requireAdminUser` handler, not a generic row read. Full chain documented in `KNOWN_ISSUES.md` §Analytics and §AI content.

## 2026-12-04 — CSRF gate on admin writes, cookie policy from the Worker's own protocol (RN-S1 / RN-S13)

- Added `worker/src/request-security.mjs`: `csrfViolation()` and `cookieSitePolicy()`, two pure helpers with no Worker globals, so both are testable without a runtime.
- The router now calls `csrfViolation()` once, before route matching (index.ts) — one choke point instead of twenty handler edits, which is what the review's §3 recommendation asked for. It fires only on `POST/PATCH/PUT/DELETE` **that carry `restnest_session`**, so `POST /auth/login` and the public form endpoints keep working. Accepts an allowlisted `Origin` (or `Referer` origin where browsers omit `Origin`), and falls back to the non-forgeable `Sec-Fetch-Site: same-origin|none`; anything else is `403 csrf_blocked`.
- Deleted `isSecure()`. Cookie attributes now come from `cookieSitePolicy()`: `Secure` from the Worker's own request protocol rather than caller-supplied `x-origin-scheme`/`x-forwarded-proto` (RN-S13), and `SameSite=Lax` when the caller origin's host matches the browser-facing host, with `None` reserved for genuine cross-origin clients. The stale "the admin app is served from a different origin" comment went with it (RN-S19). `sessionCookie`/`clearSessionCookie` take the policy object.
- Host side: `scripts/add-forwarded-host.sh` inserts `proxy_set_header X-Forwarded-Host $host;` into the `/auth/`, `/admin/` and `/api/` locations of both staging server blocks — without it the Worker cannot see that `staging.restnest.ca` is same-site and `SameSite=Lax` would be a login-breaking change. Ran on the VPS; previous configs at `/root/nginx-backup-20261204072034`, `nginx -t` clean, reload verified (`/`, `/health`, `/api/properties` 200, `/admin/rows/guests` 401).
- Verified against the local miniflare simulation (migrations applied locally, disposable QA admin created then deleted, **no remote D1 touched**): foreign-origin `POST /admin/users`, `/admin/rows/guests` and `/auth/logout` went 201/201/200 → 403; allowlisted origin and `Sec-Fetch-Site: same-origin` still reach the handler; foreign-origin `GET`, cookie-less `POST /auth/login` and `OPTIONS` unchanged; `Set-Cookie` on login and logout is now `SameSite=Lax`. `node --experimental-sqlite --test scripts/*.test.mjs` → 28/28 (11 new cases in `worker/scripts/request-security.test.mjs`); `tsc --noEmit` clean.
- Added `scripts/deploy-worker.sh`: prompts for a scoped Cloudflare API token (never read from a file, never echoed), runs `wrangler deploy`, then re-runs the CSRF/cookie probes against the live host and exits non-zero if any differ — including the negative control that an allowlisted same-origin write still reaches the session check (401, not 403), so a lockout of the admin panel cannot slip through a deploy. `SKIP_DEPLOY=1` runs the same suite against a local simulation.
- Live probes taken **before** this deploy, through `https://staging.restnest.ca`: cross-origin `POST /admin/users` and `/admin/rows/guests` with a session cookie return 401 `unauthenticated`, i.e. they reach the session lookup — no router-level refusal exists on the deployed bundle yet. 403 vs 401 on those same probes is the marker that the fix is live.
- Not done: **the live Worker still runs the pre-fix bundle** — deploying needs a Cloudflare API token and the VPS has no cached wrangler auth (CI only does `wrangler deploy --dry-run`, `.github/workflows/ci.yml:99`). `X-CSRF-Token` remains advertised and unread, the guest cookie is outside the gate, and RN-S6's allowlist is now a write allowlist too. Recorded in §13 of `docs/security/SECURITY_REVIEW_2026-12.md`.

## 2026-12-04 — Admin panel no longer crashes on a null Supabase client

- Fixed the blank admin page. `Uncaught TypeError: Cannot read properties of null (reading 'channel')` came from `useAdminCounts` (mounted by `Sidebar.tsx:40` on every admin screen) calling `supabase.channel(...)` while the staging build bakes no `VITE_SUPABASE_*`, so the client in `src/lib/supabase.ts` is `null`.
- Added `src/lib/restnest-realtime.ts` (`subscribeToChanges`): Worker mode polls `/admin/changes`, Supabase mode keeps `postgres_changes`, and a null client logs a warning instead of throwing inside an effect. `useAdminChanges` now delegates to it, so there is one subscription implementation rather than four near-copies (avoids re-creating the RN-D3 duplication).
- `useAdminCounts` reads its totals from the existing `GET /admin/counts` Worker endpoint instead of four Supabase head counts. `useExperiences` and `ExperienceForm` route subscriptions through the bridge and guard their Supabase-only queries, so those screens degrade to an error state instead of unmounting the React tree.
- Still open: the experiences read/write queries themselves target Supabase, so the Experiences manager lists nothing on staging until it moves to `/admin/rows/experiences` + `experience_images`.
- Built with `tsc -b` + Vite, published to `/var/www/restnest-admin` (bundle `index-CIRdqlmk.js`). Verified the app boots with no console errors and that `/admin/counts` and `/admin/changes` return 401 without a session.

## 2026-12-03 — Staging security review

- Added `docs/security/SECURITY_REVIEW_2026-12.md`: verified audit of the Worker (CORS, cookies, CSRF, auth, rate limits, public data exposure), the admin SPA and Next.js artifacts, nginx transport config, host file modes, git history and the residual Supabase surface. Findings are registered as RN-S1…RN-S27 plus RN-D1…RN-D3, each with `file:line` evidence and the live probe that confirmed it.
- Confirmed by probe, not inference: unauthenticated `/api/tables` returns 37 table counts; `/api/properties?limit=500` returns 2 Draft and 7 `hidden=true` rows and a Draft resolves by slug; `OPTIONS /auth/login` reflects only allowlisted origins; `/.htaccess` serves 200/3,992 bytes; no CSP/XFO/HSTS on any server block; `worker/.wrangler/state/v3/**` is tracked and present on `origin/main`.
- Corrected during verification: a plain-HTTP cookie-observability concern was disproven — `http://staging.restnest.ca/` returns 301 at the Cloudflare edge and the cookie is `HttpOnly; Secure`.
- Recorded the previously removed duplication so it is not reintroduced: the seven hand-rolled Supabase `stoarge` upload blocks collapsed into `src/lib/media-upload.ts` (`84aa10c`), the four duplicated `/api/admin/content/**` Next routes deleted (`24d08cc`), and the superseded TLS scripts/analytics pixel (`0888ac6`, `dfbd2c5`).
- `KNOWN_ISSUES.md` gained a Security section with an open item per finding; `docs/security/SECURITY_AND_PRIVACY.md` status now points at this verification. No code, configuration, DNS or billing change was made in this pass.


## 2026-12-03 — Admin uploads write to R2

- Added `src/lib/media-upload.ts` (`uploadMediaFile`): admin file uploads POST to the Worker `/admin/media`, which stores the bytes in `restnest-staging-media` (R2) and returns the `/media/<key>` public URL. Supabase Storage remains the fallback when the Worker API is disabled.
- Wired it into `PhotoManager`, `ExperiencePhotoManager`, `PropertyForm` (sleep-room images + owner documents), `BlogForm`, `OwnerForm`, `GuidePhotoField`, and accounting `InvoicesTab`.
- `/admin/media` accepts an optional `folder` form field (sanitized, max 4 segments) so keys stay grouped as `uploads/<folder>/<uuid>-<name>`; the `media_objects` catalog insert is now best-effort so a D1 write-quota failure cannot fail an upload already stored in R2.
- Verified: Worker deployed (`6600ef2b`); unauthenticated `/admin/media` returns 401; a remote `uploads/…` object serves 200 via `/media` and 404 after delete; admin bundle wiring confirmed.

## 2026-12-03 — Public site on D1, media on R2

- Ported public content reads (`restnest-api.ts`, `actions.ts`, page `generateStaticParams`, sitemap) from Supabase to the Worker API; fetch caching uses `next: { revalidate: 60 }` so home/properties/experiences/blog stay static with ISR.
- Ported public form writes to Worker endpoints: `/api/inquiries`, `/api/subscribers`, `/api/analytics/events`, `/api/analytics/consent`; the legacy `page_views` mirror still feeds the admin dashboard.
- Added migration `0007_public_analytics.sql` (`analytics_events` with dedup key, `analytics_consent`) and imported `property_images` 1,966, `property_amenities` 986, `experience_images` 91.
- Fixed analytics consent `policyVersion` being stripped by the PII filter (it resembles a phone number), which rejected every event; regression test added.
- Copied 2,115 media objects from Supabase Storage into `restnest-staging-media` R2 and added `GET|HEAD /media/<key>` (immutable caching, ETag/304, CORS). API responses rewrite legacy storage URLs so pages, admin listings and CMS-embedded HTML resolve to R2; all 2,115 objects verified by content length.
- Verified preview on `https://staging.restnest.ca:8443`: 33 published properties, 160 sitemap URLs (33/75/37), zero Supabase Storage references in rendered pages.
- Staging Worker deployed; docs updated (`D1_STAGING.md`, `D1_ADMIN_API.md`).

## 2026-12-02 — Accounting store migration to D1 Worker admin API

- Migrated `useAccountingStore` / `AccountingSystem` to the Worker admin row API
  (`/admin/rows/accounting_*`) with the Supabase path retained as fallback.
- Owner-invoice writes still refresh the owner ledger expense via the Worker.
- Admin app build passes after the migration; Worker suite remains 17/17.

## 2026-12-02 — Admin Worker adapter and D1 change polling

- Added `GET /admin/counts`, generic admin row CRUD at `/admin/rows/:table`, and `GET /admin/changes`.
- Added `worker/src/changes.mjs` with an allowlisted cursor and `julianday()` timestamp comparison; 5 tests.
- Added `src/lib/restnest-admin.ts`, `src/lib/admin-auth.ts` and `src/lib/restnest-poll.ts`; admin mode activates with `VITE_RESTNEST_API_ORIGIN`.
- Migrated admin hooks to Worker endpoints with Supabase fallback: properties, bookings, guests, owners, amenities, experiences, blog posts, inquiries, guest interests, activities, SEO settings, counts, dashboard stats and property ordering.
- Added `useAdminChanges`: cursor polling in Worker mode, existing `postgres_changes` in Supabase mode.
- Switched secure session cookies to `SameSite=None` and added a multi-origin `ALLOWED_ORIGINS` CORS allowlist for the staging admin app.
- Fixed OPTIONS preflight returning `500` by using a bodyless `204` response.
- Fixed `tailwind.config.js` ESM loading under `"type": "module"`.
- Verified live on staging: counts, table reads, row create/update/delete, cursor changes, login cookie flags and CORS preflight; temporary user and rows removed.
- Staging Worker deployed at version `7992989d-231f-4252-8c5e-d004dd99d02e`; Worker 17/17 tests, admin helper 2/2, typecheck, dry-run and production build pass.
- Added `docs/database/D1_ADMIN_API.md`.

## 2026-12-02 — Booking/accounting reconciliation and owner-ledger sync

- Added `worker/src/ledger.mjs`, replacing the PostgreSQL `sync_ledger_expense_from_invoice` trigger for D1 invoice writes.
- Added admin endpoints for bookings, invoice list/create/update/delete, and expanded `/admin/reconcile`.
- Verified staging reconciliation: owner invoices 8,912.35 = ledger expenses 8,912.35, 0 ledger drift, 0 referential violations.
- Verified live staging ledger sync for create, update, business-type switch and delete; temporary verification user and invoice removed afterwards.
- Added `worker/scripts/accounting-ledger.test.mjs`; Worker suite now 12 tests. CI runs it with `--experimental-sqlite`.
- Added `docs/database/D1_RECONCILIATION.md`.
- Staging Worker deployed at version `672db17a-33bb-4b52-b724-5430867342c2`.

## 2026-12-01 — D1 storage migration and reconciliation endpoints

- Added `POST /admin/storage/migrate` to copy Supabase Storage objects into R2 and index them in `media_objects`.
- Added `GET /admin/reconcile` for count and amount metrics.
- Added `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the Worker environment contract.
- Migration and reconciliation endpoints verified by typecheck, tests and bundle dry-run.

## 2026-12-01 — D1 functional parity build evidence

- Next.js build succeeded with `RESTNEST_API_ORIGIN` pointing to the staging Worker.
- `generateStaticParams` and sitemap completed against staging D1.
- Added `docs/database/D1_FUNCTIONAL_PARITY.md`.
- Next.js tests: 36/36 pass; Worker tests: 8/8 pass.

## 2026-12-01 — Next.js sitemap dynamic routes migrated to D1

- Sitemap now uses the D1 Worker for published properties, experiences and blog posts when `RESTNEST_API_ORIGIN` is set, with Supabase fallback.
- Worker blog normalization now exposes `published_at` for sitemap last-modified dates.

## 2026-12-01 — Rollback drill and production cutover plan (plan only)

- Added `docs/database/D1_ROLLBACK_TEST.md`: local export, mutation and restore drill passed with integrity `ok` and 0 foreign-key violations.
- Added `docs/database/D1_PRODUCTION_CUTOVER_PLAN.md`: proposed preconditions, cutover sequence, rollback sequence and approval gate.
- No production action, deployment, DNS change or data migration was performed.

## 2026-12-01 — Next.js property/experience/blog read migration to D1

- `getAllProperties`, `getPropertiesForHome`, `getExtraordinaryProperties`, `getFeaturedProperties`, `getPropertyBySlug`, experience and blog queries now use the D1 Worker when `RESTNEST_API_ORIGIN` is set, with Supabase fallback.
- Worker property/experience/blog endpoints now return normalized nested data and parsed JSON fields.
- Next.js tests and placeholder-env build passed.

## 2026-12-01 — Staging Worker deployment

- Deployed `restnest-staging-api` to Cloudflare Workers (staging only): `https://restnest-staging-api.hudsonargollo2.workers.dev`, version `e78d8ec4-35fd-4203-b517-280cf69f6406`.
- Live health and property reads verified against staging D1.
- No production deployment, DNS change or production migration was performed.

## 2026-12-01 — Next.js env-driven D1 property adapter

- Added `restnest-nextjs/src/lib/restnest-api.ts`.
- `getAllProperties` and `getPropertyBySlug` now use the D1 Worker when `RESTNEST_API_ORIGIN` is set, while retaining Supabase fallback.
- Next.js tests and placeholder-env build passed.

## 2026-12-01 — D1 normalized property read APIs

- Property list/detail endpoints now return Supabase-compatible nested `property_images` and `property_amenities` data.
- JSON fields such as `location`, `amenities`, `image_category_config` and `where_youll_sleep` are parsed before response.
- Property list ordering now uses `display_order` then `created_at`.

## 2026-12-01 — D1 write API and realtime strategy phase 4 (staging only)

- Added admin write APIs for experiences, blog posts, amenities and tenant page content.
- Documented realtime replacement as polling/SSE over existing read APIs, with on-demand revalidation for content publication.
- Verified create/update paths locally with `wrangler dev`. No Worker deployment or production change.

## 2026-12-01 — D1 guest OTP backend phase 3 (staging only)

- Added guest OTP request-code and verify endpoints using D1 challenge/session tables, HMAC-SHA256 code hashing, rate limiting and guest cookies.
- Added Hostaway reservation lookup, guest access-expiry logic and Mailgun/Resend delivery gating.
- Added migration `0004_guest_portal_auth.sql`; applied locally and to staging D1.
- Verified invalid-email, provider-gated, and invalid-verify paths locally with `wrangler dev`. No Worker deployment or production change.

## 2026-12-01 — D1 admin, media and property-access phase 2 (staging only)

- Added admin authorization and write APIs: create/update properties, set or disable property passwords, and upload/list R2 media.
- Added property-access verification endpoint using the existing `property_access_passwords` and `property_access_sessions` tables.
- Added migration `0003_media_objects.sql` and R2 binding `MEDIA` for `restnest-staging-media`.
- Created staging R2 bucket `restnest-staging-media` and applied migration `0003` locally and remotely.
- Verified phase 2 paths locally with `wrangler dev`: login, admin property create, media upload/list. No Worker deployment or production change.

## 2026-12-01 — D1 auth and read API phase 1 (staging only)

- Implemented first-party Worker auth: PBKDF2 password hashing, D1 sessions, login/logout/me, rate limiting, admin-role lookup and role-aware responses.
- Added migration `0002_auth_and_sessions.sql` with `user_credentials`, `auth_sessions` and `rate_limits`; applied locally and to staging D1.
- Added read APIs for properties (list/detail), experiences, blog posts, locations, amenities and tenant content.
- Added 3 auth unit tests; Worker suite now 8/8. Typecheck and bundle dry-run pass.
- Verified login, session lookup and property reads locally with `wrangler dev`. No Worker deployment or production change.

## 2026-12-01 — D1 application rewrite plan (plan only; no implementation)

- Added ADR-008 and `docs/database/D1_APPLICATION_REWRITE.md`: proposed single Cloudflare Worker API, first-party auth, R2 storage, server-side authorization, realtime replacement, function/trigger migration, JSON handling, API migration order and verification plan.
- Inventory evidence recorded: 108 Supabase-referencing files, 23 Next.js API routes, 11 RPC calls, 6 application `jsonb` columns, 19 public functions, 14 public triggers, 10 Realtime files and 21 storage references.
- No Cloudflare write, deployment, DNS change, application code change or production migration was performed.

## 2026-12-01 — D1 staging scaffold and data-level parity (production untouched)

- Added ADR-007: Cloudflare D1 accepted as the target database direction for staging, superseding ADR-001's retain-PostgreSQL recommendation. Production cutover remains separately approval-gated.
- Added `worker/` scaffold: env-driven D1 adapter, bounded read API, public table allow-list, SQLite DDL generator, unit tests, staging Wrangler config and CI job.
- Generated schema-only SQLite DDL from the read-only production export (38 tables, 0 committed row inserts). Row seed SQL remains outside source control.
- Created staging-only D1 database `restnest-staging`; loaded 156 schema queries and 17,633 seed rows.
- Verified 38/38 table row counts, clean remote foreign-key check and `ok` integrity check on an exported staging snapshot.
- Verified generator tests 5/5, Worker typecheck and Wrangler dry-run bundle. No Worker deployment, DNS change or production migration was performed.
- Documented procedure and evidence in `docs/database/D1_STAGING.md`; refreshed status ledgers and checklist.
- Pushed as `9ad74ef`; CI run `46608585535` completed **success** with 5/5 jobs (admin, legacy, Next.js, D1 Worker, secret hygiene).

## 2026-11-28 — v0.2.2 sitemap hardening

- Sitemap now includes published properties, experiences and blog posts with safe slug/date handling, deduplication and per-source Supabase failure isolation.
- `NEXT_PUBLIC_SITE_URL` drives sitemap, robots and canonical/Open Graph metadata; a staging-origin build emitted only staging URLs.
- Added four sitemap unit tests; Next.js suite is 45/45 and lint remains clean.

## 2026-11-28 — v0.2.1 gallery lint cleanup

- Captured stable handler refs for gallery keyboard/custom-event listeners.
- Captured chunk-key `Set` refs at effect start so cleanup uses stable local bindings.
- Next.js lint now reports 0 errors and 0 warnings; tests and builds remain green.

## 2026-11-28 — Lint fixes

- Moved early returns after all hooks in the booking form and property tabs, removing all conditional-hook errors.
- Replaced `any` typings and dead code in the admin activity timeline and app user state.
- Replaced a raw internal `<a>` with `next/link`. Next.js lint now reports 0 errors (4 warnings); admin errors reduced from 193 to 182.

## 2026-11-28 — Analytics consent hardening

- Added an explicit consent banner and consent API; first-party events and third-party analytics scripts load only after consent.
- Removed the hardcoded Meta Pixel ID from both public sites; Next.js uses env-driven public configuration and legacy tracking is disabled pending consolidation.
- Added retry deduplication and a migration with operator-callable retention purge functions.
- Verification: `npm test` 41/41 pass; Next.js build exit 0 with placeholder Supabase env. No live database change.

## 2026-11-28 — Analytics and blog automation (code, staging pending)

- Added first-party analytics migrations: raw events, daily aggregates, integration status, sync jobs, attribution and consent, with RLS/admin policies.
- Added a consent-aware event endpoint with schema validation, PII stripping, origin allow-list and per-visitor rate limiting; no third-party dependency.
- Added GA4, Search Console and Meta adapters that report `not_configured` without credentials and store provider-labelled metrics separately from first-party totals.
- Added content-engine migrations and a provider abstraction with a labelled mock fallback, approved-source filtering and job cost tracking.
- Added a tested state machine that forbids automation approval and unapproved publication; approval cannot be disabled.
- Added admin APIs and UI: First-party analytics tab, Content Studio review queue, editor, topics, settings, scheduling and publication with cache revalidation.
- Added explicit-origin CORS via Next.js 16 `proxy.ts` and an explicit `VITE_AUTOMATION_API_ORIGIN` so staging cannot silently target production.
- Verification: `npm test` 37/37 pass; admin build exit 0; Next.js build exit 0 with placeholder Supabase env. No migration applied to a live database.

## 2026-11-28 — Phase 1 audit foundation

- Authored five evidence-backed ADRs in `docs/adr/` and linked them from `DECISIONS.md`.
  - ADR-001: retain Supabase/PostgreSQL; Hyperdrive only as optional connectivity; no D1 replacement (approval pending).
  - ADR-002: consolidate public site on Next.js after parity; keep Vite admin for now (approval pending).
  - ADR-003: first-party analytics is the internal source of truth.
  - ADR-004: AI drafts require explicit human approval.
  - ADR-005: staging automation allowed; production always approval-gated.
- Completed static database inventory: 39 tables, 75 RLS policies, 16 triggers, 13 functions, 0 views, 2 extensions.
- Completed route and admin-module inventory: 18 Next.js pages, 16 API routes, 20 legacy routes, 37 admin components.
- Updated `PROJECT_STATUS.md`, `CHECKLIST.md`, `KNOWN_ISSUES.md` and the branded `checklist.html` with verified results.
- Source repairs made locally in `RestNestHQ/restnest` as commit `d309765`:
  - Replaced the removed `next lint` command with a working ESLint invocation.
  - Repaired `PropertyGallery.tsx` JSX and undefined helpers so the legacy build exits 0.
  - Gated IndexNow notifications behind an explicit environment flag.
- Source repo is reference-only; no commits or pushes are made to it. All deliverable commits target the canonical repository.

## 2026-11-28 — Source import and CI foundation

- Imported all 560 tracked source files into the canonical repository (`4d41e47`), including the Next.js lint fix, legacy gallery repairs and IndexNow gate.
- Preserved the canonical `README.md`; the source README is retained as `README.source.md`.
- Verified all three apps install and build in the canonical location; Next.js tests pass 22/22.
- Added `.github/workflows/ci.yml` with blocking builds, blocking tests, advisory lint and secret-hygiene checks (`accda39`).
- Added a `test` script to the Next.js package.
- Published the CI workflow after granting `workflow` scope; GitHub reports it active with first run `46171349028`.
- Scoped admin lint to `eslint src --ext .ts,.tsx` so it no longer includes the sub-app trees.
- Fixed an undeclared `lucide-react` import in the legacy app exposed by CI (`bdb010f`); the local build had resolved it via the root admin `node_modules`.
- CI run `46171646831` completed **success**: admin, legacy, Next.js and secret-hygiene jobs all green.
- A later documentation-only commit stayed green with CI run `46172049917`.

## 2026-11-27 — Specification package 1.0.0

- Consolidated RestNest master PRD.
- Added OpenCode agent instructions.
- Added roadmap, status ledger and decisions register.
- Added architecture, database, infrastructure, integrations, security, testing and operations specifications.
- Added approved Analytics and AI Content Engine PRD.
- Added technical specifications for analytics and AI content.
- Recorded confirmed staging/production deployment boundary.
- Recorded five-draft-per-week target and mandatory human approval.
