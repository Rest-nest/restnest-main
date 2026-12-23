import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  classifyD1Error,
  D1_DETAIL_MAX_CHARS,
  D1_LIMIT_ERROR_CODE,
  D1_LIMIT_PATTERNS,
  D1_LIMIT_RETRY_AFTER_SECONDS,
  d1FailureText,
  d1LimitFailure,
  errorDetail,
} from '../src/d1-error.mjs'

// #108, item 1. On 2026-12-13 every public D1 read on staging returned
// `500 {"error":"query_failed"}` for about ten minutes and then recovered on its own. The
// diagnosis was a self-clearing daily-limit event, and it stayed a diagnosis because two
// layers destroyed the evidence before anyone could read it: `adapter.ts` replaced whatever
// D1 said with `new Error('D1 query failed')`, and the public handlers replaced that with a
// fixed body carrying no message. Over quota and dropped table were the same string.
//
// The wording these tests are built on is the one Cloudflare publishes:
// `D1_ERROR: Your account has exceeded D1's free tier daily row read limit.` (changelog
// 2026-09-01, "D1 enforces free tier daily query limits"; free tier 5,000,000 rows read and
// 100,000 rows written per day, counters resetting at midnight UTC). Cloudflare documents
// no HTTP status and no numeric error code for it, so the 503 and the 60 below are *our*
// choice and are asserted as such — these tests do not claim a platform contract.

const ADAPTER_TS = readFileSync(new URL('../src/adapter.ts', import.meta.url), 'utf8')
const INDEX_TS = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')

const PUBLISHED_READ = `D1_ERROR: Your account has exceeded D1's free tier daily row read limit.`
const PUBLISHED_WRITE = `D1_ERROR: Your account has exceeded D1's free tier daily row write limit.`

// --- the classifier ---

test('the published wording classifies as a daily-limit failure', () => {
  for (const text of [PUBLISHED_READ, PUBLISHED_WRITE]) {
    const result = classifyD1Error(new Error(text))
    assert.equal(result.limit, true, `not recognised: ${text}`)
    assert.equal(result.detail, text, 'the detail must survive, it is what gets logged')
  }
})

test('the narrow pattern subsumes the published sentence', () => {
  // Two patterns, and the second is a substring of the first. That is deliberate — the
  // published sentence stays visible in the source rather than only implied — but it means
  // editing one without the other silently changes coverage, so the relation is pinned.
  assert.equal(D1_LIMIT_PATTERNS.length, 2, 'the pattern list changed shape; re-check each entry')
  const [published, narrow] = D1_LIMIT_PATTERNS
  for (const text of [PUBLISHED_READ, PUBLISHED_WRITE]) {
    assert.equal(published.test(text), true, `the published wording stopped matching: ${text}`)
    assert.equal(narrow.test(text), true, 'the subsuming pattern no longer subsumes it')
  }
})

test('the failures that are our own bug stay unrecognised', () => {
  // Failing closed is the load-bearing decision in this file. Each of these used to arrive
  // as `query_failed`; they must keep arriving as `query_failed`, because answering a
  // missing table with a 503 "try later" hides a defect that will never fix itself.
  for (const text of [
    'no such table: owners',
    'no such column: properties.street_address',
    'D1_ERROR: Network connection lost',
    'D1_ERROR: Internal error',
    'D1 query failed',
    'D1 statement failed',
    'D1 batch failed',
    'attempt to write a readonly database',
    'Database storage limit exceeded',
    'D1_ERROR',
    '',
  ]) {
    assert.equal(classifyD1Error(new Error(text)).limit, false, `classified as a quota event: ${text}`)
  }
})

test('a storage exhaustion is not given a Retry-After', () => {
  // Documented decision, tested so it stays one: the row counters reset at midnight UTC,
  // storage does not. A 503 + Retry-After there would be a lie and would invite a client to
  // retry forever against a condition nothing can clear.
  assert.equal(classifyD1Error(new Error('Database storage limit exceeded')).limit, false)
  assert.equal(classifyD1Error(new Error('exceeded the D1 storage limit for this database')).limit, false)
})

// --- errorDetail ---

test('errorDetail reads both shapes the runtime has used', () => {
  // Thrown (an Error whose message carries the platform text) and returned
  // (`{ success: false, error }`, where error has been a string and an object). Which shape
  // the 2026-12-13 event used was never recorded, so both are read rather than assumed.
  assert.equal(errorDetail(new Error(PUBLISHED_READ)), PUBLISHED_READ)
  assert.equal(errorDetail(PUBLISHED_READ), PUBLISHED_READ)
  assert.equal(errorDetail({ error: PUBLISHED_READ }), PUBLISHED_READ)
  assert.equal(errorDetail({ error: { message: PUBLISHED_READ, code: 10004 } }), `${PUBLISHED_READ} | 10004`)
  assert.equal(errorDetail({ error: { code: 10004 } }), '10004', 'a numeric code must survive')
  assert.equal(errorDetail({ message: '  padded  ' }), 'padded')
})

test('errorDetail returns nothing rather than inventing something', () => {
  assert.equal(errorDetail(null), '')
  assert.equal(errorDetail(undefined), '')
  assert.equal(errorDetail({}), '')
  assert.equal(errorDetail(new Error('')), '')
  assert.equal(errorDetail({ message: '   ', error: { message: '' } }), '')
})

test('errorDetail dedupes and bounds the text it keeps', () => {
  assert.equal(errorDetail({ message: 'same', error: { message: 'same' } }), 'same')
  const long = 'x'.repeat(D1_DETAIL_MAX_CHARS * 3)
  const detail = errorDetail(new Error(long))
  assert.ok(detail.length <= D1_DETAIL_MAX_CHARS + 1, `kept ${detail.length} characters`)
  assert.equal(detail.slice(0, D1_DETAIL_MAX_CHARS), long.slice(0, D1_DETAIL_MAX_CHARS))
})

// --- the adapter's message ---

test('the adapter message keeps the old string when D1 gave us nothing', () => {
  // Exact-equality on purpose: `D1 query failed` is what analytics-overview.test.mjs and
  // anything else matching on the old text expects. The detail is appended, never substituted.
  assert.equal(d1FailureText('query', undefined), 'D1 query failed')
  assert.equal(d1FailureText('query', new Error('')), 'D1 query failed')
  assert.equal(d1FailureText('query', {}), 'D1 query failed')
  assert.equal(d1FailureText('query', PUBLISHED_READ), `D1 query failed: ${PUBLISHED_READ}`)
  assert.equal(
    d1FailureText('statement', { error: 'no such table: owners' }),
    'D1 statement failed: no such table: owners',
  )
  assert.equal(d1FailureText('batch', null), 'D1 batch failed')
})

test('the adapter no longer discards result.error', () => {
  assert.equal(
    /throw new Error\('D1 (?:query|statement|batch) failed'\)/.test(ADAPTER_TS),
    false,
    'a fixed-string throw is back: it is what made the limit event unreadable',
  )
  assert.equal(
    (ADAPTER_TS.match(/d1FailureText\(/g) || []).length,
    3,
    'all three failure paths must route through d1FailureText',
  )
  assert.match(ADAPTER_TS, /import \{ d1FailureText \} from '\.\/d1-error\.mjs'/)
  // `some()` answers "did any fail"; `find()` answers "which one", and the whole point of
  // keeping the text is that the failing statement is the one carrying it.
  assert.match(ADAPTER_TS, /results\.find\(\(result\) => !result\.success\)/)
  assert.equal(/results\.some\(\(result\) => !result\.success\)/.test(ADAPTER_TS), false)
})

// --- the response decision ---

test('an unrecognised failure gets no limit response at all', () => {
  assert.equal(d1LimitFailure(new Error('no such table: owners')), null)
  assert.equal(d1LimitFailure(null), null)
  assert.equal(d1LimitFailure(undefined), null)
  assert.equal(d1LimitFailure('D1_ERROR: Internal error'), null)
})

test('the limit failure is a 503 with a Retry-After and its own code', () => {
  const failure = d1LimitFailure(new Error(PUBLISHED_READ), { detail: true })
  assert.equal(failure.code, D1_LIMIT_ERROR_CODE)
  assert.equal(failure.code, 'database_limit_exceeded', 'the code is part of the public contract now')
  assert.equal(failure.status, 503)
  assert.equal(failure.retryAfterSeconds, D1_LIMIT_RETRY_AFTER_SECONDS)
  assert.equal(failure.retryAfterSeconds, 60, 'a client-facing constant, so it is pinned too')
  assert.deepEqual(failure.body, { error: D1_LIMIT_ERROR_CODE, message: PUBLISHED_READ })
})

test('the public body carries the code and nothing D1 said', () => {
  // RN-S2 still holds: an anonymous caller learns the *class* of the problem and no schema.
  // The code names no table and no column, so it leaks nothing; the message would.
  const failure = d1LimitFailure(new Error(PUBLISHED_WRITE))
  assert.deepEqual(failure.body, { error: D1_LIMIT_ERROR_CODE })
  assert.equal('message' in failure.body, false)
  assert.match(failure.detail, /row write limit/, 'the detail is still returned — it goes to the log, not the caller')
})

test('the chain that was broken, end to end', () => {
  // What the runtime hands the adapter when the allowance is gone, and what the adapter used
  // to do with it: `new Error('D1 query failed')`, detail gone, indistinguishable from a
  // dropped table. This test is the whole regression in one place.
  const runtimeResult = { success: false, error: PUBLISHED_READ }
  const thrown = new Error(d1FailureText('query', runtimeResult.error))
  assert.match(thrown.message, /row read limit/, 'the detail was dropped again')
  const limited = d1LimitFailure(thrown, { detail: false })
  assert.equal(limited.status, 503)
  assert.deepEqual(limited.body, { error: D1_LIMIT_ERROR_CODE })

  // The same result for a dropped table must NOT take that path.
  const missing = new Error(d1FailureText('query', 'no such table: owners'))
  assert.equal(d1LimitFailure(missing, { detail: false }), null)
  assert.equal(d1LimitFailure(missing, { detail: true }), null)
})

// --- the wiring in index.ts ---

test('every public error site is guarded, and no new one can slip in unguarded', () => {
  // A count plus a shape test. Adding an eighth public route without the guard fails the
  // shape assertion; removing one fails the count and forces a re-check. Either way the
  // change cannot land silently, which is the failure mode that produced this defect.
  const lines = INDEX_TS.split('\n').filter((line) => line.includes('publicQueryError()'))
  assert.equal(lines.length, 7, 'the number of public error sites changed; re-check each one')
  for (const line of lines) {
    assert.match(
      line,
      /databaseLimitResponse\(headers, error, \{ detail: false \}\) \?\? json\(publicQueryError\(\), 500, headers\)/,
      `an unguarded public error site: ${line.trim()}`,
    )
  }
})

test('the admin sites ask for the detail and the public ones do not', () => {
  const detailTrue = (INDEX_TS.match(/databaseLimitResponse\(headers, error, \{ detail: true \}\)/g) || []).length
  const detailFalse = (INDEX_TS.match(/databaseLimitResponse\(headers, error, \{ detail: false \}\)/g) || []).length
  // 3 admin `query_failed` fallbacks + contentError(); 7 public sites + the router
  // catch-all + the 20 Owner CRM sites (the session-gated /crm/* and /admin/crm/*
  // handlers and the public /api/owner-enquiries). The last six are the Sales
  // overview and the photographer directory added with the full-journey build —
  // handleCrmOverview, handleCrmPhotographers and the four /admin/crm/photographers
  // handlers — each one re-checked to sit behind requireAdminUser or requireCrmUser.
  // Every CRM site hides the D1 detail — agents are a weaker role than admins and the
  // enquiry is anonymous — while the real text still reaches the platform log inside
  // databaseLimitResponse.
  assert.equal(detailTrue, 4, 'the admin-side call count changed; re-check that each is behind a session')
  assert.equal(detailFalse, 28, 'the public-side call count changed; re-check the guard test above')
})

test('the overview and directory handlers sit behind a session gate', () => {
  // The comment above claims each new CRM handler is gated. A comment is not a check: this
  // file exists because a claim like that went stale once already. Slice each handler out of
  // the source and assert the gate that actually runs in it.
  const names = [
    'handleCrmOverview',
    'handleCrmPhotographers',
    'handleAdminCrmPhotographers',
    'handleAdminCreateCrmPhotographer',
    'handleAdminUpdateCrmPhotographer',
    'handleAdminDeleteCrmPhotographer',
  ]
  const bodies = {}
  for (const name of names) {
    const start = INDEX_TS.indexOf(`async function ${name}(`)
    assert.notEqual(start, -1, `${name} is no longer in worker/src/index.ts`)
    const next = INDEX_TS.indexOf('\nasync function', start + 1)
    bodies[name] = INDEX_TS.slice(start, next === -1 ? undefined : next)
    assert.match(bodies[name], /^\s*const (admin|gate) = await require\w+\(context\)/m, `${name} has no session gate`)
  }
  // Who may read what: the overview names every agent in the company, so it stays admin-only
  // (the SPA hides the tab, a direct call must 403); the agent-facing directory read takes any
  // CRM session; every write needs an admin.
  assert.match(bodies.handleCrmOverview, /await requireAdminUser\(context\)/)
  assert.equal(/requireAdminUser/.test(bodies.handleCrmPhotographers), false,
    'the agent-facing read must not require an admin')
  assert.match(bodies.handleCrmPhotographers, /await requireCrmUser\(context\)/)
  for (const name of names.filter((n) => n !== 'handleCrmPhotographers')) {
    assert.match(bodies[name], /await requireAdminUser\(context\)/, `${name} must need an admin`)
  }
})

test('the router catch-all writes the log line its comment promised', () => {
  // The comment said the code "stays for the operator's own logs" and no line wrote to any
  // log, so a public route that threw left nothing behind but a bare 500.
  const router = INDEX_TS.slice(INDEX_TS.lastIndexOf("return json({ error: 'not_found' }, 404, headers)"))
  assert.match(router, /console\.error\('\[restnest\] unhandled public route error:', errorDetail\(error\)\)/)
  assert.match(router, /databaseLimitResponse\(headers, error, \{ detail: false \}\)/)
  assert.equal(/error: 'internal_error', message/.test(router), false, 'the catch-all echoes internals again')
})

test('handleAdminTables still reports no D1 detail', () => {
  // RN-S2 regression guard: the quota code may appear there, the message may not.
  const start = INDEX_TS.indexOf('async function handleAdminTables(')
  assert.ok(start > 0, 'handleAdminTables disappeared')
  const body = INDEX_TS.slice(start, INDEX_TS.indexOf('\n}\n', start))
  assert.equal(body.includes('error.message'), false, 'a failing table must not name itself')
  assert.match(body, /d1LimitFailure\(error\)/, 'the per-table catch lost the limit distinction')
  assert.match(body, /failure\.code : 'query_failed'/)
})
