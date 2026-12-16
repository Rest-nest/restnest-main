import assert from 'node:assert/strict'
import test from 'node:test'
import {
  countPublishedOn,
  isSupabaseRetryable,
  publishBlogPost,
  supabaseHeaders,
  supabaseRestUrl,
} from './publication-executor.mjs'

// The publication executor is the runner's Supabase half: an upsert on the
// unique slug followed by a read-back confirm, so a retry after a lost
// complete-report re-applies the same write instead of double-publishing.
// Every test drives publishBlogPost with a fake fetch, so no socket is ever
// opened -- the same rule the rest of the runner suite follows.

const BLOG_POST = {
  id: 'blog-1',
  title: 'Where to stay in Kelowna',
  slug: 'where-to-stay-in-kelowna',
  excerpt: 'A guide.',
  content: '<h1>Where to stay in Kelowna</h1>',
  author: 'RestNest Team',
  category: 'Kelowna',
  tags: ['kelowna'],
  featured_image_url: null,
  status: 'Published',
  is_featured: false,
  publish_date: '2026-12-16',
  updated_at: '2026-12-16T10:00:00.000Z',
}

function fakeFetch(handler) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    const response = handler(calls.length, String(url), init)
    if (response instanceof Error) throw response
    return response
  }
  return { fetchImpl, calls }
}

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

// --- the builders ----------------------------------------------------------

test('supabaseRestUrl builds the PostgREST path and refuses anything but https', () => {
  assert.equal(supabaseRestUrl('https://supabase.restnest.ca/', 'blog_posts'), 'https://supabase.restnest.ca/rest/v1/blog_posts')
  assert.equal(supabaseRestUrl('https://supabase.restnest.ca', 'blog_posts', '?on_conflict=slug'),
    'https://supabase.restnest.ca/rest/v1/blog_posts?on_conflict=slug')
  assert.equal(supabaseRestUrl('http://supabase.restnest.ca', 'blog_posts'), null, 'the service key never travels http')
  assert.equal(supabaseRestUrl('', 'blog_posts'), null)
  assert.equal(supabaseRestUrl('not a url', 'blog_posts'), null)
})

test('supabaseHeaders carries the key in both places PostgREST looks', () => {
  const headers = supabaseHeaders('service-key')
  assert.equal(headers.apikey, 'service-key')
  assert.equal(headers.Authorization, 'Bearer service-key')
  assert.equal(headers['Content-Type'], 'application/json')
  assert.equal(headers.Accept, 'application/json')
})

test('only busy-or-down Supabase answers are worth a retry', () => {
  assert.equal(isSupabaseRetryable(429), true)
  assert.equal(isSupabaseRetryable(500), true)
  assert.equal(isSupabaseRetryable(502), true)
  assert.equal(isSupabaseRetryable(503), true)
  assert.equal(isSupabaseRetryable(400), false, 'a 4xx is the contract talking; re-sending just spends attempts')
  assert.equal(isSupabaseRetryable(404), false)
  assert.equal(isSupabaseRetryable(409), false)
})

// --- the round trip --------------------------------------------------------

test('a publish upserts on the slug and confirms the row by slug', async () => {
  const { fetchImpl, calls } = fakeFetch((n, url, init) => {
    if (n === 1) {
      assert.equal(url, 'https://supabase.restnest.ca/rest/v1/blog_posts?on_conflict=slug')
      assert.equal(init.method, 'POST')
      assert.equal(init.headers.Prefer, 'resolution=merge-duplicates')
      assert.equal(init.headers.apikey, 'service-key')
      assert.equal(init.headers.Authorization, 'Bearer service-key')
      assert.deepEqual(JSON.parse(init.body), BLOG_POST)
      return jsonResponse(201, [])
    }
    assert.equal(url, 'https://supabase.restnest.ca/rest/v1/blog_posts?select=id,slug,status,publish_date&slug=eq.where-to-stay-in-kelowna')
    assert.equal(init.headers.apikey, 'service-key')
    return jsonResponse(200, [{ id: 'blog-1', slug: BLOG_POST.slug, status: 'Published', publish_date: '2026-12-16' }])
  })

  const result = await publishBlogPost({
    url: 'https://supabase.restnest.ca/',
    key: 'service-key',
    timeoutMs: 5000,
    blogPost: BLOG_POST,
    fetchImpl,
  })
  assert.equal(result.ok, true)
  assert.deepEqual(result.confirmed, { id: 'blog-1', slug: BLOG_POST.slug, status: 'Published', publish_date: '2026-12-16' })
  assert.equal(calls.length, 2, 'exactly one upsert and one confirm')
})

test('a slug with reserved characters is encoded in the confirm query', async () => {
  const { fetchImpl, calls } = fakeFetch((n, url) => {
    if (n === 1) return jsonResponse(201, [])
    assert.equal(url, 'https://supabase.restnest.ca/rest/v1/blog_posts?select=id,slug,status,publish_date&slug=eq.kelowna%20%26%20okay')
    return jsonResponse(200, [{ id: 'blog-2', slug: 'kelowna & okay', status: 'Published', publish_date: '2026-12-16' }])
  })
  const result = await publishBlogPost({
    url: 'https://supabase.restnest.ca',
    key: 'service-key',
    blogPost: { ...BLOG_POST, slug: 'kelowna & okay' },
    fetchImpl,
  })
  assert.equal(result.ok, true)
  assert.equal(calls.length, 2)
})

test('a payload without a slug, or a non-https url, fails before any request', async () => {
  const { fetchImpl, calls } = fakeFetch(() => { throw new Error('must not be called') })

  const noSlug = await publishBlogPost({ url: 'https://supabase.restnest.ca', key: 'k', blogPost: { ...BLOG_POST, slug: '' }, fetchImpl })
  assert.equal(noSlug.ok, false)
  assert.equal(noSlug.retryable, false)

  const badUrl = await publishBlogPost({ url: 'http://supabase.restnest.ca', key: 'k', blogPost: BLOG_POST, fetchImpl })
  assert.equal(badUrl.ok, false)
  assert.equal(badUrl.retryable, false)

  assert.equal(calls.length, 0)
})

test('an upsert 4xx is a contract failure, not a retry', async () => {
  const { fetchImpl } = fakeFetch(() => jsonResponse(400, { message: 'column "nope" of relation "blog_posts" does not exist' }))
  const result = await publishBlogPost({ url: 'https://supabase.restnest.ca', key: 'k', blogPost: BLOG_POST, fetchImpl })
  assert.equal(result.ok, false)
  assert.equal(result.retryable, false)
  assert.match(result.error, /returned 400/)
})

test('an upsert 5xx and a dead socket are retryable', async () => {
  const down = await publishBlogPost({
    url: 'https://supabase.restnest.ca', key: 'k', blogPost: BLOG_POST,
    fetchImpl: async () => jsonResponse(502, { error: 'gateway' }),
  })
  assert.equal(down.ok, false)
  assert.equal(down.retryable, true)

  const dead = await publishBlogPost({
    url: 'https://supabase.restnest.ca', key: 'k', blogPost: BLOG_POST,
    fetchImpl: async () => { throw new Error('connect ECONNREFUSED') },
  })
  assert.equal(dead.ok, false)
  assert.equal(dead.retryable, true)
  assert.match(dead.error, /request failed/)
})

test('a write the confirm cannot see is a retryable failure, never a silent success', async () => {
  const missing = await publishBlogPost({
    url: 'https://supabase.restnest.ca', key: 'k', blogPost: BLOG_POST,
    fetchImpl: async (n) => (n === 1 ? jsonResponse(201, []) : jsonResponse(200, [])),
  })
  assert.equal(missing.ok, false)
  assert.equal(missing.retryable, true)
  assert.match(missing.error, /not visible by slug/)

  const wrongStatus = await publishBlogPost({
    url: 'https://supabase.restnest.ca', key: 'k', blogPost: BLOG_POST,
    fetchImpl: async (n) => (n === 1 ? jsonResponse(201, [])
      : jsonResponse(200, [{ id: 'blog-1', slug: BLOG_POST.slug, status: 'Draft', publish_date: null }])),
  })
  assert.equal(wrongStatus.ok, false)
  assert.equal(wrongStatus.retryable, true)
  assert.match(wrongStatus.error, /reads status "Draft"/)
})

test('the retry after a lost report re-applies the same write and confirms the same row', async () => {
  // First run: the upsert lands, then the process dies before reporting. The
  // Worker's reaper re-queues, the next claim re-runs this same call -- and the
  // second run sees the row already Published, which is still a confirm.
  let runCount = 0
  const { fetchImpl } = fakeFetch((n, url) => {
    if (n % 2 === 1) {
      runCount += 1
      return jsonResponse(runCount === 1 ? 201 : 200, [])
    }
    return jsonResponse(200, [{ id: 'blog-1', slug: BLOG_POST.slug, status: 'Published', publish_date: '2026-12-16' }])
  })
  const first = await publishBlogPost({ url: 'https://supabase.restnest.ca', key: 'k', blogPost: BLOG_POST, fetchImpl })
  const second = await publishBlogPost({ url: 'https://supabase.restnest.ca', key: 'k', blogPost: BLOG_POST, fetchImpl })
  assert.equal(first.ok, true)
  assert.equal(second.ok, true)
  assert.equal(runCount, 2)
})

// --- the pacing count -------------------------------------------------------

test('countPublishedOn counts the published rows of one calendar day', async () => {
  const { fetchImpl, calls } = fakeFetch((n, url, init) => {
    assert.equal(url, 'https://supabase.restnest.ca/rest/v1/blog_posts?select=id&publish_date=eq.2026-12-16&status=eq.Published')
    assert.equal(init.headers.apikey, 'service-key')
    assert.equal(init.method, undefined, 'the count is a GET')
    return jsonResponse(200, [{ id: 'a' }, { id: 'b' }])
  })
  const result = await countPublishedOn({ url: 'https://supabase.restnest.ca', key: 'service-key', date: '2026-12-16', fetchImpl })
  assert.deepEqual(result, { ok: true, count: 2, date: '2026-12-16' })
  assert.equal(calls.length, 1)
})

test('the pacing count refuses a malformed or missing date before any request', async () => {
  const { fetchImpl, calls } = fakeFetch(() => { throw new Error('must not be called') })
  const bad = await countPublishedOn({ url: 'https://supabase.restnest.ca', key: 'k', date: '2026/12/16', fetchImpl })
  assert.equal(bad.ok, false)
  const missing = await countPublishedOn({ url: 'https://supabase.restnest.ca', key: 'k', fetchImpl })
  assert.equal(missing.ok, false)
  assert.equal(calls.length, 0)
})

test('a count the database could not prove is a hold, never a guess', async () => {
  const down = await countPublishedOn({
    url: 'https://supabase.restnest.ca', key: 'k', date: '2026-12-16',
    fetchImpl: async () => jsonResponse(503, { error: 'busy' }),
  })
  assert.equal(down.ok, false)
  assert.match(down.error, /returned 503/)

  const dead = await countPublishedOn({
    url: 'https://supabase.restnest.ca', key: 'k', date: '2026-12-16',
    fetchImpl: async () => { throw new Error('connect ECONNREFUSED') },
  })
  assert.equal(dead.ok, false)
  assert.match(dead.error, /request failed/)
})
