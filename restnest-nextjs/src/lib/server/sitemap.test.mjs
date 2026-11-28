import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDynamicRoutes, mergeSitemapRoutes, normalizeBaseUrl } from '../sitemap.ts'

test('sitemap base URL uses a valid public origin or the production fallback', () => {
  assert.equal(normalizeBaseUrl('https://staging.example.com/path/'), 'https://staging.example.com')
  assert.equal(normalizeBaseUrl('http://localhost:3000'), 'http://localhost:3000')
  assert.equal(normalizeBaseUrl('javascript:alert(1)'), 'https://restnest.ca')
  assert.equal(normalizeBaseUrl('not a url'), 'https://restnest.ca')
  assert.equal(normalizeBaseUrl(''), 'https://restnest.ca')
})

test('dynamic routes skip unsafe slugs and invalid dates', () => {
  const routes = buildDynamicRoutes(
    [
      { slug: 'ocean-villa', updated_at: '2026-11-01T10:00:00Z', published_at: null },
      { slug: 'blog post', published_at: '2026-11-20T12:00:00Z', updated_at: '2026-11-21T12:00:00Z' },
      { slug: '../secret', updated_at: '2026-11-01T10:00:00Z' },
      { slug: 'bad-date', updated_at: 'not-a-date' },
      { slug: null, updated_at: '2026-11-01T10:00:00Z' },
      null,
    ],
    'https://restnest.ca',
    '/blog',
    { changeFrequency: 'monthly', priority: 0.6 }
  )

  assert.deepEqual(routes, [
    {
      url: 'https://restnest.ca/blog/ocean-villa',
      lastModified: new Date('2026-11-01T10:00:00Z'),
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: 'https://restnest.ca/blog/blog%20post',
      lastModified: new Date('2026-11-20T12:00:00Z'),
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: 'https://restnest.ca/blog/bad-date',
      changeFrequency: 'monthly',
      priority: 0.6,
    },
  ])
})

test('dynamic routes tolerate unavailable Supabase data', () => {
  assert.deepEqual(
    buildDynamicRoutes(null, 'https://restnest.ca', '/properties', {
      changeFrequency: 'weekly',
      priority: 0.8,
    }),
    []
  )
})

test('merge deduplicates URLs and keeps the entry with a usable date', () => {
  const merged = mergeSitemapRoutes([
    { url: 'https://restnest.ca/blog/post' },
    { url: 'https://restnest.ca/blog/post', lastModified: new Date('2026-11-20T12:00:00Z') },
    { url: 'https://restnest.ca/about', lastModified: new Date('2026-11-01T12:00:00Z') },
  ])

  assert.deepEqual(merged, [
    { url: 'https://restnest.ca/blog/post', lastModified: new Date('2026-11-20T12:00:00Z') },
    { url: 'https://restnest.ca/about', lastModified: new Date('2026-11-01T12:00:00Z') },
  ])
})
