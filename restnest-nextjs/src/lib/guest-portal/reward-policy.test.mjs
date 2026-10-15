import assert from 'node:assert/strict'
import test from 'node:test'
import { earnedPoints, maximumStayRedemptionPoints, validRedemptionPoints } from './reward-policy.ts'

test('awards two whole points for each eligible accommodation dollar', () => {
  assert.equal(earnedPoints(2_000_000), 40_000)
  assert.equal(earnedPoints(199), 3)
  assert.equal(earnedPoints(-1), 0)
})

test('limits stay redemption to ten percent in one-dollar increments', () => {
  assert.equal(maximumStayRedemptionPoints(500_000), 50_000)
  assert.equal(maximumStayRedemptionPoints(1_999), 100)
  assert.equal(maximumStayRedemptionPoints(-1), 0)
})

test('redemptions start at one hundred points and use one hundred point increments', () => {
  assert.equal(validRedemptionPoints(100), true)
  assert.equal(validRedemptionPoints(1_000), true)
  assert.equal(validRedemptionPoints(150), false)
  assert.equal(validRedemptionPoints(0), false)
})
