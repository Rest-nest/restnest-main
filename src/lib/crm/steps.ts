// Typed access to the canonical Owner CRM pipeline definition.
//
// pipeline.json is the single source of truth: the Worker imports the same file
// (worker/src/crm-steps.mjs) and enforces the same gates server-side. This module
// is the SPA's view of it — stage lookup, completion state for the checklist UI,
// and the follow-up due buckets the Today view filters on.
//
// workflow_json shape (stored on crm_clients.workflow_json, matches the demo MVP):
//   { stages: { [stageId]: {
//       answers: { [answerId]: { value, confirmed } },
//       tasks:   { [taskId]:   { done } },
//       completed_at
//   } } }

import pipelineJson from './pipeline.json'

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

export interface Workflow {
  stages: Record<string, WorkflowStageEntry>
}

export const PIPELINE = pipelineJson as Pipeline

/** All stages in journey order, including the Phase 2 launch stages. */
export const STAGES: PipelineStage[] = PIPELINE.stages

/** All stages in journey order. `phase` is kept as provenance — it records which
 *  release authored each stage's copy, not which stages the UI shows. Since the
 *  2026-12-21 full-journey build the SPA exposes all ten, so VISIBLE_STAGES is
 *  STAGES; the Worker mirrors this in worker/src/crm-steps.mjs. */
export const VISIBLE_STAGES: PipelineStage[] = STAGES

export const STAGE_IDS: string[] = STAGES.map((s) => s.id)
export const VISIBLE_STAGE_IDS: string[] = VISIBLE_STAGES.map((s) => s.id)

export const CITY_OPTIONS = PIPELINE.cities
export const PROPERTY_TYPE_OPTIONS = PIPELINE.propertyTypes
export const SITUATION_OPTIONS = PIPELINE.situations
export const GOAL_OPTIONS = PIPELINE.goals
export const TIMING_OPTIONS = PIPELINE.timings

export const CLIENT_STATUSES = ['active', 'later', 'won', 'closed'] as const
export type ClientStatus = (typeof CLIENT_STATUSES)[number]

export function stageById(id: string): PipelineStage | null {
  return STAGES.find((s) => s.id === id) ?? null
}

export function stageIndex(id: string): number {
  return STAGE_IDS.indexOf(id)
}

export function nextStageId(id: string): string | null {
  const i = stageIndex(id)
  return i >= 0 && i + 1 < STAGE_IDS.length ? STAGE_IDS[i + 1] : null
}

export function prevStageId(id: string): string | null {
  const i = stageIndex(id)
  return i > 0 ? STAGE_IDS[i - 1] : null
}

/** An empty workflow payload — the default for a client that has done no work yet. */
export function emptyWorkflow(): Workflow {
  return { stages: {} }
}

/** Parse a stored workflow_json string (or object) into the typed shape. */
export function parseWorkflow(raw: unknown): Workflow {
  if (!raw) return emptyWorkflow()
  let obj: unknown = raw
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw)
    } catch {
      return emptyWorkflow()
    }
  }
  if (!obj || typeof obj !== 'object') return emptyWorkflow()
  const stages = (obj as Workflow).stages
  if (!stages || typeof stages !== 'object') return emptyWorkflow()
  return obj as Workflow
}

/** One stage's workflow entry, defaulting to empty. */
export function stageEntry(workflow: Workflow, stageId: string): WorkflowStageEntry {
  return workflow.stages?.[stageId] ?? { tasks: {}, answers: {}, completed_at: null }
}

export interface CompletionState {
  /** Required tasks ticked / required tasks total. */
  tasksDone: number
  tasksTotal: number
  /** Required answers confirmed (with a value) / required answers total. */
  answersConfirmed: number
  answersTotal: number
  /** True when every required item is satisfied — the gate the Worker enforces. */
  complete: boolean
  missingTaskIds: string[]
  missingAnswerIds: string[]
  /** True when the stage has no required items at all (e.g. 'signed'). */
  triviallyComplete: boolean
}

/**
 * Checklist progress for one stage against a workflow payload. Mirrors the
 * Worker's completionGate(): required tasks done + required answers confirmed
 * with a value. Optional items count toward neither total.
 */
export function completionState(stage: PipelineStage, workflow: Workflow): CompletionState {
  const entry = stageEntry(workflow, stage.id)
  const requiredTasks = stage.tasks.filter((t) => t.required)
  const requiredAnswers = stage.answers.filter((a) => a.required)
  const missingTaskIds = requiredTasks.filter((t) => !entry.tasks?.[t.id]?.done).map((t) => t.id)
  const missingAnswerIds = requiredAnswers
    .filter((a) => !(entry.answers?.[a.id]?.confirmed && entry.answers?.[a.id]?.value))
    .map((a) => a.id)
  const complete = missingTaskIds.length === 0 && missingAnswerIds.length === 0
  return {
    tasksDone: requiredTasks.length - missingTaskIds.length,
    tasksTotal: requiredTasks.length,
    answersConfirmed: requiredAnswers.length - missingAnswerIds.length,
    answersTotal: requiredAnswers.length,
    complete,
    missingTaskIds,
    missingAnswerIds,
    triviallyComplete: requiredTasks.length === 0 && requiredAnswers.length === 0,
  }
}

/**
 * Which follow-up bucket a due date falls in (Today view filters).
 *
 * 'none' means "not in any of the three near-term buckets" — an empty date and a date a
 * month out both land here. The list filters (Worker `due=none`, and the Supabase mirror
 * in api.ts) select an empty column, so a caller rendering a chip for a 'none' bucket must
 * still show the date when there is one; DueBadge does that.
 */
export type DueBucket = 'overdue' | 'today' | 'week' | 'none'

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

export function dueBucket(due: string | null | undefined, now: Date = new Date()): DueBucket {
  if (!due) return 'none'
  // next_action_due is a DATE (YYYY-MM-DD), but a row can carry a full ISO timestamp,
  // and the raw string then sorts *after* today's date: "2026-12-21T05:00:00Z" is not
  // "2026-12-21", so a client due today would read "This week". Truncating to the
  // calendar day is what dueBucket() in worker/src/crm.mjs does, and junk that is not
  // a date reads as no due date there too.
  const value = String(due).slice(0, 10)
  if (!DATE_ONLY.test(value)) return 'none'
  // UTC day, and setUTCDate below: the Worker computes its `today` the same way, so a
  // client cannot land in one bucket on Today and another on the Sales overview.
  const today = now.toISOString().slice(0, 10)
  if (value < today) return 'overdue'
  if (value === today) return 'today'
  const weekEnd = new Date(now)
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 7)
  if (value <= weekEnd.toISOString().slice(0, 10)) return 'week'
  return 'none'
}