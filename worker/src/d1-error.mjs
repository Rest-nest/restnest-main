// What a D1 failure means, and how the Worker is allowed to say so.
//
// On 2026-12-13 every public D1 read on staging returned `500 {"error":"query_failed"}`
// from about 00:11 to 00:21 CET and then recovered on its own, with nothing deployed and
// nothing changed in between (KNOWN_ISSUES.md section 7b; the full exclusion list is in
// task #108). The diagnosis was a self-clearing D1 daily-limit event, and it stayed a
// diagnosis rather than a measurement because two layers threw the evidence away:
// `adapter.ts` turned whatever D1 said into `new Error('D1 query failed')`, and
// `public-rows.mjs` turned that into a fixed body with no message at all. Over-limit and
// dropped-table were therefore the same string to anyone without the Cloudflare token.
//
// What Cloudflare documents: the failure surfaces as an error of the shape
// `D1_ERROR: Your account has exceeded D1's free tier daily row read limit.` (and the
// write equivalent), enforced on the Workers Free plan since 2026-09-01, with the daily
// counters resetting at midnight UTC. The free tier is 5,000,000 rows read and 100,000
// rows written per day. No HTTP status code and no numeric error code are documented for
// it, so nothing in this file claims one -- the 503 below is our own choice, not a
// platform contract.
//
// The classifier fails closed on purpose, and that is the load-bearing decision here.
// Matching too little leaves today's behaviour in place: a 500 that now at least carries
// the real D1 text, because the adapter stops discarding it. Matching too much would turn
// a genuine defect -- a missing table, a renamed column -- into a 503 that says "try
// later", which is worse than the bug, because it hides something that will not fix
// itself. A storage-limit failure is deliberately *not* in the list either: storage does
// not reset at midnight UTC, so a `Retry-After` there would be a lie and a 503 would
// invite a client to retry forever.

/** The code a daily-limit failure reports. Distinct from `query_failed` by design. */
export const D1_LIMIT_ERROR_CODE = 'database_limit_exceeded'

/**
 * `Retry-After` for that code, in seconds. 60 is a floor for a retrying client, not the
 * real reset: the documented counters reset at midnight UTC, so a limit still reported
 * after a UTC midnight boundary is a different problem and must not be answered by
 * retrying faster.
 */
export const D1_LIMIT_RETRY_AFTER_SECONDS = 60

/**
 * The documented wordings, and nothing broader.
 *
 * Each one is a phrase Cloudflare has published, not a guess at a regex that might match.
 * `D1_ERROR` is deliberately absent: it prefixes every D1 error including the ones that
 * are our own bug, so matching it would classify a dropped table as a quota event.
 */
export const D1_LIMIT_PATTERNS = Object.freeze([
  // The sentence Cloudflare publishes, verbatim apart from the trailing period.
  /exceeded D1'?s free tier daily row (?:read|write) limit/i,
  // The same phrase with the account prefix dropped, which is what a truncated or
  // reformatted message looks like. This one subsumes the first; a test pins that, so the
  // published wording stays visible in the source instead of only implied by a substring.
  /daily rows? (?:read|written|write) limit/i,
])

/** Longest detail we keep. D1's own messages are short; this is a ceiling, not a target. */
export const D1_DETAIL_MAX_CHARS = 400

/**
 * The text of a failure, from whichever shape it arrives in.
 *
 * D1 errors reach a Worker in two ways: thrown (an `Error` whose message carries the
 * platform text) and returned (`{ success: false, error }`, where `error` has been a
 * string and an object with `message`/`code` in different versions of the runtime). Both
 * are read here rather than assuming one, because the 2026-12-13 event never produced a
 * log line that would tell us which shape it used.
 */
export function errorDetail(error) {
  if (error === null || error === undefined) return ''
  if (typeof error === 'string') return truncate(error)

  const parts = []
  const push = (value) => {
    // A numeric D1 error code is worth keeping too: it is the one field that survives a
    // reworded message, and `typeof value === 'string'` alone would drop it silently.
    if (typeof value === 'string' && value.trim()) parts.push(value.trim())
    else if (typeof value === 'number' && Number.isFinite(value)) parts.push(String(value))
  }

  push(error.message)
  const nested = error.error ?? error.detail
  if (typeof nested === 'string') {
    push(nested)
  } else if (nested !== null && typeof nested === 'object') {
    push(nested.message)
    push(nested.code)
    push(nested.error)
  }

  return truncate([...new Set(parts)].join(' | '))
}

function truncate(text) {
  return text.length > D1_DETAIL_MAX_CHARS ? `${text.slice(0, D1_DETAIL_MAX_CHARS)}…` : text
}

/**
 * `{ limit, detail }` for any thrown or returned value.
 *
 * `limit` is true only when the text matches a documented daily-limit wording. `detail`
 * is always returned, because the part that was being destroyed is the text, not the
 * classification: an unrecognised failure still becomes diagnosable once the adapter
 * stops flattening it.
 */
export function classifyD1Error(error) {
  const detail = errorDetail(error)
  const limit = D1_LIMIT_PATTERNS.some((pattern) => pattern.test(detail))
  return { limit, detail }
}

/**
 * The message the adapter throws.
 *
 * With no detail this returns exactly what it always returned (`D1 query failed`), so
 * nothing that matches on the old string changes behaviour; the detail is appended only
 * when D1 actually gave us one to keep.
 */
export function d1FailureText(operation, error) {
  const detail = errorDetail(error)
  return detail ? `D1 ${operation} failed: ${detail}` : `D1 ${operation} failed`
}

/**
 * The whole decision for a failure, as data: `null` when it is not a daily-limit failure,
 * otherwise the code, the status, the `Retry-After`, the text and the body.
 *
 * This lives here rather than in index.ts so the contract is testable in plain node
 * without a Worker runtime. index.ts keeps only the wiring — turning this into a `Response`
 * and writing the log line — which is the part that cannot be exercised offline.
 *
 * `options.detail` is the RN-S2 switch. `true` (an admin route, or any route behind a
 * session) puts what D1 said in the body; `false` (an anonymous public route) sends the
 * code alone, because the code names no table and no column and so leaks nothing, while
 * the message would.
 */
export function d1LimitFailure(error, options = {}) {
  const { limit, detail } = classifyD1Error(error)
  if (!limit) return null
  return {
    code: D1_LIMIT_ERROR_CODE,
    status: 503,
    detail,
    retryAfterSeconds: D1_LIMIT_RETRY_AFTER_SECONDS,
    body: options.detail ? { error: D1_LIMIT_ERROR_CODE, message: detail } : { error: D1_LIMIT_ERROR_CODE },
  }
}
