/**
 * Types for crm-steps.mjs, the pure pipeline-rules module behind /crm/*.
 *
 * The module stays plain JavaScript so scripts/crm-steps.test.mjs can import
 * and run it under `node --test` with no build step. This file declares the
 * contract at the boundary so index.ts handlers stay checked, and the steps
 * test asserts every name exported here exists on the real module.
 *
 * The canonical definition is src/lib/crm/pipeline.json, imported by both this
 * module (bundled by wrangler) and the SPA's src/lib/crm/steps.ts.
 */

export interface PipelineTask {
  id: string
  label: string
  required: boolean
}

export interface PipelineAnswer {
  id: string
  label: string
  hint: string
  required: boolean
}

export interface StageFaq {
  q: string
  a: string
}

export interface PipelineStage {
  id: string
  phase: 1 | 2
  title: string
  short: string
  goal: string
  workTitle: string
  workHint: string
  actions: string[]
  scriptLabel: string
  script: string
  done: string
  nextAction: string
  faq: StageFaq[]
  tasks: PipelineTask[]
  answers: PipelineAnswer[]
}

export interface Pipeline {
  version: number
  cities: string[]
  propertyTypes: string[]
  situations: string[]
  goals: string[]
  timings: string[]
  stages: PipelineStage[]
}

export interface WorkflowTaskEntry {
  done: boolean
}

export interface WorkflowAnswerEntry {
  value: string
  confirmed: boolean
}

export interface WorkflowStageEntry {
  tasks: Record<string, WorkflowTaskEntry>
  answers: Record<string, WorkflowAnswerEntry>
  completed_at: string | null
}

/** Sanitized workflow_json: only stage/ids from the definition survive. */
export interface Workflow {
  stages: Record<string, WorkflowStageEntry>
}

export interface GateMissing {
  tasks: string[]
  answers: string[]
}

export interface GateResult {
  ok: boolean
  missing: GateMissing
  /** Present (and ok=false) only for an unknown stage id. */
  error?: 'unknown_stage'
}

export declare const PIPELINE_VERSION: number
export declare const STAGE_ORDER: string[]
export declare const PHASE_1_STAGES: string[]
export declare const VISIBLE_STAGES: string[]
export declare const CITY_OPTIONS: string[]
export declare const PROPERTY_TYPE_OPTIONS: string[]
export declare const SITUATION_OPTIONS: string[]
export declare const GOAL_OPTIONS: string[]
export declare const TIMING_OPTIONS: string[]
export declare const STATUS_OPTIONS: string[]
export declare const PIPELINE: Pipeline

export declare function stageById(id: string): PipelineStage | null
export declare function stageIndex(id: string): number
export declare function nextStageId(id: string): string | null
export declare function prevStageId(id: string): string | null
export declare function sanitizeWorkflow(raw: unknown): Workflow
export declare function stageWorkflow(workflowJson: unknown, stageId: string): WorkflowStageEntry
export declare function completionGate(stageId: string, workflowJson: unknown): GateResult
export declare function markStageCompleted(workflowJson: unknown, stageId: string, nowIso: string): Workflow
export declare function isStageId(id: string): boolean