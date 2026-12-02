// Admin-owned explicit content state machine for ADR-004 (restnest-main admin-server).
// Automation may prepare, request review and publish an already human-approved
// scheduled article. It may never approve a draft or publish an unapproved one.

export const CONTENT_STATES = [
  'IDEA',
  'PLANNED',
  'RESEARCHING',
  'GENERATING',
  'DRAFT',
  'VALIDATING',
  'FAILED_VALIDATION',
  'READY_FOR_REVIEW',
  'REVISION_REQUESTED',
  'REJECTED',
  'APPROVED',
  'SCHEDULED',
  'PUBLISHED',
  'ARCHIVED',
] as const

export type ContentState = (typeof CONTENT_STATES)[number]
export type ContentActor = 'automation' | 'human'

export interface TransitionContext {
  reviewerId?: string | null
  hasApproval?: boolean
}

export class ContentTransitionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ContentTransitionError'
  }
}

const AUTOMATION_TRANSITIONS: Record<ContentState, ContentState[]> = {
  IDEA: ['PLANNED'],
  PLANNED: ['RESEARCHING'],
  RESEARCHING: ['GENERATING'],
  GENERATING: ['DRAFT', 'FAILED_VALIDATION'],
  DRAFT: ['VALIDATING'],
  VALIDATING: ['READY_FOR_REVIEW', 'FAILED_VALIDATION'],
  FAILED_VALIDATION: ['GENERATING'],
  READY_FOR_REVIEW: [],
  REVISION_REQUESTED: ['GENERATING'],
  REJECTED: [],
  APPROVED: ['SCHEDULED'],
  SCHEDULED: ['PUBLISHED'],
  PUBLISHED: [],
  ARCHIVED: [],
}

const HUMAN_TRANSITIONS: Record<ContentState, ContentState[]> = {
  IDEA: ['PLANNED'],
  PLANNED: ['RESEARCHING'],
  RESEARCHING: ['GENERATING'],
  GENERATING: ['DRAFT', 'FAILED_VALIDATION'],
  DRAFT: ['VALIDATING', 'READY_FOR_REVIEW'],
  VALIDATING: ['READY_FOR_REVIEW', 'FAILED_VALIDATION'],
  FAILED_VALIDATION: ['GENERATING'],
  READY_FOR_REVIEW: ['APPROVED', 'REVISION_REQUESTED', 'REJECTED'],
  REVISION_REQUESTED: ['READY_FOR_REVIEW', 'REJECTED'],
  REJECTED: ['IDEA'],
  APPROVED: ['SCHEDULED'],
  SCHEDULED: ['PUBLISHED'],
  PUBLISHED: ['ARCHIVED'],
  ARCHIVED: [],
}

export function requiresHumanApproval(to: ContentState): boolean {
  return to === 'APPROVED' || to === 'PUBLISHED'
}

export function canTransition(
  from: ContentState,
  to: ContentState,
  actor: ContentActor,
  context: TransitionContext = {}
): boolean {
  if (!CONTENT_STATES.includes(from) || !CONTENT_STATES.includes(to)) return false

  if (actor === 'automation' && to === 'APPROVED') return false
  if (to === 'APPROVED' && !context.reviewerId) return false
  if (to === 'PUBLISHED' && !context.hasApproval) return false

  const allowed = actor === 'automation' ? AUTOMATION_TRANSITIONS[from] : HUMAN_TRANSITIONS[from]
  return allowed.includes(to)
}

export function assertTransition(
  from: ContentState,
  to: ContentState,
  actor: ContentActor,
  context: TransitionContext = {}
): void {
  if (!canTransition(from, to, actor, context)) {
    throw new ContentTransitionError(`${actor} cannot move article from ${from} to ${to}`)
  }
}
