import test from 'node:test'
import assert from 'node:assert/strict'
import { parseGuestRequest } from './request-validation.ts'

const input = { id: '5f64c580-cb60-4a04-9163-7aab4c4b87f5', topic: 'Arrival & access', message: ' Please confirm parking instructions. ' }
test('guest identity and price fields cannot enter the accepted request', () => {
  assert.deepEqual(parseGuestRequest({ ...input, guest_email: 'other@example.com', reservation_id: 'other-booking', price: 1 }), { id: input.id, topic: input.topic, message: input.message.trim(), offerId: null })
})
test('rejects malformed bodies, identifiers, topics and message sizes', () => {
  for (const body of [null, [], 'text', { ...input, id: 'not-a-uuid' }, { ...input, topic: 'Unknown' }, { ...input, message: 'short' }, { ...input, message: 'a'.repeat(2001) }, { ...input, message: ' '.repeat(20) }]) assert.equal(parseGuestRequest(body), null)
})
test('service requests require concierge topic and a valid offer identifier', () => {
  assert.equal(parseGuestRequest({ ...input, offerId: input.id }), null)
  assert.equal(parseGuestRequest({ ...input, topic: 'Concierge request', offerId: "1,active.eq.true" }), null)
  assert.equal(parseGuestRequest({ ...input, topic: 'Concierge request', offerId: input.id })?.offerId, input.id)
})
