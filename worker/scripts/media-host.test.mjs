import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DEFAULT_MEDIA_BASE,
  LEGACY_MEDIA_PREFIX,
  mediaCorsHeaders,
  mediaHostDecision,
  mediaPrefixPairs,
  normalizeMediaHost,
  rewriteMediaUrls,
} from '../src/media-type.mjs'

// RN-S5's last half (docs/security/MEDIA_COOKIELESS_ORIGIN_PLAN.md steps 1-3).
//
// `mediaHostDecision` is the whole gate, so it is exercised as a function over the real
// route table rather than mocked: the invariant is that on the media hostname *this file
// is the only thing that decides*, and the router behind it is unreachable. What the
// handler does with a granted read — headers, ETag, the octet-stream downgrade — is
// RN-S5's existing coverage in media-type.test.mjs.
//
// The end-to-end half (a 404 that carries no `Set-Cookie`, a `/media` byte served on the
// new host, and byte-identical behaviour with the var unset) runs against `wrangler dev`
// in scripts/media-host-gate-check.sh, because `src/index.ts` cannot be imported here:
// its `./adapter` import is extensionless, which Node refuses but the bundler resolves
// (measured on the VPS, Node v24.23.0, 2026-12-07 — ERR_MODULE_NOT_FOUND).

const INDEX_TS = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
const MEDIA_HOST = 'media-staging.restnest.ca'
const API_HOST = 'restnest-staging-api.restnest.workers.dev'

const decide = (method, pathname, { hostname = MEDIA_HOST, mediaHost = MEDIA_HOST } = {}) =>
  mediaHostDecision({ hostname, mediaHost, method, pathname })

const REFUSALS = [
  ['GET', '/health'],
  ['GET', '/api/properties'],
  ['GET', '/admin/rows/guests'],
  ['POST', '/auth/login'],
]

/** The paths the router actually answers, lifted out of the handler that is gated. */
function registeredRoutes(source) {
  const exact = [...source.matchAll(/url\.pathname === '(\/[^']*)'/g)].map(([, path]) => path)
  const prefixed = [...source.matchAll(/url\.pathname\.startsWith\('(\/[^']*)'\)/g)]
    .map(([, prefix]) => `${prefix}sample-id`)
  return [...new Set([...exact, ...prefixed])]
}

const ROUTES = registeredRoutes(INDEX_TS)
const METHODS = ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE']

test('the route table the walk depends on is really there', () => {
  // Without this the next test could pass against an empty list, which is the failure
  // mode a source-scanning control is most likely to have.
  assert.ok(ROUTES.length >= 30, `only ${ROUTES.length} routes found in index.ts — the regex stopped matching`)
  for (const path of ['/health', '/api/properties', '/admin/rows/sample-id', '/auth/login', '/media/sample-id']) {
    assert.ok(ROUTES.includes(path), `${path} is not in the extracted table`)
  }
})

test('plan §4: the media host answers the byte route and refuses the named ones', () => {
  assert.equal(decide('GET', '/media/a/b.jpg'), 'media-read')
  assert.equal(decide('HEAD', '/media/a/b.jpg'), 'media-read')
  for (const [method, path] of REFUSALS) {
    assert.equal(decide(method, path), 'refuse', `${method} ${path} was allowed on the media host`)
  }
  // A key is required: the bare route is not an object.
  assert.equal(decide('GET', '/media'), 'refuse')
  assert.equal(decide('GET', '/media/'), 'refuse')
  assert.equal(decide('POST', '/media/a/b.jpg'), 'refuse')
  assert.equal(decide('PUT', '/media/a/b.jpg'), 'refuse')
  assert.equal(decide('DELETE', '/media/a/b.jpg'), 'refuse')
  assert.equal(decide('GET', '/Media/a/b.jpg'), 'refuse')
})

test('every registered route is refused on the media host, whatever the method', () => {
  const offenders = []
  for (const path of ROUTES) {
    const isMediaRoute = path.startsWith('/media/')
    for (const method of METHODS) {
      const decision = decide(method, path)
      if (isMediaRoute && (method === 'GET' || method === 'HEAD')) {
        if (decision !== 'media-read') offenders.push(`${method} ${path} → ${decision}`)
        continue
      }
      // OPTIONS on /media/* is the one other answer this host gives; see mediaHostDecision.
      if (isMediaRoute && method === 'OPTIONS') {
        if (decision !== 'media-preflight') offenders.push(`${method} ${path} → ${decision}`)
        continue
      }
      if (decision !== 'refuse') offenders.push(`${method} ${path} → ${decision}`)
    }
  }
  assert.deepEqual(offenders, [], `media host answered:\n  ${offenders.join('\n  ')}`)
})

test('an unconfigured or unusable MEDIA_HOST changes nothing, on either host', () => {
  for (const mediaHost of ['', undefined, null, '   ', '*', 'a.ca,b.ca', 'https://', 'https://ok.ca , https://evil.ca']) {
    const probes = [['GET', '/media/a/b.jpg'], ['GET', '/health'], ['POST', '/auth/login'], ...REFUSALS]
    for (const [method, path] of probes) {
      assert.equal(
        mediaHostDecision({ hostname: path === '/media/a/b.jpg' ? MEDIA_HOST : API_HOST, mediaHost, method, pathname: path }),
        'not-media-host',
        `${JSON.stringify(mediaHost)} should grant nothing (${method} ${path})`,
      )
    }
  }
  // The API host keeps serving media while the transition window is open (plan step 10).
  assert.equal(decide('GET', '/media/a/b.jpg', { hostname: API_HOST }), 'not-media-host')
})

test('the gate compares hostnames exactly, so a look-alike host is not the media host', () => {
  for (const hostname of [
    'media-staging.restnest.ca.evil.ca', 'evil-media-staging.restnest.ca', 'media-staging.restnest.ca:8443',
    'MEDIA-STAGING.restnest.ca', 'restnest.ca', '', API_HOST,
  ]) {
    // Lower-casing and a port are presentation, not identity: both still match, and the
    // ones that do not are the ones that must not.
    const expected = ['MEDIA-STAGING.restnest.ca', 'media-staging.restnest.ca:8443'].includes(hostname)
      ? 'media-read'
      : 'not-media-host'
    assert.equal(decide('GET', '/media/a/b.jpg', { hostname }), expected, hostname)
  }
})

test('normalizeMediaHost takes a hostname out of whatever an operator pasted', () => {
  for (const value of [MEDIA_HOST, `https://${MEDIA_HOST}`, `https://${MEDIA_HOST}/`, `http://${MEDIA_HOST}:8787/media`,
    `HTTPS://${MEDIA_HOST.toUpperCase()}/media/x.jpg`, `${MEDIA_HOST}.`]) {
    assert.equal(normalizeMediaHost(value), MEDIA_HOST, value)
  }
  for (const value of ['', '   ', '*', undefined, null, 7, {}, 'https://', `*.${MEDIA_HOST}`, `${MEDIA_HOST}, ${API_HOST}`, 'a b.ca', '.restnest.ca']) {
    assert.equal(normalizeMediaHost(value), '', `${JSON.stringify(value)} should grant nothing`)
  }
})

test('a media-host request without a method never becomes a read', () => {
  assert.equal(mediaHostDecision({ hostname: MEDIA_HOST, mediaHost: MEDIA_HOST, pathname: '/media/a/b.jpg' }), 'refuse')
})

test('the refusal is the first thing the handler does, and it is keyed on the truthful hostname', () => {
  const fetch = INDEX_TS.slice(INDEX_TS.indexOf('async fetch(request: Request'))
  const gate = fetch.indexOf('mediaHostDecision({')
  assert.ok(gate > 0, 'no host gate at the head of fetch()')
  assert.match(fetch.slice(gate, gate + 220), /hostname:\s*url\.hostname/, 'the gate is not keyed on url.hostname')
  for (const forgeable of ['X-Forwarded-Host', 'headers.get(\'Host\'']) {
    assert.equal(fetch.slice(0, fetch.indexOf('const db = createD1Adapter')).includes(forgeable), false, `${forgeable} decides the boundary`)
  }
  const before = (needle) => {
    const at = fetch.indexOf(needle)
    assert.ok(at > 0, `${needle} not found in fetch()`)
    assert.ok(gate < at, `the host gate runs after ${needle}`)
  }
  before('corsHeaders(request, env)')
  before('csrfViolation(')
  before('createD1Adapter(')
  before("url.pathname === '/health'")
})

test('nothing reachable from the media host touches D1 or sets a cookie', () => {
  const refusal = INDEX_TS.match(/if \(hostDecision === 'refuse'\) \{[\s\S]*?\n {4}\}/)
  assert.ok(refusal, 'the refusal branch is no longer shaped as expected')
  assert.match(refusal[0], /404/)
  assert.equal(/set-cookie/i.test(refusal[0]), false, 'the 404 can set a cookie')

  const mediaObject = INDEX_TS.slice(
    INDEX_TS.indexOf('async function handleMediaObject'),
    INDEX_TS.indexOf('async function handlePropertyAccessVerify'),
  )
  assert.ok(mediaObject.length > 500, 'handleMediaObject not found')
  assert.equal(/set-cookie/i.test(mediaObject), false, 'the media read can set a cookie')
  assert.match(mediaObject, /mediaCorsHeaders\(/, 'the media read lost its allowlist CORS')
  assert.equal(/context\.db\./.test(mediaObject), false, 'the media read queries D1')

  const adapter = INDEX_TS.slice(
    INDEX_TS.indexOf('const mediaOnlyAdapter'),
    INDEX_TS.indexOf('async function handleMediaObject'),
  )
  assert.ok(adapter.length > 60, 'mediaOnlyAdapter not found before handleMediaObject')
  // Every method of the D1Adapter interface (src/adapter.ts:6) has to refuse, or the
  // missing one becomes the way a media read reaches the database.
  for (const method of ['all', 'first', 'run', 'batch']) {
    assert.match(adapter, new RegExp(`async ${method}\\(\\) \\{ throw new Error\\('d1_unavailable_on_media_host'\\)`), `mediaOnlyAdapter.${method} does not throw`)
  }
  assert.equal((adapter.match(/d1_unavailable_on_media_host/g) || []).length, 4, 'the refusing adapter changed shape')
  assert.equal(/env\.DB/.test(adapter), false, 'the media-only adapter reaches for the binding')
})

test('the media host still gets the media CORS answer, not the API one', () => {
  const preflight = INDEX_TS.slice(
    INDEX_TS.indexOf("if (hostDecision === 'media-preflight')"),
    INDEX_TS.indexOf('const headers = corsHeaders(request, env)'),
  )
  assert.ok(preflight.length > 60, 'the preflight branch is missing')
  assert.match(preflight, /mediaCorsHeaders\(/)
  assert.equal(preflight.includes('Access-Control-Allow-Credentials'), false, 'the media origin advertised credentials')
  assert.deepEqual(
    mediaCorsHeaders({ origin: 'https://staging.restnest.ca', allowedOrigins: ['https://staging.restnest.ca'] }),
    { 'Access-Control-Allow-Origin': 'https://staging.restnest.ca', Vary: 'Origin' },
  )
  assert.deepEqual(mediaCorsHeaders({ origin: 'https://evil.ca', allowedOrigins: ['https://staging.restnest.ca'] }), { Vary: 'Origin' })
})

test('the admin and public read paths all run their payload through the rewrite', () => {
  for (const handler of ['handleAdminProperties', 'handleAdminRows', 'handleAdminCreateRow', 'handleAdminUpdateRow',
    'handleMediaList', 'listInvoices', 'handleChanges']) {
    const start = INDEX_TS.indexOf(`async function ${handler}`)
    assert.ok(start > 0, `${handler} not found`)
    const end = INDEX_TS.indexOf('\nasync function', start + 10)
    const body = INDEX_TS.slice(start, end > 0 ? end : undefined)
    assert.match(body, /jsonMedia\(/, `${handler} returns json(), so a stored media URL escapes un-rewritten`)
  }
})

test('rewrite: the legacy prefix maps to the configured base and nothing else moves', () => {
  const payload = `{"image":"${LEGACY_MEDIA_PREFIX}properties/a.jpg","copy":"keep https://restnest.ca/x"}`
  const out = JSON.parse(rewriteMediaUrls(payload))
  assert.equal(out.image, `https://restnest-staging-api.restnest.workers.dev/media/properties/a.jpg`)
  assert.equal(out.copy, 'keep https://restnest.ca/x')
})

test('rewrite: the ordered list covers the API host and the media host, so a var flip is reversible', () => {
  const apiAbsolute = `${DEFAULT_MEDIA_BASE}/properties/a.jpg`
  const mediaAbsolute = `https://${MEDIA_HOST}/media/properties/a.jpg`
  const payload = `{"a":"${apiAbsolute}","b":"${mediaAbsolute}","c":"${LEGACY_MEDIA_PREFIX}x.png"}`

  // Forward: the base now names the media host, and every source prefix follows it.
  const forward = JSON.parse(rewriteMediaUrls(payload, { publicBase: `https://${MEDIA_HOST}/media`, mediaHost: MEDIA_HOST }))
  assert.deepEqual(forward, {
    a: `https://${MEDIA_HOST}/media/properties/a.jpg`,
    b: `https://${MEDIA_HOST}/media/properties/a.jpg`,
    c: `https://${MEDIA_HOST}/media/x.png`,
  })

  // Rollback: the var goes back, and the rows written inside the window follow it.
  const back = JSON.parse(rewriteMediaUrls(payload, { publicBase: DEFAULT_MEDIA_BASE, mediaHost: MEDIA_HOST }))
  assert.deepEqual(back, { a: apiAbsolute, b: apiAbsolute, c: `${DEFAULT_MEDIA_BASE}/x.png` })

  // Without the third pair the media host would stay baked into row `b`.
  const naive = JSON.parse(rewriteMediaUrls(payload, { publicBase: DEFAULT_MEDIA_BASE, mediaHost: '' }))
  assert.equal(naive.b, mediaAbsolute, 'a row written during the window outlived the rollback')

  // Unset env ⇒ the default pairs, i.e. today's behaviour, and idempotent both ways.
  assert.deepEqual(mediaPrefixPairs({}), [
    [LEGACY_MEDIA_PREFIX, `${DEFAULT_MEDIA_BASE}/`],
    [`${DEFAULT_MEDIA_BASE}/`, `${DEFAULT_MEDIA_BASE}/`],
  ])
  for (const options of [{}, { publicBase: `https://${MEDIA_HOST}/media/`, mediaHost: MEDIA_HOST }]) {
    const once = rewriteMediaUrls(payload, options)
    assert.equal(rewriteMediaUrls(once, options), once, 'the rewrite is not idempotent')
    assert.equal(rewriteMediaUrls('', options), '')
  }
})
