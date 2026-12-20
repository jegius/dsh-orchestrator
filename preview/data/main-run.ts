/**
 * Main seeded run: fullstack CSV export, mid-flight.
 */
import type { OrchestratorSettings, Run } from '../../src/core/types.ts'
import { requirementsSeed, architectureSeed, planSeed, fixturesSeed } from './main-seeds-analysis.ts'
import { integrationSeed, qaE2eSeed, docsRolloutSeed } from './main-seeds-delivery.ts'
import { beExportSeed, beExportTestsSeed, feExportDialogSeed, perfExportSeed } from './main-seeds-impl.ts'
import { MAIN_EVENT_SEEDS } from './run-events.ts'
import { PREVIEW_DEFAULT_REQUEST, REVIEWER_ID, createRunContext, type RunContext } from './shared.ts'
import { buildEvents, buildRunTasks, type SeedTask } from './tasks.ts'

function buildMainSeeds(ctx: RunContext): SeedTask[] {
  return [
    requirementsSeed(ctx),
    architectureSeed(ctx),
    planSeed(ctx),
    fixturesSeed(ctx),
    beExportSeed(ctx),
    feExportDialogSeed(ctx),
    beExportTestsSeed(ctx),
    perfExportSeed(ctx),
    integrationSeed(ctx),
    qaE2eSeed(ctx),
    docsRolloutSeed(ctx),
  ]
}

export function buildMainRun(now: number, limits: OrchestratorSettings['review']): Run {
  const runId = 'run-csv-export-7f3a'
  const ctx = createRunContext(now, runId)
  const seeds = buildMainSeeds(ctx)
  const tasks = buildRunTasks(runId, seeds, limits)
  const taskKeyToId = new Map<string, string>(tasks.map(task => [task.key, task.id]))
  const { events, eventSeq } = buildEvents({ runId, seeds: MAIN_EVENT_SEEDS, now, taskKeyToId })

  return {
    id: runId,
    request: PREVIEW_DEFAULT_REQUEST,
    cwd: '/Users/alfa/IdeaProjects/acme-orders',
    mode: 'demo',
    demo: true,
    status: 'running',
    playbookId: 'fullstack',
    routing: {
      source: 'heuristic',
      mode: 'heuristic',
      endpoint: 'http://127.0.0.1:8765/v1/systemone',
      fallbackReason: 'connection-refused',
      catalogRevision: 'sha256:2f7c1d9a4b8e',
      playbookId: 'fullstack',
      roleIds: ['teamlead', 'system-analyst', 'solution-architect', 'backend-dev', 'frontend-dev', 'tester', 'reviewer'],
      skillIds: ['planning', 'requirements', 'architecture', 'backend', 'frontend', 'testing', 'review-code', 'review-tests', 'review-final'],
      reviewDepth: 'strict',
      rationale: 'Request mentions both an export API and a UI dialog, so fullstack routing with strict review was chosen. Jev was unreachable (connection-refused), so the deterministic heuristic router applied guardrails.',
    },
    tasks,
    finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] },
    counters: {
      revisions: tasks.reduce((sum, task) => sum + task.reviews.filter(review => review.verdict === 'revise').length, 0),
      tasksTotal: tasks.length,
      tasksDone: tasks.filter(task => task.status === 'done').length,
    },
    limits: { ...limits },
    createdAt: ctx.minutes(14.35),
    startedAt: ctx.minutes(14.3),
    updatedAt: ctx.minutes(0.1),
    revision: 42,
    eventSeq,
    events,
  }
}
