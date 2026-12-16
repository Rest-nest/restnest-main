import test from 'node:test'
import assert from 'node:assert/strict'
import { PANEL_CLAIM_NAME, fetchSupabaseUser, hasPanelClaim } from '../src/supabase-bridge.mjs'

test('fetchSupabaseUser verifies against the configured Supabase host and returns the user object', async () => {
  let captured = null
  const fetchImpl = async (url, init) => {
    captured = { url, init }
    return new Response(
      JSON.stringify({ id: 'u-1', email: 'owner@example.test', app_metadata: { [PANEL_CLAIM_NAME]: 'super_admin' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }
  const user = await fetchSupabaseUser(fetchImpl, 'https://supabase.restnest.ca/', 'anon-key', 'session-token')
  assert.equal(captured.url, 'https://supabase.restnest.ca/auth/v1/user')
  assert.equal(captured.init.headers.Authorization, 'Bearer session-token')
  assert.equal(captured.init.headers.apikey, 'anon-key')
  assert.equal(user.id, 'u-1')
})

test('fetchSupabaseUser returns null when the session is not valid, the host is unreachable, or the body is not an object', async () => {
  const denied = new Response('{"error":"invalid JWT"}', { status: 401 })
  assert.equal(await fetchSupabaseUser(async () => denied, 'https://s.test', 'k', 't'), null)
  assert.equal(await fetchSupabaseUser(async () => { throw new Error('unreachable') }, 'https://s.test', 'k', 't'), null)
  assert.equal(await fetchSupabaseUser(async () => new Response('"a string"', { status: 200 }), 'https://s.test', 'k', 't'), null)
  assert.equal(await fetchSupabaseUser(async () => new Response('not json', { status: 200 }), 'https://s.test', 'k', 't'), null)
  assert.equal(await fetchSupabaseUser(async () => new Response('{}', { status: 200 }), '', '', ''), null)
})

test('hasPanelClaim accepts only the exact claim on app_metadata', () => {
  assert.equal(hasPanelClaim({ app_metadata: { [PANEL_CLAIM_NAME]: 'super_admin' } }), true)
  assert.equal(hasPanelClaim({ app_metadata: { [PANEL_CLAIM_NAME]: 'super_admin', other: 1 } }), true)
  assert.equal(hasPanelClaim({ app_metadata: { [PANEL_CLAIM_NAME]: 'admin' } }), false)
  assert.equal(hasPanelClaim({ app_metadata: {} }), false)
  assert.equal(hasPanelClaim({}), false)
  assert.equal(hasPanelClaim(null), false)
  assert.equal(hasPanelClaim({ app_metadata: 'restnest_panel' }), false)
  assert.equal(hasPanelClaim({ app_metadata: null }), false)
})
