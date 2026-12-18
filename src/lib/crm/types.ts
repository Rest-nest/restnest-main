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