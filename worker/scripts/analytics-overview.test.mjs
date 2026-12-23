import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import {
  DEFAULT_WINDOW_DAYS,
  MAX_WINDOW_DAYS,
  buildOverview,
  mediaInternalHosts,
  overviewQueries,
  rankSources,
  referrerHost,
  resolveRange,
} from '../src/analytics-overview.mjs'

const NOW = new Date('2026-12-04T12:00:00.000Z')

test('resolveRange defaults to a 30-day window ending today', () => {
  assert.deepEqual(resolveRange({}, NOW), { startDate: '2026-11-05', endDate: '2026-12-04', days: DEFAULT_WINDOW_DAYS })
})

test('resolveRange honours days and clamps the window', () => {
  assert.deepEqual(resolveRange({ days: '7' }, NOW), { startDate: '2026-11-28', endDate: '2026-12-04', days: 7 })
  assert.equal(resolveRange({ days: '0' }, NOW).startDate, '2026-12-04')
  assert.equal(resolveRange({ days: '99999' }, NOW).days, MAX_WINDOW_DAYS)
  assert.equal(resolveRange({ days: 'not-a-number' }, NOW).days, DEFAULT_WINDOW_DAYS)
})

test('resolveRange prefers from/to and orders them when reversed', () => {
  assert.deepEqual(
    resolveRange({ days: '7', from: '2026-10-01', to: '2026-10-09' }, NOW),
    { startDate: '2026-10-01', endDate: '2026-10-09', days: 9 },
  )
  assert.deepEqual(
    resolveRange({ from: '2026-10-09', to: '2026-10-01' }, NOW),
    { startDate: '2026-10-01', endDate: '2026-10-09', days: 9 },
  )
})

test('resolveRange falls back rather than failing on a malformed date', () => {
  assert.equal(resolveRange({ from: 'not-a-date', to: 'also-bad' }, NOW).endDate, '2026-12-04')
  assert.equal(resolveRange({ from: '2026-13-45' }, NOW).startDate, '2026-11-05')
})

test('resolveRange clamps a multi-year from/to span', () => {
  const range = resolveRange({ from: '2019-01-01', to: '2026-12-04' }, NOW)
  assert.equal(range.days, MAX_WINDOW_DAYS)
  assert.equal(range.endDate, '2026-12-04')
})

test('every query binds the window as parameters instead of interpolating it', () => {
  const range = resolveRange({ days: '7' }, NOW)
  for (const [name, query] of Object.entries(overviewQueries(range))) {
    assert.ok(!query.sql.includes('2026-'), `${name} inlined a date`)
    assert.ok(query.params.every((param) => typeof param === 'string' || typeof param === 'number'), `${name} param type`)
    assert.ok(query.sql.includes('?'), `${name} has no placeholder`)
  }
})

/** Seed the two event tables the way the public tracker writes them. */
function fixture() {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE page_views (
    id TEXT PRIMARY KEY, page_path TEXT NOT NULL, page_title TEXT, entity_type TEXT, entity_id TEXT,
    session_id TEXT, visitor_id TEXT, referrer TEXT, user_agent TEXT, ip_address TEXT, country TEXT,
    city TEXT, viewed_at TEXT, duration_seconds INTEGER
  )`)
  db.exec(`CREATE TABLE analytics_events (
    id TEXT PRIMARY KEY, created_at TEXT NOT NULL, event_name TEXT NOT NULL, occurred_at TEXT NOT NULL,
    visitor_id TEXT, session_id TEXT, page_path TEXT, referrer TEXT, deduplication_key TEXT
  )`)
  const page = db.prepare(
    'INSERT INTO page_views (id, page_path, page_title, session_id, visitor_id, referrer, country, viewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
  page.run('1', '/properties/kelowna-lakehouse', 'Lakehouse', 's1', 'v1', 'https://www.google.com/search?q=kelowna+rental', 'ca', '2026-12-01T09:00:00.000Z')
  page.run('2', '/properties/kelowna-lakehouse', 'Lakehouse', 's1', 'v1', 'https://restnest.ca/', 'CA', '2026-12-01T11:00:00.000Z')
  page.run('3', '/blog/wine-country-guide', 'Wine country', 's2', 'v2', '', 'US', '2026-12-02T08:30:00.000Z')
  page.run('4', '/blog/wine-country-guide', 'Wine country', 's3', 'v2', null, null, '2026-12-03T23:59:59.000+00:00')
  page.run('5', '/', 'Home', 's4', 'v3', 'https://duckduckgo.com/?q=restnest', 'DE', '2026-11-04T23:59:59.999Z')
  const event = db.prepare(
    'INSERT INTO analytics_events (id, created_at, event_name, occurred_at, visitor_id, session_id, deduplication_key) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
  event.run('e1', '2026-12-01T09:00:01.000Z', 'page_view', '2026-12-01T09:00:00.000Z', 'v1', 's1', 'd1')
  event.run('e2', '2026-12-01T09:05:00.000Z', 'inquiry_start', '2026-12-01T09:05:00.000Z', 'v1', 's1', 'd2')
  event.run('e3', '2026-12-03T10:00:00.000Z', 'page_view', '2026-12-03T10:00:00.000Z', 'v9', 's9', 'd3')
  event.run('e4', '2026-11-01T10:00:00.000Z', 'page_view', '2026-11-01T10:00:00.000Z', 'v8', 's8', 'd4')
  return db
}

function run(db, query) {
  return db.prepare(query.sql).all(...query.params)
}

test('window filtering is inclusive and handles both ISO suffixes', () => {
  const db = fixture()
  const queries = overviewQueries({ startDate: '2026-12-01', endDate: '2026-12-03' })
  const totals = run(db, queries.pageTotals)[0]
  // Rows 1-4 are in the window; row 5 (2026-11-04) is not, and its +00:00
  // sibling on 2026-12-03 is, so a string compare would have dropped it.
  assert.equal(totals.views, 4)
  assert.equal(totals.visitors, 2)
  assert.equal(totals.sessions, 3)
  const daily = run(db, queries.daily)
  assert.deepEqual(daily.map((row) => [row.date, row.views]), [['2026-12-01', 2], ['2026-12-02', 1], ['2026-12-03', 1]])
})

test('top pages rank by views and keep the title', () => {
  const db = fixture()
  const queries = overviewQueries({ startDate: '2026-11-01', endDate: '2026-12-04' }, { pages: 5 })
  const rows = run(db, queries.pages)
  assert.deepEqual(rows.map((row) => [row.key, row.value, row.visitors, row.title]), [
    ['/blog/wine-country-guide', 2, 1, 'Wine country'],
    ['/properties/kelowna-lakehouse', 2, 1, 'Lakehouse'],
    ['/', 1, 1, 'Home'],
  ])
})

test('countries group case-folded and count distinct visitors', () => {
  const db = fixture()
  const queries = overviewQueries({ startDate: '2026-12-01', endDate: '2026-12-04' }, { countries: 5 })
  // 'ca' and 'CA' are one country, the NULL row has no country at all, and the
  // two lakehouse views are the same visitor.
  assert.deepEqual(run(db, queries.countries).map((row) => [row.key, row.value, row.visitors]), [
    ['CA', 2, 1],
    ['US', 1, 1],
  ])
  const limited = run(db, overviewQueries({ startDate: '2026-11-01', endDate: '2026-12-04' }, { countries: 2 }).countries)
  assert.equal(limited.length, 2)
})

test('event names rank inside the window', () => {
  const db = fixture()
  const queries = overviewQueries({ startDate: '2026-12-01', endDate: '2026-12-04' })
  assert.deepEqual(run(db, queries.eventNames).map((row) => [row.key, row.value]), [['page_view', 2], ['inquiry_start', 1]])
  assert.equal(run(db, queries.eventTotals)[0].events, 3)
})

test('visitors are distinct across both tables, not summed', () => {
  const db = fixture()
  const queries = overviewQueries({ startDate: '2026-12-01', endDate: '2026-12-04' })
  // Page views hold v1 and v2, events hold v1 and v9. v1 is in both, so the
  // honest count is 3 while the per-table counts sum to 4.
  assert.equal(run(db, queries.visitors)[0].visitors, 3)
  const perTable = run(db, queries.pageTotals)[0].visitors + run(db, queries.eventTotals)[0].visitors
  assert.equal(perTable, 4)
})

test('referrerHost reduces a URL to the site that sent the visit', () => {
  assert.equal(referrerHost('https://www.google.com/search?q=kelowna'), 'google.com')
  assert.equal(referrerHost('https://News.Example.COM/a/b'), 'news.example.com')
  assert.equal(referrerHost('https://staging.restnest.ca/blog'), '(internal)')
  assert.equal(referrerHost('https://restnest-staging-api.restnest.workers.dev/x'), '(internal)')
  assert.equal(referrerHost('not a url'), 'not a url')
  assert.equal(referrerHost(null), '(direct)')
})

test('rankSources groups the same referrer across different paths', () => {
  const ranked = rankSources([
    { key: 'https://google.com/a', value: 3 },
    { key: 'https://www.google.com/b', value: 2 },
    { key: 'https://duckduckgo.com/?q=x', value: 4 },
    { key: 'https://restnest.ca/', value: 9 },
  ], 3)
  // Two google paths collapse into one host, and the site's own referrers are
  // labelled rather than dropped, so self-traffic cannot masquerade as a source.
  assert.deepEqual(ranked, [
    { key: '(internal)', value: 9 },
    { key: 'google.com', value: 5 },
    { key: 'duckduckgo.com', value: 4 },
  ])
})

test('mediaInternalHosts names only the origins this deployment serves media from', () => {
  assert.deepEqual(mediaInternalHosts({ MEDIA_HOST: 'media-staging.restnest.ca' }), ['media-staging.restnest.ca'])
  assert.deepEqual(
    mediaInternalHosts({ MEDIA_HOST: 'https://media.restnestcdn.com/', MEDIA_PUBLIC_BASE_URL: 'https://cdn.example.com/media' }),
    ['media.restnestcdn.com', 'cdn.example.com'],
  )
  // Nothing usable, nothing suppressed: a junk var must not turn a real referrer into
  // '(internal)', which would silently shrink the traffic the owner can see.
  assert.deepEqual(mediaInternalHosts({}), [])
  assert.deepEqual(mediaInternalHosts({ MEDIA_HOST: '*', MEDIA_PUBLIC_BASE_URL: 'not a url' }), [])
  // The host this list exists for: a media origin outside `restnest.ca` is invisible to
  // INTERNAL_HOST_SUFFIXES, so without the var a gallery view would be reported as
  // referral traffic from our own bucket.
  const hosts = mediaInternalHosts({ MEDIA_HOST: 'media.restnestcdn.com' })
  assert.equal(referrerHost('https://media.restnestcdn.com/media/a.jpg', hosts), '(internal)')
  assert.equal(referrerHost('https://media.restnestcdn.com/media/a.jpg'), 'media.restnestcdn.com')
  // And the staging name is already internal by suffix, which is worth pinning down so
  // nobody believes flipping the var is what makes the staging panel honest.
  assert.equal(referrerHost('https://media-staging.restnest.ca/media/a.jpg'), '(internal)')
})

test('buildOverview carries the media hosts into the source ranking', () => {
  const sources = [
    { key: 'https://media.restnestcdn.com/media/a.jpg', value: 9 },
    { key: 'https://google.com/search', value: 4 },
  ]
  const without = buildOverview({ range: resolveRange({}, NOW), sources, generatedAt: NOW.toISOString() })
  const withHosts = buildOverview({
    range: resolveRange({}, NOW),
    sources,
    internalHosts: mediaInternalHosts({ MEDIA_HOST: 'media.restnestcdn.com' }),
    generatedAt: NOW.toISOString(),
  })
  assert.equal(without.firstParty.sources[0].key, 'media.restnestcdn.com')
  assert.deepEqual(
    withHosts.firstParty.sources.map((row) => row.key),
    ['(internal)', 'google.com'],
  )
})

test('buildOverview returns the shape the admin panel renders', () => {
  const db = fixture()
  const range = resolveRange({ days: '30' }, NOW)
  const queries = overviewQueries(range)
  const overview = buildOverview({
    range,
    pageTotals: run(db, queries.pageTotals)[0],
    daily: run(db, queries.daily),
    pages: run(db, queries.pages),
    sources: run(db, queries.sources),
    countries: run(db, queries.countries),
    eventTotals: run(db, queries.eventTotals)[0],
    eventNames: run(db, queries.eventNames),
    visitors: run(db, queries.visitors)[0],
    generatedAt: '2026-12-04T12:00:00.000Z',
  })
  assert.deepEqual(overview.range, { startDate: '2026-11-05', endDate: '2026-12-04' })
  // The default window covers rows 1-4 and events e1-e3; row 5 and e4 are older.
  assert.equal(overview.firstParty.pageViews, 4)
  assert.equal(overview.firstParty.uniqueVisitors, 3)
  assert.equal(overview.firstParty.events, 3)
  assert.equal(overview.firstParty.sessions, 3)
  assert.deepEqual(overview.firstParty.topEvents[0], { key: 'page_view', value: 2 })
  assert.deepEqual(overview.firstParty.topPages[0], {
    key: '/blog/wine-country-guide',
    value: 2,
    visitors: 1,
    title: 'Wine country',
  })
  assert.deepEqual(overview.countries, [
    { key: 'CA', value: 2, visitors: 1 },
    { key: 'US', value: 1, visitors: 1 },
  ])
  assert.deepEqual(overview.firstParty.sources, [
    // Equal counts tie-break by codepoint, matching SQLite's BINARY collation.
    { key: '(internal)', value: 1 },
    { key: 'google.com', value: 1 },
  ])
  assert.equal(overview.thirdParty.metrics.length, 0)
  assert.match(overview.thirdParty.note, /never added to the first-party totals/)
  assert.deepEqual(
    overview.integrations.map((row) => [row.provider, row.status]),
    [['first_party', 'collecting']],
  )
  assert.equal(overview.syncJobs.length, 0)
  assert.equal(overview.meta.generated_at, '2026-12-04T12:00:00.000Z')
  assert.deepEqual(overview.meta.errors, {})
})

test('a missing analytics_events table degrades to page views only', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE page_views (page_path TEXT, page_title TEXT, session_id TEXT, visitor_id TEXT, referrer TEXT, viewed_at TEXT)')
  db.prepare('INSERT INTO page_views VALUES (?, ?, ?, ?, ?, ?)').run('/blog/x', 'X', 's1', 'v1', null, '2026-12-03T10:00:00.000Z')
  const range = resolveRange({ days: '7' }, NOW)
  const queries = overviewQueries(range)
  const overview = buildOverview({
    range,
    pageTotals: run(db, queries.pageTotals)[0],
    daily: run(db, queries.daily),
    pages: run(db, queries.pages),
    sources: run(db, queries.sources),
    eventTotals: null,
    eventNames: [],
    visitors: null,
    errors: { eventTotals: 'D1 query failed', eventNames: 'D1 query failed', visitors: 'D1 query failed' },
    generatedAt: '2026-12-04T12:00:00.000Z',
  })
  assert.equal(overview.firstParty.pageViews, 1)
  assert.equal(overview.firstParty.events, 0)
  // uniqueVisitors falls back to the page-view count instead of reporting zero.
  assert.equal(overview.firstParty.uniqueVisitors, 1)
  // Geography is page_views-only, and an absent country column leaves an empty
  // list rather than a failed response.
  assert.deepEqual(overview.countries, [])
  assert.deepEqual(Object.keys(overview.meta.errors).sort(), ['eventNames', 'eventTotals', 'visitors'])
})

test('an empty window reports zeroes instead of inventing traffic', () => {
  const db = fixture()
  const range = resolveRange({ from: '2025-01-01', to: '2025-01-31' })
  const queries = overviewQueries(range)
  const overview = buildOverview({
    range,
    pageTotals: run(db, queries.pageTotals)[0],
    eventTotals: run(db, queries.eventTotals)[0],
    visitors: run(db, queries.visitors)[0],
    generatedAt: '2026-12-04T12:00:00.000Z',
  })
  assert.deepEqual(
    [overview.firstParty.pageViews, overview.firstParty.uniqueVisitors, overview.firstParty.events],
    [0, 0, 0],
  )
  assert.deepEqual(overview.firstParty.topPages, [])
  assert.equal(overview.integrations[0].status, 'idle')
  assert.equal(overview.integrations[0].last_success_at, null)
})

test('window clamping keeps the query params inside the cap', () => {
  const range = resolveRange({ from: '2018-01-01', to: '2026-12-04' }, NOW)
  const queries = overviewQueries(range)
  assert.equal(queries.pageTotals.params[0], '2025-12-05')
  assert.equal(queries.pageTotals.params[1], '2026-12-04')
})
