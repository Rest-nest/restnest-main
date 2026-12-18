/**
 * Types for crm.mjs, the pure rules module behind /crm/* and the public
 * owner-enquiry endpoint.
 *
 * The module stays plain JavaScript so scripts/crm.test.mjs can import and run
 * it under `node --test` with no build step. This file declares the contract
 * at the boundary so index.ts handlers stay checked, and crm.test.mjs asserts
 * every name exported here exists on the real module.
 */

export interface Actor {
  isAdmin: boolean
  agentId: string | null
  cities: string[]
}

/** A stored crm_clients row, as the handlers read it. */
export interface ClientRow {
  id: string
  first_name: string
  last_name: string | null
  email: string | null
  phone: string | null
  address: string | null
  city: string
  stage: string
  status: string
  workflow_json: string
  routing_status: string
  agent_id: string | null
  owner_id: string | null
  revision: number
  [key: string]: unknown
}

export interface GateMissing {
  tasks: string[]
  answers: string[]
}

export type StagePlan =
  | { ok: true; stage: string; noop?: boolean; direction?: 'forward' | 'backward'; claim?: boolean }
  | { ok: false; error: string; missing?: GateMissing; stage?: string }

export interface OwnersLinkPlan {
  action: 'link' | 'create' | 'skip'
  owner_id?: string
  owner?: Record<string, unknown>
  reason?: string
}

export type StatusPlan =
  | { ok: true; status: string; closedReason: string | null; ownersLink?: OwnersLinkPlan }
  | { ok: false; error: string }

export interface Statement {
  sql: string
  params: unknown[]
}

export interface PatchPlan {
  ok: boolean
  sql?: string
  params?: unknown[]
  fields?: string[]
  error?: string
  field?: string
}

export interface ListQuery {
  sql: string
  params: unknown[]
  countSql: string
  countParams: unknown[]
}

export interface CoerceResult {
  ok: boolean
  value?: unknown
  error?: string
  field?: string
}

export interface EnquiryResult {
  ok: boolean
  values?: Record<string, unknown>
  error?: string
  field?: string
}

export interface AgentBodyResult {
  ok: boolean
  values?: {
    email: string
    display_name: string
    cities: { city: string; is_first_call: boolean }[]
    is_active: boolean
    password: string | null
  }
  error?: string
}

export interface ActivityResult {
  ok: boolean
  sql?: string
  params?: unknown[]
  error?: string
}

export declare const EMAIL_RE: RegExp
export declare const CRM_LIMITS: Record<string, number>
export declare const CRM_ACTIVITY_TYPES: string[]
export declare const NOTE_TYPES: string[]
export declare const PROPOSAL_STATUSES: string[]
export declare const CITY_OPTIONS: string[]
export declare const GOAL_OPTIONS: string[]
export declare const PROPERTY_TYPE_OPTIONS: string[]
export declare const SITUATION_OPTIONS: string[]
export declare const TIMING_OPTIONS: string[]
export declare const STATUS_OPTIONS: string[]

export declare function coerceClientField(name: string, value: unknown): CoerceResult
export declare const CLIENT_WRITABLE_FIELDS: string[]
export declare function coerceClientFields(body: Record<string, unknown>): { ok: boolean; updates?: Record<string, unknown>; error?: string; field?: string }
export declare function clientPatchStatement(body: Record<string, unknown>, id: string, expectedRevision: number, nowIso: string): PatchPlan
export declare function clientInsertStatement(options: {
  id: string
  values: Record<string, unknown>
  now: string
  routingStatus?: string
  agentId?: string | null
  createdBy?: string | null
  source?: string
  stage?: string
  status?: string
}): { ok: boolean; sql?: string; params?: unknown[]; error?: string }
export declare function clientScopeClause(actor: Actor | null | undefined): { clause: string; params: unknown[] }
export declare function listClientsQuery(options: {
  filters?: Record<string, unknown>
  scope: { clause: string; params: unknown[] }
  order?: string
  limit?: number
  offset?: number
  today: string
  weekEnd: string
}): ListQuery
export declare function firstCallAgentQuery(city: string): Statement
export declare function routeForCity(firstCallRow: { id: string } | null | undefined): { agentId: string | null; routingStatus: string }
export declare function setFirstCallStatements(city: string, agentId: string | null, nowIso: string): Statement[]
export declare function planStageChange(options: { client: ClientRow; targetStage: string; actor: Actor }): StagePlan
export declare function planStatusChange(options: {
  client: ClientRow
  targetStatus: string
  closedReason?: string | null
  existingOwner?: { id: string } | null
  nowIso: string
}): StatusPlan
export declare function planOwnersLink(client: ClientRow, existingOwner: { id: string } | null | undefined, nowIso: string): OwnersLinkPlan
export declare function ownersInsertStatement(owner: Record<string, unknown>): Statement
export declare function ownerByEmailQuery(email: string): Statement
export declare function activityInsert(input: {
  id?: string | null
  entityType?: string
  entityId?: string | null
  activityType?: string
  subject?: string | null
  description?: string | null
  notes?: string | null
  direction?: string | null
  durationMinutes?: number | string | null
  createdBy?: string | null
  followUpRequired?: boolean
  followUpDate?: string | null
  now?: string
}): ActivityResult
export declare function splitName(fullName: string): { first: string; last: string | null }
export declare function isHoneypotFilled(value: unknown): boolean
export declare function validateOwnerEnquiry(body: Record<string, unknown>): EnquiryResult
export declare function validateAgentBody(body: Record<string, unknown>): AgentBodyResult
export declare function clientRowToApi(row: Record<string, unknown> | null): Record<string, unknown> | null
export declare function crmAgentQuery(userId: string): Statement
export declare function agentCitiesQuery(agentId: string): Statement
export declare function agentListQuery(): Statement
export declare function markStageCompleted(workflowJson: unknown, stageId: string, nowIso: string): unknown
export declare function completionGate(stageId: string, workflowJson: unknown): { ok: boolean; missing: GateMissing; error?: string }
export declare function stageById(id: string): unknown
export declare function stageIndex(id: string): number