import test from 'node:test'
import assert from 'node:assert/strict'
import { JSON_COLUMNS, parseJsonColumns, parseJsonRows } from '../src/row-codec.mjs'

test('a JSON array column comes back as a list', () => {
  assert.deepEqual(
    parseJsonColumns('blog_posts', { title: 'x', tags: '["Kelowna","Wine"]' }).tags,
    ['Kelowna', 'Wine'],
  )
  assert.deepEqual(
    parseJsonColumns('experiences', { inclusions: '["Towels"]' }).inclusions,
    ['Towels'],
  )
})

test('an empty string means no values, not a one-character string', () => {
  assert.deepEqual(parseJsonColumns('blog_posts', { tags: '' }).tags, [])
  assert.deepEqual(parseJsonColumns('guests', { tags: '   ' }).tags, [])
})

test('null and already-parsed values pass through', () => {
  assert.equal(parseJsonColumns('blog_posts', { tags: null }).tags, null)
  assert.deepEqual(parseJsonColumns('blog_posts', { tags: ['a'] }).tags, ['a'])
})

test('legacy text and a wrong shape are not destroyed', () => {
  assert.equal(parseJsonColumns('blog_posts', { tags: 'Kelowna, Wine' }).tags, 'Kelowna, Wine')
  assert.equal(parseJsonColumns('blog_posts', { tags: '{"a":1}' }).tags, '{"a":1}')
  assert.equal(parseJsonColumns('blog_posts', { tags: '42' }).tags, '42')
})

test('a JSON object column is decoded, not only arrays', () => {
  // properties.location holds objects; the public property API has always returned
  // it parsed, so the codec must keep that shape.
  const row = parseJsonColumns('properties', { location: '{"name":"Kelowna","lat":49.88}' })
  assert.deepEqual(row.location, { name: 'Kelowna', lat: 49.88 })
})

test('tables without structured columns are returned untouched', () => {
  const row = { email: 'a@b.c', tags: '["not a blog column"]' }
  assert.equal(parseJsonColumns('owners', row), row)
})

test('the input row is not mutated', () => {
  const row = { tags: '["a"]' }
  parseJsonColumns('blog_posts', row)
  assert.equal(row.tags, '["a"]')
})

test('guest and property list columns are decoded too', () => {
  const guest = parseJsonColumns('guests', { tags: '["VIP"]', desired_features: '["Pool"]' })
  assert.deepEqual(guest.tags, ['VIP'])
  assert.deepEqual(guest.desired_features, ['Pool'])
  const property = parseJsonColumns('properties', {
    owner_documents: '["a.pdf"]',
    image_category_config: '["beds"]',
    where_youll_sleep: '["bedroom"]',
    amenities: '',
  })
  assert.deepEqual(property.owner_documents, ['a.pdf'])
  assert.deepEqual(property.image_category_config, ['beds'])
  assert.deepEqual(property.where_youll_sleep, ['bedroom'])
  assert.deepEqual(property.amenities, [])
})

test('parseJsonRows maps a list and leaves unknown tables alone', () => {
  const rows = [{ tags: '["a"]' }, { tags: '' }]
  assert.deepEqual(parseJsonRows('blog_posts', rows), [{ tags: ['a'] }, { tags: [] }])
  assert.equal(parseJsonRows('owners', rows), rows)
  assert.equal(parseJsonRows('blog_posts', null), null)
})

test('every codec target is a real admin table with those columns', () => {
  // Guards against a table rename leaving a dead entry that silently stops parsing.
  // These are the ADMIN_TABLES names in worker/src/index.ts, and the columns come
  // from worker/migrations/0001_initial.sql.
  assert.deepEqual(Object.keys(JSON_COLUMNS).sort(), ['blog_posts', 'experiences', 'guests', 'properties'])
  assert.deepEqual(JSON_COLUMNS.blog_posts, { tags: 'array' })
  assert.deepEqual(JSON_COLUMNS.experiences, { inclusions: 'array' })
})
