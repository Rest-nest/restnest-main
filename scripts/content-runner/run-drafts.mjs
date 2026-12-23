#!/usr/bin/env node
// Claims content_generation_jobs from the RestNest Worker, runs the brief through
// Hermes on this box, and posts the draft back. The Worker decides what is legal;
// this process only moves text (see worker/src/content-automation.mjs).
//
//   node scripts/content-runner/run-drafts.mjs --self-test   # validate, claim nothing
//   node scripts/content-runner/run-drafts.mjs --once        # one cycle, for a timer
//   node scripts/content-runner/run-drafts.mjs               # loop under systemd
//
// Install with scripts/content-runner/install-runner.sh, which prompts for the
// secrets and writes them to a root-owned EnvironmentFile. This script never
// opens a credential file and never logs one.

import { spawn } from 'node:child_process'
import dns from 'node:dns/promises'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { dirname } from 'node:path'
import process from 'node:process'
import tls from 'node:tls'
import {
  ConfigError,
  USAGE,
  buildHermesInvocation,
  childEnv,
  contentFromResponse,
  describeEmptyResponse,
  flattenMessages,
  formatLine,
  imageFromResponse,
  inspectModelCatalogue,
  isHttpRetryable,
  modelsUrlOf,
  parseArgs,
  readConfig,
  redact,
  resolveHermesModel,
  shouldLogIdle,
  shouldRetryTransport,
  transportField,
  usageFromReport,
} from './runner-core.mjs'
import { countPublishedOn, publishBlogPost, supabaseHeaders, supabaseRestUrl } from './publication-executor.mjs'
import {
  TOPIC_GEN_DESTINATIONS,
  buildTopicPrompt,
  isoWeekKey,
  parseTopics,
  shouldRunTopicGen,
  topicMarkerPath,
} from './weekly-topics.mjs'
import { workerTransportRequest } from './worker-transport.mjs'

const secrets = []

// The publish pacing gate (PUBLISH_PER_DAY). A publication claim costs a queue
// slot only when the day's limit allows it, so the weekly batch drains one
// post a day instead of bursting on Monday. The local counter is merged with
// the Supabase day count, which also sees manual publishes.
const PACING_CHECK_MS = 15 * 60 * 1000
const TOPIC_GEN_RETRY_MS = 60 * 60 * 1000
const pacing = { checkedAt: 0, publishedToday: 0, day: '', lastReason: null }

function log(level, event, fields = {}) {
  const line = redact(formatLine(level, event, fields), secrets)
  if (level === 'error') console.error(line)
  else console.log(line)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// --- Worker round trips ----------------------------------------------------

/**
 * One Worker round trip. The socket work lives in worker-transport.mjs so that it can be
 * tested without a network; what stays here is the part that belongs to the runner -- the
 * URL, the headers, the credential, and which ceiling applies.
 *
 * The result and error fields are produced by that module and read by the journal. They
 * exist because node says only "fetch failed" or "This operation was aborted" for a round
 * trip that never finished, and 82 of those are in this runner's journal with nothing next
 * to them. A line that carries how long it waited, what it was allowed to wait, whether
 * that was its own timer, which phase stopped, what the socket underneath reported and
 * which address family it landed on can be acted on.
 */
async function workerRequest(config, path, body, { timeoutMs } = {}) {
  return workerTransportRequest({
    origin: config.apiOrigin,
    path,
    method: body ? 'POST' : 'GET',
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${config.token}`,
    },
    body: body ? JSON.stringify(body) : null,
    ceilingMs: timeoutMs ?? config.reportTimeoutMs,
    connectTimeoutMs: config.connectTimeoutMs,
  })
}

/**
 * Measure the path to the API host phase by phase, after a round trip already failed.
 *
 * fetch cannot say where its time went, and the question the aborts kept raising -- is the
 * wait in the node -> Cloudflare -> nginx -> Cloudflare -> Worker path, and in which of
 * those hops -- needs numbers this process can produce itself. So this repeats the three
 * steps the real request takes (getaddrinfo, TCP, TLS), then times one first byte.
 *
 * The probe request is deliberately not the claim: it is `GET /admin/counts` with no
 * Authorization header, which nginx proxies to the Worker and the Worker answers 401
 * `unauthenticated`. That is the same hop a claim takes, it writes nothing to D1, and it
 * cannot spend an attempt. `/health` was rejected here for a reason that no longer holds:
 * until 2026-12-11 staging's nginx had no `location = /health`, so the SPA answered that
 * path with a 200 and the Worker never saw the request. nginx now has one
 * (scripts/add-health-location.sh) and this probe's DEFAULT_API_ORIGIN is the staging host,
 * so /health would reach the Worker. /admin/counts stays the better of the two regardless:
 * its 401 `unauthenticated` also proves the auth gate ran, which an unauthenticated 200 from
 * /health cannot show.
 *
 * Runs only on a failure that already cost the poll (measured 79 claim aborts in 24,598
 * polls over 2026-12-05..12-10), and abandons itself after budgetMs whatever it is doing.
 */
async function transportProbe(config, { budgetMs = 8_000 } = {}) {
  const url = new URL(config.apiOrigin)
  const host = url.hostname
  const secure = url.protocol !== 'http:'
  const port = Number(url.port || (secure ? 443 : 80))
  const timings = {}
  const startedAt = Date.now()
  const mark = (key) => { timings[key] = Date.now() - startedAt }
  let socket = null
  let stream = null
  try {
    const lookups = await dns.lookup(host, { all: true, verbatim: true })
    mark('dns')
    const addresses = lookups.map((entry) => entry.address).filter(Boolean)
    if (addresses.length) timings.address = addresses.slice(0, 4).join(',')

    socket = await new Promise((resolve, reject) => {
      const plain = net.connect({ host, port })
      plain.once('connect', () => resolve(plain))
      plain.once('error', reject)
      plain.setTimeout(budgetMs, () => plain.destroy(new Error(`connect exceeded ${budgetMs}ms`)))
    })
    mark('connect')
    // The family and address this socket actually landed on. Measured 2026-12-13 that the
    // runner reaches staging.restnest.ca over IPv6 -- dns.getDefaultResultOrder() is
    // 'verbatim' and getent ahosts lists the two AAAA records ahead of the two A records --
    // independently of the nginx IPv4 pin, which only governs nginx's own upstream.
    timings.peer = `${socket.remoteFamily}/${socket.remoteAddress}`

    if (secure) {
      stream = await new Promise((resolve, reject) => {
        const wrapped = tls.connect({ socket, servername: host, ALPNProtocols: ['http/1.1'] })
        wrapped.once('secureConnect', () => resolve(wrapped))
        wrapped.once('error', reject)
        wrapped.setTimeout(budgetMs, () => wrapped.destroy(new Error(`tls exceeded ${budgetMs}ms`)))
      })
      mark('tls')
    } else {
      stream = socket
    }

    const head = await new Promise((resolve, reject) => {
      let settled = false
      stream.once('data', (chunk) => {
        settled = true
        // The status line is the whole answer: 401 proves the Worker saw it, 504 proves
        // nginx gave up on the Worker, and nothing at all proves the path is dead.
        resolve(chunk.subarray(0, 40).toString('latin1').replace(/[\r\n]+/g, ' ').trim())
      })
      stream.once('error', reject)
      stream.setTimeout(budgetMs, () => { if (!settled) reject(new Error(`ttfb exceeded ${budgetMs}ms`)) })
      stream.write(`GET /admin/counts HTTP/1.1\r\nHost: ${host}\r\nAccept: application/json\r\nConnection: close\r\n\r\n`)
    })
    mark('ttfb')
    if (head) timings.head = head
    return timings
  } catch (error) {
    timings.error = redact(String(error?.code ?? error?.message ?? error), secrets).slice(0, 90)
    return timings
  } finally {
    try { stream?.destroy?.() } catch { /* already gone */ }
    try { socket?.destroy?.() } catch { /* already gone */ }
    mark('total')
  }
}

/**
 * Journal fields for one failed round trip. Two views of the same failure, and they answer
 * different questions:
 *
 *   `transport=`         the phases the request that failed measured itself -- dns, connect,
 *                        tls, ttfb, total, plus `peer=<family>/<address>`. This is the one
 *                        that says where *this* request spent its time.
 *   `probe_transport=`   a second, independent socket opened afterwards, on the same path.
 *                        It says whether the path was slow at that moment at all, which is
 *                        what separates "this connection died" from "the wire is lossy".
 *
 * The probe used to own the `transport=` key, and the rename is deliberate: with the request
 * carrying its own phases, a field named `transport=` that described a *different* socket was
 * the more confusing of the two. Nothing parses these keys -- they are journal text, checked
 * by grep and by reading -- so the rename costs continuity and buys clarity.
 *
 * An unmeasured phase is absent rather than zero, in both views.
 */
function transportFields(error) {
  const out = {}
  const requestField = transportField(error?.transport)
  if (requestField) out.transport = requestField
  const probe = error?.probe
  if (probe) {
    const probeField = transportField(probe)
    if (probeField) out.probe_transport = probeField
    if (probe.error) out.probe_error = probe.error
    if (probe.head) out.probe_head = probe.head
  }
  return out
}

/**
 * A claim that came back and was refused still knows how long it took and what it was
 * allowed to take, and the failure line is only worth reading if it says both: `500` after
 * 29,981ms against a 10,000ms ceiling is a different event from `401` after 90ms.
 */
function namedClaimError(result, message) {
  const error = new Error(message)
  error.elapsedMs = result.ms
  error.ceilingMs = result.ceilingMs
  return error
}

async function claimJob(config) {
  const path = '/admin/content/jobs/claim'
  let result
  // Two attempts, not three. The second exists for the one failure mode a fresh socket
  // actually fixes: a connection that was already dead when the request was written onto
  // it. Measured 2026-12-13 13:53 UTC, `read ECONNRESET` after 517 ms while a fresh-socket
  // probe of the same path took 365 ms total -- the socket was dead, the path was not. A
  // claim that burned most of its ceiling is the opposite case: the path was slow or gone,
  // and a second attempt would double the stall instead of ending it. `shouldRetryTransport`
  // is where that line sits, so it is tested rather than argued.
  //
  // Repeating a claim is safe even when the first attempt reached the Worker: the Worker
  // marks the job running at claim time, so a lost response cannot produce a second
  // generation of the same topic.
  for (let attempt = 1; ; attempt += 1) {
    try {
      result = await workerRequest(config, path, {}, { timeoutMs: config.claimTimeoutMs })
      break
    } catch (error) {
      if (!shouldRetryTransport({ elapsedMs: error.elapsedMs, ceilingMs: config.claimTimeoutMs, attempt })) {
        // A claim that threw is the only place this loop can see the path from the inside,
        // and the failure is about to cost a poll, so spend one request finding out which
        // phase -- and whether the path was slow at all, independently of this socket.
        error.probe = await transportProbe(config)
        throw error
      }
      log('warn', 'claim_transport_retry', {
        attempt,
        ms: error.elapsedMs,
        ceiling_ms: config.claimTimeoutMs,
        timed_out: error.timedOut ? 'yes' : undefined,
        timed_out_phase: error.timedOutPhase,
        cause: error.causeText || undefined,
        ...transportFields(error),
      })
    }
  }
  // A slow claim that still succeeds is the leading indicator of the stall: the poll is
  // eating half its ceiling, which is what the next one failing looks like one poll early.
  // Four of these landed on 2026-12-13 alone (5547, 5759, 7017 and 8900 ms), and until now
  // none of them said which phase was slow.
  if (result.ms * 2 >= config.claimTimeoutMs) {
    log('warn', 'claim_slow', {
      ms: result.ms,
      ceiling_ms: config.claimTimeoutMs,
      status: result.status,
      transport: transportField(result.transport),
    })
  }
  // 503 means the Worker has no HUDS_RUNNER_TOKEN yet, 401 means the wrong one.
  // Both are configuration, not a queue problem, so they surface as their own text.
  if (result.status === 503) throw namedClaimError(result, 'worker refused: runner token is not configured on the Worker')
  if (result.status === 401) throw namedClaimError(result, 'worker refused: runner token does not match HUDS_RUNNER_TOKEN')
  if (!result.ok) {
    const error = namedClaimError(result, `claim failed with ${result.status} after ${result.ms}ms`)
    error.transport = await transportProbe(config)
    throw error
  }
  if (!result.payload.job) {
    return {
      job: null,
      ms: result.ms,
      // `reason` is what the Worker decided (queue_empty / claim_taken / retired_exhausted);
      // the fallback keeps an older bundle's answer readable.
      reason: String(result.payload.reason ?? (Number(result.payload.queued ?? 0) > 0 ? 'claim_taken' : 'queue_empty')),
      queued: Number(result.payload.queued ?? 0),
    }
  }
  return { job: result.payload.job, prompt: result.payload.prompt ?? {}, contract: result.payload.contract ?? {} }
}

/**
 * Reporting is the step that must not be lost quietly: if it fails, the Worker's
 * stale-claim reaper returns the job to the queue, so the outcome is a retry and
 * not a lost draft. The journal line says exactly that so it reads as expected.
 */
async function report(config, path, body, label) {
  let lastError = ''
  let firstError = ''
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const result = await workerRequest(config, path, body, { timeoutMs: config.reportTimeoutMs })
      if (result.ok) return result.payload
      lastError = `status ${result.status} ${redact(JSON.stringify(result.payload).slice(0, 200), secrets)}`
      // The reason the retry loop reports the *first* status too: a draft the Worker
      // rejected as unparseable answers 422 and re-queues the job, so the follow-up
      // attempt sees 409 job_is_not_running. Only that second one used to reach the
      // journal, which read as "the claim expired" when the real story was the draft.
      if (!firstError) firstError = lastError
      if (result.status === 409) break
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
      if (!firstError) firstError = lastError
    }
    await sleep(1000 * attempt)
  }
  log('error', `${label}_report_failed`, {
    path,
    error: lastError,
    first_error: firstError === lastError ? undefined : firstError,
    note: 'the claim expires and the job is re-queued',
  })
  return null
}

// --- Hermes ----------------------------------------------------------------

function readUsageReport(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    // Written "even when the run fails", so absence only means the process died
    // before Hermes could account for it. The job record then carries zero cost.
    return null
  }
}

function runHermesCli(config, { prompt, jobId, attempt }) {
  const { bin, args, usageFile } = buildHermesInvocation({ config, prompt, jobId, attempt })
  mkdirSync(dirname(usageFile), { recursive: true })

  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd: config.workDir, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let settled = false

    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) reject(error)
      else resolve(value)
    }

    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      finish(new Error(`hermes produced no answer within ${Math.round(config.timeoutMs / 1000)}s`))
    }, config.timeoutMs)

    child.stdout.on('data', (chunk) => { stdout += chunk.toString() })
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-4000) })
    child.on('error', (error) => finish(new Error(`could not start ${bin}: ${error.message}`)))
    child.on('close', (code, signal) => {
      const report = usageFromReport(readUsageReport(usageFile))
      rmSync(usageFile, { force: true })
      const text = stdout.trim()
      if (!text) {
        const detail = redact(stderr, [...secrets, config.token]).slice(-400) || 'no output'
        finish(new Error(`hermes exited ${signal ?? code ?? 'unknown'} without a draft: ${detail}`))
        return
      }
      finish(null, {
        text,
        usage: { ...report, model: report.model ?? null },
        warning: code !== 0 ? `hermes exited ${signal ?? code} after writing a draft` : null,
      })
    })
  })
}

async function runHermesHttp(config, { prompt, jobId, attempt }) {
  const payload = config.promptPayload
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.timeoutMs)
  try {
    const response = await fetch(config.http.url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.http.key}`,
        'Idempotency-Key': String(payload?.idempotency_key ?? `${jobId}-${attempt}`),
        'X-Hermes-Session-Key': `${config.http.sessionPrefix}-${jobId}-attempt-${attempt}`,
      },
      body: JSON.stringify({
        model: resolveHermesModel({ config, payload }),
        messages: payload?.messages ?? [],
        temperature: payload?.temperature,
        max_tokens: payload?.max_tokens,
        stream: false,
      }),
      signal: controller.signal,
    })
    const json = await response.json().catch(() => ({}))
    if (!response.ok) {
      const error = new Error(`hermes api returned ${response.status}: ${redact(JSON.stringify(json).slice(0, 240), secrets) || 'no body'}`)
      error.retryable = isHttpRetryable(response.status)
      throw error
    }
    const text = contentFromResponse(json).trim()
    if (!text) throw new Error(`hermes api returned no message content (${describeEmptyResponse(json)})`)
    const usage = json.usage ?? {}
    return {
      text,
      usage: {
        token_usage: Number(usage.total_tokens ?? usage.prompt_tokens ?? 0) || 0,
        estimated_cost: 0,
        model: json.model ?? resolveHermesModel({ config, payload }),
      },
      warning: null,
    }
  } catch (error) {
    if (error.name === 'AbortError') throw new Error(`hermes api did not answer within ${Math.round(config.timeoutMs / 1000)}s`)
    throw error
  } finally {
    clearTimeout(timer)
  }
}

// --- weekly topic generation ------------------------------------------------

/**
 * The properties brief the topic prompt grounds itself in. One GET, no side
 * effects. A brief the runner could not fetch is a failed topic run: a prompt
 * built without the real property list would produce topics whose backlink ids
 * the Worker's ingest then rejects one by one. An ok brief with zero rows is
 * legitimate (destination-guide topics that link nothing), so the caller
 * distinguishes the two.
 */
async function fetchPropertiesBrief(config) {
  try {
    const result = await workerRequest(config, '/admin/content/properties/brief', null, { timeoutMs: config.claimTimeoutMs })
    if (result.status === 503) {
      log('warn', 'topic_gen_brief_refused', { reason: 'the Worker has no HUDS_RUNNER_TOKEN' })
      return { ok: false, properties: [] }
    }
    if (result.status === 401) {
      log('warn', 'topic_gen_brief_refused', { reason: 'the Worker rejected the runner token' })
      return { ok: false, properties: [] }
    }
    if (!result.ok || !Array.isArray(result.payload?.properties)) {
      log('warn', 'topic_gen_brief_failed', { status: result.status, ms: result.ms })
      return { ok: false, properties: [] }
    }
    return { ok: true, properties: result.payload.properties }
  } catch (error) {
    log('warn', 'topic_gen_brief_transport', {
      error: redact(error instanceof Error ? error.message : String(error), secrets),
      ms: error?.elapsedMs,
      ...transportFields(error),
    })
    return { ok: false, properties: [] }
  }
}

/**
 * One weekly topic-generation run: brief, prompt, Hermes, parse, ingest,
 * marker. The marker file is written only after the Worker acknowledged the
 * ingest, so a crash at any earlier point simply re-runs next hour. `force`
 * (--topic-gen-once) skips the Monday gate but the marker still makes the run
 * idempotent: the caller decides when, the marker decides whether.
 */
async function runTopicGeneration(config, { weekKey, marker, force = false }) {
  const brief = await fetchPropertiesBrief(config)
  if (!brief.ok) {
    log('warn', 'topic_gen_skipped', { week: weekKey, reason: 'the properties brief could not be fetched' })
    return false
  }
  const payload = buildTopicPrompt({
    properties: brief.properties,
    weeklyTarget: config.topicGen.weeklyTarget,
    destinations: TOPIC_GEN_DESTINATIONS,
  })
  let text
  try {
    const result = config.mode === 'http'
      ? await runHermesHttp({ ...config, promptPayload: { messages: payload.messages } }, { prompt: 'topic-gen', jobId: `topic-gen-${weekKey}`, attempt: 1 })
      : await runHermesCli(config, { prompt: flattenMessages(payload.messages), jobId: `topic-gen-${weekKey}`, attempt: 1 })
    text = result.text
  } catch (error) {
    log('warn', 'topic_gen_hermes_failed', {
      week: weekKey,
      error: redact(error instanceof Error ? error.message : String(error), [...secrets, config.http.key]).slice(0, 300),
    })
    return false
  }
  const parsed = parseTopics(text)
  if (!parsed.ok) {
    log('warn', 'topic_gen_parse_failed', { week: weekKey, error: parsed.error, answer_chars: text.length })
    return false
  }
  const ingested = await report(config, '/admin/content/topics/ingest', { topics: parsed.topics }, 'topic_ingest')
  if (!ingested) return false
  mkdirSync(dirname(marker), { recursive: true })
  writeFileSync(marker, `${weekKey}
`, { mode: 0o600 })
  log('info', 'topic_gen_done', {
    week: weekKey,
    topics_generated: parsed.topics.length,
    topics_ingested: Number(ingested?.ingested ?? parsed.topics.length),
    skipped: Number(ingested?.skipped ?? 0),
    marker,
  })
  return true
}

/**
 * The once-per-week gate inside the poll loop. Monday with no marker runs the
 * generation; a failure re-tries at most once per hour until the marker is
 * written. A runner that starts mid-week does nothing until next Monday --
 * --topic-gen-once covers the manual catch-up.
 */
async function maybeRunTopicGen(config, state) {
  if (!config.topicGen.enabled) return
  const now = new Date()
  const weekKey = isoWeekKey(now)
  const marker = topicMarkerPath(config.workDir, weekKey)
  const gate = shouldRunTopicGen({ now, hasMarker: existsSync(marker) })
  if (!gate.run) return
  if (Date.now() - state.lastAttemptAt < TOPIC_GEN_RETRY_MS) return
  state.lastAttemptAt = Date.now()
  const done = await runTopicGeneration(config, { weekKey, marker, force: false })
  if (!done) log('warn', 'topic_gen_failed', { week: weekKey, note: 'retried at most once per hour until this ISO week has a marker' })
}

// --- publish pacing ---------------------------------------------------------

/**
 * The PUBLISH_PER_DAY gate. The day's count comes from Supabase itself (the
 * source of truth, which also sees manual publishes), merged with this
 * process's own successful publishes, and cached for fifteen minutes so the
 * gate does not add a Supabase round trip to every poll. A count that cannot
 * be proven is a hold: posts may already be live, and the point of the gate is
 * that the limit is never guessed past.
 */
async function pacingAllows(config) {
  const today = new Date().toISOString().slice(0, 10)
  if (pacing.day !== today) {
    pacing.day = today
    pacing.publishedToday = 0
    pacing.checkedAt = 0
  }
  if (pacing.publishedToday >= config.publishPerDay) {
    return { allow: false, reason: `the day already has ${pacing.publishedToday} published posts (limit ${config.publishPerDay})` }
  }
  if (Date.now() - pacing.checkedAt < PACING_CHECK_MS) {
    return { allow: true, reason: 'within the pacing cache window' }
  }
  const counted = await countPublishedOn({
    url: config.publication.supabaseUrl,
    key: config.publication.serviceRoleKey,
    date: today,
    timeoutMs: config.publication.timeoutMs,
  })
  pacing.checkedAt = Date.now()
  if (!counted.ok) {
    const reason = `the Supabase day count is unknown (${counted.error.slice(0, 140)}); holding the queue`
    pacing.lastReason = reason
    return { allow: false, reason }
  }
  pacing.publishedToday = Math.max(pacing.publishedToday, counted.count)
  if (pacing.publishedToday >= config.publishPerDay) {
    return { allow: false, reason: `the day already has ${pacing.publishedToday} published posts (limit ${config.publishPerDay})` }
  }
  return { allow: true, reason: `supabase counts ${pacing.publishedToday} published today` }
}

// --- one queue cycle -------------------------------------------------------

async function processJob(config, claim) {
  const job = claim.job
  // The Worker counts attempts when a result is reported, not when a job is claimed, so
  // attempt_count is how many generations this topic has already been told about and the
  // one starting now is the next. (A claim whose response was lost no longer spends an
  // attempt here, which is the whole point of the change.)
  const attempt = Number(job.attempt_count ?? 0) + 1
  const prompt = flattenMessages(claim.prompt?.messages)
  if (!prompt) {
    await report(config, `/admin/content/jobs/${job.id}/fail`, { error: 'runner received no prompt from the Worker' }, 'fail')
    log('warn', 'no_prompt', { job: job.id })
    return
  }

  log('info', 'generating', {
    job: job.id,
    topic: job.topic_title ?? job.topic_id ?? '-',
    attempt,
    mode: config.mode,
    brief_chars: prompt.length,
    held_sources: Array.isArray(claim.prompt?.heldSources) ? claim.prompt.heldSources.length : 0,
  })

  try {
    const result = config.mode === 'http'
      ? await runHermesHttp({ ...config, promptPayload: claim.prompt }, { prompt, jobId: job.id, attempt })
      : await runHermesCli(config, { prompt, jobId: job.id, attempt })

    if (result.warning) log('warn', 'hermes_warning', { job: job.id, warning: redact(result.warning, secrets) })

    // Optional generated cover, opt-in at the environment level (IMAGE_API_URL).
    // The prompt comes from the Worker's cover_brief -- the brand art direction,
    // versioned with the prompt -- and the runner only forwards it. A cover failure
    // never costs the draft: the Worker falls back to property photography and the
    // journal says why.
    let cover = null
    const coverBrief = claim.prompt?.coverBrief ?? null
    if (config.image.enabled && coverBrief?.prompt) {
      try {
        cover = await generateCover(config, coverBrief, { jobId: job.id, attempt, topic: job.topic_title ?? null })
      } catch (error) {
        log('warn', 'cover_generation_failed', {
          job: job.id,
          error: redact(error instanceof Error ? error.message : String(error), [...secrets, config.image.key]).slice(0, 300),
        })
      }
    } else if (coverBrief?.prompt) {
      log('info', 'cover_skipped', { job: job.id, reason: 'image generation is not configured (IMAGE_API_URL is unset)' })
    }

    const completeBody = {
      content: result.text,
      provider: config.mode === 'http' ? 'hermes-api' : 'hermes-cli',
      model: result.usage.model ?? null,
      token_usage: result.usage.token_usage,
      estimated_cost: result.usage.estimated_cost,
    }
    if (cover) completeBody.cover = cover
    const payload = await report(config, `/admin/content/jobs/${job.id}/complete`, completeBody, 'complete')

    log(payload?.ok ? 'info' : 'error', 'draft_returned', {
      job: job.id,
      article: payload?.articleId ?? '-',
      status: payload?.status ?? 'not_recorded',
      draft_chars: result.text.length,
      tokens: result.usage.token_usage,
      cost: result.usage.estimated_cost,
    })
  } catch (error) {
    const reason = redact(error instanceof Error ? error.message : String(error), [...secrets, config.token, config.http.key])
    log('warn', 'generation_failed', { job: job.id, attempt, error: reason.slice(0, 400) })
    await report(config, `/admin/content/jobs/${job.id}/fail`, { error: reason.slice(0, 500) }, 'fail')
  }
}

// --- publication step ------------------------------------------------------

/**
 * The publication twin of claimJob, minus the retry loop. The generation claim
 * retries a dead socket because a lost poll there is a lost draft; the
 * publication queue holds at most a handful of rows per week, the claim is
 * atomic (a lost response costs nothing but the stale window), and a dead
 * socket is one wasted poll, so one attempt is the honest trade.
 *
 * Errors are logged as warnings, never thrown: a publication transport stall
 * must not back off the generation loop that shares this process. The job row
 * simply stays queued and the next poll takes it.
 */
async function claimPublication(config) {
  try {
    const result = await workerRequest(config, '/admin/content/publications/claim', {}, { timeoutMs: config.claimTimeoutMs })
    if (result.status === 503) {
      log('warn', 'publication_claim_refused', { reason: 'the Worker has no HUDS_RUNNER_TOKEN' })
      return { job: null, reason: 'runner_not_configured', queued: 0 }
    }
    if (result.status === 401) {
      log('warn', 'publication_claim_refused', { reason: 'the Worker rejected the runner token' })
      return { job: null, reason: 'runner_token_rejected', queued: 0 }
    }
    if (!result.ok) {
      log('warn', 'publication_claim_failed', { status: result.status, ms: result.ms, ceiling_ms: config.claimTimeoutMs })
      return { job: null, reason: 'publication_claim_error', queued: 0 }
    }
    if (!result.payload?.job) {
      return {
        job: null,
        reason: String(result.payload?.reason ?? (Number(result.payload?.queued ?? 0) > 0 ? 'claim_taken' : 'queue_empty')),
        queued: Number(result.payload?.queued ?? 0),
      }
    }
    return { job: result.payload.job, blogPost: result.payload.blog_post ?? null }
  } catch (error) {
    log('warn', 'publication_claim_transport', {
      error: redact(error instanceof Error ? error.message : String(error), secrets),
      ms: error?.elapsedMs,
      ceiling_ms: config.claimTimeoutMs,
      ...transportFields(error),
    })
    return { job: null, reason: 'publication_claim_transport_error', queued: 0 }
  }
}

/**
 * Publish the row the Worker computed to Supabase and report the outcome. The
 * report is what counts the attempt, and a failed report lets the claim expire
 * so the job is re-queued -- the same contract as the generation report: the
 * outcome is a retry, never a lost publish. The upsert and its confirm are
 * idempotent on the slug, so a retry after a lost complete-report re-applies
 * the same write.
 */
async function processPublication(config, claim) {
  const job = claim.job
  const attempt = Number(job.attempts ?? 0) + 1
  const blogPost = claim.blogPost
  if (!blogPost || typeof blogPost.slug !== 'string' || !blogPost.slug) {
    log('warn', 'publication_no_payload', { job: job.id })
    await report(config, `/admin/content/publications/${job.id}/fail`, { error: 'the Worker claim carried no blog_post payload' }, 'publication_fail')
    return
  }

  log('info', 'publishing', {
    job: job.id,
    article: job.article_id ?? '-',
    slug: blogPost.slug,
    attempt,
    supabase: config.publication.supabaseUrl,
  })

  const outcome = await publishBlogPost({
    url: config.publication.supabaseUrl,
    key: config.publication.serviceRoleKey,
    timeoutMs: config.publication.timeoutMs,
    blogPost,
  })
  if (!outcome.ok) {
    log('warn', 'publication_failed', {
      job: job.id,
      attempt,
      error: redact(outcome.error, secrets),
      retryable: outcome.retryable ? 'yes' : 'no',
    })
    await report(config, `/admin/content/publications/${job.id}/fail`, { error: outcome.error.slice(0, 500) }, 'publication_fail')
    return
  }

  const reported = await report(config, `/admin/content/publications/${job.id}/complete`, {}, 'publication_complete')
  // Only a reported publish counts toward the day: a lost report re-queues the
  // job and the retry publishes the same slug, which must not spend the day's
  // slot twice.
  if (reported) pacing.publishedToday += 1
  log(reported ? 'info' : 'error', 'published', {
    job: job.id,
    slug: blogPost.slug,
    confirmed_status: outcome.confirmed?.status ?? null,
    reported: reported ? 'yes' : 'no',
  })
}

/**
 * One cycle. An idle claim returns `{ job: null, reason, queued, ms }` and the caller
 * decides whether that earns a journal line (shouldLogIdle) -- it used to be discarded
 * here, which is why a queue that reported work and handed out nothing left no trace.
 */
async function tick(config) {
  const claim = await claimJob(config)
  if (claim.job) {
    await processJob(config, claim)
    return { job: null, reason: 'processed' }
  }
  if (!config.publication.enabled) return claim
  // Generation is idle: one publication claim per cycle. The publication queue
  // is a separate, tiny queue, so it gets one attempt per tick rather than a
  // loop of its own, and it never delays the next generation poll.
  // The pacing gate runs first: a claimed job would sit 'running' until the
  // stale reaper, while an unclaimed one just waits in the queue.
  const pace = await pacingAllows(config)
  if (!pace.allow) {
    // Say why the queue is holding once per reason, not once per poll.
    if (pace.reason !== pacing.lastReason) {
      log('info', 'publication_paced', { reason: pace.reason })
      pacing.lastReason = pace.reason
    }
    return claim
  }
  pacing.lastReason = null
  const publication = await claimPublication(config)
  if (publication.job) {
    await processPublication(config, publication)
    return { job: null, reason: 'processed' }
  }
  return claim
}

// --- optional cover step ----------------------------------------------------

/** Sniff the raster type from magic bytes so the upload declares a real type. */
function sniffImageType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp'
  if (bytes.length >= 8 && bytes.subarray(0, 8).toString('latin1') === '\u0089PNG\r\n\u001a\n') return 'image/png'
  return null
}

/**
 * One generated cover, end to end: POST the Worker's brand-art-direction prompt to
 * the configured image endpoint, decode base64 or fetch the provider URL, sniff the
 * raster type, and upload the bytes through the runner-gated cover route so the
 * returned URL is one the Worker's complete handler will accept. Every failure
 * throws; the caller logs it and keeps the draft.
 */
async function generateCover(config, coverBrief, { jobId, attempt, topic }) {
  const timeoutMs = config.image.timeoutMs
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let response
  try {
    response = await fetch(config.image.url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(config.image.key ? { Authorization: `Bearer ${config.image.key}` } : {}),
      },
      body: JSON.stringify({
        model: config.image.model || undefined,
        prompt: coverBrief.prompt,
        n: 1,
        size: coverBrief.size || config.image.size,
      }),
      signal: controller.signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw new Error(`image api did not answer within ${Math.round(timeoutMs / 1000)}s`)
    throw new Error(`image api request failed: ${error.message}`)
  } finally {
    clearTimeout(timer)
  }
  const json = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(`image api returned ${response.status}: ${redact(JSON.stringify(json).slice(0, 200), [...secrets, config.image.key]) || 'no body'}`)
  }
  const image = imageFromResponse(json)
  if (!image.ok) throw new Error(image.error)

  let bytes = image.bytes ?? null
  if (!bytes && image.url) {
    const dlController = new AbortController()
    const dlTimer = setTimeout(() => dlController.abort(), timeoutMs)
    let dl
    try {
      dl = await fetch(image.url, { signal: dlController.signal })
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('fetching the provider image url timed out')
      throw new Error(`fetching the provider image url failed: ${error.message}`)
    } finally {
      clearTimeout(dlTimer)
    }
    if (!dl.ok) throw new Error(`fetching the provider image url returned ${dl.status}`)
    const length = Number(dl.headers.get('content-length') ?? 0)
    if (length > 10 * 1024 * 1024) throw new Error('the provider image url exceeds the 10 MB upload ceiling')
    bytes = Buffer.from(await dl.arrayBuffer())
  }
  if (!bytes || bytes.length === 0) throw new Error('the provider image fetched to zero bytes')
  if (bytes.length > 10 * 1024 * 1024) throw new Error(`the provider image is ${bytes.length} bytes; the upload ceiling is 10 MB`)

  const type = sniffImageType(bytes) ?? 'image/png'
  const extension = type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'png'
  const safeJob = String(jobId).replace(/[^A-Za-z0-9_-]/g, '')
  const form = new FormData()
  form.append('file', new Blob([bytes], { type }), `cover-${safeJob}-${attempt}.${extension}`)
  const upController = new AbortController()
  const upTimer = setTimeout(() => upController.abort(), config.reportTimeoutMs)
  let upload
  try {
    upload = await fetch(`${config.apiOrigin}/admin/content/covers`, {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: `Bearer ${config.token}` },
      body: form,
      signal: upController.signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('the cover upload timed out')
    throw new Error(`the cover upload failed: ${error.message}`)
  } finally {
    clearTimeout(upTimer)
  }
  const uploaded = await upload.json().catch(() => ({}))
  if (!upload.ok) {
    throw new Error(`the cover upload returned ${upload.status}: ${redact(JSON.stringify(uploaded).slice(0, 160), secrets) || 'no body'}`)
  }
  const publicUrl = typeof uploaded?.object?.public_url === 'string' ? uploaded.object.public_url : ''
  if (!publicUrl) throw new Error('the cover upload answer carried no public_url')
  log('info', 'cover_generated', { job: jobId, bytes: bytes.length, type, uploaded: 'yes' })
  return {
    url: publicUrl,
    alt: `${topic || 'RestNest Journal'} -- a RestNest Journal cover`,
    provider: 'image-api',
    model: config.image.model || null,
  }
}

// --- self test -------------------------------------------------------------

async function selfTest(config) {
  const results = []
  const check = async (label, fn) => {
    try {
      const detail = await fn()
      results.push({ ok: true, label, detail })
    } catch (error) {
      results.push({ ok: false, label, detail: redact(error instanceof Error ? error.message : String(error), secrets) })
    }
  }

  await check('worker reachable', async () => {
    // Not /health. Until 2026-12-11 that was forced: staging's nginx had no
    // `location = /health`, so the path was answered by the SPA's index.html with a 200 and
    // proved nothing about the Worker. nginx has had one since (scripts/add-health-location.sh)
    // and this config's default origin is the staging host, so /health would now reach the
    // Worker. /admin/counts is still the better probe: only the Worker answers it with 401
    // `unauthenticated` JSON, which also proves the auth gate ran -- a static root cannot
    // produce that, and an unauthenticated 200 from /health cannot show it.
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15_000)
    try {
      const response = await fetch(`${config.apiOrigin}/admin/counts`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      }).catch(() => null)
      if (!response) throw new Error(`${config.apiOrigin} did not answer`)
      const payload = await response.json().catch(() => ({}))
      if (response.status === 401 && payload?.error === 'unauthenticated') {
        return `${config.apiOrigin} -> 401 unauthenticated, which only the Worker can say`
      }
      throw new Error(`${config.apiOrigin}/admin/counts returned ${response.status} ${JSON.stringify(payload).slice(0, 100)}`)
    } finally {
      clearTimeout(timer)
    }
  })

  await check('runner token accepted', async () => {
    // `GET /admin/content/jobs` cannot answer this question: that route is behind
    // requireAdminUser, so it returns 401 to every bearer whether or not the secret
    // matches. A complete call for a job id that cannot exist can: the runner gate
    // runs before any lookup, and the lookup then finds nothing and writes nothing.
    // 404 job_not_found is therefore only reachable with a token that matched.
    const probeId = '00000000-0000-4000-8000-000000000000'
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20_000)
    try {
      const response = await fetch(`${config.apiOrigin}/admin/content/jobs/${probeId}/complete`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.token}`,
        },
        body: JSON.stringify({ content: '' }),
        signal: controller.signal,
      })
      const payload = await response.json().catch(() => ({}))
      if (response.status === 503) {
        throw new Error('the Worker has no HUDS_RUNNER_TOKEN secret yet: cd worker && printf %s "$RUNNER_TOKEN" | npx wrangler secret put HUDS_RUNNER_TOKEN')
      }
      if (response.status === 401) throw new Error('the Worker rejected this token: HUDS_RUNNER_TOKEN does not equal RUNNER_TOKEN')
      if (response.status === 404 && payload?.error === 'job_not_found') return 'accepted — the gate passed and the probe job was not found, which is the expected answer'
      throw new Error(`unexpected ${response.status} ${JSON.stringify(payload).slice(0, 120)}`)
    } finally {
      clearTimeout(timer)
    }
  })

  await check('work directory', () => {
    mkdirSync(config.usageDir, { recursive: true })
    const probe = `${config.usageDir}/.write-probe`
    writeFileSync(probe, 'ok', { mode: 0o600 })
    rmSync(probe, { force: true })
    return config.usageDir
  })

  if (config.publication.enabled) {
    await check('supabase reachable', async () => {
      // Read-only on purpose: the service key is what writes the live blog, and
      // a typo in either half of the Supabase configuration is exactly what this
      // probe exists to catch at install time, before the first publish burns an
      // attempt. `select=id&limit=1` writes nothing; it only proves the URL, the
      // key, and that the blog_posts table exists behind both.
      const url = supabaseRestUrl(config.publication.supabaseUrl, 'blog_posts', '?select=id&limit=1')
      if (!url) throw new Error(`SUPABASE_URL is not an https url: ${config.publication.supabaseUrl}`)
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 15_000)
      try {
        const response = await fetch(url, { headers: supabaseHeaders(config.publication.serviceRoleKey), signal: controller.signal }).catch(() => null)
        if (!response) throw new Error(`${url} did not answer`)
        if (response.status === 401 || response.status === 403) {
          throw new Error(`supabase rejected the service key (${response.status}); check SUPABASE_SERVICE_ROLE_KEY in the env file`)
        }
        if (response.status !== 200) {
          throw new Error(`supabase answered ${response.status}; the blog_posts table or the URL may not exist`)
        }
        return `${url} -> 200 with the service key`
      } finally {
        clearTimeout(timer)
      }
    })
  }

  if (config.mode === 'cli') {
    await check('hermes binary', () => new Promise((resolve, reject) => {
      if (!existsSync(config.cli.bin)) reject(new Error(`${config.cli.bin} is not readable by ${process.getuid?.() ?? 'this user'}`))
      else {
        const child = spawn(config.cli.bin, ['--version'], { env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] })
        let out = ''
        const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('hermes --version timed out')) }, 30_000)
        child.stdout.on('data', (chunk) => { out += chunk.toString() })
        child.on('error', (error) => { clearTimeout(timer); reject(new Error(error.message)) })
        child.on('close', (code) => {
          clearTimeout(timer)
          if (code === 0) resolve(out.trim() || 'version reported')
          else reject(new Error(`hermes --version exited ${code}`))
        })
      }
    }))
  } else {
    await check('hermes proxy reachable', async () => {
      // The catalogue is the cheap, honest probe: it answers only when `hermes proxy`
      // is up on the configured host and port, and it costs no completion. A 401 here
      // still means something is listening, so the text says what was seen rather than
      // guessing -- the first real run is what exercises the model itself.
      const url = modelsUrlOf(config.http.url)
      if (!url) throw new Error(`RUNNER_HERMES_URL is not a URL: ${config.http.url}`)
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 15_000)
      try {
        const response = await fetch(url, { headers: { Authorization: `Bearer ${config.http.key}` }, signal: controller.signal }).catch(() => null)
        if (!response) throw new Error(`${url} did not answer; start it with: hermes proxy start --host 127.0.0.1 --port 8645`)
        if (response.status !== 200) return `${url} -> ${response.status} (something is listening; the key is checked by the first run)`
        const body = await response.json().catch(() => null)
        const list = Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : []
        const probe = inspectModelCatalogue({ models: list, model: config.http.model })
        // An empty or oddly shaped list proves reachability but says nothing about the
        // id, so it must not read as "your model is missing".
        if (list.length === 0) return `${url} -> 200, catalogue unreadable so "${probe.model}" was not confirmed`
        if (!probe.present) {
          const suggestion = probe.free.length > 0 ? ` free ids on offer: ${probe.free.join(', ')}` : ''
          throw new Error(`${url} offered ${probe.offered} models and none is "${probe.model}";${suggestion}`)
        }
        if (probe.paid) {
          return `${url} -> 200, ${probe.offered} models; "${probe.model}" is priced, so it needs Hermes credits (a zero-balance account answers 404 insufficient_credits_for_paid)`
        }
        return `${url} -> 200, ${probe.offered} models; "${probe.model}" is offered${probe.paid === false ? ' on the free path' : ''}`
      } finally {
        clearTimeout(timer)
      }
    })
  }

  let failed = 0
  for (const result of results) {
    if (!result.ok) failed += 1
    log(result.ok ? 'info' : 'error', 'self_test', { check: result.label, result: result.ok ? 'ok' : 'failed', detail: result.detail })
  }
  log(failed ? 'error' : 'info', 'self_test_summary', {
    mode: config.mode,
    origin: config.apiOrigin,
    production: config.production,
    checks: results.length,
    failures: failed,
  })
  return failed === 0
}

// --- entry point -----------------------------------------------------------

async function main() {
  let config
  let args
  try {
    args = parseArgs(process.argv.slice(2))
    config = readConfig()
    secrets.push(config.token)
    if (config.http.key) secrets.push(config.http.key)
    if (config.image.key) secrets.push(config.image.key)
    if (config.publication.serviceRoleKey) secrets.push(config.publication.serviceRoleKey)
    mkdirSync(config.usageDir, { recursive: true })
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`config: ${error.message}`)
      console.error(args?.help ? '' : USAGE)
      process.exit(2)
      return
    }
    throw error
  }

  if (args.help) {
    console.log(USAGE)
    return
  }

  log('info', 'runner_start', {
    mode: config.mode,
    origin: config.apiOrigin,
    production: config.production ? 'YES' : 'no',
    poll_seconds: config.pollSeconds,
    max_jobs: args.maxJobs ?? config.maxJobs,
    // Printed so a later `claim_idle`/`tick_failed` line can be read against the ceiling
    // that was in force then. Two builds of this runner differ only here.
    claim_ceiling_ms: config.claimTimeoutMs,
    report_ceiling_ms: config.reportTimeoutMs,
    // Printed for the same reason: two builds of this runner differ only here, and a
    // `timed_out_phase=connect` line is unreadable without the deadline that produced it.
    connect_ceiling_ms: config.connectTimeoutMs,
    hermes: config.mode === 'cli' ? config.cli.bin : config.http.url,
    model: config.mode === 'cli' ? (config.cli.model || 'agent default') : config.http.model,
    image: config.image.enabled ? 'yes' : 'no',
    image_model: config.image.enabled ? (config.image.model || '(provider default)') : undefined,
    image_size: config.image.enabled ? config.image.size : undefined,
    publication: config.publication.enabled ? 'yes' : 'no',
    supabase: config.publication.enabled ? config.publication.supabaseUrl : undefined,
    publication_ceiling_ms: config.publication.enabled ? config.publication.timeoutMs : undefined,
    publish_per_day: config.publication.enabled ? config.publishPerDay : undefined,
    topic_gen: config.topicGen.enabled ? `yes, ${config.topicGen.weeklyTarget}/week on Mondays` : 'no',
  })

  if (args.selfTest) {
    const passed = await selfTest(config)
    process.exit(passed ? 0 : 1)
    return
  }

  if (args.topicGenOnce) {
    const weekKey = isoWeekKey(new Date())
    const marker = topicMarkerPath(config.workDir, weekKey)
    log('info', 'topic_gen_once_start', { week: weekKey, marker, target: config.topicGen.weeklyTarget })
    const done = await runTopicGeneration(config, { weekKey, marker, force: true })
    log(done ? 'info' : 'error', 'topic_gen_once_end', { week: weekKey, result: done ? 'topics ingested' : 'run failed' })
    process.exit(done ? 0 : 1)
    return
  }

  let stopping = false
  const stop = (signal) => {
    if (stopping) return
    stopping = true
    log('info', 'runner_stopping', { signal })
  }
  process.on('SIGTERM', () => stop('SIGTERM'))
  process.on('SIGINT', () => stop('SIGINT'))

  let consecutiveFailures = 0
  // Last idle state the loop wrote about, so a queue that stays empty says so once every
  // five minutes instead of once every twenty seconds.
  const idle = { reason: null, at: 0 }
  const topicGenState = { lastAttemptAt: 0 }
  while (!stopping) {
    await maybeRunTopicGen(config, topicGenState)
    const perTick = args.maxJobs ?? config.maxJobs
    let processed = 0
    for (let index = 0; index < perTick && !stopping; index += 1) {
      try {
        const outcome = await tick(config)
        if (outcome.reason === 'processed') processed += 1
        consecutiveFailures = 0
        if (!outcome.job) {
          if (shouldLogIdle({
            reason: outcome.reason,
            previousReason: idle.reason,
            sinceLastMs: Date.now() - idle.at,
            queued: outcome.queued,
          })) {
            log('info', 'claim_idle', {
              reason: outcome.reason,
              queued: outcome.queued ?? 0,
              ms: outcome.ms,
              ceiling_ms: config.claimTimeoutMs,
            })
            idle.reason = outcome.reason
            idle.at = Date.now()
          }
          break
        }
      } catch (error) {
        consecutiveFailures += 1
        const waitSeconds = Math.min(300, config.pollSeconds * 2 ** Math.min(consecutiveFailures, 5))
        const fields = {
          error: redact(error instanceof Error ? error.message : String(error), secrets),
          retry_in_seconds: waitSeconds,
          // Which ceiling this failure is against: a claim is held to
          // RUNNER_CLAIM_TIMEOUT_MS, a report to RUNNER_REPORT_TIMEOUT_MS, and a line that
          // does not say which reads as the other one. Absent when the error came from
          // somewhere with no ceiling at all -- a Hermes failure, say.
          phase: typeof error?.ceilingMs === 'number'
            ? (error.ceilingMs === config.claimTimeoutMs ? 'claim' : 'report')
            : undefined,
          ceiling_ms: error?.ceilingMs,
          ms: error?.elapsedMs,
          timed_out: error?.timedOut ? 'yes' : undefined,
          // Which deadline fired, when one did: `connect` and `tls` are the socket phase
          // (RUNNER_TRANSPORT_CONNECT_TIMEOUT_MS) and `ceiling` is the round trip's own.
          // A line with `timed_out=yes` and no phase reads as "it was slow"; this says which
          // half of the request never finished.
          timed_out_phase: error?.timedOutPhase,
          cause: error?.causeText || undefined,
          ...transportFields(error),
        }
        log('error', 'tick_failed', fields)
        await sleep(waitSeconds * 1000)
        break
      }
    }
    if (args.once) break
    if (processed === 0 && !stopping) await sleep(config.pollSeconds * 1000)
  }

  log('info', 'runner_stopped', {})
}

main().catch((error) => {
  log('error', 'runner_crashed', { error: redact(error instanceof Error ? error.stack ?? error.message : String(error), secrets) })
  process.exit(1)
})
