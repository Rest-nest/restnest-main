// Owner CRM rules (restnest-main worker).
//
// Everything that decides *what may happen* to a pipeline client lives here as
// pure functions and SQL builders, so the sales-journey rules are covered by
// scripts/crm.test.mjs against node:sqlite instead of only by the live
// handlers. The handlers in index.ts do authentication, parameter reading and
// SQL execution; they ask this module what is allowed.
//
// The rules worth naming:
//
//   City scoping   An agent sees only clients in their cities, plus clients
//                   assigned to them anywhere. `clientScopeClause` is the one
//                   place that is decided; crm_clients is deliberately NOT in
//                   ADMIN_TABLES, so the generic /admin/rows/ route can never
//                   become a way around it.
//
//   Stage gating   Advancing out of a stage requires every required task done
//                   and every required answer confirmed (crm-steps.mjs).
//                   Regressing is restricted to the assigned agent or an admin.
//
//   Optimistic concurrency  Every write to a client carries `revision`; a
//                   mismatch is a 409 the SPA answers with a reload prompt,
//                   never a silent overwrite.
//
//   Owners-link    Reaching 'won' creates or links an owners row, deduped by
//                   lower(email), idempotent, and never modifying an existing
//                   owners row. No email → no row, flagged through the
//                   activity log instead (owners.email is NOT NULL).
//
//   Public form    POST /api/owner-enquiries validates every field against the
//                   pipeline option lists and never exposes agent identity.

import {
  CITY_OPTIONS,
  GOAL_OPTIONS,
  PROPERTY_TYPE_OPTIONS,
  SITUATION_OPTIONS,
  TIMING_OPTIONS,
  STATUS_OPTIONS,
  completionGate,
  markStageCompleted,
  stageById,
  stageIndex,
} from './crm-steps.mjs'

export { CITY_OPTIONS, GOAL_OPTIONS, PROPERTY_TYPE_OPTIONS, SITUATION_OPTIONS, TIMING_OPTIONS, STATUS_OPTIONS }

/** Same shape as index.ts's EMAIL_RE — kept local so this module stays pure. */
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export const CRM_LIMITS = {
  firstName: 200,
  lastName: 200,
  email: 320,
  phone: 40,
  address: 300,
  propertyType: 120,
  currentSituation: 200,
  mainGoal: 200,
  timing: 120,
  freeText: 2000,
  comments: 5000,
  nextAction: 500,
  closedReason: 500,
  signedReference: 200,
  source: 60,
  utm: 200,
  displayName: 200,
}

/** Activity types this module writes. User notes use the first four; the rest
 *  are system events. (The plan called the user-note type 'note_added'; typed
 *  note/call/email/meeting carries the same intent and lets the timeline
 *  distinguish a call from an email without a second column.) */
export const CRM_ACTIVITY_TYPES = [
  'note', 'call', 'email', 'meeting',
  'crm_enquiry_received', 'crm_client_created', 'crm_stage_changed',
  'crm_status_changed', 'crm_signed', 'crm_assigned',
]

/** User-facing note types the /notes endpoint accepts. */
export const NOTE_TYPES = ['note', 'call', 'email', 'meeting']

export const PROPOSAL_STATUSES = ['not_requested', 'sent', 'waiting', 'ready']

const TEXT_FIELDS = {
  first_name: CRM_LIMITS.firstName,
  last_name: CRM_LIMITS.lastName,
  email: CRM_LIMITS.email,
  phone: CRM_LIMITS.phone,
  address: CRM_LIMITS.address,
  property_type: CRM_LIMITS.propertyType,
  current_situation: CRM_LIMITS.currentSituation,
  main_goal: CRM_LIMITS.mainGoal,
  timing: CRM_LIMITS.timing,
  personal_use: CRM_LIMITS.freeText,
  licensing_notes: CRM_LIMITS.freeText,
  comments: CRM_LIMITS.comments,
  next_action: CRM_LIMITS.nextAction,
  closed_reason: CRM_LIMITS.closedReason,
  signed_reference: CRM_LIMITS.signedReference,
  source: CRM_LIMITS.source,
  utm_source: CRM_LIMITS.utm,
  utm_medium: CRM_LIMITS.utm,
  utm_campaign: CRM_LIMITS.utm,
  utm_term: CRM_LIMITS.utm,
  utm_content: CRM_LIMITS.utm,
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Coerce one writable client field from a request body. Returns
 * { ok, value } | { ok: false, error, field }. Unknown fields are the
 * caller's problem to skip (the whitelist is the gate); this only validates
 * fields that are known.
 *
 * Empty strings become null everywhere, so "cleared" fields stay clearable.
 */
export function coerceClientField(name, value) {
  if (name in TEXT_FIELDS) {
    if (typeof value !== 'string') return { ok: false, error: 'invalid_field', field: name }
    const trimmed = value.trim()
    if (!trimmed) return { ok: true, value: null }
    if (trimmed.length > TEXT_FIELDS[name]) return { ok: false, error: 'field_too_long', field: name }
    return { ok: true, value: trimmed }
  }
  switch (name) {
    case 'city': {
      if (typeof value !== 'string' || !CITY_OPTIONS.includes(value.trim())) {
        return { ok: false, error: 'invalid_city', field: name }
      }
      return { ok: true, value: value.trim() }
    }
    case 'proposal_status': {
      if (typeof value !== 'string' || !PROPOSAL_STATUSES.includes(value)) {
        return { ok: false, error: 'invalid_proposal_status', field: name }
      }
      return { ok: true, value }
    }
    case 'proposal_sent':
      return { ok: true, value: value ? 1 : 0 }
    case 'bedrooms': {
      if (value === null || value === '' || value === undefined) return { ok: true, value: null }
      const n = Math.trunc(Number(value))
      if (!Number.isFinite(n) || n < 0 || n > 100) return { ok: false, error: 'invalid_number', field: name }
      return { ok: true, value: n }
    }
    case 'bathrooms': {
      if (value === null || value === '' || value === undefined) return { ok: true, value: null }
      const n = Number(value)
      if (!Number.isFinite(n) || n < 0 || n > 100) return { ok: false, error: 'invalid_number', field: name }
      return { ok: true, value: n }
    }
    case 'next_action_due': {
      if (value === null || value === '' || value === undefined) return { ok: true, value: null }
      if (typeof value !== 'string' || !DATE_RE.test(value.trim())) {
        return { ok: false, error: 'invalid_date', field: name }
      }
      return { ok: true, value: value.trim() }
    }
    default:
      // stage/status/workflow_json/routing_status/agent_id/owner_id/created_by/
      // revision are written by dedicated endpoints or derived; never here.
      return { ok: false, error: 'not_writable', field: name }
  }
}

/** Fields a request body may set on a client (stage/status/workflow/routing/
 *  owner_id/agent_id have dedicated endpoints or are derived — never here). */
export const CLIENT_WRITABLE_FIELDS = [
  ...Object.keys(TEXT_FIELDS),
  'city', 'proposal_status', 'proposal_sent', 'bedrooms', 'bathrooms', 'next_action_due',
]

/**
 * Coerce every whitelisted field present in a body. Unknown keys are skipped
 * (the same silent-skip contract as /admin/rows/); a known field that fails
 * validation stops the whole body with { ok: false, error, field }.
 */
export function coerceClientFields(body) {
  const updates = {}
  for (const [name, value] of Object.entries(body)) {
    if (!CLIENT_WRITABLE_FIELDS.includes(name)) continue
    const coerced = coerceClientField(name, value)
    if (!coerced.ok) return { ok: false, ...coerced }
    updates[name] = coerced.value
  }
  return { ok: true, updates }
}

/**
 * Build the UPDATE for a client PATCH from the request body. The WHERE carries
 * the caller's expected revision, so a stale writer changes zero rows and the
 * handler answers 409. Returns { ok, sql, params, fields } | { ok: false, ... }.
 */
export function clientPatchStatement(body, id, expectedRevision, nowIso) {
  const coerced = coerceClientFields(body)
  if (!coerced.ok) return coerced
  const updates = coerced.updates
  if (Object.keys(updates).length === 0) return { ok: false, error: 'no_fields_provided' }
  const names = Object.keys(updates)
  const sql = `UPDATE crm_clients SET ${names.map((n) => `"${n}" = ?`).join(', ')}, `
    + `revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?`
  return { ok: true, sql, params: [...names.map((n) => updates[n]), nowIso, id, expectedRevision], fields: names }
}

/**
 * Build the INSERT for a new client row — manual adds and public enquiries
 * share it so the column list can never drift between the two. `values` is
 * whatever the caller validated (enquiry values or coerced body fields);
 * missing keys fall back to the schema defaults.
 */
export function clientInsertStatement({
  id,
  values,
  now,
  routingStatus = 'needs_assignment',
  agentId = null,
  createdBy = null,
  source = 'manual',
  stage = 'new',
  status = 'active',
}) {
  if (!values?.first_name) return { ok: false, error: 'first_name_required' }
  const pick = (name, fallback = null) => (name in values && values[name] !== undefined ? values[name] : fallback)
  const row = {
    id,
    created_at: now,
    updated_at: now,
    revision: 1,
    first_name: values.first_name,
    last_name: pick('last_name'),
    email: pick('email'),
    phone: pick('phone'),
    address: pick('address'),
    city: pick('city', 'Other'),
    property_type: pick('property_type'),
    bedrooms: pick('bedrooms'),
    bathrooms: pick('bathrooms'),
    current_situation: pick('current_situation'),
    main_goal: pick('main_goal'),
    timing: pick('timing'),
    personal_use: pick('personal_use'),
    licensing_notes: pick('licensing_notes'),
    comments: pick('comments'),
    stage,
    status,
    workflow_json: '{}',
    routing_status: routingStatus,
    agent_id: agentId,
    created_by: createdBy,
    source: source ?? 'manual',
    utm_source: pick('utm_source'),
    utm_medium: pick('utm_medium'),
    utm_campaign: pick('utm_campaign'),
    utm_term: pick('utm_term'),
    utm_content: pick('utm_content'),
  }
  const names = Object.keys(row)
  return {
    ok: true,
    sql: `INSERT INTO crm_clients (${names.map((n) => `"${n}"`).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
    params: names.map((n) => row[n]),
  }
}

/** The actor the handlers derive from a session: admin flag, agent row, cities. */
export function clientScopeClause(actor) {
  if (actor?.isAdmin) return { clause: '', params: [] }
  if (actor?.agentId) {
    const cities = actor.cities ?? []
    const placeholders = cities.map(() => '?').join(', ')
    return {
      clause: cities.length
        ? `(c.agent_id = ? OR c.city IN (${placeholders}))`
        : `c.agent_id = ?`,
      params: [actor.agentId, ...cities],
    }
  }
  return { clause: '0 = 1', params: [] } // no agent, no admin: sees nothing
}

/**
 * The list query behind GET /crm/clients. Filters are whitelisted; the q
 * filter escapes LIKE wildcards so user input cannot turn into a pattern.
 */
export function listClientsQuery({ filters = {}, scope, order = 'updated_desc', limit = 50, offset = 0, today, weekEnd }) {
  const where = []
  const params = []
  if (filters.status) { where.push('c.status = ?'); params.push(filters.status) }
  if (filters.stage) { where.push('c.stage = ?'); params.push(filters.stage) }
  if (filters.city) { where.push('c.city = ?'); params.push(filters.city) }
  if (filters.agentId) { where.push('c.agent_id = ?'); params.push(filters.agentId) }
  if (filters.routing) { where.push('c.routing_status = ?'); params.push(filters.routing) }
  if (filters.q) {
    const like = `%${String(filters.q).replace(/[%_\\]/g, (m) => `\\${m}`)}%`
    where.push(`(c.first_name LIKE ? ESCAPE '\\' OR c.last_name LIKE ? ESCAPE '\\' OR c.email LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\' OR c.address LIKE ? ESCAPE '\\')`)
    params.push(like, like, like, like, like)
  }
  if (filters.due === 'overdue') { where.push(`c.next_action_due IS NOT NULL AND c.next_action_due < ?`); params.push(today) }
  else if (filters.due === 'today') { where.push('c.next_action_due = ?'); params.push(today) }
  else if (filters.due === 'week') { where.push('c.next_action_due >= ? AND c.next_action_due <= ?'); params.push(today, weekEnd) }
  else if (filters.due === 'none') { where.push('c.next_action_due IS NULL') }
  if (scope?.clause) { where.push(scope.clause); params.push(...scope.params) }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const orderBy = {
    updated_desc: 'c.updated_at DESC',
    created_desc: 'c.created_at DESC',
    due_asc: `(c.next_action_due IS NULL), c.next_action_due ASC, c.updated_at DESC`,
    name_asc: `c.first_name ASC, c.last_name ASC`,
  }[order] ?? 'c.updated_at DESC'
  const sql = `SELECT c.*, a.display_name AS agent_name
     FROM crm_clients c LEFT JOIN crm_agents a ON a.id = c.agent_id
     ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`
  const countSql = `SELECT COUNT(*) AS count FROM crm_clients c ${whereSql}`
  // The count needs no join: every filter and the scope reference c.* only.
  return { sql, params: [...params, limit, offset], countSql, countParams: params }
}

/** The first-call agent for a city, or nothing. */
export function firstCallAgentQuery(city) {
  return {
    sql: `SELECT a.id, a.display_name, a.email
            FROM crm_agent_cities ac
            JOIN crm_agents a ON a.id = ac.agent_id AND a.is_active = 1
           WHERE ac.city = ? AND ac.is_first_call = 1
           LIMIT 1`,
    params: [city],
  }
}

/** Routing decision for a client in `city`, given the first-call lookup row. */
export function routeForCity(firstCallRow) {
  return firstCallRow
    ? { agentId: firstCallRow.id, routingStatus: 'city_assigned' }
    : { agentId: null, routingStatus: 'needs_assignment' }
}

/**
 * Statements that (re)configure a city's first-call agent: clear the city's
 * current first call, set the new one (the agent must cover the city), and
 * re-route the city's unassigned queue to them. `agentId: null` just clears.
 */
export function setFirstCallStatements(city, agentId, nowIso) {
  const statements = [
    { sql: 'UPDATE crm_agent_cities SET is_first_call = 0 WHERE city = ?', params: [city] },
  ]
  if (agentId) {
    statements.push({
      sql: 'UPDATE crm_agent_cities SET is_first_call = 1 WHERE agent_id = ? AND city = ?',
      params: [agentId, city],
    })
    statements.push({
      sql: `UPDATE crm_clients SET agent_id = ?, routing_status = 'city_assigned', updated_at = ?
             WHERE city = ? AND routing_status = 'needs_assignment'`,
      params: [agentId, nowIso, city],
    })
  }
  return statements
}

/**
 * Plan a stage move. `client` is the stored row (needs stage, agent_id, city,
 * workflow_json, status); `actor` is { isAdmin, agentId, cities }.
 *
 *   forward  gated by the CURRENT stage's checklist; an agent may advance a
 *            client assigned to them, or one nobody owns yet in a city they
 *            cover (the handler then claims it)
 *   backward restricted to the assigned agent or an admin
 *   same     a no-op, so a double-click cannot double-log
 */
export function planStageChange({ client, targetStage, actor }) {
  const current = client.stage
  if (!stageById(targetStage)) return { ok: false, error: 'unknown_stage' }
  if (targetStage === current) return { ok: true, noop: true, stage: current }

  const isAdmin = Boolean(actor?.isAdmin)
  const assigned = Boolean(client.agent_id) && client.agent_id === actor?.agentId
  const coversCity = Boolean(actor?.agentId) && (actor.cities ?? []).includes(client.city)
  const ownsIt = isAdmin || assigned
  const mayClaim = Boolean(actor?.agentId) && !client.agent_id && coversCity

  if (!ownsIt && !mayClaim) return { ok: false, error: 'forbidden' }

  const from = stageIndex(current)
  const to = stageIndex(targetStage)
  if (to < from) {
    // Regress: assigned agent or admin only (a claimer cannot pull someone back).
    if (!ownsIt) return { ok: false, error: 'forbidden' }
    return { ok: true, stage: targetStage, direction: 'backward', claim: false }
  }

  const gate = completionGate(current, client.workflow_json)
  if (!gate.ok) return { ok: false, error: 'stage_not_complete', missing: gate.missing, stage: current }
  return { ok: true, stage: targetStage, direction: 'forward', claim: mayClaim }
}

/**
 * Plan a status move. 'closed' requires a reason; 'won' carries the owners-link
 * plan. Any other move is a plain status write.
 */
export function planStatusChange({ client, targetStatus, closedReason, existingOwner, nowIso }) {
  if (!STATUS_OPTIONS.includes(targetStatus)) return { ok: false, error: 'unknown_status' }
  const reason = typeof closedReason === 'string' ? closedReason.trim().slice(0, CRM_LIMITS.closedReason) : ''
  if (targetStatus === 'closed' && !reason) return { ok: false, error: 'closed_reason_required' }
  const plan = { ok: true, status: targetStatus, closedReason: targetStatus === 'closed' ? reason : null }
  if (targetStatus === 'won') {
    plan.ownersLink = planOwnersLink(client, existingOwner, nowIso)
  }
  return plan
}

/**
 * The owners-link decision for a won client. Idempotent: a client that already
 * has owner_id, or an owner that already exists (deduped by lower(email)), is
 * linked without touching the owners row. With no email there is nothing to
 * dedupe on and owners.email is NOT NULL, so creation is skipped and the
 * handler logs why through the activity feed.
 */
export function planOwnersLink(client, existingOwner, nowIso) {
  if (client.owner_id && existingOwner && existingOwner.id === client.owner_id) {
    return { action: 'link', owner_id: client.owner_id }
  }
  if (existingOwner) return { action: 'link', owner_id: existingOwner.id }
  const email = typeof client.email === 'string' ? client.email.trim() : ''
  if (!email) return { action: 'skip', reason: 'no_email' }
  const first = typeof client.first_name === 'string' && client.first_name.trim() ? client.first_name.trim() : 'Owner'
  const last = typeof client.last_name === 'string' ? client.last_name.trim() : ''
  return {
    action: 'create',
    owner: {
      id: null, // the handler mints crypto.randomUUID()
      first_name: first,
      last_name: last, // owners.last_name is NOT NULL; '' keeps the row insertable
      email,
      phone: typeof client.phone === 'string' ? client.phone.trim() || null : null,
      city: typeof client.city === 'string' ? client.city : null,
      status: 'prospect',
      notes: 'Created automatically from Owner CRM signing',
      date_added: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    },
  }
}

/** INSERT … ON CONFLICT(email) DO NOTHING for a planned owners creation. */
export function ownersInsertStatement(owner) {
  return {
    sql: `INSERT INTO owners (id, created_at, updated_at, first_name, last_name, email, phone, city,
            status, notes, date_added)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(email) DO NOTHING`,
    params: [
      owner.id, owner.created_at, owner.updated_at, owner.first_name, owner.last_name,
      owner.email, owner.phone, owner.city, owner.status, owner.notes, owner.date_added,
    ],
  }
}

/** Case-insensitive owners lookup used before linking and after a raced insert. */
export function ownerByEmailQuery(email) {
  return {
    sql: 'SELECT id FROM owners WHERE lower(email) = ? ORDER BY created_at ASC LIMIT 1',
    params: [String(email).trim().toLowerCase()],
  }
}

/** One activities row, as a statement. `id` is minted by the handler;
 *  activity_type must be a known CRM type. */
export function activityInsert({
  id,
  entityType = 'crm_client',
  entityId,
  activityType,
  subject = null,
  description = null,
  notes = null,
  direction = null,
  durationMinutes = null,
  createdBy = null,
  followUpRequired = false,
  followUpDate = null,
  now,
}) {
  if (!id) return { ok: false, error: 'id_required' }
  if (!CRM_ACTIVITY_TYPES.includes(activityType)) {
    return { ok: false, error: 'invalid_activity_type' }
  }
  const duration = Number.isFinite(Number(durationMinutes)) && Number(durationMinutes) > 0
    ? Math.trunc(Number(durationMinutes)) : null
  return {
    ok: true,
    sql: `INSERT INTO activities (id, created_at, entity_type, entity_id, activity_type, activity_date,
            subject, description, notes, direction, duration_minutes, created_by,
            is_follow_up_required, follow_up_date, is_completed, completed_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL)`,
    params: [
      id,
      now,
      entityType,
      entityId,
      activityType,
      now,
      subject,
      description,
      notes,
      direction,
      duration,
      createdBy,
      followUpRequired ? 1 : 0,
      followUpDate && DATE_RE.test(followUpDate) ? followUpDate : null,
    ],
  }
}

/** "Hudson Argollo Smith" → { first: 'Hudson', last: 'Argollo Smith' } (last may be null). */
export function splitName(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return { first: '', last: null }
  return { first: parts[0], last: parts.length > 1 ? parts.slice(1).join(' ') : null }
}

/** The honeypot: a filled `company_website` is a bot, whatever it claims. */
export function isHoneypotFilled(value) {
  return typeof value === 'string' && value.trim().length > 0
}

/**
 * Validate the public /owners enquiry body. Every option field must match the
 * pipeline lists exactly — the form renders them, so anything else is forged
 * or stale and gets a field-level 400 instead of a stored garbage row.
 */
export function validateOwnerEnquiry(body) {
  const bad = (error, field) => ({ ok: false, error, field })
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name) return bad('missing_name', 'name')
  if (name.length > CRM_LIMITS.firstName + CRM_LIMITS.lastName) return bad('name_too_long', 'name')
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!email) return bad('missing_email', 'email')
  if (!EMAIL_RE.test(email)) return bad('invalid_email', 'email')
  if (email.length > CRM_LIMITS.email) return bad('field_too_long', 'email')

  const city = typeof body.city === 'string' ? body.city.trim() : ''
  if (!CITY_OPTIONS.includes(city)) return bad('invalid_city', 'city')
  const mainGoal = typeof body.main_goal === 'string' ? body.main_goal.trim() : ''
  if (!GOAL_OPTIONS.includes(mainGoal)) return bad('invalid_main_goal', 'main_goal')
  const timing = typeof body.timing === 'string' ? body.timing.trim() : ''
  if (!TIMING_OPTIONS.includes(timing)) return bad('invalid_timing', 'timing')

  const optionalEnum = (value, options, field) => {
    if (value === undefined || value === null || value === '') return { ok: true, value: null }
    if (typeof value !== 'string' || !options.includes(value.trim())) return bad(`invalid_${field}`, field)
    return { ok: true, value: value.trim() }
  }
  const propertyType = optionalEnum(body.property_type, PROPERTY_TYPE_OPTIONS, 'property_type')
  if (!propertyType.ok) return propertyType
  const situation = optionalEnum(body.current_situation, SITUATION_OPTIONS, 'current_situation')
  if (!situation.ok) return situation

  const bedrooms = body.bedrooms === undefined || body.bedrooms === null || body.bedrooms === ''
    ? null : Math.trunc(Number(body.bedrooms))
  if (bedrooms !== null && (!Number.isFinite(bedrooms) || bedrooms < 0 || bedrooms > 100)) {
    return bad('invalid_bedrooms', 'bedrooms')
  }
  const bathrooms = body.bathrooms === undefined || body.bathrooms === null || body.bathrooms === ''
    ? null : Number(body.bathrooms)
  if (bathrooms !== null && (!Number.isFinite(bathrooms) || bathrooms < 0 || bathrooms > 100)) {
    return bad('invalid_bathrooms', 'bathrooms')
  }

  const short = (value, max, field) => {
    if (value === undefined || value === null) return { ok: true, value: null }
    if (typeof value !== 'string') return bad('invalid_field', field)
    const trimmed = value.trim()
    if (!trimmed) return { ok: true, value: null }
    if (trimmed.length > max) return bad('field_too_long', field)
    return { ok: true, value: trimmed }
  }
  const phone = short(body.phone, CRM_LIMITS.phone, 'phone')
  if (!phone.ok) return phone
  const address = short(body.address, CRM_LIMITS.address, 'address')
  if (!address.ok) return address
  const personalUse = short(body.personal_use, CRM_LIMITS.freeText, 'personal_use')
  if (!personalUse.ok) return personalUse
  const licensingNotes = short(body.licensing_notes, CRM_LIMITS.freeText, 'licensing_notes')
  if (!licensingNotes.ok) return licensingNotes
  const comments = short(body.comments, CRM_LIMITS.comments, 'comments')
  if (!comments.ok) return comments

  const { first, last } = splitName(name)
  const utm = {}
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) {
    const v = short(body[key], CRM_LIMITS.utm, key)
    if (!v.ok) return v
    utm[key] = v.value
  }

  return {
    ok: true,
    values: {
      first_name: first,
      last_name: last,
      email,
      phone: phone.value,
      address: address.value,
      city,
      property_type: propertyType.value,
      bedrooms,
      bathrooms,
      current_situation: situation.value,
      main_goal: mainGoal,
      timing,
      personal_use: personalUse.value,
      licensing_notes: licensingNotes.value,
      comments: comments.value,
      source: 'website',
      ...utm,
    },
  }
}

/** Validate the admin agent-creation body (POST /admin/crm/agents). */
export function validateAgentBody(body) {
  const bad = (error) => ({ ok: false, error })
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!EMAIL_RE.test(email)) return bad('invalid_email')
  if (email.length > CRM_LIMITS.email) return bad('email_too_long')
  const displayName = typeof body.display_name === 'string' ? body.display_name.trim() : ''
  if (!displayName) return bad('missing_display_name')
  if (displayName.length > CRM_LIMITS.displayName) return bad('display_name_too_long')
  if (body.password !== undefined && body.password !== null && body.password !== '') {
    if (typeof body.password !== 'string' || body.password.length < 8) return bad('password_too_short')
  }
  const rawCities = Array.isArray(body.cities) ? body.cities : []
  if (rawCities.length === 0) return bad('cities_required')
  if (rawCities.length > CITY_OPTIONS.length) return bad('too_many_cities')
  const cities = []
  const seen = new Set()
  for (const entry of rawCities) {
    const raw = typeof entry === 'string' ? entry : entry?.city
    if (typeof raw !== 'string') return bad('invalid_city')
    // Stored trimmed, for the same reason as validatePhotographerBody: the queue
    // lookup matches crm_agent_cities.city against crm_clients.city verbatim, so a
    // padded name would pass validation and then never route an enquiry.
    const city = raw.trim()
    if (!CITY_OPTIONS.includes(city)) return bad('invalid_city')
    if (seen.has(city)) return bad('duplicate_city')
    seen.add(city)
    const isFirstCall = typeof entry === 'object' && entry !== null ? Boolean(entry.is_first_call) : false
    cities.push({ city, is_first_call: isFirstCall })
  }
  const isActive = body.is_active === undefined ? true : Boolean(body.is_active)
  return { ok: true, values: { email, display_name: displayName, cities, is_active: isActive, password: body.password || null } }
}

/** Shape a stored crm_clients row for the API: parsed workflow, real booleans. */
export function clientRowToApi(row) {
  if (!row) return null
  let workflow = {}
  try {
    workflow = row.workflow_json ? JSON.parse(row.workflow_json) : {}
  } catch {
    workflow = {}
  }
  return {
    ...row,
    workflow,
    proposal_sent: Boolean(row.proposal_sent),
    revision: Number(row.revision) || 1,
  }
}

/** Crm lookup for /auth/me and requireCrmUser: the agent row for a user id. */
export function crmAgentQuery(userId) {
  return {
    sql: 'SELECT id, user_id, display_name, email, is_active FROM crm_agents WHERE user_id = ? LIMIT 1',
    params: [userId],
  }
}

export function agentCitiesQuery(agentId) {
  return {
    sql: 'SELECT city, is_first_call FROM crm_agent_cities WHERE agent_id = ? ORDER BY city',
    params: [agentId],
  }
}

/** The agent list for GET /admin/crm/agents (cities aggregated as JSON text). */
export function agentListQuery() {
  return {
    sql: `SELECT a.id, a.user_id, a.display_name, a.email, a.is_active, a.created_at, a.updated_at,
            u.email AS user_email,
            (SELECT json_group_array(json_object('city', ac.city, 'is_first_call', ac.is_first_call))
               FROM crm_agent_cities ac WHERE ac.agent_id = a.id) AS cities
             FROM crm_agents a LEFT JOIN users u ON u.id = a.user_id
            ORDER BY a.display_name ASC`,
    params: [],
  }
}

// ---------------------------------------------------------------------------
// Full-journey additions (2026-12-21): the photographer directory the Team view
// manages, and the aggregation behind GET /crm/overview (Sales overview).
// Both stay pure so scripts/crm.test.mjs can drive them directly; the handlers in
// index.ts only authenticate, read parameters and run SQL.
// ---------------------------------------------------------------------------

/** Column limits for crm_photographers (worker/migrations/0013_owner_crm_photographers.sql). */
export const PHOTOGRAPHER_LIMITS = {
  name: CRM_LIMITS.displayName,
  email: CRM_LIMITS.email,
  phone: CRM_LIMITS.phone,
  notes: CRM_LIMITS.freeText,
}

/** How much of the pipeline the overview is allowed to read in one request. The
 *  staging dataset is a few hundred rows; the cap exists so a runaway call cannot
 *  turn an admin page load into a full-table scan. */
export const OVERVIEW_LIMITS = {
  clients: 2000,
  activities: 40,
  attention: 50,
  perAgent: 10,
}

/**
 * Follow-up bucket for a next_action_due date, on calendar days: the column is a
 * DATE, so comparing instants would make a due date flip at midnight UTC.
 * Same four buckets the /crm/clients `due` filter and steps.ts use.
 */
export function dueBucket(due, today) {
  if (!due) return 'none'
  const value = String(due).slice(0, 10)
  if (!DATE_RE.test(value)) return 'none'
  if (value < today) return 'overdue'
  if (value === today) return 'today'
  const weekEnd = new Date(`${today}T00:00:00Z`)
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 7)
  return value <= weekEnd.toISOString().slice(0, 10) ? 'week' : 'none'
}

/**
 * Validate a photographer body (POST, and PATCH with { partial: true }).
 * `cities` accepts the same shapes validateAgentBody does — bare strings or
 * {city} objects — because the Team view sends strings and an admin editing by
 * hand may not. Unknown cities are refused rather than dropped: a typo must not
 * quietly store a photographer nobody can ever see.
 */
export function validatePhotographerBody(body, { partial = false } = {}) {
  const bad = (error) => ({ ok: false, error })
  const values = {}

  if (body.name !== undefined || !partial) {
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) return bad('missing_name')
    if (name.length > PHOTOGRAPHER_LIMITS.name) return bad('name_too_long')
    values.name = name
  }

  if (body.email !== undefined) {
    const email = body.email === null ? '' : String(body.email).trim().toLowerCase()
    if (email && !EMAIL_RE.test(email)) return bad('invalid_email')
    if (email.length > PHOTOGRAPHER_LIMITS.email) return bad('email_too_long')
    values.email = email || null
  }

  if (body.phone !== undefined) {
    const phone = body.phone === null ? '' : String(body.phone).trim()
    if (phone.length > PHOTOGRAPHER_LIMITS.phone) return bad('phone_too_long')
    values.phone = phone || null
  }

  if (body.notes !== undefined) {
    const notes = body.notes === null ? '' : String(body.notes).trim()
    if (notes.length > PHOTOGRAPHER_LIMITS.notes) return bad('notes_too_long')
    values.notes = notes || null
  }

  if (body.cities !== undefined || !partial) {
    const rawCities = Array.isArray(body.cities) ? body.cities : []
    if (rawCities.length > CITY_OPTIONS.length) return bad('too_many_cities')
    const cities = []
    const seen = new Set()
    for (const entry of rawCities) {
      const raw = typeof entry === 'string' ? entry : entry?.city
      if (typeof raw !== 'string') return bad('invalid_city')
      const city = raw.trim()
      if (!CITY_OPTIONS.includes(city)) return bad('invalid_city')
      // Stored trimmed: photographersForCity compares the column against
      // crm_clients.city verbatim, so " Whistler" would validate and then never
      // match a client in Whistler.
      if (seen.has(city)) return bad('duplicate_city')
      seen.add(city)
      cities.push(city)
    }
    values.cities = cities
  }

  if (body.is_active !== undefined) values.is_active = Boolean(body.is_active)

  return { ok: true, values }
}

/** GET /admin/crm/photographers — active first, then by name. */
export function photographerListQuery({ activeOnly = false } = {}) {
  return {
    sql: `SELECT id, name, email, phone, cities, notes, is_active, created_at, updated_at
            FROM crm_photographers
           ${activeOnly ? 'WHERE is_active = 1' : ''}
           ORDER BY is_active DESC, name ASC`,
    params: [],
  }
}

export function photographerInsertStatement({ id, values, now }) {
  return {
    sql: `INSERT INTO crm_photographers (id, name, email, phone, cities, notes, is_active, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      id,
      values.name,
      values.email ?? null,
      values.phone ?? null,
      JSON.stringify(values.cities ?? []),
      values.notes ?? null,
      values.is_active === false ? 0 : 1,
      now,
      now,
    ],
  }
}

/** PATCH builder: only whitelisted, already-validated columns are set. */
export function photographerUpdateStatement(values, id, now) {
  const sets = []
  const params = []
  const columns = { name: 'name', email: 'email', phone: 'phone', notes: 'notes' }
  for (const [key, column] of Object.entries(columns)) {
    if (values[key] !== undefined) { sets.push(`${column} = ?`); params.push(values[key]) }
  }
  if (values.cities !== undefined) { sets.push('cities = ?'); params.push(JSON.stringify(values.cities)) }
  if (values.is_active !== undefined) { sets.push('is_active = ?'); params.push(values.is_active ? 1 : 0) }
  if (!sets.length) return { ok: false, error: 'nothing_to_update' }
  sets.push('updated_at = ?')
  params.push(now, id)
  return { ok: true, sql: `UPDATE crm_photographers SET ${sets.join(', ')} WHERE id = ?`, params }
}

/**
 * The photographer set for one client's city, used by the Photography step. An
 * empty list is a real state, not an error — the directory starts empty, and the
 * stage copy tells the agent to ask the admin for the city list.
 */
export function photographersForCity(photographers, city) {
  return (photographers ?? []).filter((p) => {
    if (!p.is_active) return false
    const list = parseCityList(p.cities)
    return list.includes(city)
  })
}

/**
 * The city names in a stored list, whatever shape it arrived in: crm_photographers
 * keeps a JSON array of names, crm_agent_cities keeps JSON of {city, is_first_call}
 * objects, and a request body may carry a real array of strings. All three mean the
 * same list here; anything unparseable is empty rather than an exception, because a
 * malformed column must not take the whole overview page down.
 */
export function parseCityList(raw) {
  let list = raw
  if (typeof raw === 'string') {
    if (!raw) return []
    try {
      list = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(list)) return []
  return list
    .map((entry) => (typeof entry === 'string' ? entry : entry?.city))
    .filter((city) => typeof city === 'string' && city.trim())
    .map((city) => city.trim())
}

/** Scoped recent activity rows for the overview feed. The join to crm_clients is
 *  what lets clientScopeClause apply to activities at all — an activity has no
 *  city of its own, so an agent must never see one for a client they cannot open. */
export function overviewActivitiesQuery({ scope, limit = OVERVIEW_LIMITS.activities }) {
  const where = [`a.entity_type = 'crm_client'`]
  const params = []
  if (scope?.clause) { where.push(scope.clause); params.push(...scope.params) }
  return {
    sql: `SELECT a.id, a.entity_id, a.activity_type, a.subject, a.description, a.created_at,
                 a.follow_up_date, a.created_by,
                 c.first_name, c.last_name, c.city, c.agent_id, ag.display_name AS agent_name
            FROM activities a
            JOIN crm_clients c ON c.id = a.entity_id
            LEFT JOIN crm_agents ag ON ag.id = c.agent_id
           WHERE ${where.join(' AND ')}
           ORDER BY a.created_at DESC LIMIT ?`,
    params: [...params, limit],
  }
}

/** The clients the overview aggregates: every scoped row, soonest-due first. */
export function overviewClientsQuery({ scope, limit = OVERVIEW_LIMITS.clients }) {
  const where = []
  const params = []
  if (scope?.clause) { where.push(scope.clause); params.push(...scope.params) }
  return {
    sql: `SELECT c.*, a.display_name AS agent_name
            FROM crm_clients c LEFT JOIN crm_agents a ON a.id = c.agent_id
           ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
           ORDER BY (c.next_action_due IS NULL), c.next_action_due ASC, c.updated_at DESC
           LIMIT ?`,
    params: [...params, limit],
  }
}

const SALES_STAGES = ['new', 'contact', 'review', 'visit', 'proposal']
const LAUNCH_STAGES = ['photography', 'website', 'hostaway', 'live']

function displayName(row) {
  return [row.first_name, row.last_name].filter(Boolean).join(' ').trim() || '(unnamed)'
}

/**
 * The Sales overview payload, computed from rows the handler already scoped.
 *
 * Every definition below is the one the reference prototype labels, stated here
 * so the numbers are auditable rather than vibes:
 *   working_toward_sale  status active or later — "Active and follow-up-later owners"
 *   proposals_with_owners stage proposal and the proposal has reached the owner
 *   signed_clients       reached 'signed' or beyond, by stage OR by status won
 *     signed_launching   of those, not yet live — "N getting ready to launch"
 *     signed_live        stage live
 *   overdue_follow_ups   a due date in the past on a still-active client
 *   with_preparer        stage proposal, the brief is out with the preparer
 *   ready_to_send        stage proposal, returned and not yet sent to the owner
 *   close_rate           won ÷ decisions, where a decision is a proposal that
 *                        reached the owner or a client that has since won/closed
 * Pure, so a wrong definition shows up as a failing assertion, not a page that
 * merely looks plausible.
 */
export function buildOverview({ clients = [], agents = [], activities = [], today, cityOptions = CITY_OPTIONS }) {
  const isSigned = (row) => row.status === 'won' || LAUNCH_STAGES.includes(row.stage) || row.stage === 'signed'
  const isActivePipeline = (row) => row.status === 'active' || row.status === 'later'

  const metrics = {
    working_toward_sale: 0,
    proposals_with_owners: 0,
    signed_clients: 0,
    signed_launching: 0,
    signed_live: 0,
    overdue_follow_ups: 0,
  }
  const attention = []
  const pipelineCounts = Object.fromEntries(SALES_STAGES.map((s) => [s, 0]))
  const launchCounts = Object.fromEntries(LAUNCH_STAGES.map((s) => [s, 0]))
  const sources = new Map()
  const byCity = Object.fromEntries(
    cityOptions.map((city) => [city, { total: 0, working_toward_sale: 0, proposals_with_owners: 0, signed_clients: 0, overdue_follow_ups: 0 }]),
  )
  let withPreparer = 0
  let readyToSend = 0
  let decisions = 0
  let won = 0

  for (const row of clients) {
    const bucket = dueBucket(row.next_action_due, today)
    const atStage = row.stage
    if (isActivePipeline(row)) metrics.working_toward_sale += 1
    if (atStage === 'proposal' && row.proposal_sent) metrics.proposals_with_owners += 1
    if (isSigned(row)) {
      metrics.signed_clients += 1
      if (atStage === 'live') metrics.signed_live += 1
      else metrics.signed_launching += 1
    }
    if (bucket === 'overdue' && row.status === 'active') metrics.overdue_follow_ups += 1
    if (SALES_STAGES.includes(atStage)) pipelineCounts[atStage] += 1
    if (LAUNCH_STAGES.includes(atStage)) launchCounts[atStage] += 1

    if (atStage === 'proposal') {
      if (row.proposal_status === 'sent' || row.proposal_status === 'waiting') withPreparer += 1
      if (row.proposal_status === 'ready' && !row.proposal_sent) readyToSend += 1
    }
    if (row.proposal_sent || row.status === 'won' || row.status === 'closed') decisions += 1
    if (row.status === 'won') won += 1

    // "Needs attention" is the same population the Today view's first chip counts:
    // due today or overdue, still active. Sorted overdue-first by the SQL order,
    // so the slice keeps the most urgent.
    if ((bucket === 'overdue' || bucket === 'today') && row.status === 'active') {
      attention.push({
        id: row.id,
        name: displayName(row),
        city: row.city,
        agent_name: row.agent_name ?? null,
        stage: atStage,
        next_action: row.next_action ?? null,
        due: row.next_action_due ? String(row.next_action_due).slice(0, 10) : null,
        bucket,
      })
    }

    const source = row.source || 'unknown'
    sources.set(source, (sources.get(source) ?? 0) + 1)

    const city = byCity[row.city]
    if (city) {
      city.total += 1
      if (isActivePipeline(row)) city.working_toward_sale += 1
      if (atStage === 'proposal' && row.proposal_sent) city.proposals_with_owners += 1
      if (isSigned(row)) city.signed_clients += 1
      if (bucket === 'overdue' && row.status === 'active') city.overdue_follow_ups += 1
    }
  }

  return {
    total_clients: clients.length,
    capped: clients.length >= OVERVIEW_LIMITS.clients,
    today,
    metrics,
    needs_attention: attention.slice(0, OVERVIEW_LIMITS.attention),
    attention_total: attention.length,
    pipeline: {
      stages: SALES_STAGES.map((id) => ({ id, count: pipelineCounts[id] })),
      with_preparer: withPreparer,
      ready_to_send: readyToSend,
      decisions,
      won,
      close_rate: decisions > 0 ? Math.round((won / decisions) * 100) : null,
    },
    launch: LAUNCH_STAGES.map((id) => ({ id, count: launchCounts[id] })),
    agents: agentRollups({ clients, agents, activities, today }),
    activity: (activities ?? []).map((row) => ({
      id: row.id,
      client_id: row.entity_id,
      client_name: [row.first_name, row.last_name].filter(Boolean).join(' ').trim() || '(deleted client)',
      city: row.city ?? null,
      agent_name: row.agent_name ?? null,
      type: row.activity_type,
      subject: row.subject ?? null,
      description: row.description ?? null,
      created_at: row.created_at ?? null,
    })),
    sources: [...sources.entries()].map(([source, count]) => ({ source, count }))
      .sort((a, b) => b.count - a.count),
    by_city: byCity,
  }
}

/**
 * "Who is working on what": one card per active agent, counted from the same
 * scoped rows the metrics use so an admin's overview and an agent's own numbers
 * cannot disagree. `latest` is the agent's most recent activity, which is what
 * the prototype prints under "Latest:".
 */
export function agentRollups({ clients = [], agents = [], activities = [], today }) {
  return (agents ?? [])
    .filter((agent) => agent.is_active === undefined || Boolean(agent.is_active))
    .map((agent) => {
      const own = clients.filter((row) => row.agent_id === agent.id)
      const latest = (activities ?? []).find((row) => row.agent_id === agent.id || row.agent_name === agent.display_name)
      return {
        id: agent.id,
        display_name: agent.display_name,
        email: agent.email ?? null,
        cities: parseCityList(agent.cities),
        in_progress: own.filter((row) => row.status === 'active').length,
        signed: own.filter((row) => row.status === 'won' || row.stage === 'signed' || LAUNCH_STAGES.includes(row.stage)).length,
        overdue: own.filter((row) => dueBucket(row.next_action_due, today) === 'overdue' && row.status === 'active').length,
        upcoming: own.filter((row) => {
          const bucket = dueBucket(row.next_action_due, today)
          return (bucket === 'today' || bucket === 'week') && row.status === 'active'
        }).length,
        latest: latest
          ? {
              id: latest.id,
              client_id: latest.entity_id,
              client_name: [latest.first_name, latest.last_name].filter(Boolean).join(' ').trim() || null,
              type: latest.activity_type,
              subject: latest.subject ?? null,
              created_at: latest.created_at ?? null,
            }
          : null,
        next_client: own
          .filter((row) => row.status === 'active')
          .sort((a, b) => String(a.next_action_due ?? '9999').localeCompare(String(b.next_action_due ?? '9999')))
          .slice(0, OVERVIEW_LIMITS.perAgent)
          .map((row) => ({
            id: row.id,
            name: displayName(row),
            stage: row.stage,
            due: row.next_action_due ? String(row.next_action_due).slice(0, 10) : null,
          })),
      }
    })
}

/** Stamp a workflow with the stage's completion time (forward moves only). */
export { markStageCompleted, completionGate, stageById, stageIndex }