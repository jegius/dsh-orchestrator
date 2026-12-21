/** Jev payload and answer routing for expert follow-up requests (who owns which request; create or skip). */
import { followUpOwnerLabel } from './followup-owners.ts'
import type { FollowUpOwner, FollowUpProposal } from './followup-requests.ts'
import { stageRoleAllowed } from './competencies.ts'
import type { JevAnswers, JevRequestPayload, Run, Task } from './types.ts'

export interface FollowUpRouteDecision {
  index: number
  create: boolean
  owner: FollowUpOwner
  routedBy: 'jev' | 'heuristic'
  reason?: string
}

export interface FollowUpRouteResult {
  decisions: FollowUpRouteDecision[]
  usedJev: boolean
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max - 1) + '…'
}

function shortTitle(proposal: FollowUpProposal): string {
  return '[' + proposal.request.kind + '] ' + clip(proposal.request.title, 34)
}

/** Build the JEV-9B /decide payload: for each proposal choose create/skip and the owner role:stage. */
export function buildFollowUpJevPayload(run: Run, sourceTask: Task, proposals: readonly FollowUpProposal[]): JevRequestPayload {
  const questions: JevRequestPayload['questions'] = []
  for (const proposal of proposals) {
    const label = shortTitle(proposal)
    const ownerOptions = proposal.options.map(option => followUpOwnerLabel(option))
    questions.push({
      id: 'fu_' + String(proposal.index) + '_create',
      type: 'choice',
      prompt: 'Create follow-up? ' + label + ' (from ' + clip(sourceTask.key, 18) + ')',
      choices: ['create', 'skip'],
    })
    questions.push({
      id: 'fu_' + String(proposal.index) + '_owner',
      type: 'choice',
      prompt: 'Owner for ' + label + '?',
      choices: ownerOptions,
    })
  }
  return {
    state: {
      request: clip(run.request, 120),
      heuristicHint: { playbookId: run.routing.playbookId, reviewDepth: run.routing.reviewDepth },
      context: 'Route expert follow-up requests: create a new task or skip; pick the best owner (role:stage).',
    },
    questions,
  }
}

function heuristicDecision(proposal: FollowUpProposal): FollowUpRouteDecision {
  return { index: proposal.index, create: true, owner: { ...proposal.heuristic }, routedBy: 'heuristic' }
}

function skipDecision(proposal: FollowUpProposal, routedBy: 'jev' | 'heuristic' = 'jev'): FollowUpRouteDecision {
  return { index: proposal.index, create: false, owner: { ...proposal.heuristic }, routedBy, reason: 'Jev chose skip' }
}

function confidenceOf(answer: JevAnswers[string] | undefined, fallback: number): number {
  return answer?.confidence !== undefined && Number.isFinite(answer.confidence) ? answer.confidence : fallback
}

function ownerFromJev(proposal: FollowUpProposal, answer: JevAnswers[string] | undefined): FollowUpOwner | undefined {
  const choice = answer?.choice
  if (choice === undefined || confidenceOf(answer, 0.9) < 0.5) return undefined
  const matched = proposal.options.find(option => followUpOwnerLabel(option) === choice)
  if (matched === undefined || !stageRoleAllowed(matched.roleId, matched.stage)) return undefined
  return { ...matched }
}

function decisionsForProposal(proposal: FollowUpProposal, answers: JevAnswers): FollowUpRouteDecision {
  const createAnswer = answers['fu_' + String(proposal.index) + '_create']
  const ownerAnswer = answers['fu_' + String(proposal.index) + '_owner']
  if (createAnswer?.choice === 'skip' && confidenceOf(createAnswer, 0.9) >= 0.55) return skipDecision(proposal)
  const owner = ownerFromJev(proposal, ownerAnswer)
  if (owner === undefined) {
    const heuristic = heuristicDecision(proposal)
    return createAnswer !== undefined ? { ...heuristic, routedBy: 'jev', reason: 'owner abstained/invalid; heuristic owner' } : heuristic
  }
  return { index: proposal.index, create: true, owner, routedBy: 'jev' }
}

/** Map normalized Jev answers (or a failed/absent attempt) to create/skip + owner decisions. */
export function routeFollowUpAnswers(answers: JevAnswers | undefined, proposals: readonly FollowUpProposal[]): FollowUpRouteResult {
  if (answers === undefined || Object.keys(answers).length === 0) {
    return { decisions: proposals.map(heuristicDecision), usedJev: false }
  }
  const decisions = proposals.map(proposal => decisionsForProposal(proposal, answers))
  return { decisions, usedJev: decisions.some(decision => decision.routedBy === 'jev') }
}
