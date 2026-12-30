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
const today = '2099-04-01'
const booking = {
  id: 123, listingMapId: 42, channelId: 2000, currency: 'CAD', guestEmail: guest.email,
  arrivalDate: '2099-05-01', departureDate: '2099-05-04', status: 'inquiry', totalPrice: 100.01,
}
const charge = { id: 456, reservationId: 123, type: 'charge', status: 'awaiting', paymentProvider: 'stripe' }
const policy = load('./inquiry-card-policy.ts', { './payment-activity': paymentActivity })
const eligible = policy.supportsInquiryCardSave

test('a future direct inquiry can save a card with an empty ledger or only offline and settled charges', () => {
  assert.equal(eligible(booking, [], today), true)
  assert.equal(eligible(booking, [{ ...charge, paymentProvider: 'offline' }, { ...charge, status: 'paid' }], today), true)
})

test('open processor charges or holds and expired or unrelated offers cannot save a card', () => {
  for (const row of [charge, { ...charge, type: 'preAuth' }, { ...charge, paymentProvider: undefined }, { ...charge, reservationId: 456 }]) {
    assert.equal(eligible(booking, [row], today), false)
  }
  assert.equal(eligible(booking, [{ ...charge, status: 'cancelled' }], today), true)
  for (const offer of [
    { ...booking, arrivalDate: '2099-03-31' }, { ...booking, status: 'new' }, { ...booking, channelId: 2002 },
  ]) assert.equal(eligible(offer, [], today), false)
})

function fixture({ timeout = false } = {}) {
  const record = { ...booking }
  const settings = { rulesActive: false, charges: [] }
  const calls = { attachments: 0, updates: 0 }
  let state = 'ready'
  let metadata
  const intent = () => ({ id: 'seti_example', livemode: true, usage: 'off_session', status: 'succeeded',
    client_secret: 'fixture', payment_method: 'pm_example', created: Math.floor(Date.now() / 1000), metadata })
  const service = load('./inquiry-finalization.ts', {
    'server-only': {},
    'node:crypto': { createHmac: algorithm => crypto.createHmac(algorithm, 'test-secret') },
    stripe: { default: class { setupIntents = { create: async input => { metadata = input.metadata; return intent() }, retrieve: async () => intent() } } },
    '@/lib/checkout/domain': { CheckoutError: Error },
    '@/lib/checkout/hostaway': {
      hasHostawayAutoPaymentRules: async () => settings.rulesActive,
      requireHostawayLiveStripe: async () => {},
      attachHostawayCheckoutCard: async id => {
        assert.equal(id, booking.id)
        calls.attachments++
        if (timeout) throw new Error('Provider response lost')
        return { reservationId: id, paymentProvider: 'stripe', isDefault: 1 }
      },
    },
    './hostaway': { getGuestCharges: async () => settings.charges, getVerifiedReservation: async () => ({ ...record }) },
    './inquiry-invitations': {
      invitedInquiryIds: async email => new Set(email === guest.email ? [guest.reservationId] : []),
      inquiryCardState: async () => state,
      inquiryFinalizations: () => ({
        insert: async entry => {
          assert.equal(entry.terms.mode, 'save_card')
          if (state !== 'ready') return { error: { code: '23505' } }
          state = 'pending'
          return {}
        },
        update: entry => {
          assert.ok(entry.card_saved_at)
          const query = { eq: key => {
            if (key === 'reservation_id') return query
            calls.updates++
            state = 'saved'
            return {}
          } }
          return query
        },
      }),
    },
    './inquiry-card-policy': { ...policy, inquiryLocalDate: () => today },
  })
  return { service, calls, settings, record }
}

test('concurrent submissions save the card once and leave the original reservation awaiting manual confirmation', async () => {
  const { service, calls, record } = fixture()
  await service.prepareInquiryFinalization(guest)
  await Promise.all([service.submitInquiryFinalization(guest, 'seti_example'), service.submitInquiryFinalization(guest, 'seti_example')])
  assert.deepEqual(calls, { attachments: 1, updates: 1 })
  assert.equal(record.status, 'inquiry')
  assert.equal((await service.getInquiryFinalizationStatus(guest)).state, 'saved')
  record.status = 'modified'
  assert.equal((await service.getInquiryFinalizationStatus(guest)).state, 'confirmed')
})

test('a changed offer or newly configured automatic payments blocks attachment', async () => {
  const { service, calls, settings, record } = fixture()
  await assert.rejects(service.prepareInquiryFinalization({ ...guest, email: 'other@example.com' }), /no longer available/)
  await service.prepareInquiryFinalization(guest)
  record.totalPrice += 10
  await assert.rejects(service.submitInquiryFinalization(guest, 'seti_example'), /offer or card verification changed/)
  await service.prepareInquiryFinalization(guest)
  settings.rulesActive = true
  await assert.rejects(service.submitInquiryFinalization(guest, 'seti_example'), /card saving is unavailable/)
  assert.deepEqual(calls, { attachments: 0, updates: 0 })
})

test('a lost provider response stays pending without another attachment', async () => {
  const { service, calls } = fixture({ timeout: true })
  await service.prepareInquiryFinalization(guest)
  assert.equal((await service.submitInquiryFinalization(guest, 'seti_example')).state, 'pending')
  assert.equal((await service.submitInquiryFinalization(guest, 'seti_example')).state, 'pending')
  assert.deepEqual(calls, { attachments: 1, updates: 0 })
})
