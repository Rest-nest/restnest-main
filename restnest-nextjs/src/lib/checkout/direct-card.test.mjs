import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const { outputText } = transpileModule(readFileSync(new URL('./direct-card.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
})

function fixture({ loseReceiptResponse = false, pendingBalance = false } = {}) {
  const payment = {
    id: 'payment-id', listing_id: 42, reservation_id: null, email: 'guest@example.com',
    amount_cents: 5000, total_cents: 10000, stripe_intent_id: 'pi_example', phase: 'capturing',
    details: { review: { quote: { propertyId: 'property-id', checkIn: '2027-05-01', checkOut: '2027-05-04' } },
      guest: { email: 'guest@example.com' }, financeField: [{}] },
  }
  const booking = {
    id: 123, listingMapId: 42, channelId: 2000, currency: 'CAD', guestEmail: payment.email,
    arrivalDate: '2027-05-01', departureDate: '2027-05-04', status: 'inquiry', totalPrice: 100, remainingBalance: 100,
  }
  if (pendingBalance) Object.assign(booking, { status: 'new', remainingBalance: 50 })
  const charges = pendingBalance ? [{ type: 'charge', status: 'awaiting', reservationId: 123 }] : []
  const calls = { booking: 0, receipt: 0, confirmation: 0, refund: 0 }
  const refunds = new Set()
  const hostaway = {
    createHostawayCheckoutInquiry: async () => { calls.booking++; return { ...booking } },
    findDirectHostawayBooking: async () => null,
    readHostawayCheckoutReservation: async () => ({ ...booking }),
    readHostawayCheckoutCharges: async () => charges.map(charge => ({ ...charge })),
    recordHostawayDirectCardReceipt: async (id, cents, title) => {
      calls.receipt++
      charges.push({ id: 456, title, amount: cents / 100, reservationId: id, currency: 'CAD', paymentProvider: 'offline', status: 'paid' })
      booking.remainingBalance -= cents / 100
      if (loseReceiptResponse) throw new Error('Hostaway timed out after saving')
    },
    confirmHostawayTransferInquiry: async () => { calls.confirmation++; booking.status = 'new' },
    recordHostawayDirectCardRefund: async (id, chargeId, cents, title) => {
      assert.equal(chargeId, 456)
      calls.refund++
      charges.push({ id: 789, title, type: 'refund', amount: -cents / 100, currency: 'CAD' })
    },
  }
  function from(table) {
    const where = new Map()
    let patch
    const paymentTable = table === 'restnest_direct_card_payments'
    const query = {
      select: () => query,
      update: values => { patch = values; return query },
      eq: (key, value) => { where.set(key, value); return query },
      maybeSingle: async () => {
        if (!paymentTable || Array.from(where).some(([key, value]) => payment[key] !== value)) return { data: null }
        if (patch) Object.assign(payment, patch)
        return { data: { ...payment } }
      },
      insert: async ({ stripe_refund_id }) => {
        if (refunds.has(stripe_refund_id)) return { error: { code: '23505' } }
        refunds.add(stripe_refund_id)
        return {}
      },
    }
    return query
  }
  const dependencies = {
    'server-only': {},
    'stripe': class {},
    'node:crypto': {},
    '@/lib/guest-portal/store': { guestPortalStore: () => ({ from }) },
    '@/lib/guest-portal/hostaway-crm': { syncHostawayCrmBooking: async () => true },
    '@/lib/guest-portal/booking-invitations': { queueGuestBookingInvitation: async () => {} },
    './domain': { CheckoutError: Error },
    './hostaway-onsite': {},
    './stripe': {},
    './hostaway': hostaway,
    './hostaway-payment-state': { hasOpenHostawayCharge: charge => charge.status === 'awaiting' },
  }
  const exports = {}
  runInNewContext(outputText, { exports, require: name => dependencies[name], console })
  const intent = {
    id: 'pi_example', currency: 'cad', livemode: true, status: 'succeeded', amount: 5000, amount_received: 5000,
    metadata: { restnest_direct_payment: payment.id },
  }
  return { service: exports, payment, intent, calls }
}

test('an uncertain Hostaway receipt is recovered from the ledger without posting it twice', async () => {
  const { service, payment, intent, calls } = fixture({ loseReceiptResponse: true })
  await assert.rejects(service.reconcileDirectCard({ ...payment }, intent), /timed out/)
  assert.equal(payment.phase, 'recording_receipt')
  assert.equal((await service.reconcileDirectCard({ ...payment }, intent)).phase, 'complete')
  await service.reconcileDirectCard({ ...payment }, intent)
  assert.deepEqual(calls, { booking: 1, receipt: 1, confirmation: 1, refund: 0 })
})

test('a replayed Stripe refund is registered in Hostaway only once', async () => {
  const { service, payment, intent, calls } = fixture()
  await service.reconcileDirectCard({ ...payment }, intent)
  const refund = { id: 're_example', payment_intent: intent.id, status: 'succeeded', currency: 'cad', amount: 2500 }
  assert.equal(await service.reconcileDirectRefund(refund), true)
  assert.equal(await service.reconcileDirectRefund(refund), true)
  assert.equal(calls.refund, 1)
})

test('a pending Hostaway charge blocks attempts to collect the balance in Stripe', async () => {
  const { service, payment } = fixture({ pendingBalance: true })
  await assert.rejects(service.checkPayableBalance(123, payment.email), /already scheduled/)
})
