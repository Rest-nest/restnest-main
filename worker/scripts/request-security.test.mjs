import test from 'node:test'
import assert from 'node:assert/strict'
import { callerOrigin, cookieSitePolicy, csrfViolation } from '../src/request-security.mjs'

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
