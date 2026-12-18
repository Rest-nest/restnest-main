#!/usr/bin/env node
// Seed the staging Owner CRM with test data.
//
// Usage (on the staging VPS, from /root/restnest-main):
//   read -rsp 'Cloudflare API token: ' CLOUDFLARE_API_TOKEN; export CLOUDFLARE_API_TOKEN
//   read -rsp 'Seed password for the 4 agent logins (empty to skip): ' CRM_SEED_PASSWORD; export CRM_SEED_PASSWORD
//   node worker/scripts/seed-crm-staging.mjs
//
//   CLOUDFLARE_API_TOKEN  required; D1 execute on restnest-staging.
//   CRM_SEED_PASSWORD     optional; if set, hashes it (PBKDF2-SHA256, the
//                         exact format auth-utils.mjs verifies) and inserts
//                         user_credentials for the 4 seed agents. If unset,
//                         agents are created without passwords — set them
//                         later with scripts/set-user-password.sh.
//   DRY_RUN=1             print the SQL and exit before touching the database.
//   PURGE_ONLY=1          delete the seed rows and stop — this is the undo.
//
// Paste the `read` lines rather than typing a token into the command: an env
// assignment written inline is echoed by the shell and lands in history, and a
// placeholder like <token> is parsed as a redirection and aborts the block.
//
// The database is hard-coded to restnest-staging; a name that looks like
// production is refused. All rows carry source='seed' so they are trivially
// purged: DELETE FROM crm_clients WHERE source='seed' (and the related rows).
// Production is never seeded.

import { execFileSync } from 'node:child_process'
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { unlinkSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'

const DATABASE = 'restnest-staging'
if (DATABASE.includes('prod') || DATABASE.includes('restnest-ca')) {
  console.error(`refusing to seed ${DATABASE}: this script is staging-only`)
  process.exit(1)
}

const WORKER_DIR = dirname(dirname(fileURLToPath(import.meta.url)))
const DRY_RUN = !!process.env.DRY_RUN

// Without a token wrangler falls back to an interactive browser login, which hangs
// a script run over ssh. Say so and stop, rather than leaving the operator staring
// at a silent prompt.
if (!DRY_RUN && !process.env.CLOUDFLARE_API_TOKEN) {
  console.error('CLOUDFLARE_API_TOKEN is not set — export it first (see the usage block at the top)')
  process.exit(1)
}

// ---- password hashing (matches worker/src/auth-utils.mjs hashPassword) ----
function hashPassword(password) {
  const salt = randomBytes(16)
  const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256')
  return `pbkdf2-sha256$100000$${salt.toString('base64')}$${hash.toString('base64')}`
}

// ---- SQL helpers ----
function q(value) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'number') return String(value)
  return `'${String(value).replace(/'/g, "''")}'`
}

function now(daysAgo = 0) {
  const d = new Date(Date.now() - daysAgo * 86400000)
  return d.toISOString()
}

// One remote D1 call per group of statements, not per statement: 78 separate
// `wrangler d1 execute --command` calls take minutes and each one is a place the
// run can be interrupted half-way. The statements are written to a 0600 temp file
// (it may carry a password hash) and applied with --file, the same contract
// scripts/content-db-migrate.sh and update-seo-canonical-urls.sh use. No generated
// statement contains a semicolon, so the file splits unambiguously.
function applyFile(label, statements) {
  const path = join(tmpdir(), `crm-seed-${label}-${process.pid}.sql`)
  writeFileSync(path, statements.map((s) => `${s};`).join('\n') + '\n', { mode: 0o600 })
  try {
    execFileSync('npx', ['wrangler', 'd1', 'execute', DATABASE, '--remote', '--file', path], {
      cwd: WORKER_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    })
  } finally {
    unlinkSync(path)
  }
  return statements.length
}

// Read one scalar back from the database, so "done" is a measured row count rather
// than the absence of an error.
function selectScalar(sql) {
  const out = execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', DATABASE, '--remote', '--json', '--command', sql],
    { cwd: WORKER_DIR, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env } },
  ).toString()
  try {
    const rows = JSON.parse(out.slice(out.indexOf('[')))[0]?.results ?? []
    return rows.length ? Object.values(rows[0])[0] : 'no row'
  } catch {
    return 'unreadable'
  }
}

// ---- agent definitions (4 cities, one first-call agent each) ----
const AGENTS = [
  { id: 'seed-agent-vancouver', userId: 'seed-user-vancouver', email: 'agent.vancouver@restnest-seed.local', name: 'Seed Agent — Vancouver', city: 'Vancouver' },
  { id: 'seed-agent-whistler', userId: 'seed-user-whistler', email: 'agent.whistler@restnest-seed.local', name: 'Seed Agent — Whistler', city: 'Whistler' },
  { id: 'seed-agent-kelowna', userId: 'seed-user-kelowna', email: 'agent.kelowna@restnest-seed.local', name: 'Seed Agent — Kelowna', city: 'Kelowna' },
  { id: 'seed-agent-sunshine', userId: 'seed-user-sunshine', email: 'agent.sunshine@restnest-seed.local', name: 'Seed Agent — Sunshine Coast', city: 'Sunshine Coast' },
]

const agentByCity = Object.fromEntries(AGENTS.map((a) => [a.city, a]))

// ---- workflow_json generator ----
// Stage order for Phase 1. For a client at stage N, stages 0..N-1 are
// completed (tasks done, answers confirmed, completed_at stamped) and stage N
// is in progress (some tasks done, some answers filled).
const STAGE_ORDER = ['new', 'contact', 'review', 'visit', 'proposal', 'signed']

// Required task ids per stage (from pipeline.json).
const REQUIRED_TASKS = {
  new: ['review_inquiry'],
  contact: ['first_call', 'owner_spoken', 'request_evidence'],
  review: ['eligibility_research', 'market_review', 'visit_scheduled'],
  visit: ['visit_completed', 'assessment_completed', 'costs_confirmed', 'proposal_date'],
  proposal: ['proposal_prepared', 'proposal_reviewed', 'proposal_delivered', 'agreement_signed'],
  signed: [],
}

// Required answer ids per stage.
const REQUIRED_ANSWERS = {
  new: [],
  contact: ['goal', 'use', 'timing', 'licence_reported', 'call_recording'],
  review: ['eligibility', 'market', 'capacity'],
  visit: ['strengths', 'layout', 'condition', 'amenities', 'operations', 'costs', 'owner_rules'],
  proposal: [],
  signed: [],
}

function buildWorkflow(currentStageId, daysAgo) {
  const stages = {}
  const currentIndex = STAGE_ORDER.indexOf(currentStageId)
  if (currentIndex === -1) return JSON.stringify({ stages: {} })

  for (let i = 0; i < currentIndex; i++) {
    const sid = STAGE_ORDER[i]
    const tasks = {}
    for (const tid of REQUIRED_TASKS[sid]) tasks[tid] = { done: true }
    const answers = {}
    for (const aid of REQUIRED_ANSWERS[sid]) {
      answers[aid] = { value: `Seed answer for ${sid}/${aid}`, confirmed: true }
    }
    stages[sid] = { tasks, answers, completed_at: now(daysAgo + (currentIndex - i) * 2) }
  }

  // Current stage: partially complete.
  const sid = currentStageId
  const tasks = {}
  const reqTasks = REQUIRED_TASKS[sid]
  // Mark roughly half the required tasks done (at least the first one).
  reqTasks.forEach((tid, idx) => {
    tasks[tid] = { done: idx < Math.ceil(reqTasks.length / 2) }
  })
  const answers = {}
  const reqAnswers = REQUIRED_ANSWERS[sid]
  reqAnswers.forEach((aid, idx) => {
    if (idx < Math.ceil(reqAnswers.length / 2)) {
      answers[aid] = { value: `Seed answer for ${sid}/${aid}`, confirmed: true }
    } else {
      answers[aid] = { value: '', confirmed: false }
    }
  })
  stages[sid] = { tasks, answers }

  return JSON.stringify({ stages })
}

// ---- client definitions ----
// 30 clients: varied cities, stages, statuses, routing, due dates.
const FIRST_NAMES = ['Emma', 'Liam', 'Olivia', 'Noah', 'Ava', ' Ethan', 'Sophia', 'Mason', 'Isabella', 'Lucas', 'Mia', 'Logan', 'Charlotte', 'Aiden', 'Harper', 'Elijah', 'Amelia', 'James', 'Evelyn', 'Benjamin', 'Scarlett', 'Daniel', 'Grace', 'Henry', 'Chloe', 'Samuel', 'Victoria', 'David', 'Zoe', 'Joseph']
const LAST_NAMES = ['Anderson', 'Brown', 'Charbonneau', 'Dubois', 'Evans', 'Fletcher', 'Gagnon', 'Hayes', 'Ito', 'Jansen', 'Kowalski', 'Lambert', 'Morissette', 'Nguyen', 'O\'Brien', 'Patel', 'Quinn', 'Rivera', 'Singh', 'Tremblay', 'Ueda', 'Villeneuve', 'Wong', 'Xu', 'Yates', 'Zhang', 'Bergeron', 'Castillo', 'Dimopoulos', 'Ellis']
const CITIES = ['Vancouver', 'Whistler', 'Kelowna', 'Sunshine Coast', 'Other']
const STAGES = ['new', 'contact', 'review', 'visit', 'proposal', 'signed']
const STATUSES = ['active', 'active', 'active', 'active', 'active', 'later', 'won', 'closed'] // weighted: mostly active
const PROPERTY_TYPES = ['Detached home / estate', 'Townhouse', 'Condo / apartment', 'Other']
const SITUATIONS = ['Personal use / not currently rented', 'I manage the rentals myself', 'Another manager handles the rentals', 'Occupied under a longer-term tenancy', 'Purchasing or preparing the property', 'Other']
const GOALS = ['Balance income with personal use', 'Maximize net rental income', 'Cover ownership costs', 'Protect and maintain the home', 'Delegate the rental work', 'Explore the potential']
const TIMINGS = ['As soon as practical', 'Within 1–3 months', 'Within 3–6 months', 'More than 6 months away', 'Exploring / not sure']
const NEXT_ACTIONS = ['Call the owner', 'Send the proposal', 'Schedule a property visit', 'Follow up on licensing', 'Review the contract', 'Send the signed agreement']
const PROPOSAL_STATUSES = ['not_requested', 'sent', 'waiting', 'ready']
const CLOSED_REASONS = ['Not a fit', 'Owner chose another manager', 'Property not ready', 'Timing not right', 'Financing fell through']

function pick(arr, i) {
  return arr[i % arr.length]
}

function buildClients() {
  const clients = []
  for (let i = 0; i < 30; i++) {
    const city = pick(CITIES, i)
    const stage = STAGES[i % STAGES.length]
    const status = pick(STATUSES, i)
    const firstName = FIRST_NAMES[i].trim()
    const lastName = LAST_NAMES[i]
    const agent = agentByCity[city] || null
    // ~1/3 unassigned (needs_assignment), rest city_assigned
    const needsAssignment = i % 3 === 0
    const agentId = needsAssignment ? null : (agent ? agent.id : null)
    const routingStatus = agentId ? 'city_assigned' : 'needs_assignment'
    // Some overdue (due in the past), some due soon, some no due date
    const overdue = i % 4 === 0
    const dueSoon = i % 4 === 1
    const nextAction = pick(NEXT_ACTIONS, i)
    const nextActionDue = overdue ? now(3 + (i % 7)) : dueSoon ? now(-(1 + (i % 5))) : null
    const proposalSent = stage === 'proposal' || stage === 'signed' ? 1 : 0
    const proposalStatus = proposalSent ? pick(PROPOSAL_STATUSES, i) : 'not_requested'
    const signedAt = status === 'won' ? now(5 + (i % 10)) : null
    const closedReason = status === 'closed' ? pick(CLOSED_REASONS, i) : null

    clients.push({
      id: `seed-client-${String(i + 1).padStart(3, '0')}`,
      first_name: firstName,
      last_name: lastName,
      email: `${firstName.toLowerCase()}.${lastName.toLowerCase().replace(/[^a-z]/g, '')}@seed.example.com`,
      phone: `+1 778-555-${String(1000 + i).slice(-4)}`,
      address: `${100 + i} Seed Street, ${city}, BC`,
      city,
      property_type: pick(PROPERTY_TYPES, i),
      bedrooms: (i % 5) + 1,
      bathrooms: (i % 3) + 1,
      current_situation: pick(SITUATIONS, i),
      main_goal: pick(GOALS, i),
      timing: pick(TIMINGS, i),
      personal_use: i % 2 === 0 ? 'Two weeks in August' : null,
      licensing_notes: i % 3 === 0 ? 'Application in progress' : null,
      comments: i % 5 === 0 ? 'Referred by a current owner.' : null,
      stage,
      status,
      workflow_json: buildWorkflow(stage, i),
      routing_status: routingStatus,
      agent_id: agentId,
      proposal_sent: proposalSent,
      proposal_status: proposalStatus,
      next_action: status === 'active' || status === 'later' ? nextAction : null,
      next_action_due: nextActionDue,
      closed_reason: closedReason,
      signed_reference: status === 'won' ? `SEED-SIGNED-${String(i + 1).padStart(3, '0')}` : null,
      signed_at: signedAt,
      source: 'seed',
      utm_source: i % 3 === 0 ? 'seed' : null,
      utm_medium: i % 3 === 0 ? 'seed' : null,
      utm_campaign: i % 3 === 0 ? 'crm-seed' : null,
      created_at: now(30 - i),
      updated_at: now(i % 10),
    })
  }
  return clients
}

// ---- generate SQL ----
const clients = buildClients()
const nowIso = now(0)
const statements = []

// 1. Purge previous seed data (order matters for FK constraints).
statements.push(
  `DELETE FROM activities WHERE entity_type='crm_client' AND entity_id LIKE 'seed-client-%'`,
  `DELETE FROM activities WHERE id LIKE 'seed-act-%'`,
  `DELETE FROM crm_clients WHERE source='seed'`,
  `DELETE FROM crm_agent_cities WHERE agent_id LIKE 'seed-agent-%'`,
  `DELETE FROM crm_agents WHERE id LIKE 'seed-agent-%'`,
  `DELETE FROM user_credentials WHERE user_id LIKE 'seed-user-%'`,
  `DELETE FROM users WHERE id LIKE 'seed-user-%'`,
)

// 2. Agent users.
for (const agent of AGENTS) {
  statements.push(
    `INSERT INTO users (id, email, role, created_at, updated_at) VALUES (${q(agent.userId)}, ${q(agent.email)}, ${q('authenticated')}, ${q(nowIso)}, ${q(nowIso)})`,
  )
}

// 3. Agent credentials (only if password provided).
const seedPassword = process.env.CRM_SEED_PASSWORD
if (seedPassword) {
  const hash = hashPassword(seedPassword)
  for (const agent of AGENTS) {
    statements.push(
      `INSERT INTO user_credentials (user_id, password_hash, password_updated_at) VALUES (${q(agent.userId)}, ${q(hash)}, ${q(nowIso)})`,
    )
  }
  console.log(`  passwords: hashed from CRM_SEED_PASSWORD for ${AGENTS.length} agents`)
} else {
  console.log('  passwords: CRM_SEED_PASSWORD not set — agents created without credentials')
  console.log('             set passwords later with scripts/set-user-password.sh, passing the agent email')
}

// 4. CRM agents.
for (const agent of AGENTS) {
  statements.push(
    `INSERT INTO crm_agents (id, user_id, display_name, email, is_active, created_at, updated_at) VALUES (${q(agent.id)}, ${q(agent.userId)}, ${q(agent.name)}, ${q(agent.email)}, 1, ${q(nowIso)}, ${q(nowIso)})`,
  )
}

// 5. Agent cities (first-call for each).
for (const agent of AGENTS) {
  statements.push(
    `INSERT INTO crm_agent_cities (agent_id, city, is_first_call) VALUES (${q(agent.id)}, ${q(agent.city)}, 1)`,
  )
}

// 6. CRM clients.
for (const c of clients) {
  statements.push(
    `INSERT INTO crm_clients (id, created_at, updated_at, revision, first_name, last_name, email, phone, address, city, property_type, bedrooms, bathrooms, current_situation, main_goal, timing, personal_use, licensing_notes, comments, stage, status, workflow_json, routing_status, agent_id, created_by, proposal_sent, proposal_status, next_action, next_action_due, closed_reason, signed_reference, signed_at, source, utm_source, utm_medium, utm_campaign, owner_id) VALUES (${q(c.id)}, ${q(c.created_at)}, ${q(c.updated_at)}, 1, ${q(c.first_name)}, ${q(c.last_name)}, ${q(c.email)}, ${q(c.phone)}, ${q(c.address)}, ${q(c.city)}, ${q(c.property_type)}, ${q(c.bedrooms)}, ${q(c.bathrooms)}, ${q(c.current_situation)}, ${q(c.main_goal)}, ${q(c.timing)}, ${q(c.personal_use)}, ${q(c.licensing_notes)}, ${q(c.comments)}, ${q(c.stage)}, ${q(c.status)}, ${q(c.workflow_json)}, ${q(c.routing_status)}, ${q(c.agent_id)}, NULL, ${q(c.proposal_sent)}, ${q(c.proposal_status)}, ${q(c.next_action)}, ${q(c.next_action_due)}, ${q(c.closed_reason)}, ${q(c.signed_reference)}, ${q(c.signed_at)}, ${q(c.source)}, ${q(c.utm_source)}, ${q(c.utm_medium)}, ${q(c.utm_campaign)}, NULL)`,
  )
}

// 7. Activities — one crm_enquiry_received per client.
for (const c of clients) {
  statements.push(
    `INSERT INTO activities (id, created_at, entity_type, entity_id, activity_type, subject, description, created_by) VALUES (${q(`seed-act-${c.id}`)}, ${q(c.created_at)}, ${q('crm_client')}, ${q(c.id)}, ${q('crm_enquiry_received')}, ${q(`Owner enquiry — ${c.city}`)}, ${q(`Goal: ${c.main_goal} · Timing: ${c.timing}`)}, NULL)`,
  )
}

// ---- execute ----
const splitAt = statements.findIndex((s) => !/^\s*DELETE\b/i.test(s))
const purge = statements.slice(0, splitAt === -1 ? statements.length : splitAt)
const writes = statements.slice(splitAt === -1 ? statements.length : splitAt)
const PURGE_ONLY = !!process.env.PURGE_ONLY

console.log(`==> ${DRY_RUN ? 'dry-run: ' : PURGE_ONLY ? 'purge only: ' : 'seeding '}${DATABASE}`)
console.log(`  ${clients.length} clients, ${AGENTS.length} agents, ${statements.length} SQL statements`)
console.log(`  ${purge.length} purge statement(s), ${writes.length} write statement(s)`)

if (DRY_RUN) {
  for (const sql of PURGE_ONLY ? purge : statements) console.log(sql)
  console.log(`  (dry-run: nothing executed)`)
  process.exit(0)
}

function reportCounts() {
  console.log('==> read back from the database')
  for (const table of ['crm_agents', 'crm_agent_cities', 'crm_clients']) {
    console.log(`  ${table.padEnd(26)} ${selectScalar(`SELECT count(*) AS n FROM ${table}`)} row(s)`)
  }
  console.log(`  activities (seed)${' '.repeat(13)} ${selectScalar("SELECT count(*) AS n FROM activities WHERE entity_type='crm_client' AND entity_id LIKE 'seed-client-%'")} row(s)`)
  console.log(`  credentials (seed)${' '.repeat(12)} ${selectScalar("SELECT count(*) AS n FROM user_credentials WHERE user_id LIKE 'seed-user-%'")} row(s)`)
}

function fail(error) {
  const detail = (error?.stderr ? error.stderr.toString() : error?.message || String(error))
    .split('\n').filter((l) => l.trim()).join(' | ').slice(0, 400)
  console.error(`  [FAIL] wrangler refused the batch: ${detail}`)
  process.exit(1)
}

// PURGE_ONLY is the undo: the same DELETE group the seed runs first, applied alone,
// so the staging CRM is empty again without a hand-written statement.
if (PURGE_ONLY) {
  try {
    applyFile('purge', purge)
  } catch (error) {
    fail(error)
  }
  console.log(`  seed rows deleted (${purge.length} statements)`)
  reportCounts()
  process.exit(0)
}

try {
  applyFile('purge', purge)
  console.log(`  purge applied (${purge.length} statements)`)
  applyFile('writes', writes)
  console.log(`  seed applied (${writes.length} statements)`)
} catch (error) {
  fail(error)
}

reportCounts()
console.log('done')
console.log(`  agents: ${AGENTS.map((a) => a.email).join(', ')}`)
console.log('  undo: PURGE_ONLY=1 node worker/scripts/seed-crm-staging.mjs')