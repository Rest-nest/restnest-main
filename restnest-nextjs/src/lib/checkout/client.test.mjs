import test from 'node:test'
import assert from 'node:assert/strict'
import { checkoutRequest, CheckoutApiError, forgetMissingAttempt, storageGet, storageSet, storageRemove } from './client.ts'

test('HTTP status survives API errors and only missing ownership/reference permits automatic forgetting', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ error: 'Temporarily unavailable' }), { status: 503 }))
  await assert.rejects(checkoutRequest('status?id=example'), error => error instanceof CheckoutApiError && error.status === 503 && !forgetMissingAttempt(error))
  assert.equal(forgetMissingAttempt(new CheckoutApiError('Not found', 404)), true)
  assert.equal(forgetMissingAttempt(new CheckoutApiError('No session', 401)), true)
  assert.equal(forgetMissingAttempt(new CheckoutApiError('Expired', 410)), false)
  assert.equal(forgetMissingAttempt(new TypeError('Network interrupted')), false)
})

test('unreadable responses retain status and cannot silently drop recovery references', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('temporarily unavailable', { status: 503 }))
  await assert.rejects(checkoutRequest('status?id=example'), error => error.status === 503 && !forgetMissingAttempt(error))
})

test('blocked session storage is optional and never changes API success into apparent payment failure', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('Storage blocked') } })
  try {
    assert.equal(storageGet('attempt'), null)
    assert.doesNotThrow(() => storageSet('attempt', 'reference'))
    assert.doesNotThrow(() => storageRemove('attempt'))
  } finally {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
    else delete globalThis.sessionStorage
  }
})
