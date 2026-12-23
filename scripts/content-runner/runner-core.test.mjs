import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { buildGenerationPayload } from '../../worker/src/content-automation.mjs'
import {
  ConfigError,
  DEFAULT_API_ORIGIN,
  DEFAULT_HERMES_MODEL,
  DEFAULT_HERMES_URL,
  PRODUCTION_HOSTS,
  backoffMs,
  buildHermesInvocation,
  childEnv,
  contentFromResponse,
  describeEmptyResponse,
  describeErrorCause,
  flattenMessages,
  formatLine,
  hostOf,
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

const baseEnv = {
  RUNNER_TOKEN: 'a-runner-token-of-some-length',
  RUNNER_WORK_DIR: '/tmp/restnest-runner-test',
  // http is the default mode, and http needs a key, so every config() call in this
  // file is a valid one unless a test clears it. The Hermes proxy takes any value.
  RUNNER_HERMES_KEY: 'proxy-any-bearer-token',
}

function config(overrides = {}) {
  return readConfig({ ...baseEnv, ...overrides })
}

// --- configuration ---------------------------------------------------------

test('a missing runner token stops the runner before it reaches the network', () => {
  assert.throws(() => readConfig({ RUNNER_TOKEN: '' }), /RUNNER_TOKEN is not set/)
  assert.throws(() => readConfig({}), ConfigError)
})

test('production needs an explicit opt-in', () => {
  assert.throws(
    () => config({ RUNNER_API_ORIGIN: 'https://restnest.ca' }),
    /points at production .* written approval/,
  )
  assert.throws(() => config({ RUNNER_API_ORIGIN: 'https://www.restnest.ca' }), /production/)
  assert.equal(config({ RUNNER_API_ORIGIN: 'https://restnest.ca', RUNNER_ALLOW_PRODUCTION_ORIGIN: '1' }).production, true)
  assert.equal(config().apiOrigin, DEFAULT_API_ORIGIN)
  assert.equal(config().production, false, 'staging is the default and is not production')
})

test('the phase-7 production surface needs the same written-approval opt-in', () => {
  // Both phase-7 origins are production: the D-022 content hostname and the
  // deploy preview of the same Worker. A rehearsal that pointed the runner at
  // the preview must not slip through the staging gate.
  assert.ok(PRODUCTION_HOSTS.includes('content.restnest.ca'), 'the D-022 content hostname is a production host')
  assert.ok(PRODUCTION_HOSTS.includes('restnest-prod-api.restnest.workers.dev'), 'the prod deploy preview is a production host')
  assert.throws(
    () => config({ RUNNER_API_ORIGIN: 'https://content.restnest.ca' }),
    /points at production/,
  )
  assert.throws(
    () => config({ RUNNER_API_ORIGIN: 'https://restnest-prod-api.restnest.workers.dev' }),
    /points at production/,
  )
  assert.equal(
    config({ RUNNER_API_ORIGIN: 'https://content.restnest.ca', RUNNER_ALLOW_PRODUCTION_ORIGIN: '1' }).production,
    true,
  )
  assert.equal(config({ RUNNER_API_ORIGIN: 'https://staging.restnest.ca' }).production, false)
})

test('the Supabase bridge is all-or-nothing, https-only, and off by default', () => {
  const off = config()
  assert.equal(off.publication.enabled, false, 'no publication variables, no publication step')
  assert.equal(off.publication.supabaseUrl, '')
  assert.equal(off.publication.serviceRoleKey, '')

  // One half without the other is a typo, not a state to run in (D-020).
  assert.throws(
    () => config({ SUPABASE_URL: 'https://supabase.restnest.ca' }),
    /SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set together/,
  )
  assert.throws(
    () => config({ SUPABASE_SERVICE_ROLE_KEY: 'a-service-role-key' }),
    /must be set together/,
  )

  // The service key must never travel http, even the loopback path.
  assert.throws(
    () => config({ SUPABASE_URL: 'http://supabase.restnest.ca', SUPABASE_SERVICE_ROLE_KEY: 'k' }),
    /SUPABASE_URL must be https/,
  )

  const on = config({ SUPABASE_URL: 'https://supabase.restnest.ca/', SUPABASE_SERVICE_ROLE_KEY: '  a-service-role-key  ' })
  assert.equal(on.publication.enabled, true)
  assert.equal(on.publication.supabaseUrl, 'https://supabase.restnest.ca', 'the trailing slash is trimmed')
  assert.equal(on.publication.serviceRoleKey, 'a-service-role-key', 'the key is trimmed')
  assert.equal(on.publication.timeoutMs, 30_000, 'the default publication ceiling is 30 s')

  const clamped = config({
    SUPABASE_URL: 'https://supabase.restnest.ca',
    SUPABASE_SERVICE_ROLE_KEY: 'k',
    RUNNER_PUBLICATION_TIMEOUT_MS: '999999',
  })
  assert.equal(clamped.publication.timeoutMs, 120_000, 'the ceiling clamps at 120 s')
})

test('an origin that is not http(s), or has no host, is refused', () => {
  assert.throws(() => config({ RUNNER_API_ORIGIN: 'restnest.ca' }), /not an http\(s\) origin/)
  // "https://" survives as "https:" once trailing slashes are trimmed, which is the
  // same failure: it is not an origin the runner can post to.
  assert.throws(() => config({ RUNNER_API_ORIGIN: 'https://' }), /not an http\(s\) origin/)
  assert.throws(() => config({ RUNNER_API_ORIGIN: 'http://@' }), /no host/)
  assert.equal(hostOf('https://staging.restnest.ca/x'), 'staging.restnest.ca')
  assert.equal(hostOf('not a url'), '')
})

test('http mode needs the Hermes key, cli mode does not', () => {
  assert.throws(
    () => readConfig({ ...baseEnv, RUNNER_MODE: 'http', RUNNER_HERMES_KEY: '' }),
    /RUNNER_MODE=http needs RUNNER_HERMES_KEY/,
  )
  assert.equal(config({ RUNNER_MODE: 'http', RUNNER_HERMES_KEY: 'hermes-key' }).http.key, 'hermes-key')
  assert.equal(config({ RUNNER_MODE: 'cli' }).mode, 'cli')
  assert.throws(() => config({ RUNNER_MODE: 'websocket' }), /must be 'cli' or 'http'/)
})

// The shape the installer writes, asserted as constants because getting one of these
// wrong is a job that fails three times and leaves a queue row nobody understands.
test('http defaults point at the Hermes proxy, not the dashboard', () => {
  const c = config()
  assert.equal(c.mode, 'http', 'http is the default: it is the mode a sandboxed account can run')
  assert.equal(c.http.url, DEFAULT_HERMES_URL)
  assert.equal(c.http.url.includes('57427'), false, '57427 is the dashboard, which has no completions route')
  assert.equal(c.http.url.endsWith('/v1/chat/completions'), true)
  assert.equal(c.http.model, DEFAULT_HERMES_MODEL)
  assert.equal(c.cli.bin, '/home/hermes/.local/bin/hermes')
})

test('the runner model wins over the Worker persona label', () => {
  const c = config()
  assert.equal(resolveHermesModel({ config: c, payload: { model: 'hermes-agent' } }), DEFAULT_HERMES_MODEL)
  assert.equal(resolveHermesModel({ config: c, payload: {} }), DEFAULT_HERMES_MODEL)
  assert.equal(resolveHermesModel({ config: c, payload: undefined }), DEFAULT_HERMES_MODEL)
  assert.equal(resolveHermesModel({ config: { http: { model: 'qwen/qwen4-max' } }, payload: {} }), 'qwen/qwen4-max')
  // An empty setting with a real upstream id in the payload is the only case where the
  // payload wins, and the persona label alone never reaches the proxy.
  assert.equal(resolveHermesModel({ config: { http: { model: '' } }, payload: { model: 'tencent/hy4' } }), 'tencent/hy4')
  assert.equal(resolveHermesModel({ config: { http: { model: '' } }, payload: { model: 'hermes-agent' } }), DEFAULT_HERMES_MODEL)
})

test('the self test probes the catalogue beside the completions URL', () => {
  assert.equal(modelsUrlOf('http://127.0.0.1:8645/v1/chat/completions'), 'http://127.0.0.1:8645/v1/models')
  assert.equal(modelsUrlOf('https://gw.example/api/v1/chat/completions'), 'https://gw.example/api/v1/models')
  assert.equal(modelsUrlOf('not a url'), '')
})

test('numeric settings are clamped rather than trusted', () => {
  assert.equal(config({ RUNNER_POLL_SECONDS: '0' }).pollSeconds, 2)
  assert.equal(config({ RUNNER_POLL_SECONDS: '999999' }).pollSeconds, 900)
  assert.equal(config({ RUNNER_POLL_SECONDS: 'soon' }).pollSeconds, 20)
  assert.equal(config({ RUNNER_HERMES_TIMEOUT_MS: '1' }).timeoutMs, 15_000)
  assert.equal(config({ RUNNER_HERMES_TIMEOUT_MS: String(10 ** 12) }).timeoutMs, 1_800_000)
})

test('autopilot pacing and topic generation read their env keys', () => {
  // PUBLISH_PER_DAY defaults to 1 and clamps into 1..10.
  assert.equal(config().publishPerDay, 1)
  assert.equal(config({ PUBLISH_PER_DAY: '2' }).publishPerDay, 2)
  assert.equal(config({ PUBLISH_PER_DAY: '0' }).publishPerDay, 1)
  assert.equal(config({ PUBLISH_PER_DAY: '50' }).publishPerDay, 10)

  // Topic generation is on by default with a 5/week target; only an explicit
  // '0' disables it, and the target clamps into 1..10.
  assert.equal(config().topicGen.enabled, true)
  assert.equal(config().topicGen.weeklyTarget, 5)
  assert.equal(config({ TOPIC_GEN_ENABLED: '0' }).topicGen.enabled, false)
  assert.equal(config({ TOPIC_GEN_ENABLED: '' }).topicGen.enabled, true)
  assert.equal(config({ TOPIC_GEN_WEEKLY_TARGET: '8' }).topicGen.weeklyTarget, 8)
  assert.equal(config({ TOPIC_GEN_WEEKLY_TARGET: '99' }).topicGen.weeklyTarget, 10)
})

test('arguments are narrow and --max-jobs is bounded', () => {
  assert.deepEqual(parseArgs(['--once']), { once: true, selfTest: false, topicGenOnce: false, help: false, maxJobs: null })
  assert.equal(parseArgs(['--max-jobs', '3']).maxJobs, 3)
  assert.equal(parseArgs(['--max-jobs=2']).maxJobs, 2)
  assert.equal(parseArgs(['--self-test']).selfTest, true)
  assert.equal(parseArgs(['--topic-gen-once']).topicGenOnce, true)
  assert.throws(() => parseArgs(['--max-jobs', '9']), /between 1 and 5/)
  assert.throws(() => parseArgs(['--max-jobs', 'abc']), /between 1 and 5/)
  assert.throws(() => parseArgs(['--force']), /Unknown argument/)
})

// --- the Hermes interface --------------------------------------------------

const messages = [
  { role: 'system', content: 'You are writing a RestNest blog draft in en.' },
  { role: 'user', content: '{"title":"Lake views","approved_sources":[]}' },
  { role: 'system', content: '   ' },
]

test('the prompt reaches Hermes whole, with the brief marked', () => {
  const prompt = flattenMessages(messages)
  assert.match(prompt, /^You are writing a RestNest blog draft in en\./)
  assert.match(prompt, /## Brief\n\{"title":"Lake views/)
  assert.equal(prompt.includes('   \n'), false, 'blank messages are dropped')
  assert.equal(flattenMessages(undefined), '')
  assert.equal(flattenMessages([]), '')
})

test('the cli invocation is one-shot, hermetic, and usage-accounted', () => {
  const built = buildHermesInvocation({
    config: config(),
    prompt: 'write it',
    jobId: 'job/9',
    attempt: 2,
  })
  assert.equal(built.bin, '/home/hermes/.local/bin/hermes')
  assert.equal(built.args[0], '--ignore-rules', "the box's AGENTS.md and memory stay out of the article")
  assert.equal(built.args.includes('--accept-hooks'), false)
  assert.equal(built.usageFile, '/tmp/restnest-runner-test/usage/job9-attempt-2.json')
  assert.deepEqual(built.args, [
    '--ignore-rules',
    '--in', '/tmp/restnest-runner-test',
    '--usage-file', built.usageFile,
    '-z', 'write it',
  ])
})

test('cli flags the operator opted into are passed, the rest are not', () => {
  const built = buildHermesInvocation({
    config: config({
      RUNNER_HERMES_IGNORE_RULES: '0',
      RUNNER_HERMES_ACCEPT_HOOKS: '1',
      RUNNER_HERMES_TOOLSETS: 'web',
      RUNNER_HERMES_MODEL: 'anthropic/claude-sonnet-4.6',
    }),
    prompt: 'p',
    jobId: 'j1',
  })
  assert.equal(built.args.includes('--ignore-rules'), false)
  assert.deepEqual(built.args.slice(0, 6), ['--accept-hooks', '--toolsets', 'web', '--model', 'anthropic/claude-sonnet-4.6', '--in'])
})

test('a completion is read from either API shape, and never invented', () => {
  assert.equal(contentFromResponse({ choices: [{ message: { content: 'draft text' } }] }), 'draft text')
  assert.equal(contentFromResponse({ choices: [{ text: 'legacy text' }] }), 'legacy text')
  assert.equal(contentFromResponse({ choices: [{ message: { content: [{ text: 'a' }, { text: 'b' }] } }] }), 'a\nb')
  assert.equal(contentFromResponse({ output_text: 'responses api' }), 'responses api')
  assert.equal(contentFromResponse({ content: 'plain' }), 'plain')
  assert.equal(contentFromResponse({}), '')
  assert.equal(contentFromResponse(null), '')
  assert.equal(contentFromResponse({ choices: [{ message: { content: '' } }] }), '')
})

test('usage tolerates whatever Hermes reported and degrades to zero', () => {
  assert.deepEqual(usageFromReport({ total_tokens: 4210, cost_usd: 0.031, model: 'hermes-agent' }), {
    token_usage: 4210,
    estimated_cost: 0.031,
    model: 'hermes-agent',
  })
  assert.deepEqual(usageFromReport({ tokens: { input: 100, output: 40 } }), { token_usage: 140, estimated_cost: 0, model: null })
  assert.deepEqual(usageFromReport(null), { token_usage: 0, estimated_cost: 0, model: null })
  assert.deepEqual(usageFromReport({ total_tokens: -5, cost_usd: 'x' }), { token_usage: 0, estimated_cost: 0, model: null })
  assert.equal(usageFromReport({ model: 'm'.repeat(400) }).model.length, 120)
})

// --- logging and retry -----------------------------------------------------

test('secrets never reach the journal, even inside an upstream error body', () => {
  const token = 'super-secret-runner-token'
  assert.equal(redact(`Authorization: Bearer ${token} failed`, [token]), 'Authorization: Bearer [redacted] failed')
  assert.equal(redact('short' , ['ab']), 'short', 'a 2-char secret is not worth masking')
  assert.equal(redact(undefined, [token]), '')
  assert.equal(redact('nothing to hide', [undefined, '']), 'nothing to hide')
})

test('journal lines are key="value" and skip empty fields', () => {
  const line = formatLine('info', 'claimed', { job: 'j1', attempt: 2, topic: 'Lake views', nothing: null })
  assert.match(line, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z info claimed job=j1 attempt=2 topic="Lake views"$/)
})

test('retry spacing doubles and stops at the ceiling', () => {
  assert.equal(backoffMs(1), 1000)
  assert.equal(backoffMs(2), 2000)
  assert.equal(backoffMs(3), 4000)
  assert.equal(backoffMs(6), 30_000, 'capped at the default ceiling')
  assert.equal(backoffMs(6, 1000, 60_000), 32_000)
  assert.equal(backoffMs(0), 1000)
  assert.equal(backoffMs('x'), 1000)
})

test('the Hermes child never inherits the queue credential', () => {
  const env = childEnv({
    PATH: '/usr/bin:/bin',
    HOME: '/home/hermes',
    RUNNER_TOKEN: 'a-runner-token-of-some-length',
    RUNNER_HERMES_KEY: 'a-hermes-api-key',
    SUPABASE_SERVICE_ROLE_KEY: 'a-supabase-service-role-key',
    RUNNER_MODE: 'cli',
  })
  assert.equal(env.RUNNER_TOKEN, undefined)
  assert.equal(env.RUNNER_HERMES_KEY, undefined)
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined, 'the model never sees the Supabase write key either')
  assert.equal(env.PATH, '/usr/bin:/bin', 'the agent still needs a working environment')
  assert.equal(env.RUNNER_MODE, 'cli')
  assert.deepEqual(Object.keys(childEnv({})), [])
})

test('the Worker claim payload is something the runner can actually send', () => {
  // The contract between the two halves: content-automation.mjs builds the brief,
  // the runner flattens it into one -z argument. If the Worker stops sending
  // system+user messages, this fails here rather than on a live queue.
  const payload = buildGenerationPayload({
    topic: { id: 'topic-9', title: 'Lakefront stays in Kelowna', target_keyword: 'kelowna', supporting_keywords: '["lakefront"]' },
    settings: { approved_source_domains: ['gov.bc.ca'], preferred_word_count: 900, brand_voice: 'Warm and precise.' },
    sources: [{ source_title: 'BC rules', source_url: 'https://www.gov.bc.ca/short-term-rents' }],
  })
  const prompt = flattenMessages(payload.messages)
  assert.match(prompt, /Return strict JSON only/)
  assert.match(prompt, /## Brief/)
  assert.match(prompt, /Lakefront stays in Kelowna/)
  assert.match(prompt, /gov\.bc\.ca/, 'the approved source travels with the brief')
  assert.ok(prompt.length > 400, `prompt was only ${prompt.length} characters`)
  assert.equal(payload.idempotency_key, 'generate-topic-9-' + payload.prompt_version)
})

test('only the statuses worth a retry are retried', () => {
  assert.deepEqual([408, 429, 500, 502, 503, 504].filter(isHttpRetryable), [408, 429, 500, 502, 503, 504])
  assert.deepEqual([400, 401, 403, 404, 409, 422].filter(isHttpRetryable), [])
})

test('the default model is one this account can actually spend', () => {
  // Measured 2026-12-04: the proxy answered 404 insufficient_credits_for_paid for
  // qwen/qwen4-35b-a3b and 200 with usage.cost = 0 for the :free id, so the shipped
  // default has to be the kind of id that works on a zero balance.
  assert.equal(DEFAULT_HERMES_MODEL, 'upstage/solar-mini-4-5:free')
  assert.match(DEFAULT_HERMES_MODEL, /:free$/)
  assert.equal(config({}).http.model, DEFAULT_HERMES_MODEL)
})

test('the self test reads the model id and its price out of the catalogue it fetched', () => {
  const models = [
    { id: 'upstage/solar-mini-4-5:free', pricing: { prompt: '0', completion: '0.0000000000' } },
    { id: 'stepfun/step-3.7-flash:free', pricing: { prompt: '0', completion: '0' } },
    { id: 'qwen/qwen4-35b-a3b', pricing: { prompt: '0.0000000600', completion: '0.0000003600' } },
    { id: 'mystery/model', pricing: { kudos: 1 } },
  ]
  assert.deepEqual(inspectModelCatalogue({ models, model: 'qwen/qwen4-35b-a3b' }), {
    model: 'qwen/qwen4-35b-a3b', present: true, offered: 4, paid: true,
    free: ['upstage/solar-mini-4-5:free', 'stepfun/step-3.7-flash:free'],
  })
  assert.equal(inspectModelCatalogue({ models, model: 'upstage/solar-mini-4-5:free' }).paid, false)
  // Absent pricing stays unknown rather than being read as free.
  assert.equal(inspectModelCatalogue({ models, model: 'mystery/model' }).paid, null)
  const missing = inspectModelCatalogue({ models, model: 'anthropic/claude-fable-5.2:batch' })
  assert.equal(missing.present, false)
  assert.equal(missing.paid, null)
  assert.deepEqual(missing.free.length, 2, 'the failure text names what is free')
  assert.deepEqual(inspectModelCatalogue({ models: undefined, model: 'x' }), { model: 'x', present: false, offered: 0, paid: null, free: [] })
})

test('an answer with no text says which fix applies', () => {
  // stepfun/step-3.7-flash:free measured exactly this shape at max_tokens 90:
  // content null, the thinking in reasoning_content, finish_reason length.
  assert.match(
    describeEmptyResponse({ choices: [{ finish_reason: 'length', message: { content: null, reasoning_content: 'thinking at length' } }] }),
    /spent the whole token budget reasoning/,
  )
  assert.match(describeEmptyResponse({ choices: [{ finish_reason: 'length', message: { content: null } }] }), /cut off at max_tokens/)
  assert.match(describeEmptyResponse({ choices: [{ finish_reason: 'stop', message: { content: null, reasoning: 'only thinking' } }] }), /reasoning only/)
  assert.match(describeEmptyResponse({}), /no content field/)
  assert.equal(contentFromResponse({ choices: [{ message: { content: null, reasoning_content: 'thinking' } }] }), '')
})

// --- the transport question ------------------------------------------------
//
// 250 `tick_failed` lines are in this runner's journal since 2026-12-04 and not one of them
// can say which phase of node -> Cloudflare -> nginx -> Cloudflare -> Worker it waited in.
// These are the controls that make a failure line readable.

test('a claim is held to a shorter ceiling than a report', () => {
  assert.equal(config().claimTimeoutMs, 10_000)
  assert.equal(config({ RUNNER_CLAIM_TIMEOUT_MS: '12000' }).claimTimeoutMs, 12_000)
  assert.equal(config({ RUNNER_CLAIM_TIMEOUT_MS: '250' }).claimTimeoutMs, 2_000, 'clamped up: a sub-second ceiling would abort on load spike alone')
  assert.equal(config({ RUNNER_CLAIM_TIMEOUT_MS: '999999' }).claimTimeoutMs, 60_000)
  assert.equal(config({ RUNNER_CLAIM_TIMEOUT_MS: 'soon' }).claimTimeoutMs, 10_000, 'unreadable is not a crash')
  // The ordering is the point: a poll cycle must fail and retry inside its own cadence,
  // while a report is allowed to wait longer because losing one costs a finished draft.
  assert.ok(config().claimTimeoutMs < config().reportTimeoutMs)
})

test('the socket phase gets its own deadline, under the claim ceiling', () => {
  // Measured healthy p50 on this path 2026-12-13: dns 8-27 ms, connect 12-33 ms, tls 24-48
  // ms. 4 s is roughly 300x that and still far under the 10 s claim ceiling, so a socket
  // that never arrives is reported as one instead of eating the whole request.
  assert.equal(config().connectTimeoutMs, 4_000)
  assert.equal(config({ RUNNER_TRANSPORT_CONNECT_TIMEOUT_MS: '6000' }).connectTimeoutMs, 6_000)
  assert.equal(config({ RUNNER_TRANSPORT_CONNECT_TIMEOUT_MS: '10' }).connectTimeoutMs, 500, 'clamped up: 10 ms is a DNS failure, not a deadline')
  assert.equal(config({ RUNNER_TRANSPORT_CONNECT_TIMEOUT_MS: '999999' }).connectTimeoutMs, 30_000)
  assert.equal(config({ RUNNER_TRANSPORT_CONNECT_TIMEOUT_MS: 'soon' }).connectTimeoutMs, 4_000, 'unreadable is not a crash')
  assert.ok(
    config().connectTimeoutMs < config().claimTimeoutMs,
    'a socket deadline at or above the request ceiling can never fire before it',
  )
})

test('a failure says what the socket reported, not just that fetch failed', () => {
  // The real shapes, from node 24: an aborted ceiling arrives as a DOMException with no
  // cause, an unreachable path arrives as TypeError('fetch failed') with the syscall
  // underneath it.
  const aborted = Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })
  assert.equal(describeErrorCause(aborted), 'AbortError This operation was aborted')

  const timedOut = Object.assign(new TypeError('fetch failed'), {
    cause: Object.assign(new Error('connect ETIMEDOUT 104.21.81.117:443'), { code: 'ETIMEDOUT' }),
  })
  const described = describeErrorCause(timedOut)
  assert.match(described, /ETIMEDOUT/, 'the code survives')
  assert.match(described, /104\.21\.81\.117:443/, 'and so does the edge address, which is the part curl prints and fetch never did')
  assert.ok(described.indexOf('ETIMEDOUT') === described.lastIndexOf('ETIMEDOUT'), 'stated once, not three times')

  const resolver = new AggregateError(
    [Object.assign(new Error('queryA EAI_AGAIN staging.restnest.ca'), { code: 'EAI_AGAIN' })],
    'all queries failed for staging.restnest.ca',
  )
  assert.match(describeErrorCause(Object.assign(new TypeError('fetch failed'), { cause: resolver })), /EAI_AGAIN/)

  assert.equal(describeErrorCause(undefined), '')
  assert.equal(describeErrorCause({}), '')
  // A deep chain is truncated rather than dumped, because it goes into a journal field.
  assert.ok(describeErrorCause(Object.assign(new Error('a'), { cause: Object.assign(new Error('b'), { cause: Object.assign(new Error('c'), { cause: new Error('d') }) }) })).split(' <- ').length <= 3)
})

test('phase timings read in the order the path spends them', () => {
  assert.equal(
    transportField({ dns: 3.4, connect: 28.6, tls: 41, ttfb: 30_012, total: 30_085, address: '104.21.81.117,172.67.159.208' }),
    'dns=3ms connect=29ms tls=41ms ttfb=30012ms total=30085ms via=104.21.81.117,172.67.159.208',
  )
  // A probe that died at connect must not look like one that got a slow answer.
  assert.equal(transportField({ dns: 4, connect: 2_998 }), 'dns=4ms connect=2998ms')
  assert.equal(transportField({ ttfb: 12 }), 'ttfb=12ms')
  assert.equal(transportField({}), '')
  assert.equal(transportField(undefined), '')
  assert.equal(transportField({ dns: -5 }), 'dns=0ms')
  assert.equal(transportField({ dns: 4, address: 'has space "quoted"' }), 'dns=4ms via=hasspacequoted')
})

test('the peer field says which socket the request landed on, not which answers exist', () => {
  // `via=` is the resolver's whole answer list; `peer=` is the one socket. Both are worth
  // printing and neither substitutes for the other: measured 2026-12-13 the runner reached
  // staging.restnest.ca over IPv6 while the nginx pin forced IPv4, and no existing field
  // could show that.
  assert.equal(
    transportField({ dns: 3, connect: 28, tls: 41, ttfb: 129, total: 129, peer: 'IPv6/2606:4700:3032::ac43:a3e9' }),
    'dns=3ms connect=28ms tls=41ms ttfb=129ms total=129ms peer=IPv6/2606:4700:3032::ac43:a3e9',
  )
  // Both fields together, which is what a real failure line now carries.
  assert.equal(
    transportField({ connect: 8, peer: 'IPv4/104.21.81.117', address: '104.21.81.117,172.67.159.208' }),
    'connect=8ms via=104.21.81.117,172.67.159.208 peer=IPv4/104.21.81.117',
  )
  // Absent stays absent: a request that died before connecting has no peer, and printing
  // `peer=undefined` would be a new bug rather than an old one.
  assert.equal(transportField({ dns: 4 }), 'dns=4ms')
  assert.equal(transportField({ peer: '' }), '')
  assert.equal(transportField({ peer: 'IPv6/has space "quoted"' }), 'peer=IPv6/hasspacequoted')
})

test('only a fast failure earns an immediate retry, and only once', () => {
  // The measured case that justifies the retry: 2026-12-13 13:53 UTC, `read ECONNRESET`
  // after 517 ms against a 10 s ceiling, with a fresh-socket probe of the same path taking
  // 365 ms. The socket was dead, the path was not.
  assert.equal(shouldRetryTransport({ elapsedMs: 517, ceilingMs: 10_000 }), true)
  assert.equal(shouldRetryTransport({ elapsedMs: 5_000, ceilingMs: 10_000 }), true, 'exactly half is still inside')
  // The opposite case: a failure that ate the ceiling is a slow or gone path, and retrying
  // doubles the stall instead of ending it.
  assert.equal(shouldRetryTransport({ elapsedMs: 5_001, ceilingMs: 10_000 }), false)
  assert.equal(shouldRetryTransport({ elapsedMs: 10_003, ceilingMs: 10_000 }), false)
  // One retry, not a loop. `attempt` counts the attempts already made.
  assert.equal(shouldRetryTransport({ elapsedMs: 100, ceilingMs: 10_000, attempt: 2 }), false)
  assert.equal(shouldRetryTransport({ elapsedMs: 100, ceilingMs: 10_000, attempt: 3, maxAttempts: 3 }), false)
  assert.equal(shouldRetryTransport({ elapsedMs: 100, ceilingMs: 10_000, maxAttempts: 1 }), false, 'a caller that wants none can ask for none')
  // Nothing invented from bad input: a non-finite or non-positive number is not a retry.
  assert.equal(shouldRetryTransport({ elapsedMs: undefined, ceilingMs: 10_000 }), false)
  assert.equal(shouldRetryTransport({ elapsedMs: 100, ceilingMs: undefined }), false)
  assert.equal(shouldRetryTransport({ elapsedMs: 100, ceilingMs: 0 }), false)
  assert.equal(shouldRetryTransport({ elapsedMs: -1, ceilingMs: 10_000 }), false)
  assert.equal(shouldRetryTransport(), false)
  assert.equal(shouldRetryTransport({}), false)
  // A small ceiling halves too, so the rule is a ratio and not a constant in disguise.
  assert.equal(shouldRetryTransport({ elapsedMs: 900, ceilingMs: 2_000 }), true)
  assert.equal(shouldRetryTransport({ elapsedMs: 1_100, ceilingMs: 2_000 }), false)
})

/**
 * The source of one top-level function in run-drafts.mjs. That file calls `main()` on
 * import, so it cannot be loaded by a test; the only way to hold its shape is to read it.
 * Top-level functions here close with `}` in column 0, so the first one after the
 * declaration is this function's end.
 */
function functionSource(source, declaration) {
  const start = source.indexOf(declaration)
  assert.ok(start >= 0, `${declaration} is gone from run-drafts.mjs`)
  const end = source.indexOf('\n}\n', start)
  assert.ok(end > start, `cannot find the end of ${declaration}`)
  return source.slice(start, end)
}

test('the Worker round trips go through the transport module and not through fetch', () => {
  // A structural control, because the fix is easy to undo by accident. `fetch` is still
  // right in two places -- the Hermes proxy and the self-test -- so a grep over the whole
  // file would either fail forever or be weakened until it meant nothing. What has to stay
  // true is narrower: the one function every Worker call goes through delegates to the
  // transport, and the retry decision is the tested one rather than a copy.
  const source = readFileSync(new URL('./run-drafts.mjs', import.meta.url), 'utf8')
  const roundTrip = functionSource(source, 'async function workerRequest(')
  assert.match(roundTrip, /workerTransportRequest\(/, 'the round trip goes through worker-transport.mjs')
  assert.doesNotMatch(roundTrip, /\bfetch\s*\(/, 'a pooled fetch is the failure class this replaced')
  assert.match(roundTrip, /connectTimeoutMs: config\.connectTimeoutMs/, 'the socket deadline reaches the transport')

  const claim = functionSource(source, 'async function claimJob(')
  assert.match(claim, /shouldRetryTransport\(/, 'the retry line is the tested function, not a restatement of it')
  assert.match(claim, /claim_transport_retry/, 'a retry is journalled, not silent')

  assert.match(source, /import \{ workerTransportRequest \} from '\.\/worker-transport\.mjs'/)
  assert.match(source, /\n  shouldRetryTransport,\n/, 'imported from runner-core.mjs, where it is tested')
})

test('every module the runner imports is one the installer copies', () => {
  // The installer copies a fixed list out of the repo into /usr/local/lib and the service
  // runs from there, because /root is not traversable by the service user. A new import in
  // run-drafts.mjs that is not on that list installs a runner that cannot start -- and it
  // fails at the next restart, which is the moment the queue stops being claimed and the
  // drafts go late before anybody reads a log. worker-transport.mjs is exactly that case and
  // was caught here rather than in a restart.
  const source = readFileSync(new URL('./run-drafts.mjs', import.meta.url), 'utf8')
  const imports = [...source.matchAll(/from '\.\/([A-Za-z0-9._-]+\.mjs)'/g)].map((match) => match[1])
  assert.ok(imports.length >= 2, `expected relative imports in run-drafts.mjs, found ${imports.length}`)

  const installer = readFileSync(new URL('./install-runner.sh', import.meta.url), 'utf8')
  const declared = installer.match(/RUNNER_CODE_FILES=\(([^)]*)\)/)
  assert.ok(declared, 'install-runner.sh no longer declares RUNNER_CODE_FILES; this control is now vacuous')
  const copied = declared[1].split(/\s+/).filter(Boolean)
  for (const name of new Set(imports)) {
    assert.ok(copied.includes(name), `${name} is imported by run-drafts.mjs but never installed`)
  }
  assert.ok(copied.includes('run-drafts.mjs'), 'the entry point itself must be installed')
  // The presence check and the copy loop both read the same list, so a file cannot be
  // demanded at install time and then skipped.
  assert.match(installer, /for file in "\$\{RUNNER_FILES\[@\]\}"; do/)
  assert.match(installer, /for file in "\$\{RUNNER_CODE_FILES\[@\]\}"; do/)
  // One repo template renders both units (staging and prod), so the copy list names
  // the template, not the unit -- a UNIT_NAME-only expression would install nothing.
  assert.match(installer, /RUNNER_FILES=\("\$\{RUNNER_CODE_FILES\[@\]\}" "\$UNIT_TEMPLATE"\)/)
  assert.match(installer, /UNIT_TEMPLATE="\$\{UNIT_TEMPLATE:-restnest-content-runner\.service\}"/, 'the template default is the repo template file name')
})

test('an idle poll says something without filling the journal', () => {
  // First observation of a state always prints.
  assert.equal(shouldLogIdle({ reason: 'queue_empty', previousReason: null, sinceLastMs: 0 }), true)
  // Then it is quiet for five minutes, and says it again rather than going silent forever.
  assert.equal(shouldLogIdle({ reason: 'queue_empty', previousReason: 'queue_empty', sinceLastMs: 60_000 }), false)
  assert.equal(shouldLogIdle({ reason: 'queue_empty', previousReason: 'queue_empty', sinceLastMs: 301_000 }), true)
  // A tick that produced work is not idle news.
  assert.equal(shouldLogIdle({ reason: 'processed', previousReason: null, sinceLastMs: 0 }), false)
  assert.equal(shouldLogIdle({ reason: '', previousReason: null, sinceLastMs: 0 }), false)
  // The one that matters: rows waiting and nothing handed out is the 2026-12-10 failure, and
  // it never waits for the throttle.
  assert.equal(shouldLogIdle({ reason: 'claim_taken', previousReason: 'claim_taken', sinceLastMs: 1_000, queued: 4 }), true)
  assert.equal(shouldLogIdle({ reason: 'retired_exhausted', previousReason: 'retired_exhausted', sinceLastMs: 1_000, queued: 1 }), true)
  // queue_empty claiming a queued count is the Worker contradicting itself; not news.
  assert.equal(shouldLogIdle({ reason: 'queue_empty', previousReason: 'queue_empty', sinceLastMs: 1_000, queued: 3 }), false)
})

// --- optional image generation ---------------------------------------------

test('the image config is env-gated, off by default, and validated when on', () => {
  const off = config()
  assert.equal(off.image.enabled, false)
  assert.equal(off.image.url, '')
  assert.equal(off.image.size, '1536x1024')

  const on = config({ IMAGE_API_URL: 'https://images.example.com/v1/images/generations/', IMAGE_API_KEY: 'k', IMAGE_MODEL: 'model-x', IMAGE_SIZE: '1024x1024', IMAGE_TIMEOUT_MS: '90000' })
  assert.equal(on.image.enabled, true)
  assert.equal(on.image.url, 'https://images.example.com/v1/images/generations')
  assert.equal(on.image.model, 'model-x')
  assert.equal(on.image.size, '1024x1024')
  assert.equal(on.image.timeoutMs, 90_000)

  // No provider URL means the cover step never runs; no key is required to boot.
  assert.equal(config({ IMAGE_API_KEY: '' }).image.enabled, false)

  assert.throws(() => config({ IMAGE_API_URL: 'ftp://images.example.com' }), ConfigError)
  assert.throws(() => config({ IMAGE_API_URL: 'not-a-url' }), ConfigError)
})

test('imageFromResponse reads base64 and url shapes and refuses the rest', () => {
  const b64 = imageFromResponse({ data: [{ b64_json: Buffer.from([0xff, 0xd8, 0xff, 0x00]).toString('base64') }] })
  assert.equal(b64.ok, true)
  assert.deepEqual([...b64.bytes], [0xff, 0xd8, 0xff, 0x00])

  const url = imageFromResponse({ data: [{ url: 'https://cdn.example.com/a.jpg' }] })
  assert.equal(url.ok, true)
  assert.equal(url.bytes, null)
  assert.equal(url.url, 'https://cdn.example.com/a.jpg')

  // A provider URL that is not http(s) is not something the runner should fetch.
  assert.equal(imageFromResponse({ data: [{ url: 'file:///etc/passwd' }] }).ok, false)
  assert.equal(imageFromResponse({ data: [] }).ok, false)
  assert.equal(imageFromResponse({}).ok, false)
})

test('IMAGE_API_KEY is treated as a secret: never inherited by the Hermes child', () => {
  const env = childEnv({ ...baseEnv, IMAGE_API_KEY: 'image-secret', PATH: '/bin' })
  assert.equal(env.IMAGE_API_KEY, undefined)
  assert.equal(env.RUNNER_TOKEN, undefined)
  assert.equal(env.RUNNER_HERMES_KEY, undefined)
  assert.equal(env.PATH, '/bin')
})
