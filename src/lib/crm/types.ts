// Owner CRM types (Phase 1).
//
// Shapes mirror the Worker's normalized API rows (clientRowToApi in
// worker/src/crm.mjs) and the Supabase table shapes, so one set of UI types
// serves both backends. normalizeClient()/normalizeAgent() in ./api.ts bridge
// the dialect differences (workflow_json string vs jsonb object, INTEGER vs
// boolean, D1's json_group_array cities text vs Supabase's embedded rows).

import type { Workflow } from './steps';

/** One crm_clients row, normalized: workflow parsed, booleans real, revision numeric. */
export interface CrmClient {
  id: string;
  created_at: string;
  updated_at: string;
  /** Optimistic-concurrency token; every write sends it and gets a new one back. */
  revision: number;

  // Contact
  first_name: string;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string;

  // Enquiry answers (public /owners form or manual entry)
  property_type: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  current_situation: string | null;
  main_goal: string | null;
  timing: string | null;
  personal_use: string | null;
  licensing_notes: string | null;
  comments: string | null;

  // Pipeline
  stage: string;
  status: string;
  /** Parsed workflow_json — per-stage checklist/answer progress. */
  workflow: Workflow;
  /** 'city_assigned' | 'needs_assignment' */
  routing_status: string;
  agent_id: string | null;
  /** Agent display_name via LEFT JOIN (Worker mode; Supabase mode leaves it null). */
  agent_name?: string | null;
  created_by: string | null;

  // Proposal state (recorded by the agent; the PDF lives outside the CRM)
  proposal_sent: boolean;
  proposal_status: string | null;

  // Follow-up / closure / signing
  next_action: string | null;
  next_action_due: string | null;
  closed_reason: string | null;
  signed_reference: string | null;
  signed_at: string | null;

  // Source
  source: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_term: string | null;
  utm_content: string | null;

  // Set when status becomes 'won' (links the owners table)
  owner_id: string | null;
}

/** Filters accepted by GET /crm/clients (Worker mode) and mirrored in Supabase mode. */
export interface CrmClientFilters {
  status?: string;
  stage?: string;
  city?: string;
  agent_id?: string;
  routing?: string;
  q?: string;
  due?: 'overdue' | 'today' | 'week' | 'none';
  order?: 'due' | 'created' | 'name' | 'updated';
  limit?: number;
  offset?: number;
}

export interface CrmClientListResult {
  clients: CrmClient[];
  total: number;
}

/** Manual-add / edit-dialog payload (field whitelist matches the Worker's coercion). */
export interface CrmClientInput {
  first_name: string;
  last_name?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string;
  property_type?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  current_situation?: string | null;
  main_goal?: string | null;
  timing?: string | null;
  personal_use?: string | null;
  licensing_notes?: string | null;
  comments?: string | null;
  proposal_status?: string | null;
  proposal_sent?: boolean;
  next_action_due?: string | null;
  /** Admin-only reassignment on create; agents self-assign server-side. */
  agent_id?: string;
}

/** PATCH payload: the revision the client was read at, plus whitelisted fields. */
export interface CrmClientPatch {
  revision: number;
  [field: string]: unknown;
}

export interface CrmAgentCity {
  city: string;
  is_first_call: boolean;
}

export interface CrmAgent {
  id: string;
  user_id: string;
  display_name: string;
  email: string;
  is_active: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  cities: CrmAgentCity[];
}

export interface CrmAgentInput {
  email: string;
  display_name: string;
  cities: CrmAgentCity[];
  is_active?: boolean;
  password?: string | null;
}

export interface CrmAgentPatch {
  display_name?: string;
  is_active?: boolean;
  cities?: CrmAgentCity[];
}

/** Note types the /notes endpoint accepts (NOTE_TYPES in crm.mjs). */
export type CrmNoteType = 'note' | 'call' | 'email' | 'meeting';

export interface CrmNoteInput {
  type?: CrmNoteType;
  subject?: string;
  notes?: string;
  direction?: string | null;
  duration_minutes?: number | null;
  follow_up_required?: boolean;
  /** YYYY-MM-DD; also drives the client's next_action_due server-side. */
  follow_up_date?: string | null;
}

/** An activities row with entity_type='crm_client' (notes + CRM lifecycle events). */
export interface CrmActivity {
  id: string;
  created_at: string;
  entity_type: string;
  entity_id: string;
  activity_type: string;
  activity_date?: string | null;
  subject?: string | null;
  description?: string | null;
  notes?: string | null;
  direction?: string | null;
  duration_minutes?: number | null;
  created_by?: string | null;
  /** D1 returns 0/1, Supabase returns true/false. */
  is_follow_up_required?: boolean | number | null;
  follow_up_date?: string | null;
  is_completed?: boolean | number | null;
  completed_at?: string | null;
  attachments?: string[] | null;
}

/** One city's entry in GET /admin/crm/routing. */
export interface CrmRoutingCity {
  first_call_agent_id: string | null;
  first_call_agent_name: string | null;
  first_call_agent_email: string | null;
  needs_assignment: number;
}

export interface CrmRoutingResult {
  cities: Record<string, CrmRoutingCity>;
  needs_assignment: {
    id: string;
    first_name: string;
    last_name: string | null;
    city: string;
    created_at: string;
  }[];
}
/**
 * GET /crm/overview (Worker mode only — the aggregation lives in
 * worker/src/crm.mjs buildOverview, and this is its shape, not a second
 * implementation of it).
 */
export interface CrmOverviewAgent {
  id: string;
  display_name: string;
  email: string | null;
  cities: string[];
  in_progress: number;
  signed: number;
  overdue: number;
  upcoming: number;
  latest: {
    id: string;
    client_id: string | null;
    client_name: string | null;
    type: string;
    subject: string | null;
    created_at: string | null;
  } | null;
  next_client: { id: string; name: string; stage: string; due: string | null }[];
}

export interface CrmOverviewClientRef {
  id: string;
  name: string;
  city: string;
  agent_name: string | null;
  stage: string;
  next_action: string | null;
  due: string | null;
  bucket: 'overdue' | 'today' | 'week' | 'none';
}

export interface CrmOverviewStageCount {
  id: string;
  count: number;
}

export interface CrmOverview {
  total_clients: number;
  capped: boolean;
  today: string;
  /** The city the numbers were cut for, or null for the whole team. */
  city: string | null;
  metrics: {
    working_toward_sale: number;
    proposals_with_owners: number;
    signed_clients: number;
    signed_launching: number;
    signed_live: number;
    overdue_follow_ups: number;
  };
  needs_attention: CrmOverviewClientRef[];
  attention_total: number;
  pipeline: {
    stages: CrmOverviewStageCount[];
    with_preparer: number;
    ready_to_send: number;
    decisions: number;
    won: number;
    /** 0-100, or null when nobody has reached a decision yet. */
    close_rate: number | null;
  };
  launch: CrmOverviewStageCount[];
  agents: CrmOverviewAgent[];
  activity: {
    id: string;
    client_id: string | null;
    client_name: string;
    city: string | null;
    agent_name: string | null;
    type: string;
    subject: string | null;
    description: string | null;
    created_at: string | null;
  }[];
  sources: { source: string; count: number }[];
  by_city: Record<string, {
    total: number;
    working_toward_sale: number;
    proposals_with_owners: number;
    signed_clients: number;
    overdue_follow_ups: number;
  }>;
}

/** A crm_photographers row (Team view directory; Worker mode only — 0013 is a D1 migration). */
export interface CrmPhotographer {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  cities: string[];
  notes: string | null;
  is_active: boolean;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface CrmPhotographerInput {
  name: string;
  email?: string | null;
  phone?: string | null;
  cities?: string[];
  notes?: string | null;
  is_active?: boolean;
}

export interface CrmPhotographerPatch {
  name?: string;
  email?: string | null;
  phone?: string | null;
  cities?: string[];
  notes?: string | null;
  is_active?: boolean;
}
