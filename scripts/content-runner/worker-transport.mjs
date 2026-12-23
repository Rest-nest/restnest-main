// One HTTP(S) round trip from the content runner to the Worker, with the phases
// attributed on the request that actually failed and no connection pool to recycle.
//
// Why this exists instead of global `fetch`
// -----------------------------------------
// The claim poll used `fetch` with a single AbortController. Three things it could not
// do, all measured in this runner's own journal on 2026-12-13:
//
//   1. It could not say where the time went. `fetch` reports one number for a round trip
//      that may have spent it in DNS, in TCP, in TLS or waiting for the first byte, and
//      those four need opposite fixes. Getting phases at all required a separate socket
//      probe after every failure -- and that probe opens its own connection, so it
//      measures the path rather than the request that failed.
//   2. It pooled. undici keeps sockets alive per origin and hands them back out, and a
//      peer that closed an idle keep-alive connection produces `read ECONNRESET` on the
//      next reuse. Measured 2026-12-13 13:53 UTC: `ms=517 cause="read ECONNRESET"` while
//      a fresh-socket probe of the same path took 365 ms total. The socket was dead, the
//      path was not. undici does not retry a request that is not idempotent, and a claim
//      is a POST, so the error went straight to the queue and cost a 40 s backoff.
//   3. It could not say which address family it used. The runner resolves
//      staging.restnest.ca on its own, independently of the nginx IPv4 pin: measured
//      2026-12-13, `dns.getDefaultResultOrder()` is `verbatim`, `getent ahosts` lists the
//      two AAAA records ahead of the two A records, and three real requests all landed on
//      IPv6 (2606:4700:3032::ac43:a3e9 and 2606:4700:3031::6815:42c1). That is not a
//      defect -- all three answered in 92-169 ms -- but the journal could not show it,
//      and the `via=` field printed the whole DNS answer list rather than the socket.
//
// `agent: false` removes the pool instead of managing it: every request opens a fresh
// socket, so there is no idle connection to be closed behind our back. The cost is one
// TCP+TLS handshake per request, measured at 24-48 ms on this path against a 20 s poll
// interval -- about 0.2% of the budget, in exchange for a whole failure class.
//
// Happy Eyeballs stays on (node 24 on this box: `net.getDefaultAutoSelectFamily()` is
// true with a 250 ms attempt timeout), so a black-holing address family costs about a
// quarter of a second rather than the ceiling. That is why DEFAULT_CONNECT_TIMEOUT_MS is
// generous: 4 s is roughly 300x the healthy p50 of 12 ms measured on this path, and still
// far under the 10 s claim ceiling it sits inside.
//
// Two things this module deliberately does not do:
//
//   * It does not follow redirects. `fetch` did. Every path the runner uses is served by
//     the Worker or proxied to it with no redirect, and a 3xx here would mean the origin
//     or the proxy changed shape -- which is worth seeing as `claim failed with 302`
//     rather than silently following into a different handler. `ok` is 2xx, so a 3xx is
//     reported as a failure by the existing caller checks.
//   * It does not retry. One attempt, one result. Retrying is a queue decision, not a
//     transport decision, and `shouldRetryTransport()` in runner-core.mjs is where it
//     lives so that it can be tested without a socket.
//
// Nothing here reads a credential. The caller builds the Authorization header and every
// string that leaves this module is redacted by the caller before it is logged.

import http from 'node:http'
import https from 'node:https'
import { describeErrorCause } from './runner-core.mjs'

/** The real modules. A test injects fakes through `options.modules`. */
export const DEFAULT_MODULES = Object.freeze({ http, https })

/**
 * How long DNS + TCP + TLS may take before the request is abandoned, in milliseconds.
 *
 * It covers TLS as well as TCP on purpose: the two are one "get a socket I can write to"
 * phase from the request's point of view, and splitting the deadline would need a second
 * knob whose right value nobody has measured. `timedOutPhase` still says which of the two
 * it stopped in, so the journal does not lose the distinction.
 */
export const DEFAULT_CONNECT_TIMEOUT_MS = 4_000

/** Build the error our own timers raise. No syscall code is invented for it. */
function transportTimeout(message, phase) {
  const error = new Error(message)
  error.name = 'TransportTimeout'
  error.timedOutPhase = phase
  return error
}

/**
 * Parse an origin and a path into a request target, refusing anything that is not http(s).
 * Split out because the refusal has to happen before a socket exists, and because a test
 * can check it without a fake module.
 */
export function parseRequestTarget(origin, path) {
  let base
  try {
    base = new URL(String(origin))
  } catch {
    throw new Error(`the API origin is not a URL: ${origin}`)
  }
  if (base.protocol !== 'https:' && base.protocol !== 'http:') {
    throw new Error(`the API origin must be http or https, got ${base.protocol}`)
  }
  let url
  try {
    url = new URL(String(path), base)
  } catch {
    throw new Error(`cannot build a request URL from ${origin} and ${path}`)
  }
  return {
    url,
    protocol: url.protocol,
    hostname: url.hostname,
    port: url.port || (url.protocol === 'https:' ? 443 : 80),
    target: `${url.pathname}${url.search}`,
  }
}

/**
 * One request, one result, or one enriched error.
 *
 * Resolves `{ status, ok, payload, ms, ceilingMs, transport }`. `transport` holds the
 * phases this request itself measured -- `dns`, `connect`, `tls`, `ttfb`, `total` in
 * milliseconds plus `peer` as `<family>/<address>` -- and a phase it never reached is
 * absent rather than zero, so `dns=3ms connect=2827ms` reads as a connect problem and
 * `ttfb=9999ms` with no `total` reads as a request that was still waiting.
 *
 * Rejects with the underlying error plus `elapsedMs`, `ceilingMs`, `timedOut`,
 * `timedOutPhase`, `causeText` and `transport`, which is the shape the caller's journal
 * fields already read.
 *
 * `async` on purpose. A refused ceiling, a refused origin and a missing request
 * implementation are all configuration errors, and the natural way to write them is a
 * `throw` at the top of the function -- which, in a non-async function, escapes as a
 * synchronous exception rather than a rejection. Every caller here `await`s this inside a
 * `try`, so it would have been caught anyway, but a transport that throws sometimes and
 * rejects other times is a trap for the next caller who writes `.catch()` instead, and
 * `assert.rejects` is what caught it in the test suite. One contract: it always returns a
 * promise.
 */
export async function workerTransportRequest(options = {}) {
  const {
    origin,
    path,
    method = 'GET',
    headers = {},
    body = null,
    ceilingMs = 10_000,
    connectTimeoutMs = DEFAULT_CONNECT_TIMEOUT_MS,
    modules = DEFAULT_MODULES,
  } = options

  const ceiling = Number(ceilingMs)
  if (!Number.isFinite(ceiling) || ceiling <= 0) throw new Error(`ceilingMs must be a positive number, got ${ceilingMs}`)
  const connect = Number(connectTimeoutMs)
  if (!Number.isFinite(connect) || connect <= 0) throw new Error(`connectTimeoutMs must be a positive number, got ${connectTimeoutMs}`)

  const { url, protocol, hostname, port, target } = parseRequestTarget(origin, path)
  const lib = protocol === 'https:' ? modules.https : modules.http
  if (!lib || typeof lib.request !== 'function') {
    throw new Error(`no http(s) request implementation for ${protocol}`)
  }

  const startedAt = Date.now()
  const timings = {}
  const mark = (key) => { if (!(key in timings)) timings[key] = Date.now() - startedAt }

  return new Promise((resolve, reject) => {
    let settled = false
    let timedOutPhase = ''
    let tcpDone = false
    // Declared before the handlers that read them: `lib.request` can emit 'error' on the
    // same tick for a target it cannot build, and a handler that ran before these two
    // `const`s were initialised would throw out of a TDZ instead of rejecting.
    let ceilingTimer = null
    let connectTimer = null

    const request = lib.request({
      protocol,
      hostname,
      port,
      path: target,
      method,
      headers,
      // No pool. This is the whole of the "recycle the socket" fix: there is nothing to
      // recycle because nothing is kept.
      agent: false,
    })

    const clearTimers = () => {
      if (ceilingTimer) clearTimeout(ceilingTimer)
      if (connectTimer) clearTimeout(connectTimer)
    }

    const fail = (error) => {
      if (settled) return
      settled = true
      clearTimers()
      mark('total')
      error.elapsedMs = Date.now() - startedAt
      error.ceilingMs = ceiling
      error.timedOut = Boolean(timedOutPhase)
      error.timedOutPhase = timedOutPhase || undefined
      error.causeText = describeErrorCause(error)
      error.transport = { ...timings }
      reject(error)
    }

    ceilingTimer = setTimeout(() => {
      timedOutPhase = 'ceiling'
      request.destroy(transportTimeout(`the request exceeded its ${ceiling}ms ceiling`, 'ceiling'))
    }, ceiling)

    connectTimer = setTimeout(() => {
      // TCP may already be up while TLS is still negotiating; the journal should say which.
      timedOutPhase = tcpDone ? 'tls' : 'connect'
      request.destroy(transportTimeout(
        tcpDone
          ? `the TLS handshake exceeded ${connect}ms`
          : `the connection did not complete within ${connect}ms`,
        timedOutPhase,
      ))
    }, connect)

    request.on('socket', (socket) => {
      socket.once('lookup', () => { mark('dns') })
      socket.once('connect', () => {
        tcpDone = true
        mark('connect')
        // The address and family the socket actually landed on -- not the DNS answer list.
        timings.peer = `${socket.remoteFamily}/${socket.remoteAddress}`
        timings.address = socket.remoteAddress
        if (protocol !== 'https:') clearTimeout(connectTimer)
      })
      socket.once('secureConnect', () => {
        mark('tls')
        clearTimeout(connectTimer)
      })
      // The socket's own error is reported once, by the request's 'error' handler; a second
      // listener here would only risk swallowing it.
    })

    request.on('response', (response) => {
      mark('ttfb')
      const chunks = []
      response.on('data', (chunk) => { chunks.push(chunk) })
      response.on('error', fail)
      response.on('end', () => {
        if (settled) return
        settled = true
        clearTimers()
        mark('total')
        const text = Buffer.concat(chunks).toString('utf8')
        let payload = {}
        if (text) {
          try { payload = JSON.parse(text) } catch { payload = {} }
        }
        const status = Number(response.statusCode) || 0
        resolve({
          status,
          ok: status >= 200 && status < 300,
          payload,
          ms: Date.now() - startedAt,
          ceilingMs: ceiling,
          transport: { ...timings },
          httpVersion: response.httpVersion,
        })
      })
    })

    request.on('error', fail)
    request.end(body === null || body === undefined ? undefined : body)
  })
}
