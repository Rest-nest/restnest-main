import test from 'node:test'
import assert from 'node:assert/strict'
import { assertTransition, canTransition, ContentTransitionError } from './state-machine.ts'

test('automation can prepare a draft and request review', () => {
  assert.equal(canTransition('IDEA', 'PLANNED', 'automation'), true)
  assert.equal(canTransition('VALIDATING', 'READY_FOR_REVIEW', 'automation'), true)
})

test('automation can never approve a draft', () => {
  assert.equal(canTransition('READY_FOR_REVIEW', 'APPROVED', 'automation', { reviewerId: 'bot' }), false)
  assert.throws(
    () => assertTransition('READY_FOR_REVIEW', 'APPROVED', 'automation', { reviewerId: 'bot' }),
    ContentTransitionError
  )
})

test('a human can approve only with a reviewer id', () => {
  assert.equal(canTransition('READY_FOR_REVIEW', 'APPROVED', 'human'), false)
  assert.equal(canTransition('READY_FOR_REVIEW', 'APPROVED', 'human', { reviewerId: 'user-1' }), true)
})

test('automation cannot publish an unapproved or unapproved-by-human article', () => {
  assert.equal(canTransition('DRAFT', 'PUBLISHED', 'automation', { hasApproval: true }), false)
  assert.equal(canTransition('SCHEDULED', 'PUBLISHED', 'automation', { hasApproval: false }), false)
})

test('automation may publish a scheduled article that a human approved', () => {
  assert.equal(canTransition('SCHEDULED', 'PUBLISHED', 'automation', { hasApproval: true }), true)
})

test('invalid states and jumps are rejected', () => {
  assert.equal(canTransition('IDEA', 'PUBLISHED', 'human', { hasApproval: true }), false)
  assert.equal(canTransition('NOT_A_STATE', 'DRAFT', 'automation'), false)
})
