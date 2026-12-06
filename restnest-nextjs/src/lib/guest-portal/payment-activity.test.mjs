import test from 'node:test'
import assert from 'node:assert/strict'
import { guestChargeDate, isCancelledGuestCharge, isScheduledGuestCharge } from './payment-activity.ts'

test('guest views hide both provider spellings of a cancelled payment', () => {
  for (const status of ['cancelled', ' CANCELED ']) assert.equal(isCancelledGuestCharge(status), true)
  for (const status of ['awaiting', 'paid', 'refunded', 'failed']) assert.equal(isCancelledGuestCharge(status), false)
})

test('scheduled dates stay separate from the date a payment is taken', () => {
  assert.equal(isScheduledGuestCharge('awaiting'), true)
  assert.equal(isScheduledGuestCharge('paid'), false)
  assert.equal(guestChargeDate('awaiting', '2026-12-01', '2026-12-08'), '2026-12-08')
  assert.equal(guestChargeDate('paid', '2026-12-01', '2026-12-08'), '2026-12-01')
  assert.equal(guestChargeDate('paid'), null)
})
