import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_GUEST_POLICY, parseGuestPolicy } from './policy-values.ts'
import { doorCodeAvailableAt } from './access-window.ts'

test('agreed defaults keep the guide open and close stay access at checkout', () => {
  assert.deepEqual(DEFAULT_GUEST_POLICY, { address_hours: 48, guide_hours: null, door_hours: 24, checkout_hours: 0 })
  assert.deepEqual(parseGuestPolicy({ ...DEFAULT_GUEST_POLICY, updated_by: 'untrusted' }), DEFAULT_GUEST_POLICY)
})
test('access settings reject missing, fractional and out-of-range values', () => {
  for (const change of [{ door_hours: -1 }, { door_hours: 169 }, { checkout_hours: 25 }, { guide_hours: 721 }, { address_hours: '48' }, { checkout_hours: 0.5 }, { door_hours: NaN }]) {
    assert.equal(parseGuestPolicy({ ...DEFAULT_GUEST_POLICY, ...change }), null)
  }
  assert.equal(parseGuestPolicy({}), null)
})
test('configured release uses elapsed hours and rejects invalid timing', () => {
  const checkIn = doorCodeAvailableAt('2026-11-12', 16, undefined, 0)
  assert.ok(checkIn)
  for (const hours of [24, 48, 168]) {
    assert.equal(checkIn.getTime() - doorCodeAvailableAt('2026-11-12', 16, undefined, hours).getTime(), hours * 3600000)
  }
  assert.equal(doorCodeAvailableAt('2026-11-12', null, undefined, 48), null)
  assert.equal(doorCodeAvailableAt('2026-11-12', 16, undefined, -1), null)
})
