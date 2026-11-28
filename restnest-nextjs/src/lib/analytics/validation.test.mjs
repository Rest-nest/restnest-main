import test from 'node:test'
import assert from 'node:assert/strict'
import { isOptedOut, validateEventPayload } from './validation.ts'

const base = () => ({
  eventName: 'page_view',
  eventVersion: 1,
  occurredAt: new Date().toISOString(),
  visitorId: 'visitor-123',
  sessionId: 'session-123',
  pagePath: '/blog/restnest-guide',
  properties: { category: 'blog' },
  consent: { analytics: true },
})

test('accepts a valid first-party event', () => {
  const result = validateEventPayload(base())
  assert.equal(result.ok, true)
  if (result.ok) {
    assert.equal(result.value.eventName, 'page_view')
    assert.equal(result.value.properties.category, 'blog')
  }
})

test('rejects unsupported events and unsafe paths', () => {
  assert.equal(validateEventPayload({ ...base(), eventName: 'delete_account' }).ok, false)
  assert.equal(validateEventPayload({ ...base(), pagePath: 'javascript:alert(1)' }).ok, false)
})

test('strips personal identifiers from properties', () => {
  const result = validateEventPayload({
    ...base(),
    properties: {
      email: 'guest@example.com',
      phone: '+1 555 123 4567',
      note: 'call jane@example.com',
      category: 'properties',
      count: 2,
    },
  })
  assert.equal(result.ok, true)
  if (result.ok) {
    assert.equal('email' in result.value.properties, false)
    assert.equal('phone' in result.value.properties, false)
    assert.equal('note' in result.value.properties, false)
    assert.equal(result.value.properties.category, 'properties')
    assert.equal(result.value.properties.count, 2)
  }
})

test('consent opt-out returns an event that the endpoint must ignore', () => {
  const result = validateEventPayload({ ...base(), consent: { analytics: false } })
  assert.equal(result.ok, true)
  if (result.ok) {
    assert.equal(isOptedOut(result.value), true)
    assert.deepEqual(result.value.properties, {})
  }
})

test('rejects stale timestamps and malformed uuids', () => {
  const stale = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
  assert.equal(validateEventPayload({ ...base(), occurredAt: stale }).ok, false)
  assert.equal(validateEventPayload({ ...base(), propertyId: 'not-a-uuid' }).ok, false)
})
