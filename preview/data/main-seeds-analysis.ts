/**
 * Main run seeds for analysis, architecture, planning, and fixtures tasks.
 */
import { artifact, evidenceCommand, evidenceFile } from './builders.ts'
import { archReview1, archReview2, fixturesReview, planReview, reqReview } from './main-reviews-analysis.ts'
import type { RunContext } from './shared.ts'
import type { SeedTask } from './tasks.ts'

export function requirementsSeed(ctx: RunContext): SeedTask {
  return {
    key: 'requirements',
    title: 'Requirements & acceptance criteria',
    description: 'Clarify the CSV export request: column set, filter semantics, limits, and testable acceptance criteria. Identify edge cases for empty results, inverted ranges, and spreadsheet formula injection.',
    roleId: 'system-analyst',
    stage: 'analysis',
    status: 'done',
    skills: ['requirements'],
    criteria: ['CSV includes all visible order columns (id, customer, status, total, created date)', 'Date-range and status filters are validated and documented'],
    scopes: ['docs/features/csv-export.md'],
    attempts: 1,
    reviewRound: 1,
    artifact: artifact(
      'Captured the column set, filter semantics, and four edge cases in the feature requirements doc.',
      '# CSV export requirements\n\n## Filters\n- from / to: UTC calendar days, inclusive on both ends.\n- status: one of pending, paid, shipped, refunded.\n\n## Edge cases\n1. Empty result set returns a header-only CSV.\n2. from > to returns 400 invalid_range.\n3. More than 50,000 rows returns 413 export_too_large.\n4. Cells starting with =, +, -, @ are escaped.',
      ['docs/features/csv-export.md'],
      { evidence: [evidenceCommand('file check', 'ls docs/features/csv-export.md → present'), evidenceFile('requirements doc', 'docs/features/csv-export.md')] },
    ),
    reviews: [reqReview(ctx)],
    latestReviewId: 'rev-req-1',
    createdAt: ctx.minutes(14.3),
    startedAt: ctx.minutes(14.15),
    finishedAt: ctx.minutes(12.35),
    updatedAt: ctx.minutes(12.35),
  }
}

export function architectureSeed(ctx: RunContext): SeedTask {
  return {
    key: 'architecture',
    title: 'Export contract & streaming design',
    description: 'Define the export API contract, streaming strategy, row cap, and error taxonomy. Record the decision as ADR-0007 and validate the contract with a typecheck.',
    roleId: 'solution-architect',
    stage: 'architecture',
    status: 'done',
    deps: ['requirements'],
    skills: ['architecture', 'requirements'],
    criteria: ['API contract defines GET /orders/export with date and status filters', 'Streaming strategy bounds memory for 50k rows'],
    scopes: ['docs/adr/0007-csv-export.md', 'apps/api/src/export/contract.ts'],
    attempts: 2,
    reviewRound: 2,
    artifact: artifact(
      'ADR-0007 defines GET /api/orders/export with UTC date filters, a 50,000-row cap (413), and cursor streaming. Revised after round 1 to bound size and pin timezones.',
      '# ADR-0007: CSV export\n\n## Contract\nGET /api/orders/export?from=YYYY-MM-DD&to=YYYY-MM-DD&status=...\n\n- 200: text/csv; charset=utf-8\n- 400: { error: { code: "invalid_range" } }\n- 413: { error: { code: "export_too_large" } } when rows > 50,000\n\n## Streaming\nRows are read through a database cursor and written to the response in 500-row batches. Peak heap is independent of result size.\n\n## Timezone\nBoth filters are UTC calendar days, inclusive on both ends.',
      ['docs/adr/0007-csv-export.md', 'apps/api/src/export/contract.ts'],
      { evidence: [evidenceCommand('api typecheck', 'pnpm --filter api typecheck → 0 errors'), evidenceFile('ADR', 'docs/adr/0007-csv-export.md')], links: ['https://example.com/adr/0007-csv-export'] },
    ),
    reviews: [archReview1(ctx), archReview2(ctx)],
    latestReviewId: 'rev-arch-2',
    revisionFeedback: 'Bound the export size (413), pin date filters to UTC, and document the error body.',
    createdAt: ctx.minutes(12.33),
    startedAt: ctx.minutes(12.33),
    finishedAt: ctx.minutes(8.6),
    updatedAt: ctx.minutes(8.6),
  }
}

export function planSeed(ctx: RunContext): SeedTask {
  return {
    key: 'plan',
    title: 'Delivery plan & write scopes',
    description: 'Break the feature into parallel backend and frontend tasks with disjoint write scopes, then sequence integration, QA, and rollout. Keep the plan within the revision budget.',
    roleId: 'teamlead',
    stage: 'plan',
    status: 'done',
    deps: ['architecture'],
    skills: ['planning', 'delivery'],
    criteria: ['Parallel tasks have disjoint write scopes', 'Integration and QA gates are sequenced after implementation'],
    scopes: ['docs/plans/csv-export.md'],
    attempts: 1,
    reviewRound: 1,
    artifact: artifact(
      'Plan splits backend (apps/api/**) and frontend (apps/web/**), with streaming and contract tests alongside; integration, QA, and rollout follow the implementation gate.',
      '# Delivery plan\n\n1. be-export — endpoint + escaping (apps/api/src/export/**)\n2. fe-export-dialog — accessible dialog (apps/web/src/features/orders/**)\n3. be-export-tests — filter matrix (apps/api/test/**)\n4. perf-export — streaming memory guard (apps/api/src/export/stream.ts)\n5. integration → qa-e2e → docs-rollout → final gate',
      ['docs/plans/csv-export.md'],
      { evidence: [evidenceFile('plan', 'docs/plans/csv-export.md')] },
    ),
    reviews: [planReview(ctx)],
    latestReviewId: 'rev-plan-1',
    createdAt: ctx.minutes(8.55),
    startedAt: ctx.minutes(8.55),
    finishedAt: ctx.minutes(6.7),
    updatedAt: ctx.minutes(6.7),
  }
}

export function fixturesSeed(ctx: RunContext): SeedTask {
  return {
    key: 'contract-fixtures',
    title: 'CSV fixture & snapshot coverage',
    description: 'Create an orders fixture that exercises comma, quote, newline, and formula-prefix values, plus snapshot tests for date-range and status filtering.',
    roleId: 'tester',
    stage: 'implementation',
    status: 'done',
    deps: ['architecture'],
    skills: ['testing'],
    criteria: ['Golden CSV snapshots cover date-range and status filtering', 'Fixture includes values requiring CSV escaping (quotes, commas, newlines)'],
    scopes: ['apps/api/test/fixtures/orders-export.csv', 'apps/api/test/export.snapshot.test.ts'],
    attempts: 1,
    reviewRound: 1,
    artifact: artifact(
      'Added orders-export.csv fixtures and snapshots for three filter combinations, including values with commas, quotes, newlines, and formula prefixes.',
      'fixtures/orders-export.csv\n- row 3: "Acme, Inc."\n- row 5: "He said ""ship it"""\n- row 7: "line one\\nline two"\nsnapshots: 3 filter combinations, headers asserted',
      ['apps/api/test/fixtures/orders-export.csv', 'apps/api/test/export.snapshot.test.ts'],
      { evidence: [evidenceCommand('snapshot tests', 'pnpm --filter api test -- export.snapshot → 2 passed'), evidenceFile('fixture', 'apps/api/test/fixtures/orders-export.csv')] },
    ),
    reviews: [fixturesReview(ctx)],
    latestReviewId: 'rev-fixtures-1',
    createdAt: ctx.minutes(6.68),
    startedAt: ctx.minutes(6.68),
    finishedAt: ctx.minutes(5),
    updatedAt: ctx.minutes(5),
  }
}
