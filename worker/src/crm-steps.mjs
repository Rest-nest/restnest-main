// Owner CRM pipeline rules (restnest-main worker).
//
// The canonical step definition lives in ONE file — src/lib/crm/pipeline.json —
// which the admin SPA imports through src/lib/crm/steps.ts and this module
// imports directly. Wrangler bundles the JSON into the Worker build, so the
// same copy ships to both sides; scripts/crm-steps.test.mjs asserts the
// invariants (stage order, gates, key hygiene) that both consumers rely on.
//
// Everything here is pure: no SQL, no fetch. The handlers in index.ts do
// authentication, parameter reading and SQL execution; they ask this module
// which stage a client may move to, what its workflow JSON may contain, and
// which option values the public enquiry form may submit.
//
// workflow_json shape (matches the demo MVP so ported data stays valid):
//   { stages: { [stageId]: {
//       answers: { [answerId]: { value: string, confirmed: boolean } },
//       tasks:   { [taskId]:   { done: boolean } },
//       completed_at: string | null
//   } } }
//
// Gate rule: a client may advance OUT of a stage only when every required
// task in that stage is done and every required answer is confirmed. Optional
// items never block. Every one of the ten stages now carries required items,
// including 'signed', so no stage's gate is trivially satisfied any more.

import pipelineJson from '../../src/lib/crm/pipeline.json' with { type: 'json' }

/** Bumped only when pipeline.json's shape changes in a breaking way. */
export const PIPELINE_VERSION = pipelineJson.version

/** Every stage id, in journey order — the full ten-step journey, which both the
 *  Worker and (since 2026-12-21) the SPA expose. The Worker accepts any id the
 *  definition knows, so a client can never be moved into an unknown stage. */
export const STAGE_ORDER = pipelineJson.stages.map((s) => s.id)

/** The stages authored in the Phase 1 build (new → … → signed). Kept as
 *  provenance only: `phase` records which release wrote a stage's copy, not
 *  which stages the product shows. Nothing in the Worker branches on it. */
export const PHASE_1_STAGES = pipelineJson.stages.filter((s) => s.phase === 1).map((s) => (s.id))

/** Stages a client may currently occupy, in order. Since the 2026-12-21
 *  full-journey build the whole ten-step journey is exposed, so this is
 *  STAGE_ORDER — mirrored by VISIBLE_STAGES in src/lib/crm/steps.ts, and pinned
 *  equal to it by scripts/crm-steps.test.mjs so the two sides cannot drift. */
export const VISIBLE_STAGES = [...STAGE_ORDER]

/** Option lists validated on POST /api/owner-enquiries and the manual-add form. */
export const CITY_OPTIONS = pipelineJson.cities
export const PROPERTY_TYPE_OPTIONS = pipelineJson.propertyTypes
export const SITUATION_OPTIONS = pipelineJson.situations
export const GOAL_OPTIONS = pipelineJson.goals
export const TIMING_OPTIONS = pipelineJson.timings

/** The client statuses the status endpoint accepts (owners-link lives in crm.mjs). */
export const STATUS_OPTIONS = ['active', 'later', 'won', 'closed']

/** The whole definition, for GET /crm/steps. Treat as read-only. */
export const PIPELINE = pipelineJson

/** Find a stage definition by id; undefined for unknown ids. */
export function stageById(id) {
  return pipelineJson.stages.find((s) => s.id === id) || null
}

/** Position of a stage in STAGE_ORDER; -1 for unknown ids. */
export function stageIndex(id) {
  return STAGE_ORDER.indexOf(id)
}

/** The stage after this one, or null at the end of the journey. */
export function nextStageId(id) {
  const i = stageIndex(id)
  return i >= 0 && i + 1 < STAGE_ORDER.length ? STAGE_ORDER[i + 1] : null
}

/** The stage before this one, or null at the start. */
export function prevStageId(id) {
  const i = stageIndex(id)
  return i > 0 ? STAGE_ORDER[i - 1] : null
}

/**
 * Normalize the stages object out of an arbitrary workflow_json payload.
 * Unknown stage ids and unknown item ids are DROPPED — workflow_json is
 * client-supplied text, so a key that is not in the stage definition must
 * never reach the database or influence a gate. Values are coerced:
 *   tasks[x].done    → boolean
 *   answers[x]       → { value: string (trimmed, capped), confirmed: boolean }
 * A stage entry with no known items collapses to an empty entry.
 */
export function sanitizeWorkflow(raw) {
  const out = { stages: {} }
  // workflow_json arrives as a JSON *string* from the database row and as an
  // object from request bodies; both must sanitize identically, and anything
  // unparseable is an empty workflow rather than an error.
  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = null
    }
  }
  const stages = parsed && typeof parsed === 'object' && parsed.stages && typeof parsed.stages === 'object' ? parsed.stages : {}
  for (const stage of pipelineJson.stages) {
    const entry = stages[stage.id]
    if (!entry || typeof entry !== 'object') continue
    const tasks = {}
    const rawTasks = entry.tasks && typeof entry.tasks === 'object' ? entry.tasks : {}
    for (const t of stage.tasks) {
      const item = rawTasks[t.id]
      if (item && typeof item === 'object') tasks[t.id] = { done: item.done === true || item.done === 1 }
    }
    const answers = {}
    const rawAnswers = entry.answers && typeof entry.answers === 'object' ? entry.answers : {}
    for (const a of stage.answers) {
      const item = rawAnswers[a.id]
      if (item && typeof item === 'object') {
        const value = typeof item.value === 'string' ? item.value.slice(0, 2000).trim() : ''
        answers[a.id] = { value, confirmed: item.confirmed === true || item.confirmed === 1 }
      }
    }
    const completedAt =
      typeof entry.completed_at === 'string' && entry.completed_at ? entry.completed_at.slice(0, 40) : null
    out.stages[stage.id] = { tasks, answers, completed_at: completedAt }
  }
  return out
}

/** Read one stage's workflow entry from a (possibly raw) workflow_json payload. */
export function stageWorkflow(workflowJson, stageId) {
  const clean = sanitizeWorkflow(workflowJson)
  return clean.stages[stageId] || { tasks: {}, answers: {}, completed_at: null }
}

/**
 * The gate for LEAVING a stage: which required items are still missing.
 * Returns { ok, missing: { tasks: [id], answers: [id] } }. ok is true when
 * every required task is done and every required answer is confirmed.
 * Only the stage's OWN defined ids are considered, so a workflow_json full of
 * invented keys can neither pass nor fail the gate.
 */
export function completionGate(stageId, workflowJson) {
  const stage = stageById(stageId)
  if (!stage) return { ok: false, missing: { tasks: [], answers: [] }, error: 'unknown_stage' }
  const wf = stageWorkflow(workflowJson, stageId)
  const missing = { tasks: [], answers: [] }
  for (const t of stage.tasks) {
    if (t.required && !wf.tasks[t.id]?.done) missing.tasks.push(t.id)
  }
  for (const a of stage.answers) {
    if (a.required && !(wf.answers[a.id]?.confirmed && wf.answers[a.id]?.value)) missing.answers.push(a.id)
  }
  return { ok: missing.tasks.length === 0 && missing.answers.length === 0, missing }
}

/** Mark a stage completed inside a workflow payload (used when the gate passes). */
export function markStageCompleted(workflowJson, stageId, nowIso) {
  const clean = sanitizeWorkflow(workflowJson)
  if (clean.stages[stageId]) clean.stages[stageId].completed_at = nowIso
  return clean
}

/** True when the id is a known stage (used by POST /crm/clients/:id/stage). */
export function isStageId(id) {
  return STAGE_ORDER.includes(id)
}