import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  parseCookies,
  sessionCookie,
  verifyPassword,
} from '../src/auth-utils.mjs'

test('parseCookies decodes names and values', () => {
  const cookies = parseCookies('a=1; restnest_session=abc%20def; empty=')
  assert.equal(cookies.a, '1')
  assert.equal(cookies.restnest_session, 'abc def')
  assert.equal(cookies.empty, '')
})

test('password hashing verifies only the original password', async () => {
  const hash = await hashPassword('correct horse battery staple')
  assert.equal(await verifyPassword('correct horse battery staple', hash), true)
  assert.equal(await verifyPassword('wrong password', hash), false)
  assert.equal(await verifyPassword('correct horse battery staple', 'not-a-hash'), false)
})

test('session cookie takes SameSite from the request policy', () => {
  const token = createSessionToken()
  assert.ok(token.length >= 32)

  const lax = sessionCookie(token, 60, { secure: true, sameSite: 'Lax' })
  assert.match(lax, /HttpOnly/)
  assert.match(lax, /Secure/)
  assert.match(lax, /SameSite=Lax/)

  const none = sessionCookie(token, 60, { secure: true, sameSite: 'None' })
  assert.match(none, /SameSite=None/)
  assert.match(none, /Secure/)

  // Local dev (http) must never emit Secure, and defaults to Lax.
  const dev = sessionCookie(token, 60, { secure: false })
  assert.doesNotMatch(dev, /Secure/)
  assert.match(dev, /SameSite=Lax/)

  assert.match(clearSessionCookie({ secure: true, sameSite: 'Lax' }), /Max-Age=0/)
  assert.match(clearSessionCookie({ secure: true }), /SameSite=Lax/)
})
