// Pure parts of the content runner (scripts/content-runner/run-drafts.mjs).
//
// Everything that decides *what the runner does* lives here so it is covered by
// node --test without touching D1, Hermes, or the queue:
//
//   node --test scripts/content-runner/runner-core.test.mjs
//
// The runner holds two secrets -- the Worker runner token and, in http mode, the
// Hermes API key. Both arrive through the environment from a root-owned
// EnvironmentFile that the operator types in once (install-runner.sh). Nothing
// here reads a credential file, and nothing logs a credential: redact() runs over
// every message that could carry stderr or an upstream body.

/** The only origin the runner talks to unless an operator overrides it. */
export const DEFAULT_API_ORIGIN = 'https://staging.restnest.ca'

/**
 * Where Hermes is actually reachable as an OpenAI-compatible API on this box.
 *
 * The dashboard server (127.0.0.1:57427) has no completions route -- its own
 * /openapi.json lists 358 paths and none of them take a prompt; the webapp drives
 * the agent over /ws. The OpenAI-compatible surface is `hermes proxy start`
 * (`hermes proxy --help`: "Run a local HTTP server that forwards OpenAI-compatible
 * requests to an OAuth-authenticated provider"), which listens on 127.0.0.1:8645/v1
 * and attaches the hermes account's real credential to whatever bearer token the
 * client sends. So http mode points at the proxy, and the key is a formality whose
 * only job is to exist in the Authorization header.
 *
 * Verified on the box 2026-12-04: /v1/models answered the upstream catalogue
 * (416 ids, `qwen/qwen4-35b-a3b`, `google/gemini-4-hydrogen`,
 * `anthropic/claude-fable-5.2:batch`, ...) and the start banner printed
 * "Use any bearer token in the client".
 */
export const DEFAULT_HERMES_URL = 'http://127.0.0.1:8645/v1/chat/completions'

/**
 * An upstream model id, not the Worker's `hermes-agent` label. buildGenerationPayload
 * puts DEFAULT_MODEL in the payload as a persona name (content-automation.mjs:27) and
 * no code path varies it, so the proxy would reject it; the runner's own setting wins.
 *
 * The default is a *free-path* id because that is the only kind this account can
 * spend today. Measured 2026-12-04: `POST /v1/chat/completions` with the paid id
 * `qwen/qwen4-35b-a3b` returned 404 `insufficient_credits_for_paid` -- "your account
 * balance is too low to use paid models" -- while `upstage/solar-mini-4-5:free`
 * answered 200 with `usage.cost = 0` and a draft that passed `parseDraft` and
 * `validateDraft`. Of the 416 catalogue entries, exactly two had zero-priced
 * prompt and completion. Paid ids are still fine here once credits are added;
 * `selfTest` warns rather than fails when the chosen id is priced.
 */
export const DEFAULT_HERMES_MODEL = 'upstage/solar-mini-4-5:free'

/**
 * Production guard. restnest.ca and staging.restnest.ca are different D1 bases,
 * but a copied env file would point a runner at live content, and a runner writes
 * blog_posts rows. Production needs a deliberate, explicit opt-in. The two extra
 * entries are the phase-7 production surface: content.restnest.ca is the D-022
 * hostname for the prod Worker, and restnest-prod-api.restnest.workers.dev is the
 * deploy preview of the same Worker, which the runner may be pointed at during a
 * rehearsal before the DNS record exists.
 */
export const PRODUCTION_HOSTS = ['restnest.ca', 'www.restnest.ca', 'content.restnest.ca', 'restnest-prod-api.restnest.workers.dev']

export class ConfigError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ConfigError'
  }
}

export const USAGE = `restnest content runner

  run-drafts.mjs [--once] [--max-jobs N] [--self-test] [--help]

  --once       claim at most one job cycle, then exit (useful under a timer)
  --max-jobs   jobs to process per tick (1-5, default 1)
  --self-test  validate config, Hermes and Worker reachability without claiming
  --topic-gen-once  run the weekly topic-generation step now (any day), then exit
  --help       print this text

Environment (see install-runner.sh, which prompts for the secrets):
  RUNNER_TOKEN                   bearer token matching the Worker's HUDS_RUNNER_TOKEN
  RUNNER_MODE                    'http' (default) or 'cli'
  RUNNER_API_ORIGIN              default ${DEFAULT_API_ORIGIN}
  RUNNER_HERMES_URL              http mode only, default ${DEFAULT_HERMES_URL}
  RUNNER_HERMES_KEY              http mode only; the Hermes proxy accepts any value
  RUNNER_HERMES_MODEL            upstream model id for the proxy, default ${DEFAULT_HERMES_MODEL}
  RUNNER_HERMES_BIN              cli mode only, default /home/hermes/.local/bin/hermes
  RUNNER_POLL_SECONDS            idle wait between claims (default 20)
  RUNNER_CLAIM_TIMEOUT_MS        ceiling for a claim round trip (default 10000)
  RUNNER_TRANSPORT_CONNECT_TIMEOUT_MS  socket phase of a Worker round trip (default 4000)
  RUNNER_ALLOW_PRODUCTION_ORIGIN must be '1' to point at restnest.ca
  PUBLISH_PER_DAY                at most this many posts go live per day (default 1)
  TOPIC_GEN_ENABLED              '0' turns the Monday topic generation off (default on)
  TOPIC_GEN_WEEKLY_TARGET        topics to generate per week (default 5, max 10)

Publication (optional; the publication step is disabled until both SUPABASE
variables are set, and both must be set together):
  SUPABASE_URL                   Supabase REST base, e.g. https://supabase.restnest.ca
                                 (https is enforced -- the service key never travels
                                 the loopback HTTP path)
  SUPABASE_SERVICE_ROLE_KEY      service-role key the runner writes blog_posts with
                                 (never logged; the Worker never holds it)
  RUNNER_PUBLICATION_TIMEOUT_MS  ceiling for one publish round trip (default 30000)

Cover images (optional; the cover step is disabled until IMAGE_API_URL is set):
  IMAGE_API_URL                  OpenAI-compatible image generations endpoint, e.g.
                                 https://api.example.com/v1/images/generations
  IMAGE_API_KEY                  bearer key for that endpoint (never logged)
  IMAGE_MODEL                    model id to send, e.g. gpt-image-1
  IMAGE_SIZE                     '1536x1024' by default; must be one the provider accepts
  IMAGE_TIMEOUT_MS               ceiling for one generation (default 240000)
`

export function parseArgs(argv = []) {
  const out = { once: false, selfTest: false, topicGenOnce: false, help: false, maxJobs: null }
  let index = 0
  while (index < argv.length) {
    const arg = argv[index]
    if (arg === '--once') out.once = true
    else if (arg === '--self-test') out.selfTest = true
    else if (arg === '--topic-gen-once') out.topicGenOnce = true
    else if (arg === '--help' || arg === '-h') out.help = true
    else if (arg === '--max-jobs') {
      out.maxJobs = Number(argv[index + 1])
      index += 1
    } else if (arg.startsWith('--max-jobs=')) {
      out.maxJobs = Number(arg.slice('--max-jobs='.length))
    } else {
      throw new ConfigError(`Unknown argument: ${arg}`)
    }
    index += 1
  }
  if (out.maxJobs !== null && (!Number.isFinite(out.maxJobs) || out.maxJobs < 1 || out.maxJobs > 5)) {
    throw new ConfigError('--max-jobs must be between 1 and 5')
  }
  return out
}

function clampNumber(value, fallback, min, max) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.floor(parsed)))
}

export function hostOf(origin) {
  try {
    return new URL(origin).hostname.toLowerCase()
  } catch {
    return ''
  }
}

/**
 * Everything the loop needs, validated once at startup so a misconfiguration
 * fails loudly in the journal instead of after the first claim.
 */
export function readConfig(env = process.env) {
  const apiOrigin = String(env.RUNNER_API_ORIGIN || DEFAULT_API_ORIGIN).replace(/\/+$/, '')
  if (!/^https?:\/\//.test(apiOrigin)) throw new ConfigError(`RUNNER_API_ORIGIN is not an http(s) origin: ${apiOrigin}`)

  const host = hostOf(apiOrigin)
  if (!host) throw new ConfigError(`RUNNER_API_ORIGIN has no host: ${apiOrigin}`)
  const production = PRODUCTION_HOSTS.includes(host)
  if (production && env.RUNNER_ALLOW_PRODUCTION_ORIGIN !== '1') {
    throw new ConfigError(
      `RUNNER_API_ORIGIN points at production (${host}). A runner writes blog_posts rows, so production needs `
      + 'RUNNER_ALLOW_PRODUCTION_ORIGIN=1 and written approval.',
    )
  }

  const token = String(env.RUNNER_TOKEN || '').trim()
  if (!token) throw new ConfigError('RUNNER_TOKEN is not set (it must equal the Worker secret HUDS_RUNNER_TOKEN)')

  const mode = String(env.RUNNER_MODE || 'http').trim().toLowerCase()
  if (mode !== 'cli' && mode !== 'http') throw new ConfigError(`RUNNER_MODE must be 'cli' or 'http', got "${mode}"`)

  const workDir = String(env.RUNNER_WORK_DIR || '/var/lib/restnest-content-runner')

  const config = {
    apiOrigin,
    host,
    production,
    token,
    mode,
    pollSeconds: clampNumber(env.RUNNER_POLL_SECONDS, 20, 2, 900),
    maxJobs: clampNumber(env.RUNNER_MAX_JOBS, 1, 1, 5),
    timeoutMs: clampNumber(env.RUNNER_HERMES_TIMEOUT_MS, 420_000, 15_000, 1_800_000),
    reportTimeoutMs: clampNumber(env.RUNNER_REPORT_TIMEOUT_MS, 30_000, 5_000, 120_000),
    // A claim is a read plus one guarded UPDATE; the Worker answers a healthy one in
    // milliseconds, so the ceiling is short on purpose. It was safe to lower only once
    // 65ae5f8 stopped counting an attempt for a claim whose response never arrived --
    // before that, a 10 s ceiling on a 20 s poll would have spent a topic's three
    // attempts on transport inside a minute. The report keeps its 30 s because losing a
    // report really does cost a finished draft: only the stale-claim reaper brings the
    // job back, up to 900 s later.
    claimTimeoutMs: clampNumber(env.RUNNER_CLAIM_TIMEOUT_MS, 10_000, 2_000, 60_000),
    // The socket phase of a Worker round trip, measured on the request itself rather than
    // by a probe fired afterwards (worker-transport.mjs). 4 s is roughly 300x the healthy
    // p50 measured on this path on 2026-12-13 -- dns 8-27ms, connect 12-33ms, tls 24-48ms
    // over three real requests -- and still far under the claim ceiling it sits inside, so
    // it fires only when a socket is genuinely not coming. It covers TLS as well as TCP;
    // `timedOutPhase` in the journal says which of the two stopped.
    connectTimeoutMs: clampNumber(env.RUNNER_TRANSPORT_CONNECT_TIMEOUT_MS, 4_000, 500, 30_000),
    workDir,
    usageDir: `${workDir.replace(/\/+$/, '')}/usage`,
    cli: {
      bin: String(env.RUNNER_HERMES_BIN || '/home/hermes/.local/bin/hermes'),
      ignoreRules: env.RUNNER_HERMES_IGNORE_RULES !== '0',
      toolsets: String(env.RUNNER_HERMES_TOOLSETS || '').trim(),
      acceptHooks: env.RUNNER_HERMES_ACCEPT_HOOKS === '1',
      model: String(env.RUNNER_HERMES_MODEL || '').trim(),
    },
    http: {
      url: String(env.RUNNER_HERMES_URL || DEFAULT_HERMES_URL),
      key: String(env.RUNNER_HERMES_KEY || '').trim(),
      model: String(env.RUNNER_HERMES_MODEL || DEFAULT_HERMES_MODEL).trim(),
      sessionPrefix: String(env.RUNNER_HERMES_SESSION_PREFIX || 'restnest-content'),
    },
  }

  // The cover step is opt-in at the environment level: no IMAGE_API_URL means no
  // image request is ever made, and the Worker's property-photography fallback is
  // what every article keeps. The brand allows generated Journal covers only under
  // its art direction, which the Worker's cover_brief already encodes -- the runner
  // just forwards that prompt and uploads the bytes.
  const imageUrl = String(env.IMAGE_API_URL || '').trim()
  config.image = {
    url: imageUrl.replace(/\/+$/, ''),
    key: String(env.IMAGE_API_KEY || '').trim(),
    model: String(env.IMAGE_MODEL || '').trim(),
    size: String(env.IMAGE_SIZE || '1536x1024').trim(),
    timeoutMs: clampNumber(env.IMAGE_TIMEOUT_MS, 240_000, 15_000, 1_800_000),
    enabled: imageUrl !== '',
  }
  if (config.image.enabled && !/^https?:\/\//.test(config.image.url)) {
    throw new ConfigError(`IMAGE_API_URL is not an http(s) origin: ${config.image.url}`)
  }

  // The publication step is the phase-7 Supabase bridge: the Worker claims a
  // publish, computes the full blog_posts row, and this process writes it with
  // the service-role key it alone holds (D-020). Both halves or neither -- a
  // half-set configuration is a typo, not a state to run in -- and https is
  // enforced because the service key must never travel the loopback HTTP path.
  const supabaseUrl = String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '')
  const supabaseKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if ((supabaseUrl === '') !== (supabaseKey === '')) {
    throw new ConfigError('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set together, or not at all')
  }
  if (supabaseUrl && !/^https:\/\//.test(supabaseUrl)) {
    throw new ConfigError(`SUPABASE_URL must be https (the service key never travels http): ${supabaseUrl}`)
  }
  config.publication = {
    enabled: supabaseUrl !== '',
    supabaseUrl,
    serviceRoleKey: supabaseKey,
    timeoutMs: clampNumber(env.RUNNER_PUBLICATION_TIMEOUT_MS, 30_000, 5_000, 120_000),
  }

  // Autopilot pacing: at most PUBLISH_PER_DAY posts go live per calendar day,
  // whatever the queue holds. A weekly batch of five therefore drains one a
  // day -- steady, human-looking publication instead of a Monday burst. The
  // runner checks the day's Supabase count before every publication claim and
  // holds the queue when the limit is reached.
  config.publishPerDay = clampNumber(env.PUBLISH_PER_DAY, 1, 1, 10)

  // The Monday topic generation (weekly-topics.mjs). On by default: the
  // per-ISO-week marker file makes it idempotent, and the Worker's ingest
  // dedupes on title, so a repeat can only ever skip.
  config.topicGen = {
    enabled: String(env.TOPIC_GEN_ENABLED ?? '').trim() !== '0',
    weeklyTarget: clampNumber(env.TOPIC_GEN_WEEKLY_TARGET, 5, 1, 10),
  }

  if (mode === 'http' && !config.http.key) {
    throw new ConfigError('RUNNER_MODE=http needs RUNNER_HERMES_KEY (the Hermes API server key)')
  }
  return config
}

/**
 * The Worker's system+user pair flattened into the single string `hermes -z`
 * expects. Kept verbatim -- the prompt is versioned in content-automation.mjs and
 * covered by worker/scripts/content-automation.test.mjs, so the runner must not
 * paraphrase it.
 */
export function flattenMessages(messages = []) {
  return messages
    .filter((message) => message && typeof message.content === 'string' && message.content.trim() !== '')
    .map((message) => (message.role === 'system' ? message.content.trim() : `## Brief\n${message.content.trim()}`))
    .join('\n\n')
}

/**
 * `hermes -z` is the documented scripting interface: one prompt, and stdout is
 * only the final response text. --ignore-rules keeps this box's AGENTS.md, memory
 * and skills out of a customer-facing article; --in puts any incidental file
 * writes in a scratch directory the runner owns.
 */
export function buildHermesInvocation({ config, prompt, jobId, attempt = 1 }) {
  const args = []
  if (config.cli.ignoreRules) args.push('--ignore-rules')
  if (config.cli.acceptHooks) args.push('--accept-hooks')
  if (config.cli.toolsets) args.push('--toolsets', config.cli.toolsets)
  if (config.cli.model) args.push('--model', config.cli.model)
  args.push('--in', config.workDir, '--usage-file', usageFilePath(config, jobId, attempt))
  args.push('-z', prompt)
  return { bin: config.cli.bin, args, usageFile: usageFilePath(config, jobId, attempt) }
}

export function usageFilePath(config, jobId, attempt = 1) {
  return `${config.usageDir}/${String(jobId).replace(/[^A-Za-z0-9_-]/g, '')}-attempt-${attempt}.json`
}

/**
 * Which model an http request names.
 *
 * The Worker's payload always carries `hermes-agent` (its DEFAULT_MODEL, a persona
 * label no caller varies), and the proxy resolves upstream model ids instead, so the
 * runner's setting wins and the payload only backstops an empty one. Reporting then
 * stores whatever the response echoes, which is the model that really wrote the draft.
 */
export function resolveHermesModel({ config, payload = {} }) {
  const configured = String(config?.http?.model || '').trim()
  if (configured) return configured
  const fromPayload = String(payload?.model || '').trim()
  return fromPayload && fromPayload !== 'hermes-agent' ? fromPayload : DEFAULT_HERMES_MODEL
}

/**
 * The catalogue endpoint that sits beside a completions URL, used by the self test:
 * GET /v1/models proves the proxy is up and authenticated-enough without spending a
 * completion. Anything that is not a URL returns '' rather than a guess.
 */
export function modelsUrlOf(completionsUrl) {
  try {
    const url = new URL(String(completionsUrl))
    const base = url.pathname.replace(/\/chat\/completions\/?$/, '')
    return `${url.origin}${base || '/v1'}/models`
  } catch {
    return ''
  }
}

/**
 * What the self test can learn from a catalogue it has already fetched, at no
 * extra cost: is the configured id actually offered, and does it cost money?
 *
 * The second question is not decoration. The proxy answers a priced id with
 * `404 insufficient_credits_for_paid` when the account has no balance, and the
 * runner's own retry budget then burns the job's three attempts on a message no
 * one can act on. Finding out at install time, from the same response, is worth
 * the comparison. `paid` is null when the catalogue carries no usable pricing,
 * so an absent field never reads as "free".
 */
export function inspectModelCatalogue({ models, model }) {
  const wanted = String(model ?? '').trim()
  const entries = Array.isArray(models) ? models : []
  const found = entries.find((entry) => String(entry?.id ?? '').trim() === wanted) ?? null
  const price = (value) => {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  // undefined means the catalogue said nothing about price; 0 means it said free.
  // Conflating them would let an entry with no pricing field claim the free path.
  const cost = (entry) => {
    const prompt = price(entry?.pricing?.prompt)
    const completion = price(entry?.pricing?.completion)
    if (prompt === null && completion === null) return undefined
    return (prompt ?? 0) + (completion ?? 0)
  }
  const foundCost = found ? cost(found) : undefined
  const paid = found && foundCost !== undefined ? foundCost > 0 : null
  // Named in the failure text, because "model not offered" is only actionable if the
  // operator can see what *is* free.
  const free = entries.filter((entry) => cost(entry) === 0).map((entry) => String(entry.id)).slice(0, 5)
  return { model: wanted, present: Boolean(found), offered: entries.length, paid, free }
}

/**
 * Explain an answer that carried no text, because the two causes need opposite
 * fixes and the panel only sees `last_error`.
 *
 * A reasoning model that spends the whole budget thinking returns
 * `finish_reason: "length"` with `content: null` and the thinking in
 * `reasoning_content` -- measured on `stepfun/step-3.7-flash:free` 2026-12-04.
 * Raising max_tokens helps there; truncation of a real answer needs the same
 * knob; anything else is a contract change on the provider side and should say
 * so plainly.
 */
export function describeEmptyResponse(payload) {
  const choice = Array.isArray(payload?.choices) ? payload.choices[0] : null
  const message = choice?.message ?? choice
  const reasoning = String(message?.reasoning_content ?? message?.reasoning ?? '').trim()
  const finish = String(choice?.finish_reason ?? '')
  if (finish === 'length' && reasoning) {
    return 'the model spent the whole token budget reasoning and sent no final content; raise max_tokens or pick a model that does not reason'
  }
  if (finish === 'length') return 'the answer was cut off at max_tokens before any content arrived'
  if (reasoning) return 'the model returned reasoning only; no content field arrived'
  return 'the response carried no content field'
}

/**
 * Read the OpenAI-shaped answer the Hermes API server returns, tolerating the
 * Responses-style `output_text` and a content array of parts. Returns '' rather
 * than guessing: an empty answer fails the job, and the Worker puts the reason on
 * the queue row for a human to read.
 */
export function contentFromResponse(payload) {
  if (!payload || typeof payload !== 'object') return ''
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : null
  const message = choice?.message ?? choice
  const content = message?.content ?? (typeof choice?.text === 'string' ? choice.text : undefined)
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text ?? ''))
      .filter(Boolean)
      .join('\n')
  }
  if (typeof payload.output_text === 'string') return payload.output_text
  if (typeof payload.content === 'string') return payload.content
  return ''
}

/**
 * Pull cover bytes or a URL out of an OpenAI-compatible image generation answer.
 * The two shapes providers actually send: base64 inline (`data[0].b64_json`) or a
 * hosted URL (`data[0].url`). Anything else is a failure rather than a guess, and
 * the caller treats a cover failure as non-fatal -- the article keeps its property
 * photography fallback.
 */
export function imageFromResponse(payload) {
  const first = Array.isArray(payload?.data) ? payload.data[0] : null
  if (!first || typeof first !== 'object') return { ok: false, error: 'the provider answer carried no image' }
  if (typeof first.b64_json === 'string' && first.b64_json.trim() !== '') {
    try {
      const bytes = Buffer.from(first.b64_json.trim(), 'base64')
      if (bytes.length === 0) return { ok: false, error: 'the provider image decoded to zero bytes' }
      return { ok: true, bytes, url: null }
    } catch {
      return { ok: false, error: 'the provider image b64_json did not decode' }
    }
  }
  if (typeof first.url === 'string' && /^https?:\/\//i.test(first.url.trim())) {
    return { ok: true, bytes: null, url: first.url.trim() }
  }
  return { ok: false, error: 'the provider answer carried neither b64_json nor an http(s) url' }
}

/** Hermes' --usage-file keys are not a published contract, so read the common shapes. */
export function usageFromReport(report) {
  if (!report || typeof report !== 'object') return { token_usage: 0, estimated_cost: 0, model: null }
  const tokens = report.tokens ?? report.usage ?? {}
  const tokenUsage = Number(
    report.total_tokens ?? report.token_count ?? tokens.total ?? tokens.total_tokens
    ?? ((Number(tokens.input) || 0) + (Number(tokens.output) || 0)) ?? 0,
  )
  const cost = Number(report.cost_usd ?? report.estimated_cost ?? report.cost ?? report.total_cost ?? 0)
  return {
    token_usage: Number.isFinite(tokenUsage) && tokenUsage > 0 ? Math.floor(tokenUsage) : 0,
    estimated_cost: Number.isFinite(cost) && cost > 0 ? cost : 0,
    model: typeof report.model === 'string' ? report.model.slice(0, 120) : null,
  }
}

/**
 * Environment keys that are credentials rather than configuration.
 */
export const SECRET_ENV_KEYS = ['RUNNER_TOKEN', 'RUNNER_HERMES_KEY', 'IMAGE_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY']

/**
 * The Hermes child must not inherit the queue's write credentials. An agent with
 * tool access has no reason to hold a token that can post drafts or a Supabase
 * key that can write the live blog, and a prompt injection in a research source
 * should not be able to reach either.
 */
export function childEnv(env = process.env) {
  const out = {}
  for (const [key, value] of Object.entries(env)) {
    if (SECRET_ENV_KEYS.includes(key)) continue
    out[key] = value
  }
  return out
}

/** Retry spacing for the Worker round trips, not for the model. */
export function backoffMs(attempt, base = 1000, ceiling = 30_000) {
  const exp = Math.max(0, Math.floor(Number(attempt) || 1) - 1)
  return Math.min(ceiling, base * 2 ** Math.min(exp, 14))
}

/**
 * Secrets must not escape through a stack trace, an upstream error body, or
 * Hermes' stderr echoing the command line. Applied to every logged string.
 */
export function redact(value, secrets = []) {
  let out = String(value ?? '')
  for (const secret of secrets) {
    const clean = String(secret ?? '')
    if (clean.length < 4) continue
    out = out.split(clean).join('[redacted]')
  }
  return out
}

/** Fields are printed as key="value" so the journal stays grep-able. */
export function formatLine(level, event, fields = {}) {
  const parts = Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key}=${typeof value === 'string' && /[\s"]/.test(value) ? `"${value.replace(/"/g, "'")}"` : String(value)}`)
  return [new Date().toISOString(), level, event, ...parts].filter(Boolean).join(' ')
}

export function isHttpRetryable(status) {
  return status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504
}

/**
 * The transport reason behind a failed fetch.
 *
 * Node reports every unreachable or aborted round trip as `TypeError: fetch failed`, and
 * puts everything useful one level down in `.cause`: an `AbortError` when our own timer
 * fired, a syscall error carrying `ETIMEDOUT` / `ECONNRESET` / `EPIPE` when a socket died,
 * an `AggregateError` of `EAI_AGAIN` when the resolver never answered. The journal used to
 * carry only the two messages node allows -- "fetch failed" and "This operation was
 * aborted" -- which cannot separate a dead path from a slow Worker, and those need opposite
 * fixes. Reads the chain up to three levels and never invents a cause: '' when there is
 * nothing to report.
 *
 * No credential can appear here. The chain is socket-level, and the caller redacts again.
 */
export function describeErrorCause(error, { max = 180 } = {}) {
  const steps = []
  // With no cause underneath, the error itself is the whole story -- and its `name` is the
  // part worth having, because `AbortError` says our ceiling fired while `TypeError` says
  // the socket did.
  let node = error?.cause ?? error
  for (let depth = 0; node && depth < 3; depth += 1) {
    if (typeof node === 'string') {
      if (node.trim()) steps.push(node.trim())
      break
    }
    const codes = Array.isArray(node.errors)
      ? node.errors.map((inner) => String(inner?.code ?? inner?.name ?? '')).filter(Boolean).slice(0, 3).join(',')
      : ''
    const message = String(node.message ?? '').trim()
    const name = String(node.name ?? '').trim()
    const code = String(node.code ?? '').trim()
    // The message usually carries the syscall and the address ("connect ETIMEDOUT
    // 104.21.81.117:443"), so it leads; name and code only add themselves when the message
    // did not already say them.
    let step = message || name || code
    if (codes && !step.includes(codes)) step = `${step} [${codes}]`
    if (code && !step.includes(code)) step = `${step} ${code}`
    if (name && name !== 'Error' && !step.includes(name)) step = `${name} ${step}`
    if (step.trim()) steps.push(step.trim())
    node = node.cause
  }
  return steps.join(' <- ').slice(0, max)
}

/**
 * Socket timings as one journal field, in the order the path spends them: name resolution,
 * TCP, TLS, then the wait for the first byte. Fields a probe never reached are absent
 * rather than zero, so `dns=4ms connect=2998ms` reads as a connect problem and
 * `dns=4ms connect=31ms tls=44ms ttfb=30012ms` reads as one on the far side.
 *
 * Two address fields, and they answer different questions:
 *
 *   `via=`  the DNS answer list, as the resolver returned it. Only the socket probe sets
 *           it, and it is the list rather than one address because "which of these did we
 *           get" is not the question there -- "what did the resolver hand back" is.
 *   `peer=` `<family>/<address>` of the socket a request actually landed on. Set by the
 *           real request and by the probe once it connects.
 *
 * `peer=` exists because the runner resolves staging.restnest.ca on its own, independently
 * of the nginx IPv4 pin: measured 2026-12-13, `dns.getDefaultResultOrder()` is `verbatim`,
 * `getent ahosts` lists the two AAAA records first, and three real requests all landed on
 * IPv6. Before this field the journal could not say which family a stall used, and a
 * family attribution is the difference between "the path is lossy" and "the path is lossy
 * over IPv6", which have different fixes.
 */
export function transportField(timings = {}) {
  const order = [['dns', 'dns'], ['connect', 'connect'], ['tls', 'tls'], ['ttfb', 'ttfb'], ['total', 'total']]
  const parts = []
  for (const [key, label] of order) {
    const value = Number(timings[key])
    if (Number.isFinite(value)) parts.push(`${label}=${Math.max(0, Math.round(value))}ms`)
  }
  const address = String(timings.address ?? '').trim()
  if (address) parts.push(`via=${address.replace(/[\s"]/g, '')}`)
  const peer = String(timings.peer ?? '').trim()
  if (peer) parts.push(`peer=${peer.replace(/[\s"]/g, '')}`)
  return parts.join(' ')
}

/**
 * Whether a failed Worker round trip earns one immediate retry on a fresh socket.
 *
 * Only a *fast* failure does. Measured 2026-12-13 13:53 UTC: a claim failed with
 * `read ECONNRESET` after 517 ms while a fresh-socket probe of the same path took 365 ms
 * total -- the connection was dead, the path was not, and a second attempt on a new socket
 * is the right answer. A failure that ate most of the ceiling is the opposite case: the
 * path was slow or gone, and retrying doubles the stall instead of ending it. Half the
 * ceiling is the line, and it is a judgement rather than a measurement -- nothing in the
 * journal separates "dead socket" from "slow path" at any other threshold.
 *
 * Repeating a claim is safe even when the first attempt reached the Worker: the Worker
 * marks the job running at claim time, so a lost response cannot produce a second
 * generation of the same topic. 65ae5f8 already stopped counting an attempt for a claim
 * whose response never arrived; this is the other half of that decision.
 *
 * `attempt` counts the attempts already made, so the default `maxAttempts: 2` allows
 * exactly one retry. A caller that wants none passes `maxAttempts: 1`.
 */
export function shouldRetryTransport({ elapsedMs, ceilingMs, attempt = 1, maxAttempts = 2 } = {}) {
  if (Number(attempt) >= Number(maxAttempts)) return false
  const spent = Number(elapsedMs)
  const allowed = Number(ceilingMs)
  if (!Number.isFinite(spent) || !Number.isFinite(allowed) || allowed <= 0) return false
  return spent >= 0 && spent <= allowed / 2
}

/**
 * Whether an idle poll earns a journal line.
 *
 * A runner that claims nothing is doing its job, and one line every 20 s is 4,300 lines a
 * day of nothing happening. The opposite failure is what this exists for: 2026-12-10 had
 * the queue report `queued` rows and hand out nothing, and `tick()` dropped the reason, so
 * the journal stayed silent through all of it. Hence -- announce a state change, keep
 * saying it at a slow cadence, and never throttle the one reason that means work exists
 * and is not being handed out.
 */
export function shouldLogIdle({ reason, previousReason = null, sinceLastMs = null, queued = 0, everyMs = 300_000 } = {}) {
  const clean = String(reason ?? '').trim()
  if (!clean || clean === 'processed') return false
  // `claim_taken` and `retired_exhausted` both mean a row is waiting and nobody got it.
  // With one runner on one queue that should not happen while the queue is healthy, so
  // every instance is worth reading, not one per five minutes.
  if (Number(queued) > 0 && clean !== 'queue_empty') return true
  if (clean !== String(previousReason ?? '')) return true
  return !Number.isFinite(Number(sinceLastMs)) || Number(sinceLastMs) >= everyMs
}
