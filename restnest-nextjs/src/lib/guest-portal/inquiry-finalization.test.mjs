import test from 'node:test'
import assert from 'node:assert/strict'
import * as crypto from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import * as paymentActivity from './payment-activity.ts'

function load(file, dependencies) {
  const { outputText } = transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  })
  const exports = {}
  runInNewContext(outputText, { exports, require: name => dependencies[name], process, console: { error() {} } })
  return exports
}

const guest = { reservationId: '123', email: 'guest@example.com' }
const booking = {
  id: 123, listingMapId: 42, channelId: 2000, currency: 'CAD', guestEmail: guest.email,
  arrivalDate: '2099-05-01', departureDate: '2099-05-04', status: 'inquiry', totalPrice: 100.01, remainingBalance: 100.01,
}
const charge = { id: 456, reservationId: 123, type: 'charge', amount: 50, title: 'First payment',
  currency: 'CAD', status: 'awaiting', paymentProvider: 'stripe', paymentMethod: 'credit_card_online', scheduledDate: '2099-04-01 10:00:00' }
const balance = { ...charge, id: 457, amount: 50.01, title: 'Final payment', scheduledDate: '2099-04-20 10:00:00' }
const termsModule = load('./inquiry-payment-terms.ts', { './payment-activity': paymentActivity })
const terms = termsModule.inquiryPaymentTerms
const today = '2099-04-01'

test('the checkout exposes the Hostaway installments in date order and reconciles exact cents', () => {
  const result = terms(booking, [balance, charge], today)
  assert.equal(result.totalCents, 10001)
  assert.equal(result.dueTodayCents, 5000)
  assert.equal(result.installments[1].amountCents, 5001)
  assert.equal(terms(booking, [balance, charge], '2099-03-31').dueTodayCents, 0)
})

test('unknown schedules, expired offers, mixed payment methods and conflicting charges cannot start checkout', () => {
  for (const records of [[], [charge], [charge, charge], [charge, { ...balance, status: 'paid' }],
    [charge, { ...balance, reservationId: 999 }], [charge, { ...balance, paymentProvider: 'offline' }],
    [charge, { ...balance, scheduledDate: null }], [charge, { ...balance, type: 'preAuth' }]]) {
    assert.equal(terms(booking, records, today), null)
  }
  assert.equal(terms({ ...booking, arrivalDate: '2099-03-31' }, [charge, balance], today), null)
  assert.equal(terms(booking, [charge, balance, { ...balance, status: 'cancelled' }], today).totalCents, 10001)
})

function fixture({ timeout = false } = {}) {
  const record = { ...booking }
  const charges = [{ ...charge }, { ...balance }]
  const calls = { attachments: 0, confirmations: 0 }
  let claimed = false
  let metadata
  const intent = () => ({ id: 'seti_example', livemode: true, usage: 'off_session', status: 'succeeded',
    client_secret: 'test', payment_method: 'pm_example', created: Math.floor(Date.now() / 1000), metadata })
  const service = load('./inquiry-finalization.ts', {
    'server-only': {},
    'node:crypto': { createHmac: (algorithm) => crypto.createHmac(algorithm, 'test-secret') },
    stripe: { default: class { setupIntents = { create: async input => { metadata = input.metadata; return intent() }, retrieve: async () => intent() } } },
    '@/lib/checkout/domain': { CheckoutError: Error },
    '@/lib/checkout/hostaway': {
      requireHostawayLiveStripe: async () => {},
      verifyHostawayAvailability: async () => {},
      attachHostawayCheckoutCard: async id => {
        assert.equal(id, booking.id)
        calls.attachments++
        if (timeout) throw new Error('Provider response lost')
        return { reservationId: id, paymentProvider: 'stripe', isDefault: 1 }
      },
      confirmHostawayInquiry: async id => {
        assert.equal(id, booking.id)
        calls.confirmations++
        record.status = 'new'
      },
    },
    './booking-identity': { bookingMatchesDirectInquiry: (offer, email) => offer.status === 'inquiry' && offer.guestEmail === email },
    './hostaway': { getGuestCharges: async () => charges, getVerifiedReservation: async () => ({ ...record }) },
    './inquiry-invitations': {
      invitedInquiryIds: async email => new Set(email === guest.email ? [guest.reservationId] : []),
      inquiryFinalizationExists: async () => claimed,
      inquiryFinalizations: () => ({ insert: async () => {
        if (claimed) return { error: { code: '23505' } }
        claimed = true
        return {}
      } }),
    },
    './inquiry-payment-terms': { ...termsModule, inquiryLocalDate: () => today },
  })
  return { service, calls, charges }
}

test('parallel confirmations attach one card and confirm the original Hostaway reservation once', async () => {
  const { service, calls } = fixture()
  await service.prepareInquiryFinalization(guest)
  await Promise.all([service.submitInquiryFinalization(guest, 'seti_example'), service.submitInquiryFinalization(guest, 'seti_example')])
  assert.deepEqual(calls, { attachments: 1, confirmations: 1 })
  assert.equal((await service.getInquiryFinalizationStatus(guest)).state, 'confirmed')
})

test('a changed schedule invalidates consent and a lost provider response prevents repeated writes', async () => {
  const { service, calls, charges } = fixture({ timeout: true })
  await assert.rejects(service.prepareInquiryFinalization({ ...guest, email: 'other@example.com' }), /no longer available/)
  await service.prepareInquiryFinalization(guest)
  charges[1].scheduledDate = '2099-04-19 10:00:00'
  await assert.rejects(service.submitInquiryFinalization(guest, 'seti_example'), /schedule may have changed/)
  assert.deepEqual(calls, { attachments: 0, confirmations: 0 })

  await service.prepareInquiryFinalization(guest)
  assert.equal((await service.submitInquiryFinalization(guest, 'seti_example')).state, 'pending')
  assert.equal((await service.submitInquiryFinalization(guest, 'seti_example')).state, 'pending')
  assert.deepEqual(calls, { attachments: 1, confirmations: 0 })
})
