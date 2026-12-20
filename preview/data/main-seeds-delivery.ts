/**
 * Main run seeds for integration, QA, and rollout tasks.
 */
import type { RunContext } from './shared.ts'
import type { SeedTask } from './tasks.ts'

export function integrationSeed(ctx: RunContext): SeedTask {
  return {
    key: 'integration',
    title: 'Wire dialog to export API & download handling',
    description: 'Connect the export dialog to the streaming endpoint, handle 400/413 responses, and drive download progress from the response stream. Blocked until the backend endpoint and dialog pass their gates.',
    roleId: 'frontend-dev',
    stage: 'integration',
    status: 'backlog',
    deps: ['be-export', 'fe-export-dialog', 'perf-export'],
    skills: ['frontend', 'backend'],
    criteria: ['Download uses the dialog filters and handles 413/400 responses', 'Progress events match the streaming API'],
    scopes: ['apps/web/src/features/orders/export-api.ts', 'apps/web/src/features/orders/ExportDialog.tsx'],
    attempts: 0,
    reviewRound: 0,
    reviews: [],
    createdAt: ctx.minutes(6.6),
    updatedAt: ctx.minutes(6.6),
  }
}

export function qaE2eSeed(ctx: RunContext): SeedTask {
  return {
    key: 'qa-e2e',
    title: 'End-to-end QA of the export flow',
    description: 'Verify the export flow end to end: happy path, empty result, inverted range, over-cap 413, and keyboard-only operation. Record the browser matrix and evidence.',
    roleId: 'tester',
    stage: 'qa',
    status: 'backlog',
    deps: ['integration', 'be-export-tests'],
    skills: ['testing'],
    criteria: ['Happy path: filter by date range and status, download CSV, verify row count', 'Edge cases: inverted range, empty result, 413 over-cap', 'Keyboard-only flow is verified'],
    scopes: ['apps/web/e2e/export.spec.ts'],
    attempts: 0,
    reviewRound: 0,
    reviews: [],
    createdAt: ctx.minutes(6.6),
    updatedAt: ctx.minutes(6.6),
  }
}

export function docsRolloutSeed(ctx: RunContext): SeedTask {
  return {
    key: 'docs-rollout',
    title: 'Rollout notes & export documentation',
    description: 'Document the export feature for support: filters, limits, error codes, and rollout/monitoring notes. Publish after QA evidence is available.',
    roleId: 'teamlead',
    stage: 'final',
    status: 'backlog',
    deps: ['qa-e2e'],
    skills: ['delivery', 'planning'],
    criteria: ['Docs cover filters, limits, and error codes', 'Rollout notes list monitoring and rollback steps'],
    scopes: ['docs/features/csv-export.md', 'docs/runbooks/csv-export.md'],
    attempts: 0,
    reviewRound: 0,
    reviews: [],
    createdAt: ctx.minutes(6.6),
    updatedAt: ctx.minutes(6.6),
  }
}
