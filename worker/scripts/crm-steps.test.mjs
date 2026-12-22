// Invariants of the Owner CRM pipeline definition and its Worker-side rules.
// Run: node --test scripts/crm-steps.test.mjs   (from worker/)
//
// The definition itself is src/lib/crm/pipeline.json — one file shared with the
// admin SPA (src/lib/crm/steps.ts). These tests pin what both sides assume:
// stage order, the Phase 1 cut, gate semantics, and that client-supplied
// workflow_json can never inject keys the gate or the database would honour.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import * as steps from '../src/crm-steps.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const jsonPath = join(here, '..', '..', 'src', 'lib', 'crm', 'pipeline.json')
const pipeline = JSON.parse(readFileSync(jsonPath, 'utf8'))

// The .d.mts contract must not drift from the real module: every name it
// declares has to exist (same guard content-automation.test.mjs uses).
const DECLARED = [
  'PIPELINE_VERSION', 'STAGE_ORDER', 'PHASE_1_STAGES', 'VISIBLE_STAGES',
  'CITY_OPTIONS', 'PROPERTY_TYPE_OPTIONS', 'SITUATION_OPTIONS', 'GOAL_OPTIONS',
  'TIMING_OPTIONS', 'STATUS_OPTIONS', 'PIPELINE',
  'stageById', 'stageIndex', 'nextStageId', 'prevStageId',
  'sanitizeWorkflow', 'stageWorkflow', 'completionGate', 'markStageCompleted', 'isStageId',
]
test('every name in crm-steps.d.mts exists on the module', () => {
  for (const name of DECLARED) assert.ok(name in steps, `missing export: ${name}`)
})

test('the definition is versioned and complete', () => {
  assert.equal(pipeline.version, 2)
  assert.equal(steps.PIPELINE_VERSION, 2)
  assert.equal(pipeline.stages.length, 10)
  const ids = pipeline.stages.map((s) => s.id)
  assert.equal(new Set(ids).size, ids.length, 'stage ids must be unique')
  for (const s of pipeline.stages) {
    for (const field of ['id', 'title', 'short', 'goal', 'workTitle', 'workHint', 'scriptLabel', 'script', 'done']) {
      assert.ok(typeof s[field] === 'string' && s[field].length > 0, `${s.id}.${field} must be a non-empty string`)
    }
    // nextAction may be empty only on the journey's final stage ('live').
    if (s.id !== 'live') {
      assert.ok(typeof s.nextAction === 'string' && s.nextAction.length > 0, `${s.id}.nextAction`)
    }
    assert.ok(Array.isArray(s.actions) && s.actions.length > 0, `${s.id}.actions`)
    assert.ok(Array.isArray(s.faq) && s.faq.length > 0, `${s.id}.faq`)
    for (const f of s.faq) {
      assert.ok(f.q && f.a, `${s.id} faq entry needs q and a`)
    }
    for (const t of s.tasks) assert.ok(t.id && t.label, `${s.id} task needs id and label`)
    for (const a of s.answers) assert.ok(a.id && a.label, `${s.id} answer needs id and label`)
  }
})

test('stage order, the phase marker, and what the product exposes', () => {
  assert.deepEqual(steps.STAGE_ORDER, pipeline.stages.map((s) => s.id))
  assert.equal(steps.STAGE_ORDER.length, 10)
  assert.deepEqual(steps.PHASE_1_STAGES, ['new', 'contact', 'review', 'visit', 'proposal', 'signed'],
    'phase stays the authoring-release marker, not a visibility switch')
  // 2026-12-21: the full journey ships, so VISIBLE_STAGES is STAGE_ORDER. It was
  // PHASE_1_STAGES while the four launch stages were deferred.
  assert.deepEqual(steps.VISIBLE_STAGES, steps.STAGE_ORDER)
  assert.deepEqual(pipeline.stages.filter((s) => s.phase === 2).map((s) => s.id),
    ['photography', 'website', 'hostaway', 'live'],
    'the launch stages still carry their authoring-phase label')
})

// The SPA derives its own stage list from the same JSON, in a file this test
// cannot import (TypeScript). Pin the rule textually so the two visibility
// definitions cannot drift apart unnoticed — the failure mode is a Step filter
// that silently offers six of the ten stages.
test('src/lib/crm/steps.ts exposes every stage, as the Worker does', () => {
  const srcPath = join(here, '..', '..', 'src', 'lib', 'crm', 'steps.ts')
  const src = readFileSync(srcPath, 'utf8')
  assert.match(src, /export const VISIBLE_STAGES: PipelineStage\[\] = STAGES\b/,
    'VISIBLE_STAGES must be the whole journey, not a phase filter')
})

test('every stage gates on real work', () => {
  // No stage may pass on an empty workflow: that was true of signed and all four
  // launch stages until 2026-12-21, which let a client skip the entire launch.
  for (const s of pipeline.stages) {
    assert.ok(s.tasks.some((t) => t.required), `${s.id} has no required task`)
    const gate = steps.completionGate(s.id, {})
    assert.equal(gate.ok, false, `${s.id} passes its own gate with nothing done`)
  }
})

test('stage lookup and neighbours', () => {
  assert.equal(steps.stageById('contact').title, 'Owner call')
  assert.equal(steps.stageById('nope'), null)
  assert.equal(steps.stageIndex('new'), 0)
  assert.equal(steps.stageIndex('nope'), -1)
  assert.equal(steps.nextStageId('new'), 'contact')
  assert.equal(steps.nextStageId('signed'), 'photography', 'phase-2 seam stays wired')
  assert.equal(steps.nextStageId('live'), null)
  assert.equal(steps.prevStageId('new'), null)
  assert.equal(steps.prevStageId('review'), 'contact')
  assert.equal(steps.isStageId('signed'), true)
  assert.equal(steps.isStageId('launch'), false)
})

test('option lists are distinct and match the public form', () => {
  assert.deepEqual(steps.CITY_OPTIONS, ['Vancouver', 'Whistler', 'Kelowna', 'Sunshine Coast', 'Other'])
  assert.equal(steps.PROPERTY_TYPE_OPTIONS.length, 4)
  assert.equal(steps.SITUATION_OPTIONS.length, 6)
  assert.equal(steps.GOAL_OPTIONS.length, 6)
  assert.equal(steps.TIMING_OPTIONS.length, 5)
  for (const list of [steps.CITY_OPTIONS, steps.PROPERTY_TYPE_OPTIONS, steps.SITUATION_OPTIONS,
    steps.GOAL_OPTIONS, steps.TIMING_OPTIONS]) {
    assert.equal(new Set(list).size, list.length, 'option lists must not repeat')
  }
  assert.deepEqual(steps.STATUS_OPTIONS, ['active', 'later', 'won', 'closed'])
})

test('no demo wording survived the adaptation', () => {
  const blob = JSON.stringify(pipeline)
  assert.equal(blob.match(/sample|demo|fictional/gi), null,
    'pipeline.json must not carry demo-MVP wording')
})

// A workflow payload that satisfies every required item of a stage.
function completeWorkflow(stage) {
  const wf = { stages: {} }
  const entry = { tasks: {}, answers: {}, completed_at: null }
  for (const t of stage.tasks) entry.tasks[t.id] = { done: true }
  for (const a of stage.answers) entry.answers[a.id] = { value: 'x', confirmed: true }
  wf.stages[stage.id] = entry
  return wf
}

test('gate: an empty workflow misses exactly the required items of every stage', () => {
  for (const stage of pipeline.stages) {
    const gate = steps.completionGate(stage.id, {})
    const wantTasks = stage.tasks.filter((t) => t.required).map((t) => t.id)
    const wantAnswers = stage.answers.filter((a) => a.required).map((a) => a.id)
    assert.deepEqual(gate.missing.tasks, wantTasks, `${stage.id} missing tasks`)
    assert.deepEqual(gate.missing.answers, wantAnswers, `${stage.id} missing answers`)
    assert.equal(gate.ok, wantTasks.length === 0 && wantAnswers.length === 0,
      `${stage.id} ok flag`)
  }
})

test('gate: completing every required item opens the stage', () => {
  for (const stage of pipeline.stages) {
    const gate = steps.completionGate(stage.id, completeWorkflow(stage))
    assert.equal(gate.ok, true, `${stage.id} should pass with all required items done`)
    assert.deepEqual(gate.missing, { tasks: [], answers: [] })
  }
})

test('gate: a stored workflow_json string sanitizes the same as its object', () => {
  // The database hands handlers a JSON *string*; the gate must not see it as garbage.
  const stage = steps.stageById('new')
  const wf = completeWorkflow(stage)
  assert.equal(steps.completionGate('new', JSON.stringify(wf)).ok, true)
  assert.equal(steps.completionGate('new', '{broken').ok, false, 'unparseable text is an empty workflow')
  assert.deepEqual(steps.sanitizeWorkflow(JSON.stringify(wf)).stages.new.tasks.review_inquiry, { done: true })
})

test('gate: optional items never block, and unconfirmed answers do', () => {
  const stage = steps.stageById('contact')
  const wf = completeWorkflow(stage)
  // Drop one required task → blocked, and only that task is reported.
  delete wf.stages.contact.tasks.first_call
  let gate = steps.completionGate('contact', wf)
  assert.equal(gate.ok, false)
  assert.deepEqual(gate.missing.tasks, ['first_call'])
  // Drop an optional task → still open.
  wf.stages.contact.tasks.first_call = { done: true }
  delete wf.stages.contact.tasks.email_if_unanswered
  gate = steps.completionGate('contact', wf)
  assert.equal(gate.ok, true)
  // A required answer with a value but confirmed=false → blocked.
  const requiredAnswer = stage.answers.find((a) => a.required)
  wf.stages.contact.answers[requiredAnswer.id].confirmed = false
  gate = steps.completionGate('contact', wf)
  assert.equal(gate.ok, false)
  assert.deepEqual(gate.missing.answers, [requiredAnswer.id])
  // A confirmed answer with an empty value → still blocked (confirmed alone is not enough).
  wf.stages.contact.answers[requiredAnswer.id].confirmed = true
  wf.stages.contact.answers[requiredAnswer.id].value = '   '
  gate = steps.completionGate('contact', wf)
  assert.equal(gate.ok, false)
})

test('gate: unknown stages are refused, not passed', () => {
  const gate = steps.completionGate('nope', {})
  assert.equal(gate.ok, false)
  assert.equal(gate.error, 'unknown_stage')
})

test('gate: invented workflow keys cannot influence it', () => {
  const stage = steps.stageById('new')
  const poisoned = {
    stages: {
      new: { tasks: { review_inquiry: { done: true }, invented_task: { done: true } },
             answers: { invented_answer: { value: 'x', confirmed: true } },
             completed_at: '2026-01-01T00:00:00Z' },
      photography: { tasks: { anything: { done: true } }, answers: {}, completed_at: null },
    },
  }
  const clean = steps.completionGate('new', poisoned)
  const honest = steps.completionGate('new', { stages: { new: { tasks: { review_inquiry: { done: true } }, answers: {} } } })
  assert.equal(clean.ok, honest.ok)
  // The poison is dropped before it can reach the database.
  const sanitized = steps.sanitizeWorkflow(poisoned)
  assert.deepEqual(Object.keys(sanitized.stages.new.tasks), ['review_inquiry'])
  assert.deepEqual(Object.keys(sanitized.stages.new.answers), [])
  assert.ok(!('invented_answer' in sanitized.stages.new.answers))
})

test('sanitizeWorkflow coerces and caps client input', () => {
  const raw = {
    stages: {
      new: {
        tasks: { review_inquiry: { done: 1 }, review_inquiry2: { done: true } },
        answers: {
          address: { value: '  Hudson  ', confirmed: true },
          property: { value: 'x'.repeat(5000), confirmed: 1 },
          situation: { value: 42, confirmed: 'yes' },
        },
        completed_at: 'x'.repeat(100),
      },
      bogus_stage: { tasks: { a: { done: true } }, answers: {}, completed_at: null },
    },
  }
  const clean = steps.sanitizeWorkflow(raw)
  assert.deepEqual(Object.keys(clean.stages), ['new'], 'only known stage ids survive')
  assert.equal(clean.stages.new.tasks.review_inquiry.done, true, '1 coerces to true')
  assert.ok(!('review_inquiry2' in clean.stages.new.tasks), 'unknown task id dropped')
  assert.equal(clean.stages.new.answers.address.value, 'Hudson', 'value trimmed')
  assert.equal(clean.stages.new.answers.address.confirmed, true)
  assert.equal(clean.stages.new.answers.property.value.length, 2000, 'value capped at 2000')
  assert.equal(clean.stages.new.answers.property.confirmed, true, '1 coerces to true')
  assert.equal(clean.stages.new.answers.situation.value, '', 'non-string value becomes empty')
  assert.equal(clean.stages.new.answers.situation.confirmed, false, "'yes' is not confirmed")
  assert.ok(clean.stages.new.completed_at.length <= 40, 'completed_at capped')
  // Garbage in, empty workflow out.
  for (const bad of [null, undefined, 42, 'json', [], { stages: null }, { stages: 'x' }]) {
    assert.deepEqual(steps.sanitizeWorkflow(bad), { stages: {} })
  }
})

test('stageWorkflow reads one entry with safe defaults', () => {
  const wf = { stages: { contact: { tasks: { first_call: { done: true } }, answers: {}, completed_at: '2026-12-18T00:00:00Z' } } }
  const entry = steps.stageWorkflow(wf, 'contact')
  assert.equal(entry.tasks.first_call.done, true)
  assert.equal(entry.completed_at, '2026-12-18T00:00:00Z')
  const empty = steps.stageWorkflow(wf, 'review')
  assert.deepEqual(empty, { tasks: {}, answers: {}, completed_at: null })
})

test('markStageCompleted stamps the stage and keeps the rest', () => {
  const stage = steps.stageById('contact')
  const wf = completeWorkflow(stage)
  delete wf.stages.contact.completed_at
  const marked = steps.markStageCompleted(wf, 'contact', '2026-12-18T12:00:00Z')
  assert.equal(marked.stages.contact.completed_at, '2026-12-18T12:00:00Z')
  assert.equal(marked.stages.contact.tasks.first_call.done, true, 'existing items survive')
  // Marking an unknown stage is a no-op, not a crash.
  assert.deepEqual(steps.markStageCompleted(wf, 'nope', '2026-12-18T12:00:00Z').stages.contact.completed_at, null)
})