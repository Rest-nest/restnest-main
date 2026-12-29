// Rehearsal for the analytics recorder lib. Run with node (v24 strips types):
//   node src/lib/analytics-track.test.mjs
import assert from 'node:assert/strict'
import {
  buildPageViewRow,
  intersectColumns,
  isBot,
  publicPagePath,
  referrerOrigin,
  mapEntity,
  PAGE_VIEW_COLUMNS,
} from './analytics-track.ts'

let n = 0
const check = (fn) => {
  fn()
  n += 1
}

check(() => assert.equal(isBot(null), true))
check(() => assert.equal(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)'), true))
check(() => assert.equal(isBot('curl/8.5.0'), true))
check(() => assert.equal(isBot('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/537.36'), false))

check(() => assert.deepEqual(mapEntity('/properties/yaletown-crown'), { entity_type: 'property', entity_id: 'yaletown-crown' }))
check(() => assert.deepEqual(mapEntity('/blog/kelowna-guide'), { entity_type: 'blog', entity_id: 'kelowna-guide' }))
check(() => assert.deepEqual(mapEntity('/experiences/wine-tour'), { entity_type: 'experience', entity_id: 'wine-tour' }))
check(() => assert.deepEqual(mapEntity('/management'), { entity_type: null, entity_id: null }))

check(() => {
  const row = buildPageViewRow(
    {
      page_path: '/properties/yaletown-crown',
      page_title: 'Yaletown Crown | RestNest',
      referrer: 'https://www.google.com/',
      visitor_id: '9f3c1a2e-0000-4000-8000-000000000001',
      session_id: '9f3c1a2e-0000-4000-8000-000000000002',
      duration_seconds: 42,
    },
    { country: 'CA', city: 'Vancouver' }
  )
  assert.ok(row)
  assert.equal(row.page_path, '/properties/yaletown-crown')
  assert.equal(row.entity_type, 'property')
  assert.equal(row.entity_id, 'yaletown-crown')
  assert.equal(row.country, 'CA')
  assert.equal(row.city, 'Vancouver')
  assert.equal(row.duration_seconds, 42)
  assert.match(row.viewed_at, /^\d{4}-\d{2}-\d{2}T/)
})

check(() => assert.equal(buildPageViewRow(null), null))
check(() => assert.equal(buildPageViewRow({}), null))
check(() => assert.equal(buildPageViewRow({ page_path: 'no-slash' }), null))
check(() => assert.equal(buildPageViewRow({ page_path: 123 }), null))

check(() => {
  // spoofed entity fields are ignored — mapping is server-side only
  const spoof = buildPageViewRow({ page_path: '/', entity_type: 'admin', entity_id: 'x' })
  assert.equal(spoof.entity_type, null)
  assert.equal(spoof.entity_id, null)
})

check(() => {
  // hostile visitor id shape is dropped, not stored
  const bad = buildPageViewRow({ page_path: '/', visitor_id: '"><script>alert(1)</script>' })
  assert.equal(bad.visitor_id, null)
})

check(() => {
  // overlong strings are truncated, empty ones dropped
  const row = buildPageViewRow({ page_path: '/' + 'a'.repeat(5000), page_title: '   ' })
  assert.equal(row.page_path.length, 512)
  assert.equal(row.page_title, null)
})

check(() => {
  const row = buildPageViewRow({ page_path: '/blog/kelowna-guide' }, {})
  const payload = intersectColumns(row, PAGE_VIEW_COLUMNS)
  assert.equal(Object.keys(payload).length, PAGE_VIEW_COLUMNS.length)
  assert.ok('viewed_at' in payload && 'page_path' in payload && 'entity_type' in payload)
  const narrowed = intersectColumns(row, ['page_path', 'viewed_at'])
  assert.deepEqual(Object.keys(narrowed).sort(), ['page_path', 'viewed_at'])
})

check(() => assert.equal(publicPagePath('/guest/private?invite=abc'), null))
check(() => assert.equal(publicPagePath('/booking/123'), null))
check(() => assert.equal(publicPagePath('/blog/sample?email=abc#test'), '/blog/sample'))
check(() => assert.equal(referrerOrigin('https://example.org/private?token=abc'), 'https://example.org'))
check(() => assert.equal(referrerOrigin('javascript:void(0)'), null))

console.log('analytics-track rehearsal PASS (%d checks)', n)
