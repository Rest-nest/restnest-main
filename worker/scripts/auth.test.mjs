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

test('session token is non-empty and cookie flags are secure-aware', () => {
  const token = createSessionToken()
  assert.ok(token.length >= 32)
  const secureCookie = sessionCookie(token, 60, true)
  assert.match(secureCookie, /HttpOnly/)
  assert.match(secureCookie, /Secure/)
  assert.match(secureCookie, /SameSite=None/)
  const insecureCookie = sessionCookie(token, 60, false)
  assert.doesNotMatch(insecureCookie, /Secure/)
  assert.match(insecureCookie, /SameSite=Lax/)
  assert.match(clearSessionCookie(true), /Max-Age=0/)
})
