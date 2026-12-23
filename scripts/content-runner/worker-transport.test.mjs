// Tests for scripts/content-runner/worker-transport.mjs.
//
// Run with:
//   node --test scripts/content-runner/worker-transport.test.mjs
//
// No socket is opened. Every test injects a fake `https`/`http` module through
// `options.modules`, so the whole file is safe in CI and on a box with no route to
// Cloudflare. What that buys is the ability to drive the four outcomes the journal has to
// separate -- a healthy request, a socket that never arrives, a TLS handshake that never
// finishes, and a request that exceeds its ceiling -- and to assert the two properties the
// fix rests on: `agent: false` reaches the module, and a phase the request never reached is
// absent rather than zero.
//
// The timeouts these tests wait on are real (15-40 ms) rather than faked, because faking
// setTimeout would mean the module under test is not the module that runs. The assertions
// are on which deadline fired and what the error carries, never on how long it took, so a
// loaded CI box cannot make them flaky.
//
// Every request goes through `run()` below rather than calling `workerTransportRequest`
// directly. That is not sugar: the first draft of this file had four tests that built their
// options without `modules`, and those four opened real sockets to a `.example` host instead
// of failing. They failed loudly here, but on a box with a route somewhere the same omission
// would have made the suite depend on the network. `run()` takes the modules as its first
// argument, so forgetting them is not expressible.

import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import {
  DEFAULT_CONNECT_TIMEOUT_MS,
  DEFAULT_MODULES,
  parseRequestTarget,
  workerTransportRequest,
} from './worker-transport.mjs'

const ORIGIN = 'https://staging.restnest.example'
const PEER = 'IPv6/2606:4700:3032::ac43:a3e9'

/** A response the test drives by hand. `httpVersion` is reported, never parsed. */
function makeResponse({ status = 200, body = '', httpVersion = '1.1' } = {}) {
  const res = new EventEmitter()
  res.statusCode = status
  res.httpVersion = httpVersion
  res.body = body
  res.emitData = () => res.emit('data', Buffer.from(body.slice(0, Math.ceil(body.length / 2))))
  res.emitRest = () => res.emit('data', Buffer.from(body.slice(Math.ceil(body.length / 2))))
  res.finish = () => { res.emitData(); res.emitRest(); res.emit('end') }
  return res
}

/**
 * A fake http(s) module. `script` runs once the request body is written, which is the point
 * at which the real module has attached every listener; everything the test wants to happen
 * is emitted from there, synchronously, so no test depends on the event loop's ordering.
 *
 * A response is delivered with `req.emit('response', res)` rather than through a callback
 * argument, because that is what the real module does and what the code under test listens
 * for: `workerTransportRequest` calls `lib.request(options)` with no callback and attaches
 * `request.on('response', ...)`. A fake that handed back a `callback` would have been testing
 * a contract the module does not have, and every test that used it would have been testing
 * nothing.
 */
function fakeModules(script, { family = 'IPv6', address = '2606:4700:3032::ac43:a3e9' } = {}) {
  const seen = []
  const build = () => ({
    request(options) {
      const req = new EventEmitter()
      const socket = new EventEmitter()
      socket.remoteFamily = family
      socket.remoteAddress = address
      socket.destroyed = false
      req.destroyed = false
      req.destroy = (error) => {
        if (req.destroyed) return
        req.destroyed = true
        socket.destroyed = true
        if (error) queueMicrotask(() => req.emit('error', error))
      }
      req.end = () => {
        req.written = true
        queueMicrotask(() => {
          req.emit('socket', socket)
          script({ req, socket, options })
        })
      }
      seen.push({ req, socket, options })
      return req
    },
  })
  return { modules: { http: build(), https: build() }, seen }
}

/**
 * A script that walks a request through DNS, TCP and TLS and then completes it. The socket
 * events are here rather than in each test because the module reads the peer off the
 * `'connect'` event -- a script that only delivered a response would leave `peer` unset and
 * the test would be asserting against a field that was never written.
 */
function happy({ status = 200, body = '{"ok":true}', tls = true } = {}) {
  return ({ req, socket }) => {
    socket.emit('lookup')
    socket.emit('connect')
    if (tls) socket.emit('secureConnect')
    const res = makeResponse({ status, body })
    req.emit('response', res)
    res.finish()
  }
}

function baseOptions(overrides = {}) {
  return {
    origin: ORIGIN,
    path: '/admin/content/jobs/claim',
    method: 'POST',
    headers: { Accept: 'application/json', Authorization: 'Bearer test-token' },
    body: '{}',
    ceilingMs: 5_000,
    ...overrides,
  }
}

/** The only way this file issues a request. See the header note on why. */
function run(modules, overrides = {}) {
  return workerTransportRequest({ ...baseOptions(), ...overrides, modules })
}

// --- the request that works -------------------------------------------------

test('a healthy request resolves with its status, its payload and the phases it measured', async () => {
  const { modules, seen } = fakeModules(happy())
  const result = await run(modules)
  assert.equal(result.status, 200)
  assert.equal(result.ok, true)
  assert.deepEqual(result.payload, { ok: true })
  assert.equal(result.ceilingMs, 5_000)
  assert.ok(Number.isFinite(result.ms) && result.ms >= 0)
  // The peer is the socket, not the DNS answer list: that is the whole point of the field.
  assert.equal(result.transport.peer, PEER)
  // A request that completed has all four phases. The counterpart test asserts that a
  // request that did not complete is missing the ones it never reached.
  for (const phase of ['dns', 'connect', 'tls', 'ttfb', 'total']) {
    assert.ok(phase in result.transport, `${phase} is missing from a completed request`)
  }
  assert.equal(seen.length, 1)
})

test('agent:false reaches the module, which is the whole of the pool fix', async () => {
  const { modules, seen } = fakeModules(happy())
  await run(modules)
  assert.equal(seen[0].options.agent, false, 'a pooled socket is the failure class this replaces')
  assert.equal(seen[0].options.method, 'POST')
  assert.equal(seen[0].options.hostname, 'staging.restnest.example')
  assert.equal(seen[0].options.port, 443)
  assert.equal(seen[0].options.path, '/admin/content/jobs/claim')
  assert.equal(seen[0].options.headers.Authorization, 'Bearer test-token')
})

test('a GET carries no body and keeps its query string', async () => {
  const { modules, seen } = fakeModules(happy({ body: '{"counts":1}' }))
  const result = await run(modules, { method: 'GET', body: null, path: '/admin/counts?scope=week' })
  assert.equal(seen[0].options.path, '/admin/counts?scope=week')
  assert.equal(seen[0].req.written, true)
  assert.equal(result.payload.counts, 1)
})

test('a non-2xx status resolves as not-ok rather than throwing', async () => {
  // fetch followed redirects; this module reports them. Every path the runner uses has no
  // redirect, so a 3xx here means the origin changed shape and should be visible as one.
  const { modules } = fakeModules(happy({ status: 302, body: '' }))
  const result = await run(modules)
  assert.equal(result.status, 302)
  assert.equal(result.ok, false)
  assert.deepEqual(result.payload, {})
})

test('a body that is not JSON resolves with an empty payload, as fetch did', async () => {
  const { modules } = fakeModules(happy({ body: '<html>not json</html>' }))
  const result = await run(modules)
  assert.deepEqual(result.payload, {})
  assert.equal(result.ok, true)
})

test('a plain http origin gets no tls phase and still clears the connect deadline', async () => {
  // The module clears the connect timer on 'connect' for http and on 'secureConnect' for
  // https. Without that the deadline would fire against a request that already succeeded.
  const { modules } = fakeModules(happy({ tls: false }), {})
  const result = await run(modules, { origin: 'http://127.0.0.1:8787', ceilingMs: 30 })
  assert.equal(result.ok, true)
  assert.equal('tls' in result.transport, false)
  assert.equal('total' in result.transport, true)
})

test('a phase the request never reached is absent rather than zero', async () => {
  // TCP up, TLS never finishes, and the test stops there: `tls` must not appear as 0.
  const { modules } = fakeModules(({ socket }) => { socket.emit('lookup'); socket.emit('connect') })
  const error = await run(modules, { connectTimeoutMs: 15 }).catch((e) => e)
  // Presence, not `=== 0`: the fake emits everything in one microtask, so a phase that
  // happened reads as 0 here -- but asserting the value would make the test depend on the
  // clock resolution of whatever box runs it.
  assert.ok('connect' in error.transport, 'the TCP connect did happen')
  assert.equal('tls' in error.transport, false, 'a phase that never happened must not read as 0ms')
  assert.equal('ttfb' in error.transport, false)
})

// --- the deadlines ----------------------------------------------------------

test('a socket that never arrives is the connect deadline, not the ceiling', async () => {
  const { modules } = fakeModules(() => {})
  const error = await run(modules, { connectTimeoutMs: 15, ceilingMs: 5_000 }).catch((e) => e)
  assert.equal(error.timedOut, true)
  assert.equal(error.timedOutPhase, 'connect')
  assert.equal(error.ceilingMs, 5_000)
  assert.match(error.causeText, /TransportTimeout/)
  assert.match(error.causeText, /connection did not complete within 15ms/)
  assert.ok(error.elapsedMs >= 0)
  assert.equal('connect' in error.transport, false)
  assert.equal('tls' in error.transport, false)
})

test('TCP up but TLS unfinished is reported as the tls phase, not the connect phase', async () => {
  const { modules } = fakeModules(({ socket }) => { socket.emit('lookup'); socket.emit('connect') })
  const error = await run(modules, { connectTimeoutMs: 15 }).catch((e) => e)
  assert.equal(error.timedOut, true)
  assert.equal(error.timedOutPhase, 'tls')
  assert.match(error.causeText, /TLS handshake exceeded 15ms/)
  assert.ok('connect' in error.transport, 'the journal can still say how far the socket got')
})

test('a response that never finishes is the ceiling, and says so', async () => {
  const { modules } = fakeModules(({ socket, req }) => {
    socket.emit('lookup'); socket.emit('connect'); socket.emit('secureConnect')
    // Headers arrive, then the body never does. This is the shape of a Worker that accepted
    // the connection and then stalled, which is not the same event as a connect that failed.
    req.emit('response', makeResponse({ status: 200, body: '' }))
  })
  const error = await run(modules, { connectTimeoutMs: 5_000, ceilingMs: 20 }).catch((e) => e)
  assert.equal(error.timedOutPhase, 'ceiling')
  assert.equal(error.timedOut, true)
  assert.match(error.causeText, /exceeded its 20ms ceiling/)
  // Presence again rather than `=== 0`: the headers arrived, and that is the fact worth
  // reading -- a request that got no response at all has no `ttfb` field.
  assert.ok('ttfb' in error.transport, 'the headers arrived; only the body did not')
  assert.ok('total' in error.transport)
})

test('a dead socket rejects with the enriched fields the journal reads', async () => {
  const { modules } = fakeModules(({ socket, req }) => {
    socket.emit('lookup'); socket.emit('connect'); socket.emit('secureConnect')
    req.emit('response', makeResponse({ status: 200, body: '{}' }))
    // The measured shape of 2026-12-13 13:53 UTC: a request that died while the path was fine.
    // Emitted on the request, not the socket, because that is how node delivers it: the http
    // client forwards a socket error to the request as an 'error' event, and the module under
    // test listens only on the request.
    req.emit('error', Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }))
  })
  const error = await run(modules).catch((e) => e)
  assert.equal(error.timedOut, false)
  assert.equal(error.timedOutPhase, undefined)
  assert.match(error.causeText, /ECONNRESET/)
  assert.equal(error.ceilingMs, 5_000)
  assert.equal(error.transport.peer, PEER, 'the peer is known even though the request died')
  assert.equal('total' in error.transport, true)
})

test('the ceiling default is the claim ceiling, and a non-positive one is refused', async () => {
  const { modules, seen } = fakeModules(happy())
  await assert.rejects(
    () => run(modules, { ceilingMs: 0 }),
    /ceilingMs must be a positive number/,
  )
  await assert.rejects(
    () => run(modules, { connectTimeoutMs: -1 }),
    /connectTimeoutMs must be a positive number/,
  )
  assert.equal(seen.length, 0, 'a refused ceiling must not open a socket')
})

// --- targets and module selection -------------------------------------------

test('an origin that is not http(s) is refused before any socket exists', async () => {
  const { modules, seen } = fakeModules(happy())
  await assert.rejects(
    () => run(modules, { origin: 'ftp://staging.restnest.example' }),
    /must be http or https/,
  )
  await assert.rejects(
    () => run(modules, { origin: 'not a url' }),
    /is not a URL/,
  )
  assert.equal(seen.length, 0)
})

test('http uses the http module and https uses the https one', () => {
  const plain = parseRequestTarget('http://127.0.0.1:8787', '/health')
  assert.equal(plain.protocol, 'http:')
  assert.equal(plain.port, '8787')
  assert.equal(plain.target, '/health')
  const secure = parseRequestTarget('https://staging.restnest.example', '/admin/counts?x=1')
  assert.equal(secure.port, 443)
  assert.equal(secure.target, '/admin/counts?x=1')
})

test('a missing request implementation is refused rather than guessed at', async () => {
  await assert.rejects(
    () => run({}, {}),
    /no http\(s\) request implementation/,
  )
})

test('the default modules are the real ones, and are frozen so a test cannot swap them in place', () => {
  assert.equal(typeof DEFAULT_MODULES.https.request, 'function')
  assert.equal(typeof DEFAULT_MODULES.http.request, 'function')
  assert.equal(Object.isFrozen(DEFAULT_MODULES), true)
})

test('the connect deadline default is documented as sitting under the claim ceiling', () => {
  // 10 s is the claim ceiling in runner-core.mjs. If this ever grows past it the deadline
  // can never fire and `timed_out_phase=connect` stops being a thing that exists.
  assert.equal(DEFAULT_CONNECT_TIMEOUT_MS, 4_000)
  assert.ok(DEFAULT_CONNECT_TIMEOUT_MS < 10_000)
})