/**
 * Simulated-run artifact and final-gate review builders.
 */
import type { Artifact, Review, ReviewCriterion, Run, Task } from '../../src/core/types.ts'
import { check, crit, evidenceCommand } from './builders.ts'
import { REVIEWER_ID, REVIEWER_MODEL, iso } from './shared.ts'

export function simulatedArtifact(task: Task, run: Run): Artifact {
  const summary = task.attempts > 1
    ? task.title + ' — revised after review feedback for: ' + run.request
    : task.title + ' completed for: ' + run.request
  const content = [
    '# ' + task.title,
    '',
    'Request: ' + run.request,
    '',
    '## Outcome',
    '- Delivered by ' + task.roleId + ' (attempt ' + String(task.attempts) + ')',
    '- Acceptance criteria addressed: ' + String(task.acceptanceCriteria.length),
    task.attempts > 1 ? '- Review feedback from the previous round is addressed.' : '- First attempt submitted for independent review.',
    '',
    '## Evidence',
    '- pnpm typecheck → 0 errors',
    '- pnpm test → passed',
  ].join('\n')
  return {
    summary,
    content,
    files: task.writeScopes,
    evidence: [evidenceCommand('typecheck', 'pnpm typecheck → 0 errors'), evidenceCommand('tests', 'pnpm test → passed')],
    demo: true,
  }
}

export function simulatedFinalArtifact(run: Run): Artifact {
  return {
    summary: 'Delivered: ' + run.request + '. All ' + String(run.tasks.length) + ' tasks passed their review gates.',
    content: ['# Delivered', '', 'Request: ' + run.request, '', '## Tasks', ...run.tasks.map(task => '- ' + task.key + ' — ' + task.title + ' (' + String(task.reviews.length) + ' review round(s))')].join('\n'),
    files: [...new Set(run.tasks.flatMap(task => task.writeScopes))],
    evidence: [evidenceCommand('final typecheck', 'pnpm typecheck → 0 errors'), evidenceCommand('tests', 'pnpm test → passed')],
    demo: true,
  }
}

export function simulatedFinalReview(run: Run, now: number): Review {
  const criteria: ReviewCriterion[] = run.tasks.flatMap(task => task.acceptanceCriteria.map(criterion => crit(criterion, 'met', 'Verified in ' + task.key + ' (round ' + String(Math.max(1, task.reviews.length)) + ')'))).slice(0, 8)
  return {
    id: 'rev-final-' + run.id,
    taskId: run.id,
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'All ' + String(run.tasks.length) + ' tasks passed their review gates; the integrated result satisfies the request and no blocking findings remain.',
    findings: [],
    checks: [
      check('task gates', 'passed', true, { evidence: String(run.tasks.filter(task => task.status === 'done').length) + '/' + String(run.tasks.length) + ' tasks passed review', command: 'run board' }),
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm typecheck' }),
      check('tests', 'passed', true, { evidence: 'all tests passed', command: 'pnpm test' }),
    ],
    criteria,
    confidence: 0.93,
    source: 'demo',
    createdAt: iso(now),
  }
}
