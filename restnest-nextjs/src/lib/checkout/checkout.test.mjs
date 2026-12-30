import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkoutMode, directCardCheckoutOrigin, hostawayCheckoutOrigin, hostawayReviewOrigin } from './config.ts'
import { DEMO_PROPERTY, selection, owned, balanceDueDate, publicAttempt, mockQuote, prepare, confirm, authenticate, reconcile, RETENTION_MS } from './domain.ts'
import { MockCheckoutStore } from './store.ts'
import { CheckoutService } from './service.ts'
import { hostawayCrmStatus, normalizeFinancials } from './financials.ts'
import { checkPaymentEvidence } from '../../../scripts/hostaway-payment-evidence.mjs'
import { hasOpenHostawayCharge, hostawayPaymentState, hostawayTransferState, initialChargeMatches } from './hostaway-payment-state.ts'
import { hostawayCardSetupOrigin, hostawayEtransferSettings } from './config.ts'
import { hostawayCreditComponent, liveCreditLimit, validLiveCredit } from './hostaway-credit.ts'

test('direct collection requires the live site configuration and a dedicated Stripe webhook', () => {
  const env = {
    CHECKOUT_MODE: 'hostaway', CHECKOUT_ORIGIN: 'https://restnest.ca',
    HOSTAWAY_CHECKOUT_REVIEW_ENABLED: 'true', HOSTAWAY_ONSITE_CHECKOUT_ENABLED: 'true',
    HOSTAWAY_RESERVATION_WRITES_ENABLED: 'true', HOSTAWAY_CHECKOUT_IDEMPOTENCY_SECRET: 'a'.repeat(64),
    STRIPE_SECRET_KEY: 'rk_live_example', STRIPE_PUBLISHABLE_KEY: 'pk_live_example',
  }
  assert.equal(directCardCheckoutOrigin(env), null)
  assert.equal(directCardCheckoutOrigin({ ...env, RESTNEST_DIRECT_CARD_ENABLED: 'true' }), null)
  assert.equal(directCardCheckoutOrigin({ ...env, RESTNEST_DIRECT_CARD_ENABLED: 'true', STRIPE_DIRECT_WEBHOOK_SECRET: 'whsec_example' }), env.CHECKOUT_ORIGIN)
  assert.equal(directCardCheckoutOrigin({
    ...env, RESTNEST_DIRECT_CARD_ENABLED: 'true', STRIPE_DIRECT_WEBHOOK_SECRET: 'whsec_example', STRIPE_SECRET_KEY: 'sk_test_example',
  }), null)
})

test('balance collection treats pending, failed and unknown charges as blocking', () => {
  for (const status of ['awaiting', 'failed', 'paused', 'processing', undefined]) {
    assert.equal(hasOpenHostawayCharge({ type: 'charge', status }), true)
  }
  for (const status of ['paid', 'succeeded', 'cancelled', 'refunded']) {
    assert.equal(hasOpenHostawayCharge({ type: 'charge', status }), false)
  }
  assert.equal(hasOpenHostawayCharge({ type: 'preAuth', status: 'awaitingHold' }), false)
  assert.equal(hasOpenHostawayCharge({ type: 'refund', status: 'paid' }), false)
})

test('live transfer credits use eligible accommodation and reduce the Hostaway price in exact cents', () => {
  const quote = { totalCents: 120000, components: [
    { cents: 100000, kind: 'accommodation' }, { cents: -6000, kind: 'discount' },
    { cents: 15000, kind: 'tax' }, { cents: 11000, kind: 'fee' },
  ] }
  assert.equal(liveCreditLimit(quote, 20000), 9400)
  assert.equal(liveCreditLimit(quote, 1250), 1200)
  assert.equal(validLiveCredit(1250, 9400), false)
  assert.equal(validLiveCredit(9500, 9400), false)
  assert.equal(validLiveCredit(9400, 9400), true)
  const component = hostawayCreditComponent(9400)
  assert.equal(component.type, 'discount')
  assert.equal(component.isIncludedInTotalPrice, 1)
  assert.equal(component.total, -94)
})

test('live transfer can be configured without Stripe and is disabled without its recipient', () => {
  const env = { CHECKOUT_MODE: 'hostaway', CHECKOUT_ORIGIN: 'https://restnest.ca',
    HOSTAWAY_CHECKOUT_REVIEW_ENABLED: 'true', HOSTAWAY_ONSITE_CHECKOUT_ENABLED: 'true',
    HOSTAWAY_RESERVATION_WRITES_ENABLED: 'true', HOSTAWAY_CHECKOUT_IDEMPOTENCY_SECRET: 'a'.repeat(64),
    HOSTAWAY_ETRANSFER_ENABLED: 'true' }
  assert.equal(hostawayEtransferSettings(env), null)
  assert.deepEqual(hostawayEtransferSettings({ ...env, HOSTAWAY_ETRANSFER_EMAIL: 'payments@example.com' }),
    { origin: env.CHECKOUT_ORIGIN, email: 'payments@example.com' })
  assert.equal(hostawayCardSetupOrigin(env), null)
})

test('a live bank transfer stays pending until Hostaway records matching receipt and confirms the booking', () => {
  const expected = { reservationId: 10, listingId: 20, totalCents: 10000, dueCents: 5000 }
  const booking = { id: 10, listingMapId: 20, currency: 'CAD', totalPrice: 100, remainingBalance: 100, status: 'inquiry' }
  const charge = { id: 1, reservationId: 10, type: 'charge', status: 'paid', currency: 'CAD', paymentProvider: 'offline', paymentMethod: 'bank_transfer', amount: 50 }
  assert.equal(hostawayTransferState(booking, [], expected), 'transfer_pending')
  assert.equal(hostawayTransferState({ ...booking, remainingBalance: 50 }, [charge], expected), 'transfer_under_review')
  assert.equal(hostawayTransferState({ ...booking, status: 'new', remainingBalance: 50 }, [charge], expected), 'deposit_paid')
  assert.equal(hostawayTransferState({ ...booking, status: 'new', remainingBalance: 0 }, [charge, { ...charge, id: 2 }], expected), 'paid')
  assert.equal(hostawayTransferState({ ...booking, status: 'new', remainingBalance: 0 }, [charge, charge], expected), 'needs_review')
  assert.equal(hostawayTransferState({ ...booking, status: 'new', remainingBalance: 50 }, [{ ...charge, paymentProvider: 'stripe' }], expected), 'needs_review')
  assert.equal(hostawayTransferState({ ...booking, status: 'cancelled' }, [], expected), 'cancelled')
  assert.equal(hostawayTransferState({ ...booking, status: 'cancelled', remainingBalance: 50 }, [charge], expected), 'needs_review')
})

test('the on-site flow reports only amounts confirmed by Hostaway', () => {
  const expected = { reservationId: 10, listingId: 20, totalCents: 10000, dueCents: 5000 }
  const reservation = { id: 10, listingMapId: 20, currency: 'CAD', totalPrice: 100, status: 'new' }
  assert.equal(hostawayPaymentState({ ...reservation, status: 'inquiry', remainingBalance: 50, paymentStatus: 'Partially Paid' }, expected), 'pending')
  assert.equal(hostawayPaymentState({ ...reservation, remainingBalance: 50, paymentStatus: 'Partially Paid' }, expected), 'deposit_paid')
  assert.equal(hostawayPaymentState({ ...reservation, remainingBalance: 0, paymentStatus: 'Paid' }, expected), 'needs_review')
  assert.equal(hostawayPaymentState({ ...reservation, remainingBalance: 0, paymentStatus: 'Paid' }, { ...expected, dueCents: 10000 }), 'paid')
  assert.equal(hostawayPaymentState({ ...reservation, remainingBalance: 0, paymentStatus: 'Unknown' }, { ...expected, dueCents: 10000 }), 'pending')
})

test('an equal total across two charges is not a valid single payment', () => {
  const expected = { reservationId: 10, totalCents: 10000, dueCents: 10000, balanceDate: null }
  const paid = { reservationId: 10, type: 'charge', currency: 'CAD', paymentProvider: 'stripe', status: 'paid', amount: 100 }
  assert.equal(initialChargeMatches([paid], expected), true)
  assert.equal(initialChargeMatches([{ ...paid, amount: 50 }, { ...paid, amount: 50 }], expected), false)
  const split = { ...expected, dueCents: 5000, balanceDate: '2027-04-01' }
  const upcoming = { ...paid, status: 'awaiting', scheduledDate: '2027-04-01 11:00:00', amount: 50 }
  assert.equal(initialChargeMatches([{ ...paid, amount: 50 }, upcoming], split), true)
  assert.equal(initialChargeMatches([{ ...paid, amount: 50 }, { ...upcoming, scheduledDate: '2027-04-02' }], split), false)
})

test('card checkout accepts standard and restricted live Stripe keys only after activation', () => {
  const env = { CHECKOUT_MODE: 'hostaway', CHECKOUT_ORIGIN: 'https://restnest.ca',
    HOSTAWAY_CHECKOUT_REVIEW_ENABLED: 'true', HOSTAWAY_RESERVATION_WRITES_ENABLED: 'true',
    HOSTAWAY_CHECKOUT_IDEMPOTENCY_SECRET: 'a'.repeat(64), STRIPE_PUBLISHABLE_KEY: 'pk_live_example', STRIPE_SECRET_KEY: 'sk_live_example' }
  assert.equal(hostawayCardSetupOrigin(env), null)
  const enabled = { ...env, HOSTAWAY_ONSITE_CHECKOUT_ENABLED: 'true' }
  assert.equal(hostawayCardSetupOrigin(enabled), env.CHECKOUT_ORIGIN)
  const restricted = { ...enabled, STRIPE_SECRET_KEY: 'rk_live_example' }
  assert.equal(hostawayCardSetupOrigin(restricted), env.CHECKOUT_ORIGIN)
  assert.equal(hostawayCardSetupOrigin({ ...restricted, HOSTAWAY_RESERVATION_WRITES_ENABLED: 'false' }), null)
  for (const invalid of ['sk_test_example', 'rk_test_example', 'pk_live_example', 'rk_live_', 'rk_live_example trailing']) {
    assert.equal(hostawayCardSetupOrigin({ ...enabled, STRIPE_SECRET_KEY: invalid }), null)
  }
})

test('Hostaway review can be enabled without enabling reservation writes or staging', () => {
  const env = { CHECKOUT_MODE: 'hostaway', CHECKOUT_ORIGIN: 'https://restnest.ca' }
  assert.equal(hostawayReviewOrigin(env), null)
  const review = { ...env, HOSTAWAY_CHECKOUT_REVIEW_ENABLED: 'true' }
  assert.equal(hostawayReviewOrigin(review), env.CHECKOUT_ORIGIN)
  assert.equal(hostawayCheckoutOrigin(review), null)
  assert.equal(checkoutMode(review), 'disabled')
  assert.equal(hostawayReviewOrigin({ ...review, CHECKOUT_ORIGIN: 'https://restnest.ca.example.com' }), null)
})

test('Hostaway CRM keeps pending stays tentative and requires payment evidence for refunds', () => {
  assert.deepEqual(hostawayCrmStatus({ status: 'awaitingPayment', totalPrice: 100, remainingBalance: 100 }, false),
    { status: 'tentative', paymentStatus: 'pending', cancelled: false })
  assert.deepEqual(hostawayCrmStatus({ status: 'cancelled' }, false),
    { status: 'cancelled', paymentStatus: 'pending', cancelled: true })
  assert.deepEqual(hostawayCrmStatus({ status: 'new', totalPrice: 100, remainingBalance: 50 }, false),
    { status: 'confirmed', paymentStatus: 'partial', cancelled: false })
})

test('Hostaway payment evidence distinguishes the 45-day cutoff from an early merged charge', () => {
  const booking = { id: 10, listingMapId: 20, channelId: 2000, currency: 'CAD', status: 'new',
    totalPrice: 100, remainingBalance: 0, reservationDate: '2027-01-01 10:00:00', arrivalDate: '2027-02-15' }
  const charge = { id: 1, reservationId: 10, type: 'charge', status: 'paid', currency: 'CAD',
    paymentProvider: 'stripe', isManual: 0, amount: 100, chargeDate: '2027-01-01' }
  assert.equal(checkPaymentEvidence(booking, [charge], 20).result, 'match')
  const later = { ...booking, arrivalDate: '2027-02-16' }
  assert.equal(checkPaymentEvidence(later, [charge], 20).result, 'mismatch')
  const balance = { ...charge, id: 2, status: 'awaiting', chargeDate: null, scheduledDate: '2027-01-02', amount: 50 }
  assert.equal(checkPaymentEvidence({ ...later, remainingBalance: 50 }, [{ ...charge, amount: 50 }, balance], 20).result, 'match')
  assert.equal(checkPaymentEvidence(booking, [{ ...charge, isManual: 1 }], 20).result, 'inconclusive')
})

// Keep calendar, quote age and durable cleanup tests independent of the execution date.
test.mock.method(Date, 'now', () => Date.parse('2027-03-01T12:00:00Z'))

const input = {
  propertyId: DEMO_PROPERTY.id,
  checkIn: '2027-04-01',
  checkOut: '2027-04-04',
  guests: 2,
  operationKey: 'quote-operation-0001',
  name: 'Test Guest',
  email: 'guest@example.com',
  phone: '+15555550123',
}
const attempt = () => ({ id: 'a'.repeat(64), owner: 'owner', fingerprint: 'fingerprint', quote: mockQuote(input, DEMO_PROPERTY), createdAt: Date.now(), expiresAt: Date.now() + 60000, state: 'quoted' })

test('only explicit staging mode with the write switch and a safe origin is enabled', () => {
  const env = { CHECKOUT_MODE: 'staging', CHECKOUT_STAGING_WRITE_ENABLED: 'true', CHECKOUT_ORIGIN: 'http://127.0.0.1:3010' }
  assert.equal(checkoutMode(env), 'staging')
  assert.equal(checkoutMode({ ...env, CHECKOUT_ORIGIN: 'https://staging.restnest.example' }), 'staging')
  for (const change of [{ CHECKOUT_STAGING_WRITE_ENABLED: undefined }, { CHECKOUT_MODE: 'live' }, { CHECKOUT_MODE: 'test' }, { CHECKOUT_MODE: undefined }, { CHECKOUT_ORIGIN: 'https://restnest.ca' }, { CHECKOUT_ORIGIN: 'https://www.restnest.ca' }, { CHECKOUT_ORIGIN: 'https://admin.restnest.ca' }, { CHECKOUT_ORIGIN: 'http://127.0.0.1.evil.test' }, { CHECKOUT_ORIGIN: 'http://user@localhost:3010' }, { CHECKOUT_ORIGIN: 'http://localhost:3010/?remote=1' }]) assert.equal(checkoutMode({ ...env, ...change }), 'disabled')
})

test('calendar validity, past dates, excessive length and occupancy are rejected', () => {
  for (const change of [{ checkIn: '2027-02-30' }, { checkOut: '2027-04-01' }, { checkOut: '2027-06-01' }, { guests: 1.5 }, { guests: 0 }, { checkIn: '2020-01-01' }]) assert.throws(() => selection({ ...input, ...change }))
  assert.throws(() => mockQuote({ ...input, guests: 9 }, DEMO_PROPERTY))
})

test('server calculation ignores client amounts and does not invent fees or taxes', () => {
  const valid = selection({ ...input, totalCents: 1, nightlyRate: 1 })
  const quote = mockQuote(valid, DEMO_PROPERTY)
  assert.equal(quote.totalCents, 120000)
  assert.deepEqual(quote.components.map(({ kind }) => kind), ['accommodation'])
  assert.equal(quote.totalCents, quote.components.reduce((sum, c) => sum + c.cents, 0))
})

test('45-day payment cutoff follows the property calendar', () => {
  const now = Date.now()
  assert.equal(balanceDueDate('2027-04-14', now), undefined)
  assert.equal(balanceDueDate('2027-04-15', now), undefined)
  assert.equal(balanceDueDate('2027-04-16', now), '2027-03-02')
  assert.equal(balanceDueDate('2027-04-15', Date.parse('2027-03-01T05:00:00Z')), '2027-03-01')
  assert.equal(balanceDueDate('2027-04-15', Date.parse('2027-03-01T09:00:00Z')), undefined)
})

test('deposit settlement preserves the unpaid balance and rounds odd cents once', () => {
  const value = attempt()
  value.quote.totalCents = 10001
  value.quote.balanceDueDate = '2027-03-02'
  prepare(value)
  assert.equal(publicAttempt(value).dueNowCents, 5001)
  assert.throws(() => confirm(value, 'payment-operation-1', 'success', 10001), { status: 409 })
  confirm(value, 'payment-operation-1', 'success', 5001)
  assert.equal(publicAttempt(value).paidCents, 5001)
  assert.equal(publicAttempt(value).remainingCents, 5000)
})

test('ownership and expiration protect every attempt lookup', () => {
  const value = attempt()
  assert.throws(() => owned(value, 'another-owner'), { status: 404 })
  assert.throws(() => owned({ ...value, createdAt: Date.now() - RETENTION_MS }, 'owner'), { status: 410 })
  assert.doesNotThrow(() => owned({ ...value, expiresAt: 1 }, 'owner'))
})

test('setup does not report paid; accepted amount cannot be changed by the browser', () => {
  const value = prepare(attempt())
  assert.equal(value.state, 'ready')
  assert.throws(() => confirm(value, 'payment-operation-1', 'success', 1), { status: 409 })
  assert.equal(value.state, 'ready')
})

test('duplicate confirm reuses same reservation and rejects different outcomes or operation keys', () => {
  const value = prepare(attempt())
  confirm(value, 'payment-operation-1', 'success', value.quote.totalCents)
  const reservation = value.mockReservationId
  confirm(value, 'payment-operation-1', 'success', value.quote.totalCents)
  assert.equal(value.mockReservationId, reservation)
  assert.equal(value.state, 'paid')
  assert.equal(value.message, undefined)
  assert.throws(() => confirm(value, 'payment-operation-2', 'success', value.quote.totalCents), { status: 409 })
  assert.throws(() => confirm(value, 'payment-operation-1', 'decline', value.quote.totalCents), { status: 409 })
})

test('verification must complete before paid and cancellation stays failed', () => {
  for (const action of ['complete', 'cancel']) {
    const value = prepare(attempt())
    confirm(value, 'payment-operation-1', 'authentication', value.quote.totalCents)
    assert.equal(value.state, 'requires_action')
    authenticate(value, action)
    assert.equal(value.state, action === 'complete' ? 'paid' : 'failed')
  }
})

test('timeout reconciles the same attempt without a second mutation', () => {
  const value = prepare(attempt())
  confirm(value, 'payment-operation-1', 'timeout', value.quote.totalCents)
  const reservation = value.mockReservationId
  assert.equal(value.state, 'pending')
  reconcile(value)
  assert.equal(value.state, 'paid')
  assert.equal(value.mockReservationId, reservation)
  assert.equal(value.message, undefined)
})

test('decline, price changes and availability conflicts cannot become paid through status refresh', () => {
  for (const outcome of ['decline', 'price-change', 'unavailable']) {
    const value = prepare(attempt())
    confirm(value, 'payment-operation-1', outcome, value.quote.totalCents)
    reconcile(value)
    assert.equal(value.state, 'failed')
  }
})

test('durable concurrent requests produce one quote and one confirm, survive new store instances', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'restnest-checkout-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const store = new MockCheckoutStore(directory)
  const service = new CheckoutService(store, async () => DEMO_PROPERTY)
  const quotes = await Promise.all(Array.from({ length: 8 }, () => service.quote('owner', input)))
  assert.equal(new Set(quotes.map(q => q.id)).size, 1)
  const id = quotes[0].id
  await assert.rejects(service.quote('owner', { ...input, guests: 3 }), { status: 409 })
  await assert.rejects(service.update('other-owner', id, 'status'), { status: 404 })
  await service.update('owner', id, 'setup')
  const payload = { operationKey: 'payment-operation-1', outcome: 'success', acceptedCents: quotes[0].quote.totalCents }
  const completed = await Promise.all(Array.from({ length: 8 }, () => service.update('owner', id, 'confirm', payload)))
  assert.equal(new Set(completed.map(q => q.reservationId)).size, 1)
  const restored = await new CheckoutService(new MockCheckoutStore(directory), async () => DEMO_PROPERTY).update('owner', id, 'status')
  assert.equal(restored.state, 'paid')
  await store.transaction(data => { data.attempts[id].expiresAt = Date.now() - 1000 })
  assert.equal((await service.update('owner', id, 'status')).state, 'paid')
  await store.transaction(data => { data.attempts[id].createdAt = Date.now() - RETENTION_MS })
  await assert.rejects(service.update('owner', id, 'status'), { status: 410 })
})

test('reservation Paid and zero balance prevail over null isPaid and stale child transaction fields', () => {
  const result = normalizeFinancials({ totalPrice: 1430.32, remainingBalance: 0, paymentStatus: 'Paid', currency: 'CAD', isPaid: null }, [
    { id: 1, amount: 1430.32, capturedAmount: 0, status: 'paid', paymentProvider: 'stripe', paymentProviderChargeId: 'ch_example', transactions: [{ status: 'awaiting', amount: 715.16, balanceTransactionId: 'txn_example' }] },
  ])
  assert.equal(result.status, 'paid')
  assert.equal(result.paid, 1430.32)
  assert.deepEqual(result.transactions[0].balanceTransactionIds, ['txn_example'])
})

test('a charge marked paid alone cannot turn missing reservation totals into payment confirmation', () => {
  const result = normalizeFinancials({}, [{ status: 'paid', amount: 500, paymentProvider: 'stripe' }])
  assert.equal(result.status, 'pending')
  assert.equal(result.paid, null)
  assert.equal(normalizeFinancials({ totalPrice: 100, remainingBalance: 50, paymentStatus: 'Paid' }).status, 'partially_paid')
  assert.equal(normalizeFinancials({ remainingBalance: 0, paymentStatus: 'Paid' }).status, 'pending')
  assert.equal(normalizeFinancials({ totalPrice: -1, remainingBalance: 0, paymentStatus: 'Paid' }).status, 'pending')
})

test('expired quotes cannot begin collection but submitted pending/verification/results stay recoverable', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'restnest-checkout-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  let now = Date.now()
  const clock = () => now
  const store = new MockCheckoutStore(directory, clock)
  const service = new CheckoutService(store, async () => DEMO_PROPERTY, clock)
  const values = []
  for (const [index, outcome] of ['timeout', 'authentication', 'success', null].entries()) {
    const quote = await service.quote('owner', { ...input, operationKey: `quote-recovery-operation-${index}` })
    await service.update('owner', quote.id, 'setup')
    if (outcome) await service.update('owner', quote.id, 'confirm', { operationKey: `confirm-recovery-operation-${index}`, outcome, acceptedCents: quote.quote.totalCents })
    values.push(quote)
  }
  now += 16 * 60000
  assert.equal((await service.update('owner', values[0].id, 'status')).state, 'paid')
  assert.equal((await service.update('owner', values[1].id, 'confirm', { authentication: 'complete' })).state, 'paid')
  assert.equal((await service.update('owner', values[2].id, 'status')).state, 'paid')
  assert.equal((await service.update('owner', values[2].id, 'confirm', { operationKey: 'confirm-recovery-operation-2', outcome: 'success', acceptedCents: values[2].quote.totalCents })).state, 'paid')
  await assert.rejects(service.update('owner', values[3].id, 'confirm', { operationKey: 'confirm-recovery-operation-3', outcome: 'success', acceptedCents: values[3].quote.totalCents }), { status: 410 })
  await assert.rejects(service.update('owner', values[3].id, 'setup'), { status: 410 })
  now += RETENTION_MS
  await assert.rejects(service.update('owner', values[0].id, 'status'), { status: 410 })
})

test('rejected requests consume durable rate limits without committing invalid attempt mutations', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'restnest-checkout-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const store = new MockCheckoutStore(directory)
  const service = new CheckoutService(store, async () => DEMO_PROPERTY)
  for (let i = 0; i < 30; i++) await assert.rejects(service.quote('owner', { ...input, guests: 0 }), { status: 400 })
  await assert.rejects(service.quote('owner', input), { status: 429 })
  await store.transaction(data => {
    assert.equal(data.limits['owner:quote'].count, 30)
    assert.deepEqual(data.attempts, {})
  })
})

test('malformed optional charge details never discard a valid reservation summary', () => {
  const reservation = { totalPrice: 100, remainingBalance: 0, paymentStatus: 'Paid', currency: 'CAD' }
  for (const charges of [null, {}, [null], [{ paymentProvider: 'stripe', transactions: [null] }], [{ transactions: 'broken' }], [{ status: 123 }], [{ transactions: [{ amount: 'invalid' }] }]]) {
    const value = normalizeFinancials(reservation, charges)
    assert.equal(value.status, 'paid')
    assert.equal(value.total, 100)
    assert.equal(value.transactionsAvailable, false)
    assert.deepEqual(value.transactions, [])
  }
})
