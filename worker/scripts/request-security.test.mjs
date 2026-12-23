import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { callerOrigin, cookieSitePolicy, csrfViolation, parseAllowedOrigins } from '../src/request-security.mjs'

const ALLOWED = new Set(['https://staging.restnest.ca', 'http://localhost:5173'])

function request(url, init) {
  return new Request(url, init)
}

function write(headers) {
  return request('https://restnest-staging-api.restnest.workers.dev/admin/rows/guests', {
    method: 'POST',
    headers,
  })
}

const SESSION = { Cookie: 'restnest_session=abc123' }

test('reads and preflights are never gated', () => {
  for (const method of ['GET', 'HEAD', 'OPTIONS']) {
    assert.equal(csrfViolation(request('https://x.dev/admin/rows/guests', { method, headers: SESSION }), ALLOWED), null)
  }
})

test('writes without a session cookie are not a CSRF risk', () => {
  // /auth/login is the case that matters: no cookie yet, so it must stay open.
  assert.equal(csrfViolation(write({ Origin: 'https://evil.example' }), ALLOWED), null)
})

test('cookie-bearing write from an allowlisted origin passes', () => {
  assert.equal(csrfViolation(write({ ...SESSION, Origin: 'https://staging.restnest.ca' }), ALLOWED), null)
  assert.equal(csrfViolation(write({ ...SESSION, Origin: 'http://localhost:5173' }), ALLOWED), null)
})

test('cookie-bearing write from a foreign origin is blocked', () => {
  assert.equal(
    csrfViolation(write({ ...SESSION, Origin: 'https://attacker.example' }), ALLOWED),
    'origin_not_allowed',
  )
})

test('cookie-bearing write with no origin signal is blocked unless the browser says same-origin', () => {
  assert.equal(csrfViolation(write(SESSION), ALLOWED), 'origin_missing')
  assert.equal(
    csrfViolation(write({ ...SESSION, 'Sec-Fetch-Site': 'cross-site' }), ALLOWED),
    'origin_missing',
  )
  assert.equal(
    csrfViolation(write({ ...SESSION, 'Sec-Fetch-Site': 'same-origin' }), ALLOWED),
    null,
  )
})

test('Referer stands in when Origin is absent', () => {
  assert.equal(
    csrfViolation(write({ ...SESSION, Referer: 'https://staging.restnest.ca/admin' }), ALLOWED),
    null,
  )
  assert.equal(
    csrfViolation(write({ ...SESSION, Referer: 'https://attacker.example/x' }), ALLOWED),
    'origin_not_allowed',
  )
})

test('the literal null Origin of a sandboxed iframe is treated as missing', () => {
  assert.equal(callerOrigin(write({ ...SESSION, Origin: 'null' })), null)
})

test('same-host proxy topology gets SameSite=Lax and Secure over https', () => {
  const policy = cookieSitePolicy(
    request('https://restnest-staging-api.restnest.workers.dev/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://staging.restnest.ca', 'X-Forwarded-Host': 'staging.restnest.ca' },
    }),
  )
  assert.deepEqual(policy, { secure: true, sameSite: 'Lax' })
})

test('a genuinely cross-origin client keeps SameSite=None', () => {
  const policy = cookieSitePolicy(
    request('https://restnest-staging-api.restnest.workers.dev/admin/rows/guests', {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173' },
    }),
  )
  assert.deepEqual(policy, { secure: true, sameSite: 'None' })
})

test('without an Origin the cookie stays Lax, and plain http never sets Secure', () => {
  assert.deepEqual(
    cookieSitePolicy(request('https://restnest-staging-api.restnest.workers.dev/auth/login', { method: 'POST' })),
    { secure: true, sameSite: 'Lax' },
  )
  assert.deepEqual(
    cookieSitePolicy(
      request('http://127.0.0.1:8787/auth/login', {
        method: 'POST',
        headers: { Origin: 'http://localhost:5173' },
      }),
    ),
    { secure: false, sameSite: 'Lax' },
  )
})

test('caller-supplied scheme headers cannot downgrade the Secure flag', () => {
  const policy = cookieSitePolicy(
    request('https://restnest-staging-api.restnest.workers.dev/auth/login', {
      method: 'POST',
      headers: { 'X-Origin-Scheme': 'http', 'X-Forwarded-Proto': 'http' },
    }),
  )
  assert.equal(policy.secure, true)
})

// ---------------------------------------------------------------------------
// RN-S6 — `ALLOWED_ORIGINS` is a grant list, not a display string.
//
// The same Set decides three things: the CORS echo (with credentials), whether a
// cookie-bearing write passes the CSRF gate, and — since `8736a9a` — which origin
// may script-read /media/*. So the parsing rule is the security rule. These
// controls cover the parser, the file that ships it, and the alias that used to
// be a second, undocumented way to widen all three.
// ---------------------------------------------------------------------------

const WRANGLER_TOML = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')

/** The literal deployed list, read out of the file that deploys. */
const DEPLOYED_ALLOWED = parseAllowedOrigins([
  (WRANGLER_TOML.match(/^\s*ALLOWED_ORIGINS\s*=\s*"([^"]*)"/m) ?? [])[1] ?? '',
])

test('the config that deploys grants exactly the staging admin origin', () => {
  // Not a parser test: it reads the tracked file, so re-adding a dev port or
  // another party's domain fails here instead of in a browser. The staging host
  // is the one entry that must stay — the admin SPA is served from it and proxied
  // to this Worker, so every write arrives with Origin: https://staging.restnest.ca.
  assert.deepEqual([...DEPLOYED_ALLOWED.origins], ['https://staging.restnest.ca'])
  assert.deepEqual(DEPLOYED_ALLOWED.rejected, [])
})

test('no localhost and no third-party origin survives the deployed config', () => {
  for (const origin of DEPLOYED_ALLOWED.origins) {
    assert.ok(!/localhost|127\.0\.0\.1|\[::1\]/.test(origin), `dev origin in deployed config: ${origin}`)
    assert.ok(origin.endsWith('.restnest.ca'), `non-restnest origin in deployed config: ${origin}`)
  }
})

test('a wildcard is refused and reported, never adopted', () => {
  const parsed = parseAllowedOrigins(['https://a.example , *'])
  assert.deepEqual([...parsed.origins], ['https://a.example'])
  assert.deepEqual(parsed.rejected, ['*'])
  assert.deepEqual([...parseAllowedOrigins(['*']).origins], [], 'a wildcard-only list grants nobody')
})

test('anything that is not a bare http(s) origin is refused', () => {
  const parsed = parseAllowedOrigins([
    'https://a.example/admin', // a path can never appear in an Origin header
    'https://a.example?x=1',
    'https://a.example#frag',
    'https://user:pass@a.example',
    'file:///tmp/app',
    'javascript:alert(1)',
    'ws://a.example',
    'a.example',
    'staging',
    'https://',
  ])
  assert.equal(parsed.origins.size, 0)
  assert.equal(parsed.rejected.length, 10)
})

test('a trailing slash or upper-case host normalises instead of silently matching nothing', () => {
  // Both used to be dead config: exact-match against the header browsers send.
  const parsed = parseAllowedOrigins(['https://Staging.RestNest.CA/', 'https://staging.restnest.ca '])
  assert.deepEqual([...parsed.origins], ['https://staging.restnest.ca'])
  assert.deepEqual(parsed.rejected, [])
})

test('duplicates collapse and an empty configuration grants nobody', () => {
  assert.deepEqual([...parseAllowedOrigins(['https://a.example,https://a.example']).origins], ['https://a.example'])
  for (const empty of [[], [undefined], [''], [',  ,'], [null], [42]]) {
    const parsed = parseAllowedOrigins(empty)
    assert.equal(parsed.origins.size, 0, `granted from ${JSON.stringify(empty)}`)
    assert.deepEqual(parsed.rejected, [], `rejected noise from ${JSON.stringify(empty)}`)
  }
})

test('a mixed list keeps the usable entries and reports the rest', () => {
  const parsed = parseAllowedOrigins(['https://a.example, oops ,https://b.example/,*'])
  assert.deepEqual([...parsed.origins].sort(), ['https://a.example', 'https://b.example'])
  assert.deepEqual(parsed.rejected, ['oops', '*'])
})

test('the pre-RN-S6 rule diverges on the wildcard, the alias and the typo', () => {
  // The function this replaced: trim, split, keep. Every one of these was a
  // config value that did something — or failed to do something — invisibly.
  const legacy = (env) => new Set(
    [env.ALLOWED_ORIGIN, env.ALLOWED_ORIGINS]
      .filter((value) => typeof value === 'string' && value.trim().length > 0)
      .flatMap((value) => value.split(','))
      .map((value) => value.trim())
      .filter(Boolean),
  )

  assert.deepEqual([...legacy({ ALLOWED_ORIGINS: '*' })], ['*'], 'the old rule accepted a wildcard entry')
  assert.deepEqual([...parseAllowedOrigins(['*']).origins], [])

  assert.deepEqual(
    [...legacy({ ALLOWED_ORIGIN: 'http://localhost:5173', ALLOWED_ORIGINS: '' })],
    ['http://localhost:5173'],
    'the old rule let the singular alias grant on its own',
  )
  assert.deepEqual([...parseAllowedOrigins(['']).origins], [])

  const withSlash = 'https://staging.restnest.ca/'
  const legacySet = legacy({ ALLOWED_ORIGINS: withSlash })
  const fixedSet = parseAllowedOrigins([withSlash]).origins
  const writeWithSession = request('https://restnest-staging-api.restnest.workers.dev/admin/rows/guests', {
    method: 'POST',
    headers: { Cookie: 'restnest_session=abc123', Origin: 'https://staging.restnest.ca' },
  })
  // The typo did not fail loudly; it locked the admin out of every write.
  assert.equal(csrfViolation(writeWithSession, legacySet), 'origin_not_allowed')
  assert.equal(csrfViolation(writeWithSession, fixedSet), null)
})

test('an origin that leaves the list stops passing the CSRF gate', () => {
  // Behavioural end of the same change: the deployed set is what the gate sees.
  const withCookie = (origin) => request(
    'https://restnest-staging-api.restnest.workers.dev/admin/rows/guests',
    { method: 'POST', headers: { Cookie: 'restnest_session=abc123', Origin: origin } },
  )
  assert.equal(csrfViolation(withCookie('https://staging.restnest.ca'), DEPLOYED_ALLOWED.origins), null)
  for (const removed of ['http://localhost:5173', 'http://localhost:4173', 'https://restnestnew.clubemkt.digital']) {
    assert.equal(
      csrfViolation(withCookie(removed), DEPLOYED_ALLOWED.origins),
      'origin_not_allowed',
      `${removed} still passes the gate`,
    )
  }
})

test('the Worker no longer reads the singular ALLOWED_ORIGIN alias', () => {
  const source = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /env\.ALLOWED_ORIGIN(?![A-Z])/)
  const types = readFileSync(new URL('../src/types.d.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(types, /^\s*ALLOWED_ORIGIN\?:/m)
})

