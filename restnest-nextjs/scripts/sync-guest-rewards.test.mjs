import assert from 'node:assert/strict'
import { test } from 'node:test'
import { syncAllRewards } from './sync-guest-rewards.mjs'

const secret = 'isolated-scheduler-secret-for-tests-only'
const origin = 'http://127.0.0.1:3000'
const response = (body, status = 200) => new Response(JSON.stringify(body), { status })

test('scheduler follows all pages and reports partial failures', async () => {
  const urls = []
  const result = await syncAllRewards({ origin, secret, fetcher: async (url, options) => {
    urls.push(url.toString())
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.authorization, `Bearer ${secret}`)
    assert.equal(options.redirect, 'error')
    return urls.length === 1
      ? response({ synced: 9, failed: 1, nextCursor: 'next-account' }, 207)
      : response({ synced: 2, failed: 0, nextCursor: null })
  } })
  assert.deepEqual(result, { synced: 11, failed: 1 })
  assert.equal(new URL(urls[1]).searchParams.get('cursor'), 'next-account')
})

test('scheduler fails for missing secrets, server failures and invalid responses', async () => {
  await assert.rejects(syncAllRewards({ origin, secret: '' }), /not configured/)
  await assert.rejects(syncAllRewards({ origin, secret, fetcher: async () => response({}, 503) }), /503/)
  await assert.rejects(syncAllRewards({ origin, secret, fetcher: async () => response({ synced: 1 }) }), /Invalid/)
})

test('scheduler detects a repeated cursor instead of looping indefinitely', async () => {
  await assert.rejects(syncAllRewards({ origin, secret, fetcher: async () =>
    response({ synced: 10, failed: 0, nextCursor: 'same-account' }) }), /did not advance/)
})
