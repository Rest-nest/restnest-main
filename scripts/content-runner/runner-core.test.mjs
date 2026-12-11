import assert from 'node:assert/strict'
import test from 'node:test'
import { buildGenerationPayload } from '../../worker/src/content-automation.mjs'
import {
  ConfigError,
  DEFAULT_API_ORIGIN,
  DEFAULT_HERMES_MODEL,
  DEFAULT_HERMES_URL,
  backoffMs,
  buildHermesInvocation,
  childEnv,
  contentFromResponse,
  describeEmptyResponse,
  describeErrorCause,
  flattenMessages,
  formatLine,
  hostOf,
  inspectModelCatalogue,
  isHttpRetryable,
  modelsUrlOf,
  parseArgs,
  readConfig,
  redact,
  resolveHermesModel,
  shouldLogIdle,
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

test('arguments are narrow and --max-jobs is bounded', () => {
  assert.deepEqual(parseArgs(['--once']), { once: true, selfTest: false, help: false, maxJobs: null })
  assert.equal(parseArgs(['--max-jobs', '3']).maxJobs, 3)
  assert.equal(parseArgs(['--max-jobs=2']).maxJobs, 2)
  assert.equal(parseArgs(['--self-test']).selfTest, true)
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
    RUNNER_MODE: 'cli',
  })
  assert.equal(env.RUNNER_TOKEN, undefined)
  assert.equal(env.RUNNER_HERMES_KEY, undefined)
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
