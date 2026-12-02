import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guestGuideCopy } from './guide-copy.ts'

test('removes known integration notes while retaining actual house rules', () => {
  assert.equal(guestGuideCopy('TEST LISTING ONLY. This property is not available for accommodation or public booking.\nQuiet hours: 10 pm to 8 am.'), 'Quiet hours: 10 pm to 8 am.')
  assert.equal(guestGuideCopy('This listing is used only for RestNest staging and payment integration testing.'), '')
  assert.equal(guestGuideCopy(null), '')
})

test('does not remove real restrictions or instructions containing the word test', () => {
  const rules = 'Please test the lock before leaving. This property is not available for public events.'
  assert.equal(guestGuideCopy(rules), rules)
})
