import assert from 'node:assert/strict'
import { test } from 'node:test'
import { doorCodeAvailableAt, reservationUtcHourToLocal, stayIsAccessible } from './access-window.ts'

test('reservation UTC hours map to the stay calendar day, including next UTC day', () => {
  assert.equal(reservationUtcHourToLocal('2026-11-12', 23), 16)
  assert.equal(reservationUtcHourToLocal('2026-11-12', 1), 18)
  assert.equal(reservationUtcHourToLocal('2026-11-12', 18), 11)
  assert.equal(reservationUtcHourToLocal('2026-11-12', 25), null)
  assert.equal(reservationUtcHourToLocal('invalid', 18), null)
  assert.equal(reservationUtcHourToLocal('2026-11-12', null), null)
  assert.equal(doorCodeAvailableAt('2026-11-12', reservationUtcHourToLocal('2026-11-12', 1))?.toISOString(), '2026-11-12T01:00:00.000Z')
})

test('access is available before check-in and until the local checkout hour', () => {
  assert.equal(stayIsAccessible('2026-11-17', 11, 0, new Date('2026-11-16T20:00:00Z')), true)
  assert.equal(stayIsAccessible('2026-11-17', 11, 0, new Date('2026-11-17T17:59:00Z')), true)
  assert.equal(stayIsAccessible('2026-11-17', 11, 0, new Date('2026-11-17T18:00:00Z')), false)
})

test('Pacific local time is used, including B.C. permanent daylight time in 2026', () => {
  assert.equal(stayIsAccessible('2026-07-10', 11, 0, new Date('2026-07-10T17:59:00Z')), true)
  assert.equal(stayIsAccessible('2026-07-10', 11, 0, new Date('2026-07-10T18:00:00Z')), false)
})

test('missing or unspecified stay dates deny access', () => {
  assert.equal(stayIsAccessible(null, 11, 0), false)
  assert.equal(stayIsAccessible('2026-11-17', 11, 1), false)
  assert.equal(stayIsAccessible('not-a-date', 11, 0), false)
  assert.equal(stayIsAccessible('2026-02-31', 11, 0), false)
})

test('missing checkout hour denies access until listing timing is resolved', () => {
  assert.equal(stayIsAccessible('2026-11-17', null, 0, new Date('2026-11-17T17:59:00Z')), false)
})

test('door code release is exactly 24 hours before local check-in', () => {
  assert.equal(doorCodeAvailableAt('2026-11-12', 16)?.toISOString(), '2026-11-11T23:00:00.000Z')
  assert.equal(doorCodeAvailableAt('2026-11-12', null), null)
  assert.equal(doorCodeAvailableAt('invalid', 16), null)
})
