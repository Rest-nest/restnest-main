// Owner CRM data layer — dual backend (Phase 1).
//
// Worker mode (staging default; VITE_RESTNEST_API_ORIGIN or the same-origin
// proxy): /crm/* and /admin/crm/* via restnestFetch. The Worker enforces city
// scoping, stage gates, revision concurrency and owners-linking server-side.
//
// Supabase mode (production, per D-018): direct table access under permissive
// RLS. This mode has no agent identity (getAdminRole cannot resolve crm_agents
// there), so every view is admin-equivalent and the Worker's rules are mirrored
// client-side: the stage gate via completionState(), owners-linking on 'won',
// and revision-conditional updates. Agent *management* (create/update/delete)
// is Worker-mode only — it writes auth.users, which the browser Supabase
// client cannot do.
//
// Field-length caps are enforced Worker-side; Supabase mode trims strings and
// validates the enum/date/number fields but otherwise trusts the same UI.

import { supabase } from '@/lib/supabase';
import { RestnestApiError, restnestAdminEnabled, restnestFetch } from '@/lib/restnest-admin';
import {
  CITY_OPTIONS,
  CLIENT_STATUSES,
  STAGES,
  completionState,
  parseWorkflow,
  stageById,
  stageIndex,
  type Workflow,
} from './steps';
import type {
  CrmActivity,
  CrmAgent,
  CrmAgentInput,
  CrmAgentPatch,
  CrmClient,
  CrmClientFilters,
  CrmClientInput,
  CrmClientListResult,
  CrmClientPatch,
  CrmNoteInput,
  CrmOverview,
  CrmPhotographer,
  CrmPhotographerInput,
  CrmPhotographerPatch,
  CrmRoutingResult,
} from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RawRow = Record<string, any>;

/** Mirrors NOTE_TYPES in worker/src/crm.mjs — keep in sync. */
const NOTE_TYPES = ['note', 'call', 'email', 'meeting'];

/** Mirrors CLIENT_WRITABLE_FIELDS in worker/src/crm.mjs — keep in sync. */
const CLIENT_PATCH_FIELDS = [
  'first_name', 'last_name', 'email', 'phone', 'address', 'property_type',
  'current_situation', 'main_goal', 'timing', 'personal_use', 'licensing_notes',
  'comments', 'next_action', 'closed_reason', 'signed_reference', 'source',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'city', 'proposal_status', 'proposal_sent', 'bedrooms', 'bathrooms', 'next_action_due',
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ============================================
// Errors
// ============================================

/** A write lost the revision race (Worker 409 / Supabase empty conditional update). */
export class CrmRevisionConflictError extends Error {
  constructor(message = 'This client changed elsewhere. Reload and try again.') {
    super(message);
    this.name = 'CrmRevisionConflictError';
  }
}

/** A forward stage move was blocked by the current stage's checklist. */
export class CrmStageIncompleteError extends Error {
  stageId: string;

  constructor(stageId: string) {
    super('Finish this stage\u2019s checklist before moving on.');
    this.name = 'CrmStageIncompleteError';
    this.stageId = stageId;
  }
}

/** The operation needs the Worker backend (agent management writes auth.users). */
export class CrmApiUnsupportedError extends Error {
  constructor(what: string) {
    super(`${what} is only available with the Worker backend.`);
    this.name = 'CrmApiUnsupportedError';
  }
}

export function crmErrorText(error: unknown): string {
  if (error instanceof RestnestApiError) return error.message || `Request failed (${error.status})`;
  if (error instanceof Error) return error.message;
  return 'Request failed';
}

/** True for session-level denials (the SPA's "no access" state), not row-level ones. */
export function isCrmAccessDenied(error: unknown): boolean {
  if (!(error instanceof RestnestApiError)) return false;
  return error.status === 401 || (error.status === 403 && error.message === 'no_crm_access');
}

function isConflict(error: unknown): boolean {
  return error instanceof RestnestApiError && error.status === 409;
}

function isNotFound(error: unknown): boolean {
  return error instanceof RestnestApiError && error.status === 404;
}

// ============================================
// Normalization (both modes converge on these)
// ============================================

function normalizeClient(row: RawRow | null | undefined): CrmClient | null {
  if (!row) return null;
  // Worker rows carry a parsed `workflow` plus the raw `workflow_json` string;
  // Supabase rows carry only the jsonb `workflow_json` object. parseWorkflow
  // accepts string, object and missing alike.
  const agentEmbed = row.crm_agents as { display_name?: string } | null | undefined;
  return {
    ...(row as unknown as CrmClient),
    agent_name: typeof row.agent_name === 'string' ? row.agent_name : (agentEmbed?.display_name ?? null),
    workflow: parseWorkflow(row.workflow ?? row.workflow_json),
    proposal_sent: Boolean(row.proposal_sent),
    revision: Number(row.revision) || 1,
  };
}

function normalizeAgent(row: RawRow): CrmAgent {
  // Worker mode: cities as json_group_array text (is_first_call 0/1).
  // Supabase mode: the embedded crm_agent_cities rows (is_first_call boolean).
  let cities: unknown = row.cities ?? row.crm_agent_cities ?? [];
  if (typeof cities === 'string') {
    try {
      cities = JSON.parse(cities);
    } catch {
      cities = [];
    }
  }
  const list = Array.isArray(cities) ? cities : [];
  return {
    id: String(row.id),
    user_id: String(row.user_id ?? ''),
    display_name: String(row.display_name ?? ''),
    email: String(row.email ?? ''),
    is_active: Boolean(row.is_active),
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
    cities: list.map((entry: RawRow) => ({
      city: String(entry?.city ?? ''),
      is_first_call: Boolean(entry?.is_first_call),
    })),
  };
}

// ============================================
// Supabase-mode helpers
// ============================================

function sb() {
  if (!supabase) throw new Error('No data backend is configured');
  return supabase;
}

function supabaseNowIso(): string {
  return new Date().toISOString();
}

/** Best-effort lifecycle audit row, mirroring the Worker (activity failures never fail the move). */
async function tryInsertCrmActivity(
  entityId: string,
  activityType: string,
  fields: { subject?: string | null } = {},
): Promise<void> {
  try {
    await insertCrmActivity(entityId, activityType, fields);
  } catch {
    // The Worker only runs activities when activityInsert() is ok; a failed
    // audit write must not surface as a failed stage/status change.
  }
}

async function insertCrmActivity(
  entityId: string,
  activityType: string,
  fields: {
    subject?: string | null;
    description?: string | null;
    notes?: string | null;
    direction?: string | null;
    durationMinutes?: number | null;
    followUpRequired?: boolean;
    followUpDate?: string | null;
  } = {},
): Promise<void> {
  const client = sb();
  const { data: auth } = await client.auth.getUser();
  const now = supabaseNowIso();
  const { error } = await client.from('activities').insert({
    id: crypto.randomUUID(),
    created_at: now,
    entity_type: 'crm_client',
    entity_id: entityId,
    activity_type: activityType,
    activity_date: now,
    subject: fields.subject ?? null,
    description: fields.description ?? null,
    notes: fields.notes ?? null,
    direction: fields.direction ?? null,
    duration_minutes: fields.durationMinutes ?? null,
    created_by: auth?.user?.id ?? null,
    is_follow_up_required: Boolean(fields.followUpRequired),
    follow_up_date: fields.followUpDate && DATE_RE.test(fields.followUpDate) ? fields.followUpDate : null,
    is_completed: false,
    completed_at: null,
  });
  if (error) throw new Error(error.message);
}

/** Mirrors markStageCompleted: stamp completed_at only when the stage entry exists. */
function stampStageCompleted(workflow: Workflow, stageId: string, nowIso: string): Workflow {
  const entry = workflow.stages?.[stageId];
  if (!entry) return workflow;
  return { stages: { ...workflow.stages, [stageId]: { ...entry, completed_at: nowIso } } };
}

/**
 * Mirrors sanitizeWorkflow (worker/src/crm-steps.mjs): keep only stages/tasks/
 * answers the pipeline defines, coerce done/confirmed to booleans, cap answer
 * values. The Worker sanitizes server-side; Supabase mode has no server, so the
 * SPA does it here before writing jsonb.
 */
function sanitizeWorkflowLocal(workflow: unknown): Workflow {
  const parsed = parseWorkflow(workflow);
  const stages: Workflow['stages'] = {};
  for (const stage of STAGES) {
    const entry = parsed.stages?.[stage.id];
    if (!entry || typeof entry !== 'object') continue;
    // The stored payload can predate the typed shape (done/confirmed as 0/1),
    // so compare loosely — same coercion the Worker's sanitizeWorkflow does.
    const tasks: Workflow['stages'][string]['tasks'] = {};
    for (const task of stage.tasks) {
      const item = entry.tasks?.[task.id] as { done?: boolean | number } | undefined;
      if (item && typeof item === 'object') tasks[task.id] = { done: item.done === true || item.done === 1 };
    }
    const answers: Workflow['stages'][string]['answers'] = {};
    for (const answer of stage.answers) {
      const item = entry.answers?.[answer.id] as { value?: string; confirmed?: boolean | number } | undefined;
      if (item && typeof item === 'object') {
        const value = typeof item.value === 'string' ? item.value.slice(0, 2000).trim() : '';
        answers[answer.id] = { value, confirmed: item.confirmed === true || item.confirmed === 1 };
      }
    }
    stages[stage.id] = { tasks, answers, completed_at: entry.completed_at ?? null };
  }
  return { stages };
}

/** Mirrors coerceClientField for the fields Supabase mode can receive from the UI. */
function coercePatchValue(name: string, value: unknown): unknown {
  if (name === 'city') {
    if (typeof value !== 'string' || !CITY_OPTIONS.includes(value.trim())) throw new Error('invalid_city');
    return value.trim();
  }
  if (name === 'proposal_sent') return Boolean(value);
  if (name === 'bedrooms' || name === 'bathrooms') {
    if (value === null || value === '' || value === undefined) return null;
    const n = name === 'bedrooms' ? Math.trunc(Number(value)) : Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error('invalid_number');
    return n;
  }
  if (name === 'next_action_due') {
    if (value === null || value === '' || value === undefined) return null;
    if (typeof value !== 'string' || !DATE_RE.test(value.trim())) throw new Error('invalid_date');
    return value.trim();
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || null; // empty strings become null everywhere, mirroring the Worker
  }
  return value ?? null;
}

async function supabaseCurrentUserId(): Promise<string | null> {
  const { data } = await sb().auth.getUser();
  return data?.user?.id ?? null;
}

// ============================================
// Clients — reads
// ============================================

async function supabaseListClients(filters: CrmClientFilters): Promise<CrmClientListResult> {
  const client = sb();
  const today = supabaseNowIso().slice(0, 10);
  const weekEnd = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  let query = client.from('crm_clients').select('*, crm_agents(display_name)', { count: 'exact' });
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.stage) query = query.eq('stage', filters.stage);
  if (filters.city) query = query.eq('city', filters.city);
  if (filters.agent_id) query = query.eq('agent_id', filters.agent_id);
  if (filters.routing) query = query.eq('routing_status', filters.routing);
  if (filters.q) {
    // Quoted or-filter values keep commas/spaces literal; double quotes are
    // stripped so they cannot break the filter syntax. (Worker mode escapes
    // LIKE wildcards properly; this is the Phase-1 parity approximation.)
    const q = filters.q.replace(/"/g, '');
    if (q) {
      query = query.or(
        `first_name.ilike."%${q}%",last_name.ilike."%${q}%",email.ilike."%${q}%",phone.ilike."%${q}%",address.ilike."%${q}%"`,
      );
    }
  }
  // Due buckets mirror listClientsQuery exactly: 'week' is today..weekEnd and
  // does NOT include overdue.
  if (filters.due === 'overdue') query = query.not('next_action_due', 'is', null).lt('next_action_due', today);
  else if (filters.due === 'today') query = query.eq('next_action_due', today);
  else if (filters.due === 'week') query = query.gte('next_action_due', today).lte('next_action_due', weekEnd);
  else if (filters.due === 'none') query = query.is('next_action_due', null);

  const order = filters.order ?? 'updated';
  if (order === 'due') {
    // SQLite sorts `(next_action_due IS NULL)` first, i.e. nulls last on ASC —
    // Postgres ASC is already NULLS LAST, so the orders agree.
    query = query.order('next_action_due', { ascending: true }).order('updated_at', { ascending: false });
  } else if (order === 'created') {
    query = query.order('created_at', { ascending: false });
  } else if (order === 'name') {
    query = query.order('first_name', { ascending: true }).order('last_name', { ascending: true });
  } else {
    query = query.order('updated_at', { ascending: false });
  }

  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  return { clients: (data ?? []).map((row: RawRow) => normalizeClient(row)!), total: count ?? 0 };
}

async function supabaseGetClient(id: string): Promise<CrmClient | null> {
  const { data, error } = await sb()
    .from('crm_clients')
    .select('*, crm_agents(display_name)')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return normalizeClient(data);
}

async function supabaseGetClientActivities(id: string): Promise<CrmActivity[]> {
  const { data, error } = await sb()
    .from('activities')
    .select('*')
    .eq('entity_type', 'crm_client')
    .eq('entity_id', id)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as CrmActivity[];
}

export async function listCrmClients(filters: CrmClientFilters = {}): Promise<CrmClientListResult> {
  if (!restnestAdminEnabled()) return supabaseListClients(filters);
  const qs = new URLSearchParams();
  if (filters.status) qs.set('status', filters.status);
  if (filters.stage) qs.set('stage', filters.stage);
  if (filters.city) qs.set('city', filters.city);
  if (filters.agent_id) qs.set('agent_id', filters.agent_id);
  if (filters.routing) qs.set('routing', filters.routing);
  if (filters.q) qs.set('q', filters.q);
  if (filters.due) qs.set('due', filters.due);
  if (filters.order) qs.set('order', filters.order);
  qs.set('limit', String(filters.limit ?? 50));
  if (filters.offset) qs.set('offset', String(filters.offset));
  const data = await restnestFetch<{ rows: RawRow[]; total: number }>(`/crm/clients?${qs.toString()}`);
  return { clients: (data.rows ?? []).map((row) => normalizeClient(row)!), total: data.total ?? 0 };
}

export async function getCrmClient(id: string): Promise<CrmClient | null> {
  if (!restnestAdminEnabled()) return supabaseGetClient(id);
  try {
    const data = await restnestFetch<{ client: RawRow | null }>(`/crm/clients/${encodeURIComponent(id)}`);
    return normalizeClient(data.client);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

export async function getCrmClientActivities(id: string): Promise<CrmActivity[]> {
  if (!restnestAdminEnabled()) return supabaseGetClientActivities(id);
  try {
    const data = await restnestFetch<{ activities: CrmActivity[] }>(`/crm/clients/${encodeURIComponent(id)}/activities`);
    return data.activities ?? [];
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
}

// ============================================
// Clients — writes
// ============================================

async function supabaseCreateClient(input: CrmClientInput): Promise<CrmClient> {
  const client = sb();
  const city = input.city || 'Other';
  let agentId: string | null = null;
  let routingStatus = 'needs_assignment';
  if (input.agent_id) {
    const { data: agent } = await client.from('crm_agents').select('id').eq('id', input.agent_id).eq('is_active', true).maybeSingle();
    if (agent) {
      agentId = agent.id;
      routingStatus = 'city_assigned';
    }
  }
  if (!agentId) {
    // First-call routing, mirroring firstCallAgentQuery + routeForCity.
    const { data: firstCall } = await client
      .from('crm_agent_cities')
      .select('agent_id, crm_agents(is_active)')
      .eq('city', city)
      .eq('is_first_call', true)
      .maybeSingle();
    const embedded = firstCall?.crm_agents as { is_active?: boolean } | null | undefined;
    if (firstCall?.agent_id && embedded?.is_active) {
      agentId = firstCall.agent_id;
      routingStatus = 'city_assigned';
    }
  }
  const row: RawRow = {
    first_name: input.first_name,
    last_name: input.last_name ?? null,
    email: input.email ?? null,
    phone: input.phone ?? null,
    address: input.address ?? null,
    city,
    property_type: input.property_type ?? null,
    bedrooms: input.bedrooms ?? null,
    bathrooms: input.bathrooms ?? null,
    current_situation: input.current_situation ?? null,
    main_goal: input.main_goal ?? null,
    timing: input.timing ?? null,
    personal_use: input.personal_use ?? null,
    licensing_notes: input.licensing_notes ?? null,
    comments: input.comments ?? null,
    routing_status: routingStatus,
    agent_id: agentId,
    source: 'manual',
    created_by: await supabaseCurrentUserId(),
  };
  const { data, error } = await client.from('crm_clients').insert(row).select('*, crm_agents(display_name)').single();
  if (error) throw new Error(error.message);
  return normalizeClient(data)!;
}

async function supabaseUpdateClient(id: string, patch: CrmClientPatch): Promise<CrmClient> {
  const client = sb();
  const expectedRevision = Number(patch.revision);
  if (!Number.isFinite(expectedRevision)) throw new Error('revision_required');
  const updates: RawRow = {};
  for (const [name, value] of Object.entries(patch)) {
    if (name === 'revision' || name === 'agent_id') continue; // reassignment is Worker-mode-only
    if (!CLIENT_PATCH_FIELDS.includes(name)) continue; // silent-skip contract
    updates[name] = coercePatchValue(name, value);
  }
  if (Object.keys(updates).length === 0) throw new Error('no_fields_provided');
  const { data, error } = await client
    .from('crm_clients')
    .update({ ...updates, revision: expectedRevision + 1 })
    .eq('id', id)
    .eq('revision', expectedRevision)
    .select('*, crm_agents(display_name)')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) {
    const { data: fresh } = await client.from('crm_clients').select('id').eq('id', id).maybeSingle();
    if (!fresh) throw new Error('not_found');
    throw new CrmRevisionConflictError();
  }
  return normalizeClient(data)!;
}

async function supabaseSaveWorkflow(id: string, workflow: Workflow, revision: number): Promise<CrmClient> {
  const client = sb();
  const { data, error } = await client
    .from('crm_clients')
    .update({ workflow_json: sanitizeWorkflowLocal(workflow), revision: revision + 1 })
    .eq('id', id)
    .eq('revision', revision)
    .select('*, crm_agents(display_name)')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new CrmRevisionConflictError();
  return normalizeClient(data)!;
}

async function supabaseChangeStage(id: string, targetStage: string): Promise<CrmClient> {
  const client = sb();
  const current = await supabaseGetClient(id);
  if (!current) throw new Error('not_found');
  if (current.status === 'closed') throw new Error('client_closed');
  const target = stageById(targetStage);
  if (!target) throw new Error('unknown_stage');
  if (targetStage === current.stage) return current; // noop, mirroring planStageChange

  const fromIndex = stageIndex(current.stage);
  const toIndex = stageIndex(targetStage);
  const now = supabaseNowIso();
  let workflow = current.workflow;
  if (toIndex > fromIndex) {
    // Forward moves are gated by the CURRENT stage's checklist — the client-side
    // mirror of the Worker's completionGate(). Supabase mode has no agent
    // identity (everyone here is admin-equivalent), so the gate is the only
    // planStageChange rule that needs reproducing.
    const currentStage = stageById(current.stage);
    if (!currentStage) throw new Error('unknown_stage');
    const gate = completionState(currentStage, workflow);
    if (!gate.complete) throw new CrmStageIncompleteError(current.stage);
    workflow = stampStageCompleted(workflow, current.stage, now);
  }

  const { data, error } = await client
    .from('crm_clients')
    .update({ stage: targetStage, workflow_json: workflow, revision: current.revision + 1 })
    .eq('id', id)
    .eq('revision', current.revision)
    .select('*, crm_agents(display_name)')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new CrmRevisionConflictError();
  await tryInsertCrmActivity(id, 'crm_stage_changed', { subject: `Stage ${current.stage} → ${targetStage}` });
  return normalizeClient(data)!;
}

async function supabaseAddNote(id: string, note: CrmNoteInput): Promise<void> {
  const type = note.type ?? 'note';
  if (!NOTE_TYPES.includes(type)) throw new Error('invalid_type');
  const subject = (note.subject ?? '').trim().slice(0, 200);
  const notes = (note.notes ?? '').trim();
  if (!subject && !notes) throw new Error('missing_content');
  const duration =
    note.duration_minutes !== undefined && note.duration_minutes !== null && Number.isFinite(Number(note.duration_minutes)) && Number(note.duration_minutes) > 0
      ? Math.trunc(Number(note.duration_minutes))
      : null;
  await insertCrmActivity(id, type, {
    subject: subject || null,
    notes: notes || null,
    direction: note.direction ?? null,
    durationMinutes: duration,
    followUpRequired: Boolean(note.follow_up_required),
    followUpDate: note.follow_up_date ?? null,
  });
  // A follow-up date on the note also drives the client's next_action_due.
  if (note.follow_up_required && note.follow_up_date && DATE_RE.test(note.follow_up_date)) {
    await sb().from('crm_clients').update({ next_action_due: note.follow_up_date }).eq('id', id);
  }
}

async function supabaseChangeStatus(id: string, targetStatus: string, closedReason?: string | null): Promise<CrmClient> {
  const client = sb();
  const current = await supabaseGetClient(id);
  if (!current) throw new Error('not_found');
  if (!(CLIENT_STATUSES as readonly string[]).includes(targetStatus)) throw new Error('unknown_status');
  const reason = typeof closedReason === 'string' ? closedReason.trim() : '';
  if (targetStatus === 'closed' && !reason) throw new Error('closed_reason_required');
  const now = supabaseNowIso();

  // Owners-link, mirroring planOwnersLink + the handler's create/link/skip.
  let ownerId = current.owner_id;
  if (targetStatus === 'won' && !ownerId) {
    const email = (current.email ?? '').trim();
    if (!email) {
      await tryInsertCrmActivity(id, 'note', { subject: 'Signed without an email — no owners row created' });
    } else {
      const { data: existingOwner } = await client
        .from('owners')
        .select('id')
        .ilike('email', email)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (existingOwner) {
        ownerId = existingOwner.id;
      } else {
        await client.from('owners').upsert(
          {
            first_name: current.first_name?.trim() || 'Owner',
            last_name: current.last_name?.trim() ?? '',
            email,
            phone: current.phone?.trim() || null,
            city: current.city || null,
            status: 'prospect',
            notes: 'Created automatically from Owner CRM signing',
            date_added: now.slice(0, 10),
          },
          { onConflict: 'email', ignoreDuplicates: true },
        );
        const { data: created } = await client
          .from('owners')
          .select('id')
          .ilike('email', email)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (!created) throw new Error('owners_link_failed');
        ownerId = created.id;
      }
    }
  }

  const patch: RawRow = { status: targetStatus, revision: current.revision + 1 };
  if (targetStatus === 'won') {
    patch.owner_id = ownerId;
    patch.signed_at = current.signed_at ?? now;
    patch.closed_reason = null;
  } else if (targetStatus === 'closed') {
    patch.closed_reason = reason;
  } else {
    patch.closed_reason = null;
  }
  const { data, error } = await client
    .from('crm_clients')
    .update(patch)
    .eq('id', id)
    .eq('revision', current.revision)
    .select('*, crm_agents(display_name)')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new CrmRevisionConflictError();

  await tryInsertCrmActivity(id, 'crm_status_changed', { subject: `Status ${current.status} → ${targetStatus}` });
  if (targetStatus === 'won') {
    await tryInsertCrmActivity(id, 'crm_signed', { subject: ownerId ? 'Signed — owners row linked' : 'Signed' });
  }
  return normalizeClient(data)!;
}

export async function createCrmClient(input: CrmClientInput): Promise<CrmClient> {
  if (!restnestAdminEnabled()) return supabaseCreateClient(input);
  const data = await restnestFetch<{ client: RawRow }>('/crm/clients', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return normalizeClient(data.client)!;
}

export async function updateCrmClient(id: string, patch: CrmClientPatch): Promise<CrmClient> {
  if (!restnestAdminEnabled()) return supabaseUpdateClient(id, patch);
  try {
    const data = await restnestFetch<{ client: RawRow }>(`/crm/clients/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return normalizeClient(data.client)!;
  } catch (error) {
    if (isConflict(error)) throw new CrmRevisionConflictError();
    throw error;
  }
}

export async function saveCrmWorkflow(id: string, workflow: Workflow, revision: number): Promise<CrmClient> {
  if (!restnestAdminEnabled()) return supabaseSaveWorkflow(id, workflow, revision);
  try {
    const data = await restnestFetch<{ client: RawRow }>(`/crm/clients/${encodeURIComponent(id)}/workflow`, {
      method: 'PUT',
      body: JSON.stringify({ workflow, revision }),
    });
    return normalizeClient(data.client)!;
  } catch (error) {
    if (isConflict(error)) throw new CrmRevisionConflictError();
    throw error;
  }
}

export async function changeCrmStage(id: string, stage: string): Promise<CrmClient> {
  if (!restnestAdminEnabled()) return supabaseChangeStage(id, stage);
  try {
    const data = await restnestFetch<{ client: RawRow }>(`/crm/clients/${encodeURIComponent(id)}/stage`, {
      method: 'POST',
      body: JSON.stringify({ stage }),
    });
    return normalizeClient(data.client)!;
  } catch (error) {
    if (error instanceof RestnestApiError && error.status === 422 && error.message.includes('stage_not_complete')) {
      throw new CrmStageIncompleteError(stage);
    }
    throw error;
  }
}

export async function addCrmNote(id: string, note: CrmNoteInput): Promise<void> {
  if (!restnestAdminEnabled()) return supabaseAddNote(id, note);
  await restnestFetch<{ ok: boolean }>(`/crm/clients/${encodeURIComponent(id)}/notes`, {
    method: 'POST',
    body: JSON.stringify(note),
  });
}

export async function changeCrmStatus(id: string, status: string, closedReason?: string | null): Promise<CrmClient> {
  if (!restnestAdminEnabled()) return supabaseChangeStatus(id, status, closedReason);
  const data = await restnestFetch<{ client: RawRow }>(`/crm/clients/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    body: JSON.stringify({ status, closed_reason: closedReason ?? null }),
  });
  return normalizeClient(data.client)!;
}

// ============================================
// Agents (admin) — Phase 1: list works in both modes, management is Worker-only
// ============================================

async function supabaseListAgents(): Promise<CrmAgent[]> {
  const { data, error } = await sb()
    .from('crm_agents')
    .select('*, crm_agent_cities(city, is_first_call)')
    .order('display_name');
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: RawRow) => normalizeAgent(row));
}

export async function listCrmAgents(): Promise<CrmAgent[]> {
  if (!restnestAdminEnabled()) return supabaseListAgents();
  const data = await restnestFetch<{ agents: RawRow[] }>('/admin/crm/agents');
  return (data.agents ?? []).map((row) => normalizeAgent(row));
}

export async function createCrmAgent(input: CrmAgentInput): Promise<CrmAgent> {
  if (!restnestAdminEnabled()) throw new CrmApiUnsupportedError('Creating agents');
  const data = await restnestFetch<{ agent: RawRow }>('/admin/crm/agents', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return normalizeAgent(data.agent);
}

export async function updateCrmAgent(id: string, patch: CrmAgentPatch): Promise<CrmAgent> {
  if (!restnestAdminEnabled()) throw new CrmApiUnsupportedError('Updating agents');
  const data = await restnestFetch<{ agent: RawRow }>(`/admin/crm/agents/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return normalizeAgent(data.agent);
}

export async function deleteCrmAgent(id: string): Promise<void> {
  if (!restnestAdminEnabled()) throw new CrmApiUnsupportedError('Deleting agents');
  await restnestFetch<{ ok: boolean }>(`/admin/crm/agents/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ============================================
// Routing (admin)
// ============================================

async function supabaseGetRouting(): Promise<CrmRoutingResult> {
  const client = sb();
  const cities: CrmRoutingResult['cities'] = {};
  for (const option of CITY_OPTIONS) {
    cities[option] = { first_call_agent_id: null, first_call_agent_name: null, first_call_agent_email: null, needs_assignment: 0 };
  }
  const { data: firstCalls, error } = await client
    .from('crm_agent_cities')
    .select('city, agent_id, crm_agents(display_name, email, is_active)')
    .eq('is_first_call', true);
  if (error) throw new Error(error.message);
  for (const row of firstCalls ?? []) {
    const agent = row.crm_agents as { display_name?: string; email?: string; is_active?: boolean } | null;
    if (cities[row.city] && agent?.is_active !== false) {
      cities[row.city] = {
        first_call_agent_id: row.agent_id,
        first_call_agent_name: agent?.display_name ?? null,
        first_call_agent_email: agent?.email ?? null,
        needs_assignment: 0,
      };
    }
  }
  const { data: queue } = await client.from('crm_clients').select('city').eq('routing_status', 'needs_assignment');
  for (const row of queue ?? []) {
    if (cities[row.city]) cities[row.city].needs_assignment += 1;
  }
  const { data: unassigned, error: queueError } = await client
    .from('crm_clients')
    .select('id, first_name, last_name, city, created_at')
    .eq('routing_status', 'needs_assignment')
    .order('created_at', { ascending: true })
    .limit(100);
  if (queueError) throw new Error(queueError.message);
  return { cities, needs_assignment: (unassigned ?? []) as CrmRoutingResult['needs_assignment'] };
}

async function supabaseSetRouting(city: string, agentId: string | null): Promise<void> {
  const client = sb();
  if (!CITY_OPTIONS.includes(city)) throw new Error('invalid_city');
  await client.from('crm_agent_cities').update({ is_first_call: false }).eq('city', city);
  if (!agentId) return;
  const { data: agent } = await client.from('crm_agents').select('id').eq('id', agentId).eq('is_active', true).maybeSingle();
  if (!agent) throw new Error('agent_not_found');
  const { data: covers } = await client.from('crm_agent_cities').select('agent_id').eq('agent_id', agentId).eq('city', city).maybeSingle();
  if (!covers) throw new Error('agent_city_mismatch');
  await client.from('crm_agent_cities').update({ is_first_call: true }).eq('agent_id', agentId).eq('city', city);
  await client
    .from('crm_clients')
    .update({ agent_id: agentId, routing_status: 'city_assigned' })
    .eq('city', city)
    .eq('routing_status', 'needs_assignment');
}

export async function getCrmRouting(): Promise<CrmRoutingResult> {
  if (!restnestAdminEnabled()) return supabaseGetRouting();
  return restnestFetch<CrmRoutingResult>('/admin/crm/routing');
}

export async function setCrmRouting(city: string, agentId: string | null): Promise<void> {
  if (!restnestAdminEnabled()) return supabaseSetRouting(city, agentId);
  await restnestFetch<{ ok: boolean }>(`/admin/crm/routing/${encodeURIComponent(city)}`, {
    method: 'PUT',
    body: JSON.stringify({ agent_id: agentId ?? '' }),
  });
}
// ============================================
// Sales overview + photographer directory
// ============================================

/**
 * The Sales overview is a Worker-mode surface: every number on it comes from
 * buildOverview() in worker/src/crm.mjs, which is where the definitions are tested.
 * Supabase mode refuses rather than growing a second aggregation that could
 * disagree with the first — the same call already made for agent management.
 */
export async function getCrmOverview(options: { city?: string | null } = {}): Promise<CrmOverview> {
  if (!restnestAdminEnabled()) throw new CrmApiUnsupportedError('The Sales overview');
  const query = options.city ? `?city=${encodeURIComponent(options.city)}` : '';
  return restnestFetch<CrmOverview>(`/crm/overview${query}`);
}

function normalizePhotographer(row: RawRow): CrmPhotographer {
  // Worker mode: `cities` is JSON text of a string array (photographerRowToApi
  // parses it, but an older row may still arrive raw). Supabase mode would embed
  // rows — there are none, since 0013 is D1-only.
  let cities: unknown = row.cities ?? [];
  if (typeof cities === 'string') {
    try {
      cities = JSON.parse(cities);
    } catch {
      cities = [];
    }
  }
  const list = Array.isArray(cities) ? cities : [];
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    email: row.email ?? null,
    phone: row.phone ?? null,
    cities: list.map((entry: RawRow | string) => String(typeof entry === 'string' ? entry : entry?.city ?? '')).filter(Boolean),
    notes: row.notes ?? null,
    is_active: Boolean(Number(row.is_active ?? 1)),
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
  };
}

/** The directory an agent sees when arranging a shoot (active rows only). */
export async function listCrmPhotographers(city?: string | null): Promise<CrmPhotographer[]> {
  if (!restnestAdminEnabled()) throw new CrmApiUnsupportedError('The photographer directory');
  const query = city ? `?city=${encodeURIComponent(city)}` : '';
  const data = await restnestFetch<{ photographers: RawRow[] }>(`/crm/photographers${query}`);
  return (data.photographers ?? []).map((row) => normalizePhotographer(row));
}

/** The full directory, retired rows included (Team view). */
export async function listAdminCrmPhotographers(): Promise<CrmPhotographer[]> {
  if (!restnestAdminEnabled()) throw new CrmApiUnsupportedError('The photographer directory');
  const data = await restnestFetch<{ photographers: RawRow[] }>('/admin/crm/photographers');
  return (data.photographers ?? []).map((row) => normalizePhotographer(row));
}

export async function createCrmPhotographer(input: CrmPhotographerInput): Promise<CrmPhotographer> {
  if (!restnestAdminEnabled()) throw new CrmApiUnsupportedError('Creating photographers');
  const data = await restnestFetch<{ photographer: RawRow }>('/admin/crm/photographers', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return normalizePhotographer(data.photographer);
}

export async function updateCrmPhotographer(id: string, patch: CrmPhotographerPatch): Promise<CrmPhotographer> {
  if (!restnestAdminEnabled()) throw new CrmApiUnsupportedError('Updating photographers');
  const data = await restnestFetch<{ photographer: RawRow }>(`/admin/crm/photographers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return normalizePhotographer(data.photographer);
}

export async function deleteCrmPhotographer(id: string): Promise<void> {
  if (!restnestAdminEnabled()) throw new CrmApiUnsupportedError('Deleting photographers');
  await restnestFetch<{ ok: boolean }>(`/admin/crm/photographers/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
