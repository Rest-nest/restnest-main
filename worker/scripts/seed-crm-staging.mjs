#!/usr/bin/env node
// Seed the staging Owner CRM with demo-shaped test data.
//
// Usage (on the staging VPS, from /root/restnest-main):
//   read -rsp 'Cloudflare API token: ' CLOUDFLARE_API_TOKEN; export CLOUDFLARE_API_TOKEN
//   read -rsp 'Seed password for the agent logins (empty to skip): ' CRM_SEED_PASSWORD; export CRM_SEED_PASSWORD
//   node worker/scripts/seed-crm-staging.mjs
//
//   CLOUDFLARE_API_TOKEN  required; D1 execute on restnest-staging.
//   CRM_SEED_PASSWORD     optional; if set, hashes it (PBKDF2-SHA256, the
//                         exact format auth-utils.mjs verifies) and inserts
//                         user_credentials for the seed agents. If unset, agents are
//                         created without passwords — send each one a sign-in link
//                         from the Team view, or run scripts/set-user-password.sh.
//   DRY_RUN=1             print the SQL and exit before touching the database.
//   PURGE_ONLY=1          delete the seed rows and stop — this is the undo.
//
// Paste the `read` lines rather than typing a token into the command: an env
// assignment written inline is echoed by the shell and lands in history, and a
// placeholder like <token> is parsed as a redirection and aborts the block.
//
// The database is hard-coded to restnest-staging; a name that looks like
// production is refused. Every seed row carries a seed-* id (clients, agents, users,
// credentials, activities, photographers), which is what the purge deletes on — that
// leaves crm_clients.source free to hold the enquiry channel the Sales overview groups
// by. Production is never seeded.
//
// What "demo-shaped" means here, and why each part is deliberate:
//   * three agents named as the reference walkthrough names them, covering four of
//     the five cities — "Other" has no first call on purpose, so the routing queue
//     on the Team view has something real in it;
//   * thirty clients spread over all ten stages (four new … two live), so the Sales
//     overview's pipeline and launch rows are never an empty chart;
//   * due dates split across overdue / today / this week / later / none, because
//     those four buckets are what Today's chips count;
//   * completed checklists on every stage a client has passed, built from
//     pipeline.json rather than a hand-copied list, so the seed cannot describe a
//     pipeline the Worker would refuse to advance;
//   * activities with human subjects, because the overview's feed and each agent's
//     "Latest" line read from them;
//   * a photographer directory with one retired row, so the Team view exercises both
//     the active filter and the restore path.

import { execFileSync } from 'node:child_process'
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { unlinkSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { PIPELINE, STAGE_ORDER } from '../src/crm-steps.mjs'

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

/** next_action_due is a DATE column — the app writes what a date input gives it, and
 *  the bucket helpers compare on the calendar day. Keep the seed in that shape. */
function dateOnly(daysFromNow = 0) {
  const d = new Date(Date.now() + daysFromNow * 86400000)
  return d.toISOString().slice(0, 10)
}

// One remote D1 call per group of statements, not per statement: 78 separate
// `wrangler d1 execute --command` calls take minutes and each one is a place the
// run can be interrupted half-way. The statements are written to a 0600 temp file
// (it may carry a password hash) and applied with --file, the same contract
// scripts/content-db-migrate.sh and update-seo-canonical-urls.sh use. No generated
// statement contains a semicolon, so the file splits unambiguously — asserted below
// rather than trusted.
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

// ---- agent definitions (three names from the walkthrough, four cities) ----
// `cities` is every city the agent may work; `firstCall` is the subset they receive
// new owner enquiries for. Alex covers two cities and is the first call in both,
// which is the case the Team view's city editor has to preserve.
const AGENTS = [
  {
    id: 'seed-agent-alex',
    userId: 'seed-user-alex',
    email: 'alex.morgan@restnest-seed.local',
    name: 'Alex Morgan',
    cities: [{ city: 'Vancouver', firstCall: true }, { city: 'Sunshine Coast', firstCall: true }],
  },
  {
    id: 'seed-agent-taylor',
    userId: 'seed-user-taylor',
    email: 'taylor.reed@restnest-seed.local',
    name: 'Taylor Reed',
    cities: [{ city: 'Whistler', firstCall: true }],
  },
  {
    id: 'seed-agent-jordan',
    userId: 'seed-user-jordan',
    email: 'jordan.lee@restnest-seed.local',
    name: 'Jordan Lee',
    cities: [{ city: 'Kelowna', firstCall: true }],
  },
]

const agentByCity = {}
for (const agent of AGENTS) for (const entry of agent.cities) agentByCity[entry.city] = agent

// ---- workflow_json generator ----
// Task and answer ids come from pipeline.json (via crm-steps.mjs), not from a copy
// kept here: a hand-maintained list was already stale once when the launch stages
// were added, and a seed that completes the wrong tasks would hand the UI a client
// whose checklist contradicts the Worker's completion gate.
const REQUIRED_TASKS = Object.fromEntries(
  PIPELINE.stages.map((stage) => [stage.id, stage.tasks.filter((t) => t.required).map((t) => t.id)]),
)
const REQUIRED_ANSWERS = Object.fromEntries(
  PIPELINE.stages.map((stage) => [stage.id, stage.answers.filter((a) => a.required).map((a) => a.id)]),
)

/** Plausible answers for the required prompts, so a completed stage reads like a
 *  real record instead of "Seed answer for signed/licensing". Keyed by stage. */
function answerFor(stageId, answerId, client) {
  if (answerId === 'photo_folder') return `https://photos.restnest.example/${client.id}/approved`
  if (answerId.includes('date')) return dateOnly(7)
  if (answerId.includes('url') || answerId.includes('link')) return `https://restnest.example/${client.id}`
  if (answerId.includes('reference')) return `SEED-REF-${client.id.replace('seed-client-', '')}`
  if (answerId.includes('cost') || answerId.includes('budget')) return 'Low 40s annually'
  if (answerId.includes('note')) return 'Owner prefers afternoon access.'
  return 'Confirmed with the owner.'
}

// For a client at stage N: stages before N are complete (tasks ticked, required
// answers filled, completed_at stamped), stage N is in progress (about half ticked),
// stages after N are absent. This is exactly the shape PUT /crm/clients/:id/workflow
// leaves behind.
function buildWorkflow(currentStageId, daysAgo, client) {
  const stages = {}
  const currentIndex = STAGE_ORDER.indexOf(currentStageId)
  if (currentIndex === -1) throw new Error(`unknown stage ${currentStageId}`)

  for (let i = 0; i < currentIndex; i++) {
    const sid = STAGE_ORDER[i]
    const tasks = {}
    for (const tid of REQUIRED_TASKS[sid]) tasks[tid] = { done: true }
    const answers = {}
    for (const aid of REQUIRED_ANSWERS[sid]) {
      answers[aid] = { value: answerFor(sid, aid, client), confirmed: true }
    }
    stages[sid] = { tasks, answers, completed_at: now(daysAgo + (currentIndex - i) * 3) }
  }

  const sid = currentStageId
  const tasks = {}
  const reqTasks = REQUIRED_TASKS[sid]
  reqTasks.forEach((tid, idx) => {
    // All but the last required task done. Leaving one open is what makes the detail
    // view's gate visible; rounding "about half" up would have seeded the 'new' stage
    // (a single required task, review_inquiry) already satisfied, and the Worker would
    // read those clients as ready to advance on their next write.
    tasks[tid] = { done: idx < reqTasks.length - 1 }
  })
  const answers = {}
  const reqAnswers = REQUIRED_ANSWERS[sid]
  reqAnswers.forEach((aid, idx) => {
    if (idx < Math.floor(reqAnswers.length / 2)) {
      answers[aid] = { value: answerFor(sid, aid, client), confirmed: true }
    } else {
      answers[aid] = { value: '', confirmed: false }
    }
  })
  stages[sid] = { tasks, answers }

  return JSON.stringify({ stages })
}

// ---- client definitions ----
// 30 rows, spread over all ten stages. Columns:
//   name, city, stage, status, due (days from today, null = no date), source,
//   assigned (false leaves it in the routing queue)
// Statuses follow the app's own rules: a client at signed or later is 'won', the
// pre-sale stages are 'active' apart from two parked ('later') and two dropped
// ('closed').
const CLIENTS = [
  { first: 'Priya', last: 'Shah', city: 'Kelowna', stage: 'new', status: 'active', due: -3, source: 'website' },
  { first: 'Marcus', last: 'Chen', city: 'Vancouver', stage: 'new', status: 'active', due: -1, source: 'instagram' },
  { first: 'Elise', last: 'Tremblay', city: 'Whistler', stage: 'new', status: 'active', due: 0, source: 'website' },
  { first: 'Dana', last: 'Whitfield', city: 'Other', stage: 'new', status: 'active', due: null, source: 'referral', assigned: false },

  { first: 'Rohan', last: 'Mehta', city: 'Vancouver', stage: 'contact', status: 'active', due: -6, source: 'website' },
  { first: 'Sofia', last: 'Almeida', city: 'Sunshine Coast', stage: 'contact', status: 'active', due: 0, source: 'referral' },
  { first: 'Grant', last: 'Mulcahy', city: 'Kelowna', stage: 'contact', status: 'active', due: 2, source: 'google' },
  { first: 'Yuki', last: 'Ueda', city: 'Whistler', stage: 'contact', status: 'active', due: -2, source: 'instagram' },

  { first: 'Nadia', last: 'Petrossian', city: 'Vancouver', stage: 'review', status: 'active', due: 4, source: 'website' },
  { first: 'Colin', last: 'Farrow', city: 'Whistler', stage: 'review', status: 'later', due: 21, source: 'referral' },
  { first: 'Marta', last: 'Kowalski', city: 'Kelowna', stage: 'review', status: 'active', due: -4, source: 'partner' },

  { first: 'Felix', last: 'Bergeron', city: 'Sunshine Coast', stage: 'visit', status: 'active', due: 1, source: 'website' },
  { first: 'Amina', last: 'Farouk', city: 'Vancouver', stage: 'visit', status: 'active', due: 5, source: 'instagram' },
  { first: 'Theo', last: 'Lambert', city: 'Whistler', stage: 'visit', status: 'closed', due: null, source: 'website' },

  { first: 'Isabel', last: 'Moreau', city: 'Vancouver', stage: 'proposal', status: 'active', due: 0, source: 'referral' },
  { first: 'Devon', last: 'Hayes', city: 'Kelowna', stage: 'proposal', status: 'active', due: 3, source: 'website' },
  { first: 'Lucia', last: 'Castillo', city: 'Whistler', stage: 'proposal', status: 'active', due: -5, source: 'google' },
  { first: 'Owen', last: 'Castellanos', city: 'Sunshine Coast', stage: 'proposal', status: 'later', due: 14, source: 'referral' },

  { first: 'Harper', last: 'Ng', city: 'Vancouver', stage: 'signed', status: 'won', due: 6, source: 'website' },
  { first: 'Julian', last: 'Osei', city: 'Whistler', stage: 'signed', status: 'won', due: null, source: 'referral' },
  { first: 'Renata', last: 'Duarte', city: 'Kelowna', stage: 'signed', status: 'won', due: 2, source: 'instagram' },

  { first: 'Simone', last: 'Boucher', city: 'Vancouver', stage: 'photography', status: 'won', due: 1, source: 'website' },
  { first: 'Aaron', last: 'Weiss', city: 'Sunshine Coast', stage: 'photography', status: 'won', due: 4, source: 'partner' },
  { first: 'Ingrid', last: 'Halvorsen', city: 'Whistler', stage: 'photography', status: 'won', due: -1, source: 'referral' },

  { first: 'Mateo', last: 'Rivera', city: 'Vancouver', stage: 'website', status: 'won', due: 8, source: 'website' },
  { first: 'Clara', last: 'Villeneuve', city: 'Kelowna', stage: 'website', status: 'won', due: null, source: 'google' },

  { first: 'Omar', last: 'Haddad', city: 'Whistler', stage: 'hostaway', status: 'won', due: 9, source: 'referral' },
  { first: 'Bea', last: 'Lindqvist', city: 'Vancouver', stage: 'hostaway', status: 'won', due: 3, source: 'instagram' },

  { first: 'Victor', last: 'Anand', city: 'Vancouver', stage: 'live', status: 'won', due: null, source: 'website' },
  { first: 'Naomi', last: 'Sarkar', city: 'Whistler', stage: 'live', status: 'won', due: 12, source: 'referral' },
]

// Per-stage follow-up text, so "next action" reads like the step the client is on
// rather than a random entry from a shared list.
const NEXT_ACTIONS = {
  new: 'Confirm contact details and the property location',
  contact: 'Book the owner call',
  review: 'Finish the eligibility and market review',
  visit: 'Schedule the house visit',
  proposal: 'Send the proposal and follow up',
  signed: 'Record the signed agreement',
  photography: 'Choose a photographer and arrange the shoot',
  website: 'Review the listing copy and photos',
  hostaway: 'Connect the channels and set rates',
  live: 'Check the first week of bookings',
}

// Proposal state per stage: only proposal-and-later rows carry one, and the mix is
// what feeds the overview's "with the preparer / ready to send" line.
const PROPOSAL_BY_STAGE = {
  proposal: [
    { proposal_status: 'sent', proposal_sent: 1 },
    { proposal_status: 'waiting', proposal_sent: 1 },
    { proposal_status: 'ready', proposal_sent: 0 },
    { proposal_status: 'not_requested', proposal_sent: 0 },
  ],
}

const CLOSED_REASONS = ['Not a fit', 'Owner chose another manager']
const PROPERTY_TYPES = PIPELINE.propertyTypes
const SITUATIONS = PIPELINE.situations
const GOALS = PIPELINE.goals
const TIMINGS = PIPELINE.timings

function buildClients() {
  const counters = {}
  return CLIENTS.map((plan, i) => {
    const id = `seed-client-${String(i + 1).padStart(3, '0')}`
    const client = { id, first_name: plan.first, last_name: plan.last }
    counters[plan.stage] = (counters[plan.stage] ?? 0) + 1
    const city = plan.city
    const agent = agentByCity[city]
    // 'Other' has no agent in this seed by design; assigned:false rows are the queue
    // the routing card on the Team view counts.
    const agentId = plan.assigned === false || !agent ? null : agent.id
    const routingStatus = agentId ? 'city_assigned' : 'needs_assignment'
    const signed = ['signed', 'photography', 'website', 'hostaway', 'live'].includes(plan.stage)
    const proposal = PROPOSAL_BY_STAGE[plan.stage]
      ? PROPOSAL_BY_STAGE[plan.stage][counters[plan.stage] - 1]
      : // proposal_status is constrained to not_requested/sent/waiting/ready (0012), so a
      // signed client reads as 'sent' — the accepted state lives in status='won'.
      { proposal_status: signed ? 'sent' : 'not_requested', proposal_sent: signed ? 1 : 0 }

    return {
      id,
      first_name: plan.first,
      last_name: plan.last,
      email: `${plan.first.toLowerCase()}.${plan.last.toLowerCase().replace(/[^a-z]/g, '')}@seed.example.com`,
      phone: `+1 778-555-${String(1000 + i).slice(-4)}`,
      address: `${100 + i} ${['Marine', 'Alpine', 'Etsu', 'Glen', 'Cedar', 'Lakeview'][i % 6]} Drive, ${city}, BC`,
      city,
      property_type: PROPERTY_TYPES[i % PROPERTY_TYPES.length],
      bedrooms: (i % 5) + 2,
      bathrooms: (i % 3) + 1,
      current_situation: SITUATIONS[i % SITUATIONS.length],
      main_goal: GOALS[i % GOALS.length],
      timing: TIMINGS[i % TIMINGS.length],
      personal_use: i % 2 === 0 ? 'Two weeks in August' : null,
      licensing_notes: i % 3 === 0 ? 'Application in progress' : null,
      comments: i % 5 === 0 ? 'Referred by a current owner.' : null,
      stage: plan.stage,
      status: plan.status,
      workflow_json: buildWorkflow(plan.stage, Math.max(2, 30 - i), client),
      routing_status: routingStatus,
      agent_id: agentId,
      proposal_sent: proposal.proposal_sent,
      proposal_status: proposal.proposal_status,
      next_action: plan.status === 'closed' ? null : NEXT_ACTIONS[plan.stage],
      next_action_due: plan.status === 'closed' || plan.due === null ? null : dateOnly(plan.due),
      closed_reason: plan.status === 'closed' ? CLOSED_REASONS[i % CLOSED_REASONS.length] : null,
      signed_reference: signed ? `SEED-SIGNED-${String(i + 1).padStart(3, '0')}` : null,
      signed_at: signed ? now(10 + (i % 20)) : null,
      source: plan.source,
      utm_source: plan.source,
      utm_medium: ['website', 'referral'].includes(plan.source) ? 'organic' : 'social',
      utm_campaign: i % 3 === 0 ? 'owners-launch-2026' : null,
      created_at: now(40 - i),
      updated_at: now(i % 9),
    }
  })
}

// ---- activity feed ----
// Two or three rows for the clients that are furthest along, one enquiry row for
// everyone. Subjects are what the Sales overview's activity list and each agent card
// show, so they read as notes a person wrote.
const ACTIVITY_SHAPES = [
  { type: 'call', subject: 'Owner call — goals and timing', description: 'Wants income without giving up summer weeks.', minutes: 25 },
  { type: 'email', subject: 'Sent the eligibility summary', description: 'Licensing pathway and the documents we need.', minutes: null },
  { type: 'meeting', subject: 'Property walkthrough', description: 'Strong layout, kitchen needs attention before listing.', minutes: 60 },
  { type: 'note', subject: 'Proposal discussed with the owner', description: 'Waiting on the second opinion from family.', minutes: null },
  { type: 'call', subject: 'Follow up on the licensing report', description: 'Application submitted, city confirmation expected this week.', minutes: 15 },
  { type: 'note', subject: 'Shoot date confirmed', description: 'Photographer has the access code.', minutes: null },
]

const crmStageChangeEvents = {
  contact: 'Owner call completed',
  review: 'Property review completed',
  visit: 'House visit completed',
  proposal: 'Proposal sent to the owner',
  signed: 'Signed agreement recorded',
  photography: 'Photo shoot arranged',
  website: 'Website listing published',
  hostaway: 'Channels connected',
  live: 'Listing is live',
}

function buildActivities(clients) {
  const rows = []
  for (const [i, c] of clients.entries()) {
    rows.push({
      id: `seed-act-${c.id}-enquiry`,
      created_at: c.created_at,
      entity_id: c.id,
      activity_type: 'crm_enquiry_received',
      subject: `Owner enquiry — ${c.city}`,
      description: `Goal: ${c.main_goal} · Timing: ${c.timing}`,
      followUp: null,
    })
    // A lifecycle event naming the stage the client reached.
    if (crmStageChangeEvents[c.stage]) {
      rows.push({
        id: `seed-act-${c.id}-stage`,
        created_at: now((i % 6) + 1),
        entity_id: c.id,
        activity_type: 'crm_stage_changed',
        subject: crmStageChangeEvents[c.stage],
        description: `Recorded while the client was in ${c.stage}.`,
        followUp: null,
      })
    }
    // Human notes, on the clients that have been worked longest.
    if (['review', 'visit', 'proposal', 'signed', 'photography', 'website', 'hostaway', 'live'].includes(c.stage)) {
      const shape = ACTIVITY_SHAPES[i % ACTIVITY_SHAPES.length]
      rows.push({
        id: `seed-act-${c.id}-note`,
        created_at: now((i % 5) + 1),
        entity_id: c.id,
        activity_type: shape.type,
        subject: shape.subject,
        description: shape.description,
        duration: shape.minutes,
        followUp: i % 4 === 0 ? dateOnly(2) : null,
      })
    }
  }
  return rows
}

// ---- photographer directory ----
const PHOTOGRAPHERS = [
  {
    id: 'seed-photo-northlight',
    name: 'Northlight Photo',
    email: 'hello@northlightphoto.example',
    phone: '+1 604-555-0142',
    cities: ['Vancouver', 'Sunshine Coast'],
    notes: 'Includes floor plan and twilight set. Ten day turnaround.',
    is_active: 1,
  },
  {
    id: 'seed-photo-seatosky',
    name: 'Sea to Sky Snaps',
    email: 'bookings@seatoskysnaps.example',
    phone: '+1 604-555-0177',
    cities: ['Whistler', 'Vancouver'],
    notes: 'Slopes-side properties. Drone add-on available in summer only.',
    is_active: 1,
  },
  {
    id: 'seed-photo-okanagan',
    name: 'Okanagan Lens',
    email: 'studio@okanaganlens.example',
    phone: '+1 250-555-0113',
    cities: ['Kelowna'],
    notes: 'Lakefront shots need a permit — book two weeks ahead.',
    is_active: 1,
  },
  {
    id: 'seed-photo-harbour',
    name: 'Harbour Studio',
    email: null,
    phone: '+1 604-555-0188',
    cities: ['Vancouver'],
    notes: 'Retired — kept so older records still name the shooter.',
    is_active: 0,
  },
]

// ---- generate SQL ----
const clients = buildClients()
const activities = buildActivities(clients)
const nowIso = now(0)
const statements = []

// 1. Purge previous seed data (order matters for FK constraints).
statements.push(
  `DELETE FROM activities WHERE entity_type='crm_client' AND entity_id LIKE 'seed-client-%'`,
  `DELETE FROM activities WHERE id LIKE 'seed-act-%'`,
  // Id prefix, not source: source holds the enquiry channel (website/referral/…) so the
  // overview's source breakdown has something to show — a seed marker there would
  // collapse all thirty rows into one bar and leave nothing to purge on a re-run.
  `DELETE FROM crm_clients WHERE id LIKE 'seed-client-%'`,
  `DELETE FROM crm_photographers WHERE id LIKE 'seed-photo-%'`,
  `DELETE FROM crm_agent_cities WHERE agent_id LIKE 'seed-agent-%'`,
  `DELETE FROM crm_agents WHERE id LIKE 'seed-agent-%'`,
  `DELETE FROM user_credentials WHERE user_id LIKE 'seed-user-%'`,
  `DELETE FROM users WHERE id LIKE 'seed-user-%'`,
)

// 2. Agent users — the same column shape handleAdminCreateCrmAgent writes, so a
//    seeded agent logs in and is scoped exactly like one registered from the UI.
for (const agent of AGENTS) {
  statements.push(
    `INSERT INTO users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, is_super_admin, created_at, updated_at, is_sso_user, is_anonymous, email_change_confirm_status) VALUES (${q(agent.userId)}, 'authenticated', 'authenticated', ${q(agent.email)}, ${q(nowIso)}, '{"provider":"email","providers":["email"]}', '{}', 0, ${q(nowIso)}, ${q(nowIso)}, 0, 0, 0)`,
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
  console.log('             use the "Send sign-in link" button on the Team view, or scripts/set-user-password.sh')
}

// 4. CRM agents.
for (const agent of AGENTS) {
  statements.push(
    `INSERT INTO crm_agents (id, user_id, display_name, email, is_active, created_at, updated_at) VALUES (${q(agent.id)}, ${q(agent.userId)}, ${q(agent.name)}, ${q(agent.email)}, 1, ${q(nowIso)}, ${q(nowIso)})`,
  )
}

// 5. Agent cities, carrying the first-call flags.
for (const agent of AGENTS) {
  for (const entry of agent.cities) {
    statements.push(
      `INSERT INTO crm_agent_cities (agent_id, city, is_first_call) VALUES (${q(agent.id)}, ${q(entry.city)}, ${entry.firstCall ? 1 : 0})`,
    )
  }
}

// 6. Photographers.
for (const p of PHOTOGRAPHERS) {
  statements.push(
    `INSERT INTO crm_photographers (id, name, email, phone, cities, notes, is_active, created_at, updated_at) VALUES (${q(p.id)}, ${q(p.name)}, ${q(p.email)}, ${q(p.phone)}, ${q(JSON.stringify(p.cities))}, ${q(p.notes)}, ${p.is_active}, ${q(nowIso)}, ${q(nowIso)})`,
  )
}

// 7. CRM clients.
for (const c of clients) {
  statements.push(
    `INSERT INTO crm_clients (id, created_at, updated_at, revision, first_name, last_name, email, phone, address, city, property_type, bedrooms, bathrooms, current_situation, main_goal, timing, personal_use, licensing_notes, comments, stage, status, workflow_json, routing_status, agent_id, created_by, proposal_sent, proposal_status, next_action, next_action_due, closed_reason, signed_reference, signed_at, source, utm_source, utm_medium, utm_campaign, owner_id) VALUES (${q(c.id)}, ${q(c.created_at)}, ${q(c.updated_at)}, 1, ${q(c.first_name)}, ${q(c.last_name)}, ${q(c.email)}, ${q(c.phone)}, ${q(c.address)}, ${q(c.city)}, ${q(c.property_type)}, ${q(c.bedrooms)}, ${q(c.bathrooms)}, ${q(c.current_situation)}, ${q(c.main_goal)}, ${q(c.timing)}, ${q(c.personal_use)}, ${q(c.licensing_notes)}, ${q(c.comments)}, ${q(c.stage)}, ${q(c.status)}, ${q(c.workflow_json)}, ${q(c.routing_status)}, ${q(c.agent_id)}, NULL, ${q(c.proposal_sent)}, ${q(c.proposal_status)}, ${q(c.next_action)}, ${q(c.next_action_due)}, ${q(c.closed_reason)}, ${q(c.signed_reference)}, ${q(c.signed_at)}, ${q(c.source)}, ${q(c.utm_source)}, ${q(c.utm_medium)}, ${q(c.utm_campaign)}, NULL)`,
  )
}

// 8. Activities.
for (const a of activities) {
  statements.push(
    `INSERT INTO activities (id, created_at, entity_type, entity_id, activity_type, subject, description, duration_minutes, is_follow_up_required, follow_up_date, created_by) VALUES (${q(a.id)}, ${q(a.created_at)}, 'crm_client', ${q(a.entity_id)}, ${q(a.activity_type)}, ${q(a.subject)}, ${q(a.description)}, ${q(a.duration ?? null)}, ${a.followUp ? 1 : 0}, ${q(a.followUp)}, NULL)`,
  )
}

// The batching contract: applyFile joins statements with ';', so a semicolon inside
// a generated value would split one statement in two. Assert it instead of hoping the
// copy stays clean.
const withSemicolon = statements.findIndex((s) => s.includes(';'))
if (withSemicolon !== -1) {
  console.error(`refusing to run: generated statement ${withSemicolon} contains a semicolon`)
  console.error(`  ${statements[withSemicolon].slice(0, 160)}`)
  process.exit(1)
}

// ---- execute ----
const splitAt = statements.findIndex((s) => !/^\s*DELETE\b/i.test(s))
const purge = statements.slice(0, splitAt === -1 ? statements.length : splitAt)
const writes = statements.slice(splitAt === -1 ? statements.length : splitAt)
const PURGE_ONLY = !!process.env.PURGE_ONLY

console.log(`==> ${DRY_RUN ? 'dry-run: ' : PURGE_ONLY ? 'purge only: ' : 'seeding '}${DATABASE}`)
console.log(`  ${clients.length} clients, ${AGENTS.length} agents, ${PHOTOGRAPHERS.length} photographers, ${activities.length} activities`)
console.log(`  ${purge.length} purge statement(s), ${writes.length} write statement(s)`)

if (DRY_RUN) {
  for (const sql of PURGE_ONLY ? purge : statements) console.log(sql)
  console.log(`  (dry-run: nothing executed)`)
  process.exit(0)
}

function reportCounts() {
  console.log('==> read back from the database')
  for (const table of ['crm_agents', 'crm_agent_cities', 'crm_clients', 'crm_photographers']) {
    console.log(`  ${table.padEnd(24)} ${selectScalar(`SELECT count(*) AS n FROM ${table}`)} row(s)`)
  }
  console.log(`  activities (seed)        ${selectScalar("SELECT count(*) AS n FROM activities WHERE id LIKE 'seed-act-%'")} row(s)`)
  console.log(`  credentials (seed)       ${selectScalar("SELECT count(*) AS n FROM user_credentials WHERE user_id LIKE 'seed-user-%'")} row(s)`)
  // The numbers the screens claim to show, straight from SQL — compare them with the
  // Today chips and the Sales overview tiles after a deploy.
  console.log(`  stage spread             ${selectScalar("SELECT group_concat(stage || '=' || n, ' ') FROM (SELECT stage, count(*) AS n FROM crm_clients WHERE id LIKE 'seed-client-%' GROUP BY stage ORDER BY stage)")}`)
  console.log(`  due today or overdue     ${selectScalar("SELECT count(*) AS n FROM crm_clients WHERE status='active' AND next_action_due IS NOT NULL AND next_action_due <= date('now')")}`)
  console.log(`  in the routing queue     ${selectScalar("SELECT count(*) AS n FROM crm_clients WHERE routing_status='needs_assignment'")}`)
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
console.log(`  agents: ${AGENTS.map((a) => `${a.name} <${a.email}>`).join(', ')}`)
console.log(`  agents without a city (Other) stay in the routing queue on purpose`)
console.log('  undo: PURGE_ONLY=1 node worker/scripts/seed-crm-staging.mjs')
