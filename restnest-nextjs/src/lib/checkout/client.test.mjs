import test from 'node:test'
import assert from 'node:assert/strict'
import { checkoutRequest, CheckoutApiError, forgetMissingAttempt, storageGet, storageSet, storageRemove } from './client.ts'
import { hostawayCheckoutUrl, hostawayDraftKey, hostawayRecoveryKey, readHostawayCheckoutStay, readHostawayCheckoutAccess, requestHostawayCheckout } from './hostaway-browser.ts'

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

test('standalone live checkout keeps the property cookie path on quote and payment requests', async t => {
  const path = '/properties/waterfront-grandeur'
  assert.equal(hostawayCheckoutUrl('waterfront-grandeur'), '/booking/checkout?property=waterfront-grandeur')
  const action = { action: 'review', checkIn: '2027-01-01', checkOut: '2027-01-04', guests: 2 }
  const signal = new AbortController().signal
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, `${path}/checkout-quote`)
    assert.equal(options.method, 'POST')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.signal, signal)
    assert.deepEqual(JSON.parse(options.body), action)
    return Response.json({ methods: { card: true, etransfer: true } })
  })
  assert.deepEqual(await requestHostawayCheckout(path, action, signal), { methods: { card: true, etransfer: true } })
})

test('live drafts and previous payment attempts stay scoped to the original property', () => {
  const path = '/properties/waterfront-grandeur'
  const stay = { checkIn: '2027-01-01', checkOut: '2027-01-04', guests: 2, name: 'Test Guest', email: 'guest@example.com', phone: '5550100' }
  const access = { attemptId: 'example-attempt', token: 'example-token' }
  const storage = new Map([
    [hostawayDraftKey(path), JSON.stringify(stay)],
    [`restnest-hostaway-attempt:${path}`, JSON.stringify(access)],
  ])
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { sessionStorage: { getItem: key => storage.get(key) } } })
  try {
    assert.deepEqual(readHostawayCheckoutStay(path), stay)
    assert.deepEqual(readHostawayCheckoutAccess(path), access)
    assert.equal(hostawayRecoveryKey(path), `restnest-hostaway-attempt:${path}`)
    assert.equal(readHostawayCheckoutStay('/properties/another-home'), null)
    assert.equal(readHostawayCheckoutAccess('/properties/another-home'), null)
  } finally {
    if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor)
    else delete globalThis.window
  }
})
