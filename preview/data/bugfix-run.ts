/**
 * Second seeded run: completed bugfix (Jev-routed, shows final gate + history).
 */
import type { GateDecision, OrchestratorSettings, Run } from '../../src/core/types.ts'
import { fixSeed, regressionSeed, reproduceSeed, rootCauseSeed } from './bugfix-seeds.ts'
import { tzFinalReview } from './bugfix-reviews.ts'
import { artifact, evidenceCommand } from './builders.ts'
import { BUGFIX_EVENT_SEEDS } from './run-events.ts'
import { REVIEWER_ID, createRunContext, type RunContext } from './shared.ts'
import { buildEvents, buildRunTasks, type SeedTask } from './tasks.ts'

function buildBugfixSeeds(ctx: RunContext): SeedTask[] {
  return [reproduceSeed(ctx), rootCauseSeed(ctx), fixSeed(ctx), regressionSeed(ctx)]
}

export function buildBugfixRun(now: number, limits: OrchestratorSettings['review']): Run {
  const runId = 'run-tz-bugfix-2c91'
  const ctx = createRunContext(now, runId)
  const seeds = buildBugfixSeeds(ctx)
  const tasks = buildRunTasks(runId, seeds, limits)
  const taskKeyToId = new Map<string, string>(tasks.map(task => [task.key, task.id]))
  const { events, eventSeq } = buildEvents({ runId, seeds: BUGFIX_EVENT_SEEDS, now, taskKeyToId })
  const finalReview = tzFinalReview(ctx)
  const finalDecision: GateDecision = {
    outcome: 'pass',
    reasons: ['All tasks passed their review gates', 'Every final criterion is traced with evidence', 'No blocking findings remain'],
    blockingFindingIds: [],
  }

  return {
    id: runId,
    request: 'Fix timezone drift in the monthly billing report',
    cwd: '/Users/alfa/IdeaProjects/acme-billing',
    mode: 'demo',
    demo: true,
    status: 'completed',
    playbookId: 'bugfix',
    routing: {
      source: 'jev',
      mode: 'systemone',
      endpoint: 'http://127.0.0.1:8765/v1/systemone',
      model: 'jev-latest',
      latencyMs: 64,
      confidence: 0.87,
      playbookId: 'bugfix',
      roleIds: ['teamlead', 'system-analyst', 'backend-dev', 'tester', 'reviewer'],
      skillIds: ['planning', 'requirements', 'backend', 'testing', 'review-code', 'review-tests', 'review-final'],
      reviewDepth: 'strict',
      rationale: 'Jev selected bugfix with strict review: the request reports a financial-report regression and needs a regression test before release.',
    },
    tasks,
    finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] },
    finalReviewRecord: finalReview,
    finalReviewDecision: finalDecision,
    artifact: artifact(
      'Timezone drift fixed in the monthly billing report: orders are now bucketed by UTC year-month, with regression coverage for the midnight and DST boundaries.',
      'Delivered\n- apps/api/src/billing/report.ts: UTC year-month bucket key\n- apps/api/test/billing.report.test.ts: midnight + DST boundary cases\n- apps/api/test/billing.report.regression.test.ts: reproduces the original drift\n\nVerification\n- Q1 2026 ledger totals match: 104,210.00 / 118,770.00 / 128,450.00',
      ['apps/api/src/billing/report.ts', 'apps/api/test/billing.report.test.ts', 'apps/api/test/billing.report.regression.test.ts'],
      { evidence: [evidenceCommand('ledger check', 'node scripts/check-ledger.mjs → Jan–Mar 2026 all match'), evidenceCommand('billing tests', 'pnpm --filter api test -- billing → 7 passed')] },
    ),
    counters: { revisions: 1, tasksTotal: 4, tasksDone: 4 },
    limits: { ...limits },
    createdAt: ctx.minutes(171.5),
    startedAt: ctx.minutes(171.3),
    finishedAt: ctx.minutes(136),
    updatedAt: ctx.minutes(136),
    revision: 31,
    eventSeq,
    events,
  }
}
