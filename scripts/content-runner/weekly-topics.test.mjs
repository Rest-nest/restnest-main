import assert from 'node:assert/strict'
import test from 'node:test'
import {
  TOPIC_GEN_DESTINATIONS,
  buildTopicPrompt,
  isoWeekKey,
  parseTopics,
  shouldRunTopicGen,
  topicMarkerPath,
} from './weekly-topics.mjs'

// The Monday topic generator: pure decision functions only. The model answer
// is never trusted -- the Worker's ingest validates every candidate again --
// so the tests pin the trigger calendar, the prompt contract and the parser.

const PROPERTIES = [
  { id: 'prop-1', slug: 'lakeshore-house', title: 'Lakeshore House', city: 'Kelowna', bedrooms: 3, max_guests: 6 },
  { id: 'prop-2', slug: 'alpine-timber-loft', title: 'Alpine Timber Loft', city: 'Whistler', bedrooms: 2, max_guests: 4 },
  { id: 'prop-3', slug: 'inlet-cottage', title: 'Inlet Cottage', city: 'Sechelt', bedrooms: 4, max_guests: 8 },
]

test('isoWeekKey computes ISO weeks from the date fields, timezone-proof', () => {
  // 2026-01-01 is a Thursday, so it belongs to week 1 of 2026.
  assert.equal(isoWeekKey(new Date(2026, 0, 1)), '2026-W01')
  // The Monday before it belongs to 2026-W01 too, not to 2025.
  assert.equal(isoWeekKey(new Date(2025, 11, 29)), '2026-W01')
  // 2026-12-16 is a Wednesday; its week starts Monday 2026-12-14.
  assert.equal(isoWeekKey(new Date(2026, 11, 16)), '2026-W51')
  assert.equal(isoWeekKey(new Date(2026, 11, 14)), '2026-W51')
  assert.equal(isoWeekKey('not a date'), '')
})

test('topicMarkerPath lives in the work dir and carries the week key', () => {
  assert.equal(topicMarkerPath('/var/lib/restnest-content-runner/', '2026-W51'), '/var/lib/restnest-content-runner/topic-gen-2026-W51.done')
})

test('shouldRunTopicGen fires only on a markerless Monday', () => {
  const monday = new Date(2026, 11, 14)
  assert.equal(shouldRunTopicGen({ now: monday, hasMarker: false }).run, true)
  assert.equal(shouldRunTopicGen({ now: monday, hasMarker: true }).run, false)
  assert.match(shouldRunTopicGen({ now: monday, hasMarker: true }).reason, /already generated/)
  for (const [year, month, day, label] of [[2026, 11, 15, 'Tuesday'], [2026, 11, 16, 'Wednesday'], [2026, 11, 20, 'Sunday']]) {
    const out = shouldRunTopicGen({ now: new Date(year, month, day), hasMarker: false })
    assert.equal(out.run, false, `${label} must not trigger`)
    assert.match(out.reason, /not Monday/)
  }
})

test('buildTopicPrompt grounds the model in real properties and the brand rules', () => {
  const { messages, weeklyTarget } = buildTopicPrompt({ properties: PROPERTIES, weeklyTarget: 5 })
  assert.equal(messages.length, 2)
  assert.equal(messages[0].role, 'system')
  assert.equal(weeklyTarget, 5)

  const user = messages[1].content
  assert.ok(user.includes('Lakeshore House'), user)
  assert.ok(user.includes('slug: lakeshore-house'), user)
  assert.ok(user.includes('[id: prop-1]'), user)
  assert.ok(user.includes('sleeps 6'), user)
  assert.ok(user.includes('Generate exactly 5 distinct topic ideas'), user)

  const system = messages[0].content
  assert.ok(system.includes('Kelowna'), system)
  assert.ok(system.includes('never invent a property name'), system)
  assert.ok(system.includes('luxury, world-class'), system)
  assert.ok(system.includes('JSON array'), system)
  assert.ok(system.includes('related_property_ids'), system)

  const clamped = buildTopicPrompt({ properties: [], weeklyTarget: 99 })
  assert.equal(clamped.weeklyTarget, 10)
  assert.ok(clamped.messages[1].content.includes('no properties were supplied'))
})

test('parseTopics extracts the array from prose and refuses everything else', () => {
  const withProse = parseTopics('Here are five ideas as requested:\n[{"title":"A winter weekend on the Sunshine Coast"},{"title":"Wine touring from Kelowna"}]')
  assert.equal(withProse.ok, true)
  assert.equal(withProse.topics.length, 2)
  assert.equal(withProse.topics[0].title, 'A winter weekend on the Sunshine Coast')

  const bare = parseTopics('[{"title":"One topic"}]')
  assert.equal(bare.ok, true)
  assert.equal(bare.topics.length, 1)

  assert.equal(parseTopics('no array in here').ok, false)
  assert.equal(parseTopics('[{"title":').ok, false, 'a truncated answer with no closing bracket is not an array')
  assert.match(parseTopics('[not json]').error, /did not parse/)
  assert.equal(parseTopics('{"title":"an object"}').ok, false)
  // Items without a title never enter the queue.
  assert.equal(parseTopics('[{"description":"no title"}]').ok, false)
})

test('the destination labels are exactly the Worker palette keys', () => {
  assert.deepEqual(TOPIC_GEN_DESTINATIONS, ['Kelowna', 'Whistler', 'Sunshine Coast'])
})
