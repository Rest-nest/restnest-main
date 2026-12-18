import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AGENT_CLAIM_VALUE,
  PANEL_CLAIM_NAME,
  PANEL_CLAIM_VALUE,
  agentDisplayName,
  fetchSupabaseUser,
  hasPanelClaim,
  panelRoleFor,
} from '../src/supabase-bridge.mjs'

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

// D-024: the same door now admits an Owner CRM agent, and the difference between
// an agent and an admin is decided here — a claim that reads like a role but is
// not one of the two the owner can set must deny, not downgrade.
test('panelRoleFor maps only the two owner-set claim values to an authority', () => {
  assert.equal(panelRoleFor({ app_metadata: { [PANEL_CLAIM_NAME]: PANEL_CLAIM_VALUE } }), 'super_admin')
  assert.equal(panelRoleFor({ app_metadata: { [PANEL_CLAIM_NAME]: AGENT_CLAIM_VALUE } }), 'crm_agent')
  assert.equal(panelRoleFor({ app_metadata: { [PANEL_CLAIM_NAME]: 'agent' } }), null)
  assert.equal(panelRoleFor({ app_metadata: { [PANEL_CLAIM_NAME]: 'Agent' } }), null)
  assert.equal(panelRoleFor({ app_metadata: { [PANEL_CLAIM_NAME]: ` ${AGENT_CLAIM_VALUE} ` } }), null)
  assert.equal(panelRoleFor({ app_metadata: { [PANEL_CLAIM_NAME]: `${PANEL_CLAIM_VALUE}\n` } }), null)
  assert.equal(panelRoleFor({ app_metadata: { [PANEL_CLAIM_NAME]: ['crm_agent'] } }), null)
  assert.equal(panelRoleFor({ app_metadata: { [PANEL_CLAIM_NAME]: null } }), null)
})

test('panelRoleFor denies when there is no app_metadata to read', () => {
  assert.equal(panelRoleFor(null), null)
  assert.equal(panelRoleFor(undefined), null)
  assert.equal(panelRoleFor({}), null)
  assert.equal(panelRoleFor({ app_metadata: null }), null)
  assert.equal(panelRoleFor({ app_metadata: 'restnest_panel' }), null)
  assert.equal(panelRoleFor({ app_metadata: ['crm_agent'] }), null)
  assert.equal(panelRoleFor({ user_metadata: { [PANEL_CLAIM_NAME]: PANEL_CLAIM_VALUE } }), null)
})

test('hasPanelClaim is true for either admitted claim and false for everything else', () => {
  assert.equal(hasPanelClaim({ app_metadata: { [PANEL_CLAIM_NAME]: AGENT_CLAIM_VALUE } }), true)
  assert.equal(hasPanelClaim({ app_metadata: { [PANEL_CLAIM_NAME]: PANEL_CLAIM_VALUE } }), true)
  assert.equal(hasPanelClaim({ app_metadata: { [PANEL_CLAIM_NAME]: 'viewer' } }), false)
})

test('an agent claim still has to carry a usable identity', () => {
  // The handler rejects an id or an email on its own; the claim check must not
  // have quietly widened what reaches that test.
  assert.equal(panelRoleFor({ app_metadata: { [PANEL_CLAIM_NAME]: AGENT_CLAIM_VALUE } }), 'crm_agent')
  assert.equal(panelRoleFor({ id: '', email: '', app_metadata: { [PANEL_CLAIM_NAME]: AGENT_CLAIM_VALUE } }), 'crm_agent')
})

test('agentDisplayName prefers the Supabase profile and never returns an empty name', () => {
  assert.equal(agentDisplayName({ user_metadata: { full_name: 'Mary Whistler' } }, 'a@b.test'), 'Mary Whistler')
  assert.equal(agentDisplayName({ user_metadata: { name: '  Space  Trim  ' } }, 'a@b.test'), 'Space  Trim')
  assert.equal(agentDisplayName({ user_metadata: { displayName: 'Via camel' } }, 'a@b.test'), 'Via camel')
  assert.equal(agentDisplayName({ user_metadata: { full_name: '', name: 'Fallback' } }, 'a@b.test'), 'Fallback')
  assert.equal(agentDisplayName({ user_metadata: { full_name: 42 } }, 'a@b.test'), 'a')
  assert.equal(agentDisplayName({}, 'agent.vancouver@restnest.test'), 'agent.vancouver')
  assert.equal(agentDisplayName(null, ''), 'CRM agent')
  assert.equal(agentDisplayName({ user_metadata: { full_name: 'x'.repeat(300) } }, 'a@b.test').length, 80)
})

