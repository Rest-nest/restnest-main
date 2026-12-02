import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

const source = await readFile(new URL('./hostaway.ts', import.meta.url), 'utf8')
const mapping = source.slice(source.indexOf('function stagingReservation('), source.indexOf('const stagingSelect'))
const eligibility = source.slice(source.indexOf('export function eligibleAccommodationAmount('))
const policy = await readFile(new URL('./reward-policy.ts', import.meta.url), 'utf8')
const code = stripTypeScriptTypes(`${mapping}\n${eligibility}\n${policy}\nexport { stagingReservation }`)
const { stagingReservation, eligibleAccommodationAmount, earnedPoints } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)

test('staging rewards use accommodation without taxes or fees, preserving payment totals', () => {
  const reservation = stagingReservation({ confirmation_code: 'RN-STG-TEST', base_price: 20, total_price: 22.6, payment_status: 'paid' })
  assert.equal(reservation.totalPrice, 22.6)
  assert.equal(reservation.remainingBalance, 0)
  assert.equal(eligibleAccommodationAmount(reservation), 20)
  assert.equal(earnedPoints(Math.round(eligibleAccommodationAmount(reservation) * 100)), 40)
  const withFees = stagingReservation({ base_price: 20, total_price: 197.2 })
  assert.equal(eligibleAccommodationAmount(withFees), 20)
})

test('missing or invalid accommodation never falls back to the booking total', () => {
  for (const base_price of [null, undefined, -1, NaN]) {
    assert.equal(eligibleAccommodationAmount(stagingReservation({ base_price, total_price: 197.2 })), null)
  }
  assert.equal(eligibleAccommodationAmount(stagingReservation({ base_price: 0, total_price: 150 })), 0)
})

test('staging preserves cancellation and never promotes pending bookings to confirmed', () => {
  for (const [status, expected] of [['cancelled', 'cancelled'], ['tentative', 'inquiry'], ['confirmed', 'new']]) {
    assert.equal(stagingReservation({ status, payment_status: 'paid' }).status, expected)
  }
})
