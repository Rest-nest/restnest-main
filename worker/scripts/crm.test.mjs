// Rules of the Owner CRM: field coercion, city scoping, stage gating, status
// transitions, the owners-link, the public enquiry validator, the photographer
// directory and the overview aggregation — run against node:sqlite with the
// real migrations (0001 + 0012 + 0013).
// Run: node --test scripts/crm.test.mjs   (from worker/)

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import * as crm from '../src/crm.mjs'

const INITIAL = readFileSync(new URL('../migrations/0001_initial.sql', import.meta.url), 'utf8')
const OWNER_CRM = readFileSync(new URL('../migrations/0012_owner_crm.sql', import.meta.url), 'utf8')
const PHOTOGRAPHERS = readFileSync(new URL('../migrations/0013_owner_crm_photographers.sql', import.meta.url), 'utf8')
const NOW = '2026-12-18T12:00:00.000Z'
const TODAY = '2026-12-18'
const WEEK_END = '2026-12-25'

function db() {
  const database = new DatabaseSync(':memory:')
  database.exec(INITIAL)
  database.exec(OWNER_CRM)
  database.exec(PHOTOGRAPHERS)
  return database
}

const run = (database, { sql, params }) => database.prepare(sql).run(...params)
const all = (database, { sql, params }) => database.prepare(sql).all(...params)
const first = (database, { sql, params }) => database.prepare(sql).get(...params)

// node:sqlite has no batch(); the D1 adapter's batch() is what production uses,
// so the harness mirrors it with a transaction.
function batch(database, statements) {
  database.exec('BEGIN')
  try {
    for (const { sql, params } of statements) database.prepare(sql).run(...params)
    database.exec('COMMIT')
  } catch (err) {
    database.exec('ROLLBACK')
    throw err
  }
}

function user(database, id = 'u1', email = 'agent@restnest.ca') {
  database.prepare(
    `INSERT INTO users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
       is_super_admin, created_at, updated_at, is_sso_user, is_anonymous, email_change_confirm_status)
     VALUES (?, 'authenticated', 'authenticated', ?, ?, '{"provider":"email","providers":["email"]}', '{}', 0, ?, ?, 0, 0, 0)`,
  ).run(id, email, NOW, NOW, NOW)
  return id
}

function agent(database, id = 'a1', userId = 'u1', cities = [['Whistler', 1]]) {
  user(database, userId)
  database.prepare(
    `INSERT INTO crm_agents (id, user_id, display_name, email, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`,
  ).run(id, userId, `Agent ${id}`, `${id}@restnest.ca`, NOW, NOW)
  for (const [city, isFirstCall] of cities) {
    database.prepare('INSERT INTO crm_agent_cities (agent_id, city, is_first_call) VALUES (?, ?, ?)').run(id, city, isFirstCall)
  }
  return id
}

function client(database, id = 'c1', overrides = {}) {
  // node:sqlite enforces the schema's foreign keys (production D1 does not, but
  // the stricter harness catches dangling references), so the default client
  // references no agent — tests that need one seed it and pass agent_id.
  const row = {
    id,
    first_name: 'Hudson',
    last_name: 'Argollo',
    email: 'hudson@example.com',
    phone: null,
    address: null,
    city: 'Whistler',
    stage: 'new',
    status: 'active',
    workflow_json: '{}',
    routing_status: 'needs_assignment',
    agent_id: null,
    owner_id: null,
    revision: 1,
    source: 'website',
    ...overrides,
  }
  const names = Object.keys(row)
  database.prepare(
    `INSERT INTO crm_clients (${names.map((n) => `"${n}"`).join(', ')}, created_at, updated_at)
     VALUES (${names.map(() => '?').join(', ')}, ?, ?)`,
  ).run(...names.map((n) => row[n]), NOW, NOW)
  return row
}

const ADMIN = { isAdmin: true, agentId: null, cities: [] }
const WHISTLER_AGENT = { isAdmin: false, agentId: 'a1', cities: ['Whistler'] }

// --- the contract file must not drift ---------------------------------------

// crm.d.mts is hand-written next to a hand-written module, so the guard parses
// the contract instead of restating it in a list that can go stale. Both
// directions are checked: a declared name the module does not export, and an
// export the contract never mentions.
const CONTRACT = readFileSync(new URL('../src/crm.d.mts', import.meta.url), 'utf8')
const DECLARED = [...CONTRACT.matchAll(/^export declare (?:const|function|var|class) ([A-Za-z_$][\w$]*)/gm)]
  .map((match) => match[1])
  .sort()
const EXPORTED = Object.keys(crm).sort()

test('the contract parser finds the exports it must find', () => {
  // Without this, an unparseable contract file would make the two guards below
  // pass on an empty list — a check that cannot fail is not a check.
  for (const name of ['coerceClientField', 'listClientsQuery', 'buildOverview', 'validatePhotographerBody']) {
    assert.ok(DECLARED.includes(name), `parser missed ${name} (declared: ${DECLARED.length})`)
  }
})

test('every name in crm.d.mts exists on the module', () => {
  for (const name of DECLARED) assert.ok(name in crm, `missing export: ${name}`)
})

test('every module export is declared in crm.d.mts', () => {
  const undeclared = EXPORTED.filter((name) => !DECLARED.includes(name))
  assert.deepEqual(undeclared, [], `undeclared exports: ${undeclared.join(', ')}`)
})

// --- field coercion ----------------------------------------------------------

test('coerceClientField trims, caps and nulls text fields', () => {
  assert.deepEqual(crm.coerceClientField('first_name', '  Hudson  '), { ok: true, value: 'Hudson' })
  assert.deepEqual(crm.coerceClientField('comments', '   '), { ok: true, value: null }, 'blank becomes null')
  const long = crm.coerceClientField('comments', 'x'.repeat(5001))
  assert.equal(long.ok, false)
  assert.equal(long.error, 'field_too_long')
  assert.equal(crm.coerceClientField('first_name', 42).ok, false, 'non-string rejected')
})

test('coerceClientField validates enums, numbers and dates', () => {
  assert.deepEqual(crm.coerceClientField('city', 'Whistler'), { ok: true, value: 'Whistler' })
  assert.equal(crm.coerceClientField('city', 'Narnia').error, 'invalid_city')
  assert.deepEqual(crm.coerceClientField('proposal_status', 'sent'), { ok: true, value: 'sent' })
  assert.equal(crm.coerceClientField('proposal_status', 'shipped').ok, false)
  assert.deepEqual(crm.coerceClientField('proposal_sent', true), { ok: true, value: 1 })
  assert.deepEqual(crm.coerceClientField('bedrooms', '4'), { ok: true, value: 4 })
  assert.deepEqual(crm.coerceClientField('bedrooms', null), { ok: true, value: null })
  assert.equal(crm.coerceClientField('bedrooms', -1).error, 'invalid_number')
  assert.deepEqual(crm.coerceClientField('bathrooms', 2.5), { ok: true, value: 2.5 }, 'half baths are legal')
  assert.deepEqual(crm.coerceClientField('next_action_due', '2026-12-20'), { ok: true, value: '2026-12-20' })
  assert.deepEqual(crm.coerceClientField('next_action_due', ''), { ok: true, value: null })
  assert.equal(crm.coerceClientField('next_action_due', '20/12/2026').error, 'invalid_date')
})

test('coerceClientField refuses fields with dedicated endpoints', () => {
  for (const name of ['stage', 'status', 'workflow_json', 'routing_status', 'owner_id', 'created_by', 'revision', 'id']) {
    assert.equal(crm.coerceClientField(name, 'x').error, 'not_writable', `${name} must not be patchable`)
  }
})

test('clientPatchStatement skips non-writable fields and carries the revision', () => {
  const plan = crm.clientPatchStatement(
    { first_name: 'Hudson', stage: 'live', status: 'won', agent_id: 'a9', comments: 'note' },
    'c1', 3, NOW,
  )
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.fields, ['first_name', 'comments'], 'only whitelisted fields land')
  assert.match(plan.sql, /revision = revision \+ 1/)
  assert.match(plan.sql, /WHERE id = \? AND revision = \?/)
  assert.deepEqual(plan.params, ['Hudson', 'note', NOW, 'c1', 3])
  assert.equal(crm.clientPatchStatement({ stage: 'live' }, 'c1', 1, NOW).error, 'no_fields_provided')
  assert.equal(crm.clientPatchStatement({ next_action_due: 'tomorrow' }, 'c1', 1, NOW).error, 'invalid_date')
})

test('clientInsertStatement builds the full row for manual adds and enquiries', () => {
  const database = db()
  const statement = crm.clientInsertStatement({
    id: 'c-new',
    values: { first_name: 'Hudson', last_name: 'Argollo', email: 'h@example.com', city: 'Whistler', main_goal: 'Maximize net rental income', timing: 'Soon-ish', utm_source: 'google' },
    now: NOW,
    routingStatus: 'city_assigned',
    agentId: 'a1',
    createdBy: 'u1',
    source: 'website',
  })
  assert.equal(statement.ok, true)
  // agent() seeds its own users row (user_id unique → users.id), so no explicit user() call here.
  agent(database, 'a1', 'u1', [['Whistler', 1]])
  run(database, statement)
  const row = first(database, { sql: 'SELECT * FROM crm_clients WHERE id = ?', params: ['c-new'] })
  assert.equal(row.stage, 'new')
  assert.equal(row.status, 'active')
  assert.equal(row.workflow_json, '{}')
  assert.equal(row.revision, 1)
  assert.equal(row.routing_status, 'city_assigned')
  assert.equal(row.agent_id, 'a1')
  assert.equal(row.source, 'website')
  assert.equal(row.utm_source, 'google')
  assert.equal(row.timing, 'Soon-ish', 'timing is free text on manual paths; the public validator enforces the list')
  assert.equal(crm.clientInsertStatement({ id: 'c-x', values: {}, now: NOW }).error, 'first_name_required')
})

test('the patch actually enforces the revision on the database', () => {
  const database = db()
  client(database)
  const stale = crm.clientPatchStatement({ comments: 'stale write' }, 'c1', 1, NOW)
  const fresh = crm.clientPatchStatement({ comments: 'fresh write' }, 'c1', 1, NOW)
  assert.equal(run(database, stale).changes, 1)
  assert.equal(run(database, fresh).changes, 0, 'a stale revision changes nothing')
  const row = first(database, { sql: 'SELECT revision, comments FROM crm_clients WHERE id = ?', params: ['c1'] })
  assert.equal(row.revision, 2)
  assert.equal(row.comments, 'stale write')
})

// --- city scoping -------------------------------------------------------------

test('clientScopeClause: admin sees all, agent sees own cities plus own clients', () => {
  assert.deepEqual(crm.clientScopeClause(ADMIN), { clause: '', params: [] })
  const scoped = crm.clientScopeClause(WHISTLER_AGENT)
  assert.equal(scoped.clause, '(c.agent_id = ? OR c.city IN (?))')
  assert.deepEqual(scoped.params, ['a1', 'Whistler'])
  const noCities = crm.clientScopeClause({ isAdmin: false, agentId: 'a2', cities: [] })
  assert.equal(noCities.clause, 'c.agent_id = ?')
  assert.deepEqual(crm.clientScopeClause(null), { clause: '0 = 1', params: [] })
})

test('listClientsQuery filters, escapes and scopes against real rows', () => {
  const database = db()
  agent(database, 'a1', 'u1', [['Whistler', 1]])
  agent(database, 'a2', 'u2', [['Kelowna', 1]])
  // c1: assigned to a1 but in a city a1 does not cover → visible only via agent_id.
  client(database, 'c1', { city: 'Kelowna', agent_id: 'a1', routing_status: 'city_assigned', status: 'active', stage: 'new' })
  // c2: another agent's Kelowna client → invisible to the Whistler agent.
  client(database, 'c2', { city: 'Kelowna', agent_id: 'a2', routing_status: 'city_assigned', status: 'active', stage: 'contact' })
  // c3: unassigned Whistler → visible via city; won so the status filter drops it.
  client(database, 'c3', { city: 'Whistler', agent_id: null, status: 'won', stage: 'signed', first_name: 'Ada%' })

  const scope = crm.clientScopeClause(WHISTLER_AGENT)
  const scoped = crm.listClientsQuery({ scope, today: TODAY, weekEnd: WEEK_END })
  assert.deepEqual(all(database, scoped).map((r) => r.id).sort(), ['c1', 'c3'],
    'the agent sees clients assigned to them anywhere plus everything in their city')
  const counts = first(database, { sql: scoped.countSql, params: scoped.countParams })
  assert.equal(counts.count, 2, 'count matches rows')

  const active = crm.listClientsQuery({ filters: { status: 'active' }, scope, today: TODAY, weekEnd: WEEK_END })
  assert.deepEqual(all(database, active).map((r) => r.id), ['c1'], 'filters compose with the scope')

  const won = crm.listClientsQuery({ filters: { status: 'won' }, scope: crm.clientScopeClause(ADMIN), today: TODAY, weekEnd: WEEK_END })
  assert.deepEqual(all(database, won).map((r) => r.id), ['c3'], 'admin sees everything')

  const escaped = crm.listClientsQuery({ filters: { q: 'Ada%' }, scope: crm.clientScopeClause(ADMIN), today: TODAY, weekEnd: WEEK_END })
  assert.deepEqual(all(database, escaped).map((r) => r.id), ['c3'], 'LIKE wildcard is escaped, not interpreted')
  const literal = crm.listClientsQuery({ filters: { q: '%' }, scope: crm.clientScopeClause(ADMIN), today: TODAY, weekEnd: WEEK_END })
  assert.deepEqual(all(database, literal).map((r) => r.id), ['c3'],
    'a bare % is matched literally (only Ada% has one), not as match-everything')

  client(database, 'c4', { city: 'Whistler', agent_id: 'a1', routing_status: 'city_assigned', next_action_due: '2026-12-01' })
  client(database, 'c5', { city: 'Whistler', agent_id: 'a1', routing_status: 'city_assigned', next_action_due: TODAY })
  client(database, 'c6', { city: 'Whistler', agent_id: 'a1', routing_status: 'city_assigned', next_action_due: WEEK_END })
  const overdue = crm.listClientsQuery({ filters: { due: 'overdue' }, scope: crm.clientScopeClause(ADMIN), today: TODAY, weekEnd: WEEK_END })
  assert.deepEqual(all(database, overdue).map((r) => r.id), ['c4'])
  const todayQ = crm.listClientsQuery({ filters: { due: 'today' }, scope: crm.clientScopeClause(ADMIN), today: TODAY, weekEnd: WEEK_END })
  assert.deepEqual(all(database, todayQ).map((r) => r.id), ['c5'])
  const weekQ = crm.listClientsQuery({ filters: { due: 'week' }, scope: crm.clientScopeClause(ADMIN), today: TODAY, weekEnd: WEEK_END })
  assert.deepEqual(all(database, weekQ).map((r) => r.id).sort(), ['c5', 'c6'], 'week includes today through +7')
  const noDue = crm.listClientsQuery({ filters: { due: 'none' }, scope: crm.clientScopeClause(ADMIN), today: TODAY, weekEnd: WEEK_END })
  assert.deepEqual(all(database, noDue).map((r) => r.id).sort(), ['c1', 'c2', 'c3'])

  const queue = crm.listClientsQuery({ filters: { routing: 'needs_assignment' }, scope: crm.clientScopeClause(ADMIN), today: TODAY, weekEnd: WEEK_END })
  assert.deepEqual(all(database, queue).map((r) => r.id), ['c3'])

  const ordered = crm.listClientsQuery({ scope: crm.clientScopeClause(ADMIN), order: 'due_asc', limit: 2, today: TODAY, weekEnd: WEEK_END })
  assert.equal(all(database, ordered).length, 2, 'limit applies')
  const bad = crm.listClientsQuery({ scope: crm.clientScopeClause(ADMIN), order: 'evil; DROP TABLE crm_clients', today: TODAY, weekEnd: WEEK_END })
  assert.match(bad.sql, /ORDER BY c\.updated_at DESC/, 'unknown order falls back, never injects')
  all(database, bad)
})

// --- routing ------------------------------------------------------------------

test('first-call lookup and routing decision', () => {
  const database = db()
  agent(database, 'a1', 'u1', [['Whistler', 1], ['Kelowna', 0]])
  const row = first(database, crm.firstCallAgentQuery('Whistler'))
  assert.equal(row.id, 'a1')
  assert.deepEqual(crm.routeForCity(row), { agentId: 'a1', routingStatus: 'city_assigned' })
  assert.deepEqual(crm.routeForCity(first(database, crm.firstCallAgentQuery('Kelowna'))),
    { agentId: null, routingStatus: 'needs_assignment' }, 'a city the agent covers but does not first-call is unrouted')
  assert.deepEqual(crm.routeForCity(null), { agentId: null, routingStatus: 'needs_assignment' })
})

test('setFirstCallStatements clears, sets and re-routes the queue', () => {
  const database = db()
  agent(database, 'a1', 'u1', [['Whistler', 1]])
  agent(database, 'a2', 'u2', [['Whistler', 0]])
  client(database, 'c1', { city: 'Whistler', agent_id: null, routing_status: 'needs_assignment' })
  client(database, 'c2', { city: 'Whistler', agent_id: null, routing_status: 'needs_assignment' })
  client(database, 'c3', { city: 'Kelowna', agent_id: null, routing_status: 'needs_assignment' })
  batch(database, crm.setFirstCallStatements('Whistler', 'a2', NOW))
  assert.equal(first(database, { sql: 'SELECT is_first_call FROM crm_agent_cities WHERE agent_id = ? AND city = ?', params: ['a1', 'Whistler'] }).is_first_call, 0, 'old first call cleared')
  assert.equal(first(database, { sql: 'SELECT is_first_call FROM crm_agent_cities WHERE agent_id = ? AND city = ?', params: ['a2', 'Whistler'] }).is_first_call, 1, 'new first call set')
  assert.deepEqual(
    all(database, { sql: 'SELECT id, agent_id, routing_status FROM crm_clients WHERE city = ? ORDER BY id', params: ['Whistler'] })
      .map((r) => `${r.id}:${r.agent_id}:${r.routing_status}`),
    ['c1:a2:city_assigned', 'c2:a2:city_assigned'],
    'the city queue is re-routed',
  )
  assert.equal(first(database, { sql: 'SELECT routing_status FROM crm_clients WHERE id = ?', params: ['c3'] }).routing_status,
    'needs_assignment', 'other cities untouched')
  batch(database, crm.setFirstCallStatements('Whistler', null, NOW))
  assert.equal(first(database, { sql: 'SELECT is_first_call FROM crm_agent_cities WHERE agent_id = ? AND city = ?', params: ['a2', 'Whistler'] }).is_first_call, 0, 'clearing works')
})

test('the first-call unique index holds at the database level', () => {
  const database = db()
  agent(database, 'a1', 'u1', [['Whistler', 1]])
  assert.throws(() => {
    database.prepare('INSERT INTO crm_agent_cities (agent_id, city, is_first_call) VALUES (?, ?, 1)').run('a1', 'Whistler')
  }, /UNIQUE|constraint/i)
})

// --- stage gating --------------------------------------------------------------

const completeNewWorkflow = JSON.stringify({
  stages: { new: { tasks: { review_inquiry: { done: true } }, answers: {}, completed_at: null } },
})

test('planStageChange refuses unknown and no-op moves appropriately', () => {
  const database = db()
  client(database)
  const row = first(database, { sql: 'SELECT * FROM crm_clients WHERE id = ?', params: ['c1'] })
  assert.equal(crm.planStageChange({ client: row, targetStage: 'launch', actor: ADMIN }).error, 'unknown_stage')
  const same = crm.planStageChange({ client: row, targetStage: 'new', actor: ADMIN })
  assert.equal(same.ok, true)
  assert.equal(same.noop, true)
})

test('planStageChange gates forward moves on the checklist', () => {
  const database = db()
  client(database)
  const row = first(database, { sql: 'SELECT * FROM crm_clients WHERE id = ?', params: ['c1'] })
  const blocked = crm.planStageChange({ client: row, targetStage: 'contact', actor: ADMIN })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.error, 'stage_not_complete')
  assert.deepEqual(blocked.missing, { tasks: ['review_inquiry'], answers: [] })
  row.workflow_json = completeNewWorkflow
  const passed = crm.planStageChange({ client: row, targetStage: 'contact', actor: ADMIN })
  assert.equal(passed.ok, true)
  assert.equal(passed.direction, 'forward')
})

test('planStageChange: who may move whom', () => {
  const database = db()
  agent(database, 'a1', 'u1', [['Whistler', 1]])
  // Assigned agent, gate passed → forward.
  client(database, 'c1', { agent_id: 'a1', workflow_json: completeNewWorkflow })
  let row = first(database, { sql: 'SELECT * FROM crm_clients WHERE id = ?', params: ['c1'] })
  assert.equal(crm.planStageChange({ client: row, targetStage: 'contact', actor: WHISTLER_AGENT }).ok, true)
  // Unassigned client in the agent's city → forward with a claim.
  client(database, 'c2', { agent_id: null, workflow_json: completeNewWorkflow })
  row = first(database, { sql: 'SELECT * FROM crm_clients WHERE id = ?', params: ['c2'] })
  const claim = crm.planStageChange({ client: row, targetStage: 'contact', actor: WHISTLER_AGENT })
  assert.equal(claim.ok, true)
  assert.equal(claim.claim, true, 'the agent takes ownership as they advance it')
  // Unassigned client in another city → forbidden.
  client(database, 'c3', { city: 'Kelowna', agent_id: null, workflow_json: completeNewWorkflow })
  row = first(database, { sql: 'SELECT * FROM crm_clients WHERE id = ?', params: ['c3'] })
  assert.equal(crm.planStageChange({ client: row, targetStage: 'contact', actor: WHISTLER_AGENT }).error, 'forbidden')
  // Backward: assigned agent and admin may; a mere city-covering claimer may not.
  row = { ...row, stage: 'contact', agent_id: 'a1' }
  assert.equal(crm.planStageChange({ client: row, targetStage: 'new', actor: WHISTLER_AGENT }).ok, true)
  assert.equal(crm.planStageChange({ client: row, targetStage: 'new', actor: ADMIN }).ok, true)
  const unassigned = { ...row, agent_id: null }
  assert.equal(crm.planStageChange({ client: unassigned, targetStage: 'new', actor: WHISTLER_AGENT }).error, 'forbidden',
    'regress needs ownership, not just city access')
})

// --- status + owners-link -------------------------------------------------------

test('planStatusChange validates and requires a closure reason', () => {
  const database = db()
  client(database)
  const row = first(database, { sql: 'SELECT * FROM crm_clients WHERE id = ?', params: ['c1'] })
  assert.equal(crm.planStatusChange({ client: row, targetStatus: 'archived', nowIso: NOW }).error, 'unknown_status')
  assert.equal(crm.planStatusChange({ client: row, targetStatus: 'closed', nowIso: NOW }).error, 'closed_reason_required')
  const closed = crm.planStatusChange({ client: row, targetStatus: 'closed', closedReason: ' bought elsewhere ', nowIso: NOW })
  assert.equal(closed.ok, true)
  assert.equal(closed.closedReason, 'bought elsewhere')
  assert.equal(crm.planStatusChange({ client: row, targetStatus: 'later', nowIso: NOW }).ownersLink, undefined)
})

test('planOwnersLink: dedupe by lower(email), never touch an existing owner', () => {
  const database = db()
  client(database, 'c1', { email: 'HUDSON@Example.com' })
  const row = first(database, { sql: 'SELECT * FROM crm_clients WHERE id = ?', params: ['c1'] })
  // Existing owner under a different case → link, no creation.
  database.prepare(
    `INSERT INTO owners (id, created_at, updated_at, first_name, last_name, email, status, notes)
     VALUES ('o1', ?, ?, 'Hudson', 'Argollo', 'hudson@example.com', 'signed', 'original notes')`,
  ).run(NOW, NOW)
  let existing = first(database, crm.ownerByEmailQuery('Hudson@EXAMPLE.com'))
  assert.equal(existing.id, 'o1')
  let plan = crm.planOwnersLink(row, existing, NOW)
  assert.deepEqual(plan, { action: 'link', owner_id: 'o1' })
  // No email → skip, because owners.email is NOT NULL.
  const noEmail = { ...row, email: null }
  assert.deepEqual(crm.planOwnersLink(noEmail, null, NOW), { action: 'skip', reason: 'no_email' })
  // Already linked → idempotent.
  assert.deepEqual(crm.planOwnersLink({ ...row, owner_id: 'o1' }, existing, NOW), { action: 'link', owner_id: 'o1' })
})

test('the owners-link transaction creates, races safely and links', () => {
  const database = db()
  client(database, 'c1', { email: 'new@example.com', last_name: null, phone: ' 604 555 0100 ' })
  const row = first(database, { sql: 'SELECT * FROM crm_clients WHERE id = ?', params: ['c1'] })
  const plan = crm.planStatusChange({ client: row, targetStatus: 'won', nowIso: NOW })
  assert.equal(plan.ok, true)
  assert.equal(plan.ownersLink.action, 'create')
  assert.equal(plan.ownersLink.owner.last_name, '', 'NOT NULL last_name falls back to empty')
  assert.equal(plan.ownersLink.owner.phone, '604 555 0100')
  // Handler sequence: mint id, insert with conflict guard, select, link.
  const owner = { ...plan.ownersLink.owner, id: 'o-new' }
  run(database, crm.ownersInsertStatement(owner))
  const raced = { ...owner, id: 'o-new-2' }
  run(database, crm.ownersInsertStatement(raced)) // second insert, same email
  assert.equal(first(database, { sql: 'SELECT count(*) AS n FROM owners', params: [] }).n, 1,
    'ON CONFLICT(email) DO NOTHING keeps one row even under a race')
  const found = first(database, crm.ownerByEmailQuery('NEW@example.com'))
  assert.equal(found.id, 'o-new')
  run(database, {
    sql: 'UPDATE crm_clients SET owner_id = ?, status = ?, signed_at = ?, revision = revision + 1, updated_at = ? WHERE id = ?',
    params: [found.id, 'won', NOW, NOW, 'c1'],
  })
  const ownerRow = first(database, { sql: 'SELECT * FROM owners WHERE id = ?', params: ['o-new'] })
  assert.equal(ownerRow.status, 'prospect')
  assert.equal(ownerRow.notes, 'Created automatically from Owner CRM signing')
  assert.equal(first(database, { sql: 'SELECT status, owner_id FROM crm_clients WHERE id = ?', params: ['c1'] }).owner_id, 'o-new')
  // A second 'won' is a no-op: the link exists, nothing is written again.
  // (The handler always looks the owner up by email before planning, exactly
  // as it did for the first 'won'.)
  const again = first(database, { sql: 'SELECT * FROM crm_clients WHERE id = ?', params: ['c1'] })
  const existingAgain = first(database, crm.ownerByEmailQuery('new@example.com'))
  const replan = crm.planStatusChange({ client: again, targetStatus: 'won', nowIso: NOW, existingOwner: existingAgain })
  assert.deepEqual(replan.ownersLink, { action: 'link', owner_id: 'o-new' })
})

// --- activity log ---------------------------------------------------------------

test('activityInsert writes real rows and rejects junk', () => {
  const database = db()
  user(database, 'u1')
  const bad = crm.activityInsert({ id: 'act1', entityId: 'c1', activityType: 'telepathy', now: NOW })
  assert.equal(bad.ok, false)
  assert.equal(crm.activityInsert({ entityId: 'c1', activityType: 'note', now: NOW }).error, 'id_required')
  const ok = crm.activityInsert({
    id: 'act1', entityId: 'c1', activityType: 'call', subject: 'Intro call',
    direction: 'outbound', durationMinutes: 12.7, createdBy: 'u1',
    followUpRequired: true, followUpDate: '2026-12-20', now: NOW,
  })
  assert.equal(ok.ok, true)
  run(database, ok)
  const row = first(database, { sql: 'SELECT * FROM activities WHERE id = ?', params: ['act1'] })
  assert.equal(row.entity_type, 'crm_client')
  assert.equal(row.activity_type, 'call')
  assert.equal(row.duration_minutes, 12)
  assert.equal(row.is_follow_up_required, 1)
  assert.equal(row.follow_up_date, '2026-12-20')
  const junkDate = crm.activityInsert({ id: 'act2', entityId: 'c1', activityType: 'note', followUpDate: 'soon', now: NOW })
  run(database, junkDate)
  assert.equal(first(database, { sql: 'SELECT follow_up_date FROM activities WHERE id = ?', params: ['act2'] }).follow_up_date, null,
    'a non-date follow-up is dropped, not stored')
})

// --- public enquiry ---------------------------------------------------------------

const VALID_ENQUIRY = {
  name: 'Hudson Argollo',
  email: 'Hudson@Example.com',
  city: 'Whistler',
  main_goal: 'Maximize net rental income',
  timing: 'Within 1–3 months',
}

test('validateOwnerEnquiry accepts the form and normalizes', () => {
  const result = crm.validateOwnerEnquiry({
    ...VALID_ENQUIRY,
    phone: ' 604 555 0100 ',
    bedrooms: '4',
    bathrooms: 2.5,
    property_type: 'Detached home / estate',
    utm_source: 'google',
    utm_campaign: 'owners-q1',
    company_website: '',
  })
  assert.equal(result.ok, true)
  assert.equal(result.values.first_name, 'Hudson')
  assert.equal(result.values.last_name, 'Argollo')
  assert.equal(result.values.email, 'hudson@example.com', 'email lowercased')
  assert.equal(result.values.phone, '604 555 0100')
  assert.equal(result.values.bedrooms, 4)
  assert.equal(result.values.bathrooms, 2.5)
  assert.equal(result.values.source, 'website')
  assert.equal(result.values.utm_source, 'google')
})

test('validateOwnerEnquiry rejects forged option values field by field', () => {
  const missing = (patch, field) => {
    const r = crm.validateOwnerEnquiry({ ...VALID_ENQUIRY, ...patch })
    assert.equal(r.ok, false)
    assert.equal(r.field, field)
  }
  missing({ name: '' }, 'name')
  missing({ email: '' }, 'email')
  missing({ email: 'not-an-email' }, 'email')
  missing({ city: 'Narnia' }, 'city')
  missing({ main_goal: 'get rich' }, 'main_goal')
  missing({ timing: 'whenever' }, 'timing')
  missing({ property_type: 'castle' }, 'property_type')
  missing({ current_situation: ' haunted' }, 'current_situation')
  missing({ bedrooms: -2 }, 'bedrooms')
  missing({ bathrooms: 'many' }, 'bathrooms')
  missing({ comments: 'x'.repeat(5001) }, 'comments')
  // Optional fields may be absent or blank.
  const minimal = crm.validateOwnerEnquiry(VALID_ENQUIRY)
  assert.equal(minimal.ok, true)
  assert.equal(minimal.values.last_name, 'Argollo')
  assert.equal(minimal.values.property_type, null)
})

test('splitName and the honeypot', () => {
  assert.deepEqual(crm.splitName('Hudson Argollo'), { first: 'Hudson', last: 'Argollo' })
  assert.deepEqual(crm.splitName('Mary Ann Smith Jones'), { first: 'Mary', last: 'Ann Smith Jones' })
  assert.deepEqual(crm.splitName('Single'), { first: 'Single', last: null })
  assert.deepEqual(crm.splitName('   '), { first: '', last: null })
  assert.equal(crm.isHoneypotFilled(''), false)
  assert.equal(crm.isHoneypotFilled('   '), false)
  assert.equal(crm.isHoneypotFilled(null), false)
  assert.equal(crm.isHoneypotFilled('http://spam.example'), true)
})

// --- agents -------------------------------------------------------------------------

test('validateAgentBody enforces email, name and city rules', () => {
  const ok = crm.validateAgentBody({
    email: ' Agent@RestNest.CA ',
    display_name: 'Agent One',
    cities: [{ city: 'Whistler', is_first_call: true }, 'Kelowna'],
  })
  assert.equal(ok.ok, true)
  assert.equal(ok.values.email, 'agent@restnest.ca')
  assert.deepEqual(ok.values.cities, [{ city: 'Whistler', is_first_call: true }, { city: 'Kelowna', is_first_call: false }])
  assert.equal(ok.values.password, null, 'no password → reset flow later')
  const bad = (patch, error) => {
    const r = crm.validateAgentBody({ email: 'a@b.ca', display_name: 'A', cities: ['Whistler'], ...patch })
    assert.equal(r.ok, false)
    assert.equal(r.error, error)
  }
  bad({ email: 'nope' }, 'invalid_email')
  bad({ display_name: ' ' }, 'missing_display_name')
  bad({ cities: [] }, 'cities_required')
  bad({ cities: ['Whistler', 'Whistler'] }, 'duplicate_city')
  bad({ cities: ['Narnia'] }, 'invalid_city')
  bad({ password: 'short' }, 'password_too_short')
})

test('agent queries read back what was seeded', () => {
  const database = db()
  agent(database, 'a1', 'u1', [['Whistler', 1], ['Sunshine Coast', 0]])
  const agentRow = first(database, crm.crmAgentQuery('u1'))
  assert.equal(agentRow.id, 'a1')
  assert.equal(agentRow.is_active, 1)
  const cities = all(database, crm.agentCitiesQuery('a1'))
  assert.deepEqual(cities.map((c) => c.city), ['Sunshine Coast', 'Whistler'], 'ordered by city')
  const list = all(database, crm.agentListQuery())
  assert.equal(list.length, 1)
  assert.equal(list[0].user_email, 'agent@restnest.ca')
  const parsed = JSON.parse(list[0].cities)
  assert.deepEqual(parsed.map((c) => c.city).sort(), ['Sunshine Coast', 'Whistler'])
})

// --- photographer directory ----------------------------------------------------------

const LATER = '2026-12-19T09:00:00.000Z'

function photographer(database, id, body = {}) {
  const result = crm.validatePhotographerBody({ name: `Studio ${id}`, cities: ['Whistler'], ...body })
  assert.equal(result.ok, true, `fixture refused: ${result.error}`)
  run(database, crm.photographerInsertStatement({ id, values: result.values, now: NOW }))
  return id
}

test('validatePhotographerBody normalizes what the directory can use', () => {
  const ok = crm.validatePhotographerBody({
    name: '  Lakeshore Studio  ',
    email: ' Book@Example.CA ',
    phone: ' 250-555-0100 ',
    notes: ' prefers morning shoots ',
    cities: [' Whistler ', { city: 'Kelowna' }],
  })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.values, {
    name: 'Lakeshore Studio',
    email: 'book@example.ca',
    phone: '250-555-0100',
    notes: 'prefers morning shoots',
    cities: ['Whistler', 'Kelowna'],
  }, 'cities store trimmed, because photographersForCity matches them against crm_clients.city verbatim')
  assert.deepEqual(crm.validatePhotographerBody({ name: 'Solo' }).values.cities, [], 'no cities is storable, just invisible')
  assert.equal(crm.validatePhotographerBody({ name: 'Solo', is_active: false }).values.is_active, false)
  assert.equal(crm.validatePhotographerBody({ name: 'Solo' }).values.is_active, undefined, 'absent means the column default, not false')
})

test('validatePhotographerBody refuses what would strand a row', () => {
  const bad = (body, error) => {
    const result = crm.validatePhotographerBody(body)
    assert.equal(result.ok, false, `${JSON.stringify(body)} was accepted`)
    assert.equal(result.error, error)
  }
  bad({}, 'missing_name')
  bad({ name: '   ' }, 'missing_name')
  bad({ name: 'x'.repeat(crm.PHOTOGRAPHER_LIMITS.name + 1) }, 'name_too_long')
  bad({ name: 'A', email: 'nope' }, 'invalid_email')
  bad({ name: 'A', email: `${'a'.repeat(crm.PHOTOGRAPHER_LIMITS.email)}@example.ca` }, 'email_too_long')
  bad({ name: 'A', phone: '1'.repeat(crm.PHOTOGRAPHER_LIMITS.phone + 1) }, 'phone_too_long')
  bad({ name: 'A', notes: 'x'.repeat(crm.PHOTOGRAPHER_LIMITS.notes + 1) }, 'notes_too_long')
  bad({ name: 'A', cities: ['Narnia'] }, 'invalid_city')
  bad({ name: 'A', cities: ['Whistler', ' Whistler'] }, 'duplicate_city')
  bad({ name: 'A', cities: ['Vancouver', 'Whistler', 'Kelowna', 'Sunshine Coast', 'Other', 'Whistler'] }, 'too_many_cities')
  bad({ name: 'A', cities: [{ nope: 1 }] }, 'invalid_city')

  // PATCH: only what was sent is validated, and nothing sent is not an error here —
  // photographerUpdateStatement is what refuses an empty UPDATE.
  assert.deepEqual(crm.validatePhotographerBody({}, { partial: true }), { ok: true, values: {} })
  assert.deepEqual(crm.validatePhotographerBody({ is_active: false }, { partial: true }).values, { is_active: false },
    'a partial body must not gain the POST defaults')
  assert.equal(crm.validatePhotographerBody({ name: '  ' }, { partial: true }).error, 'missing_name')
  assert.equal(crm.validatePhotographerBody({ cities: ['Narnia'] }, { partial: true }).error, 'invalid_city')
})

test('the photographer table stores, lists and updates what the statements write', () => {
  const database = db()
  // Subject absent first: an empty directory is the real starting state, not a fault.
  assert.deepEqual(all(database, crm.photographerListQuery()), [])

  photographer(database, 'p1', { cities: ['Whistler'], notes: 'morning shoots' })
  photographer(database, 'p2', { name: 'Zeta Studio', cities: ['Vancouver'], is_active: false })
  photographer(database, 'p3', { name: 'Ann Studio', cities: ['Whistler', 'Kelowna'] })

  const rows = all(database, crm.photographerListQuery())
  assert.deepEqual(rows.map((r) => r.name), ['Ann Studio', 'Studio p1', 'Zeta Studio'], 'active first, then by name')
  assert.deepEqual(all(database, crm.photographerListQuery({ activeOnly: true })).map((r) => r.id), ['p3', 'p1'],
    'the retired row drops out and the name order holds')
  assert.equal(rows.find((r) => r.id === 'p2').is_active, 0)
  assert.equal(rows.find((r) => r.id === 'p1').email, null, 'an omitted email stays NULL, not an empty string')
  assert.deepEqual(crm.parseCityList(rows.find((r) => r.id === 'p3').cities), ['Whistler', 'Kelowna'])
  assert.throws(() => run(database, crm.photographerInsertStatement({ id: 'p2', values: { name: 'dupe' }, now: NOW })),
    undefined, 'id is the primary key')

  const plan = crm.photographerUpdateStatement(
    { name: 'Renamed', cities: ['Kelowna'], is_active: false, notes: null, created_at: '1999-01-01', evil: 1 },
    'p1', LATER)
  assert.equal(plan.ok, true)
  assert.doesNotMatch(plan.sql, /created_at|evil/, 'only whitelisted columns reach the SQL')
  run(database, plan)
  const updated = first(database, { sql: 'SELECT * FROM crm_photographers WHERE id = ?', params: ['p1'] })
  assert.equal(updated.name, 'Renamed')
  assert.equal(updated.is_active, 0)
  assert.equal(updated.notes, null)
  assert.deepEqual(crm.parseCityList(updated.cities), ['Kelowna'])
  assert.equal(updated.updated_at, LATER, 'the touch column moves')
  assert.equal(updated.created_at, NOW, 'the original does not')

  // Subject absent: an update with nothing to set is refused, not run.
  const empty = crm.photographerUpdateStatement({}, 'p1', LATER)
  assert.equal(empty.ok, false)
  assert.equal(empty.error, 'nothing_to_update')
  assert.equal(empty.sql, undefined, 'a refused plan carries no statement to run')
})

test('parseCityList survives every stored shape', () => {
  assert.deepEqual(crm.parseCityList('["Whistler"]'), ['Whistler'])
  assert.deepEqual(crm.parseCityList(['Whistler', ' Kelowna ']), ['Whistler', 'Kelowna'])
  assert.deepEqual(crm.parseCityList('[{"city":"Vancouver","is_first_call":true}]'), ['Vancouver'],
    'the agent-shape objects still name a city')
  assert.deepEqual(crm.parseCityList(null), [])
  assert.deepEqual(crm.parseCityList('[]'), [])
  assert.deepEqual(crm.parseCityList(''), [])
  assert.deepEqual(crm.parseCityList('{oops'), [])
  assert.deepEqual(crm.parseCityList('{"city":"Whistler"}'), [], 'an object is not a list')
  assert.deepEqual(crm.parseCityList('["", "  ", 7, null]'), [])
  assert.deepEqual(crm.parseCityList(42), [])
})

test('photographersForCity offers only usable rows, and empty is a state', () => {
  const rows = [
    { id: 'p1', name: 'Match', is_active: 1, cities: '["Whistler"]' },
    { id: 'p2', name: 'Other city', is_active: 1, cities: '["Kelowna"]' },
    { id: 'p3', name: 'Retired', is_active: 0, cities: '["Whistler"]' },
    { id: 'p4', name: 'Broken', is_active: 1, cities: '{not json' },
    { id: 'p5', name: 'Objects', is_active: 1, cities: '[{"city":"Whistler"}]' },
  ]
  assert.deepEqual(crm.photographersForCity(rows, 'Whistler').map((r) => r.id), ['p1', 'p5'])
  assert.deepEqual(crm.photographersForCity(rows, 'Narnia'), [])
  assert.deepEqual(crm.photographersForCity([], 'Whistler'), [])
  assert.deepEqual(crm.photographersForCity(null, 'Whistler'), [], 'a missing directory degrades to empty')
})

test('dueBucket compares calendar days, not instants', () => {
  assert.equal(crm.dueBucket('2026-12-17', TODAY), 'overdue')
  assert.equal(crm.dueBucket('2026-12-18', TODAY), 'today')
  assert.equal(crm.dueBucket('2026-12-22', TODAY), 'week')
  assert.equal(crm.dueBucket('2026-12-25', TODAY), 'week', 'today + 7 days is still inside the week')
  assert.equal(crm.dueBucket('2026-12-26', TODAY), 'none')
  assert.equal(crm.dueBucket('2026-12-18T23:30:00.000Z', TODAY), 'today')
  assert.equal(crm.dueBucket('2026-12-18T23:30:00.000Z', '2026-12-19'), 'overdue', 'a due date does not flip at midnight UTC')
  assert.equal(crm.dueBucket(null, TODAY), 'none')
  assert.equal(crm.dueBucket('', TODAY), 'none')
  assert.equal(crm.dueBucket('soon', TODAY), 'none', 'a junk date reads as unscheduled, not as overdue')
})

// --- sales overview ------------------------------------------------------------------

const OVERVIEW_ROWS = [
  ['c1', { first_name: 'Priya', last_name: 'Sharma', stage: 'new', status: 'active', city: 'Whistler', agent_id: 'a1', source: 'website', next_action_due: '2026-12-17', next_action: 'Call back' }],
  ['c2', { first_name: 'Marcus', last_name: 'Lee', stage: 'contact', status: 'active', city: 'Whistler', agent_id: 'a1', source: 'referral', next_action_due: TODAY }],
  ['c3', { first_name: 'Elena', last_name: 'Diaz', stage: 'review', status: 'active', city: 'Whistler', agent_id: 'a1', source: 'instagram', next_action_due: '2026-12-22' }],
  ['c4', { first_name: 'Tom', last_name: 'Baker', stage: 'visit', status: 'later', city: 'Vancouver', agent_id: 'a2', source: 'website', next_action_due: '2027-01-10' }],
  ['c5', { first_name: 'Nadia', last_name: 'Ali', stage: 'proposal', status: 'active', city: 'Whistler', agent_id: 'a1', source: 'website', proposal_sent: 1, proposal_status: 'sent' }],
  ['c6', { first_name: 'Grace', last_name: 'Chen', stage: 'proposal', status: 'active', city: 'Vancouver', agent_id: 'a2', source: 'referral', proposal_status: 'ready' }],
  ['c7', { first_name: 'Omar', last_name: 'Farah', stage: 'proposal', status: 'active', city: 'Whistler', agent_id: 'a1', source: 'website', proposal_status: 'waiting' }],
  ['c8', { first_name: 'Isabella', last_name: 'Rossi', stage: 'signed', status: 'won', city: 'Whistler', agent_id: 'a1', source: 'instagram', signed_at: '2026-12-15' }],
  ['c9', { first_name: 'Liam', last_name: 'Novak', stage: 'photography', status: 'won', city: 'Kelowna', agent_id: 'a3', source: 'website' }],
  ['c10', { first_name: 'Sofia', last_name: 'Ruiz', stage: 'live', status: 'won', city: 'Kelowna', agent_id: 'a3', source: 'referral' }],
]

function overviewDb() {
  const database = db()
  agent(database, 'a1', 'u1', [['Whistler', 1]])
  agent(database, 'a2', 'u2', [['Vancouver', 0]])
  agent(database, 'a3', 'u3', [['Kelowna', 0]])
  for (const [id, overrides] of OVERVIEW_ROWS) client(database, id, overrides)
  const activity = (id, entityId, subject, now) =>
    run(database, crm.activityInsert({ id, entityId, activityType: 'note', subject, createdBy: 'u1', now }))
  activity('act1', 'c1', 'Call back about pricing', NOW)
  activity('act2', 'c9', 'Shoot booked', LATER)
  activity('act3', 'c4', 'Site visit done', NOW)
  return database
}

test('the overview queries read only the rows the actor may open', () => {
  const database = overviewDb()
  const admin = crm.clientScopeClause(ADMIN)
  assert.equal(admin.clause, '', 'admin scope adds no WHERE term')
  const clients = all(database, crm.overviewClientsQuery({ scope: admin }))
  assert.equal(clients.length, OVERVIEW_ROWS.length)
  assert.equal(clients[0].id, 'c1', 'soonest due first, so the attention list is already ordered')
  assert.equal(clients[0].agent_name, 'Agent a1', 'the rollups need the display name in the same read')

  const acts = all(database, crm.overviewActivitiesQuery({ scope: admin }))
  assert.deepEqual(acts.map((a) => a.subject), ['Shoot booked', 'Call back about pricing', 'Site visit done'], 'newest first')

  // Subject absent: the same queries under a city-scoped actor. An activity has no
  // city of its own, which is why the join exists at all.
  const scope = crm.clientScopeClause(WHISTLER_AGENT)
  const scoped = all(database, crm.overviewClientsQuery({ scope }))
  assert.deepEqual([...new Set(scoped.map((c) => c.city))], ['Whistler'])
  assert.equal(scoped.length, 6)
  assert.deepEqual(all(database, crm.overviewActivitiesQuery({ scope })).map((a) => a.subject), ['Call back about pricing'])
  assert.deepEqual(all(database, crm.overviewActivitiesQuery({ scope: crm.clientScopeClause({}) })).map((a) => a.subject), [],
    'a session with no agent and no admin flag sees nothing')
  // The cap is real SQL, not a slice: ask for two and the database returns two.
  assert.equal(all(database, crm.overviewActivitiesQuery({ scope: admin, limit: 2 })).length, 2)
})

test('buildOverview counts what the Sales overview labels', () => {
  const database = overviewDb()
  const clients = all(database, crm.overviewClientsQuery({ scope: crm.clientScopeClause(ADMIN) }))
  const activities = all(database, crm.overviewActivitiesQuery({ scope: crm.clientScopeClause(ADMIN) }))
  const overview = crm.buildOverview({ clients, agents: all(database, crm.agentListQuery()), activities, today: TODAY })

  assert.deepEqual(overview.metrics, {
    working_toward_sale: 7,
    proposals_with_owners: 1,
    signed_clients: 3,
    signed_launching: 2,
    signed_live: 1,
    overdue_follow_ups: 1,
  })
  assert.deepEqual(overview.pipeline.stages, [
    { id: 'new', count: 1 }, { id: 'contact', count: 1 }, { id: 'review', count: 1 },
    { id: 'visit', count: 1 }, { id: 'proposal', count: 3 },
  ])
  assert.deepEqual(
    { with_preparer: overview.pipeline.with_preparer, ready_to_send: overview.pipeline.ready_to_send,
      decisions: overview.pipeline.decisions, won: overview.pipeline.won, close_rate: overview.pipeline.close_rate },
    { with_preparer: 2, ready_to_send: 1, decisions: 4, won: 3, close_rate: 75 })
  assert.deepEqual(overview.launch, [
    { id: 'photography', count: 1 }, { id: 'website', count: 0 }, { id: 'hostaway', count: 0 }, { id: 'live', count: 1 },
  ], 'the four launch stages, including the empty ones the page still prints')

  assert.deepEqual(overview.needs_attention.map((c) => c.id), ['c1', 'c2'], 'overdue before due-today')
  assert.equal(overview.attention_total, 2)
  assert.deepEqual(overview.needs_attention.map((c) => c.name), ['Priya Sharma', 'Marcus Lee'])
  assert.deepEqual(
    { stage: overview.needs_attention[0].stage, due: overview.needs_attention[0].due, next: overview.needs_attention[0].next_action },
    { stage: 'new', due: '2026-12-17', next: 'Call back' })

  assert.deepEqual(overview.sources, [{ source: 'website', count: 5 }, { source: 'referral', count: 3 }, { source: 'instagram', count: 2 }],
    'busiest source first')
  assert.deepEqual(overview.by_city.Whistler,
    { total: 6, working_toward_sale: 5, proposals_with_owners: 1, signed_clients: 1, overdue_follow_ups: 1 })
  assert.deepEqual(Object.keys(overview.by_city), crm.CITY_OPTIONS, 'every city has a row, even the unused ones')
  assert.deepEqual(overview.by_city['Sunshine Coast'],
    { total: 0, working_toward_sale: 0, proposals_with_owners: 0, signed_clients: 0, overdue_follow_ups: 0 })

  assert.equal(overview.activity.length, 3)
  assert.equal(overview.activity[0].client_name, 'Liam Novak', 'newest first, and a joined name rather than an id')
  assert.equal(overview.activity[0].client_id, 'c9')
  // act1 and act3 share a timestamp, so only their membership is promised here.
  assert.deepEqual([...overview.activity.map((a) => a.client_name).sort()],
    ['Liam Novak', 'Priya Sharma', 'Tom Baker'])
  assert.deepEqual(
    Object.fromEntries(overview.activity.map((a) => [a.client_name, `${a.city}/${a.agent_name}`])),
    { 'Liam Novak': 'Kelowna/Agent a3', 'Priya Sharma': 'Whistler/Agent a1', 'Tom Baker': 'Vancouver/Agent a2' })
})

test('buildOverview on an empty pipeline reports zeros, not undefined', () => {
  const empty = crm.buildOverview({ clients: [], agents: [], activities: [], today: TODAY })
  assert.equal(empty.total_clients, 0)
  assert.equal(empty.capped, false)
  assert.deepEqual(empty.metrics, {
    working_toward_sale: 0, proposals_with_owners: 0, signed_clients: 0,
    signed_launching: 0, signed_live: 0, overdue_follow_ups: 0,
  })
  assert.equal(empty.pipeline.close_rate, null, 'no decisions means no rate, not 0%')
  assert.deepEqual(empty.needs_attention, [])
  assert.deepEqual(empty.sources, [])
  assert.deepEqual(empty.agents.map((a) => a.id), [])
  assert.equal(Object.keys(empty.by_city).length, crm.CITY_OPTIONS.length)
})

test('agentRollups gives each active agent their own numbers', () => {
  const database = overviewDb()
  const scope = crm.clientScopeClause(ADMIN)
  const clients = all(database, crm.overviewClientsQuery({ scope }))
  const activities = all(database, crm.overviewActivitiesQuery({ scope }))
  const agents = all(database, crm.agentListQuery())
  const rollups = crm.agentRollups({ clients, agents, activities, today: TODAY })
  assert.deepEqual(rollups.map((a) => a.id), ['a1', 'a2', 'a3'])

  const [a1] = rollups
  assert.equal(a1.display_name, 'Agent a1')
  assert.deepEqual(a1.cities, ['Whistler'], 'the JSON column arrives as names, not objects')
  assert.deepEqual({ in_progress: a1.in_progress, signed: a1.signed, overdue: a1.overdue, upcoming: a1.upcoming },
    { in_progress: 5, signed: 1, overdue: 1, upcoming: 2 })
  assert.deepEqual(a1.next_client.map((c) => c.id), ['c1', 'c2', 'c3', 'c5', 'c7'], 'unscheduled last')
  assert.deepEqual(a1.next_client[0], { id: 'c1', name: 'Priya Sharma', stage: 'new', due: '2026-12-17' })
  assert.deepEqual(
    { type: a1.latest.type, subject: a1.latest.subject, client_name: a1.latest.client_name },
    { type: 'note', subject: 'Call back about pricing', client_name: 'Priya Sharma' })

  const a3 = rollups.find((a) => a.id === 'a3')
  assert.deepEqual({ in_progress: a3.in_progress, signed: a3.signed, overdue: a3.overdue }, { in_progress: 0, signed: 2, overdue: 0 })
  assert.deepEqual(a3.next_client, [], 'won owners are not work in progress')
  assert.equal(a3.latest.subject, 'Shoot booked')

  // Subject absent: a retired agent drops out, and an agent with no activity still
  // gets a card with latest null rather than a missing key.
  database.prepare('UPDATE crm_agents SET is_active = 0 WHERE id = ?').run('a2')
  const after = crm.agentRollups({ clients, agents: all(database, crm.agentListQuery()), activities, today: TODAY })
  assert.deepEqual(after.map((a) => a.id), ['a1', 'a3'], 'the Team view counts the people still working')
  const quiet = crm.agentRollups({ clients: [], agents: [{ id: 'a9', display_name: 'Quiet', cities: [] }], activities: [], today: TODAY })
  assert.deepEqual(quiet, [{
    id: 'a9', display_name: 'Quiet', email: null, cities: [], in_progress: 0, signed: 0, overdue: 0,
    upcoming: 0, latest: null, next_client: [],
  }])
})

// --- row shaping ---------------------------------------------------------------------

test('clientRowToApi parses workflow_json and normalizes booleans', () => {
  const api = crm.clientRowToApi({ id: 'c1', workflow_json: '{"stages":{}}', proposal_sent: 1, revision: '3' })
  assert.deepEqual(api.workflow, { stages: {} })
  assert.equal(api.proposal_sent, true)
  assert.equal(api.revision, 3)
  const broken = crm.clientRowToApi({ id: 'c2', workflow_json: '{not json', proposal_sent: 0, revision: 1 })
  assert.deepEqual(broken.workflow, {}, 'unparseable workflow degrades to empty')
  assert.equal(broken.proposal_sent, false)
  assert.equal(crm.clientRowToApi(null), null)
})