/**
 * Main run review fixtures for analysis, planning, and fixtures tasks.
 */
import type { Review } from '../../src/core/types.ts'
import { check, crit, finding } from './builders.ts'
import { REVIEWER_ID, REVIEWER_MODEL, type RunContext } from './shared.ts'

export function reqReview(ctx: RunContext): Review {
  return {
    id: 'rev-req-1',
    taskId: ctx.taskId('requirements'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'Requirements are complete and testable. Both acceptance criteria trace to the request; no blocking gaps.',
    findings: [finding({ id: 'f-req-1', severity: 'nit', category: 'requirements', title: 'Filter parameters could be named from/to to match the API contract.', evidence: 'docs/features/csv-export.md:18 — "start date" and "end date"', location: 'docs/features/csv-export.md:18' })],
    checks: [
      check('requirements traced', 'passed', true, { evidence: '2/2 acceptance criteria map to the request', command: 'manual trace' }),
      check('edge cases listed', 'passed', true, { evidence: 'Empty result, inverted range, and 50k-row cap are covered', command: 'docs/features/csv-export.md:31-48' }),
    ],
    criteria: [
      crit('CSV includes all visible order columns (id, customer, status, total, created date)', 'met', 'Column list matches the orders table in docs/features/csv-export.md:9'),
      crit('Date-range and status filters are validated and documented', 'met', 'Validation rules and UTC semantics documented at docs/features/csv-export.md:22-29'),
    ],
    confidence: 0.94,
    source: 'demo',
    createdAt: ctx.minutes(12.6),
  }
}

export function archReview1(ctx: RunContext): Review {
  return {
    id: 'rev-arch-1',
    taskId: ctx.taskId('architecture'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'Contract is close, but two blocking gaps remain: the export size is unbounded and the date-filter timezone is undefined.',
    findings: [
      finding({ id: 'f-arch-1', severity: 'major', category: 'architecture', title: 'No bound on export size', evidence: 'docs/adr/0007-csv-export.md:42 — "stream all matching rows"', requiredFix: 'Define a hard row cap, return 413 with a structured error, and document the limit.', location: 'docs/adr/0007-csv-export.md:42' }),
      finding({ id: 'f-arch-2', severity: 'major', category: 'requirements', title: 'Date-filter timezone is undefined', evidence: 'Contract accepts YYYY-MM-DD without stating how days map to instants', requiredFix: 'Pin filters to UTC and document inclusive/exclusive boundaries.', location: 'docs/adr/0007-csv-export.md:19' }),
    ],
    checks: [
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm --filter api typecheck' }),
      check('contract snapshot', 'skipped', true, { evidence: 'No snapshot exists until the endpoint is implemented', command: 'pnpm --filter api test -- export' }),
    ],
    criteria: [
      crit('API contract defines GET /orders/export with date and status filters', 'met', 'Contract section lists all three query parameters'),
      crit('Streaming strategy bounds memory for 50k rows', 'not_met', 'No row cap or memory bound is stated'),
    ],
    confidence: 0.81,
    source: 'demo',
    createdAt: ctx.minutes(10.3),
  }
}

export function archReview2(ctx: RunContext): Review {
  return {
    id: 'rev-arch-2',
    taskId: ctx.taskId('architecture'),
    round: 2,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'The revised ADR bounds the export, pins filters to UTC, and documents the 413 error. Ready for implementation.',
    findings: [finding({ id: 'f-arch-3', severity: 'minor', category: 'architecture', title: '413 body format is described in prose only.', evidence: 'docs/adr/0007-csv-export.md:44', requiredFix: 'Add the JSON error example to the contract appendix.', location: 'docs/adr/0007-csv-export.md:44' })],
    checks: [
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm --filter api typecheck' }),
      check('contract snapshot', 'passed', true, { evidence: '1 contract snapshot updated: export.contract.spec.ts', command: 'pnpm --filter api test -- export.contract' }),
    ],
    criteria: [
      crit('API contract defines GET /orders/export with date and status filters', 'met', 'Contract section lists from, to, status with validation rules'),
      crit('Streaming strategy bounds memory for 50k rows', 'met', 'ADR caps exports at 50,000 rows and streams via a database cursor'),
    ],
    confidence: 0.92,
    source: 'demo',
    createdAt: ctx.minutes(8.6),
  }
}

export function planReview(ctx: RunContext): Review {
  return {
    id: 'rev-plan-1',
    taskId: ctx.taskId('plan'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'Parallel implementation tasks have disjoint write scopes; integration and QA are sequenced after both implementations.',
    findings: [],
    checks: [
      check('write scopes disjoint', 'passed', true, { evidence: 'Backend owns apps/api/**, frontend owns apps/web/**', command: 'manual review' }),
      check('DAG has no cycles', 'passed', true, { evidence: 'Topological order: requirements → architecture → implementation → integration → qa → final', command: 'docs/plans/csv-export.md:12' }),
    ],
    criteria: [
      crit('Parallel tasks have disjoint write scopes', 'met', 'apps/api/src/** and apps/web/src/** do not overlap'),
      crit('Integration and QA gates are sequenced after implementation', 'met', 'integration depends on be-export, fe-export-dialog, and perf-export; qa-e2e depends on integration'),
    ],
    confidence: 0.95,
    source: 'demo',
    createdAt: ctx.minutes(6.7),
  }
}

export function fixturesReview(ctx: RunContext): Review {
  return {
    id: 'rev-fixtures-1',
    taskId: ctx.taskId('contract-fixtures'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'Fixtures cover comma, quote, newline, and formula-prefix values; snapshots assert headers and row order.',
    findings: [finding({ id: 'f-fix-1', severity: 'minor', category: 'tests', title: 'Fixture does not include a trailing empty cell.', evidence: 'apps/api/test/fixtures/orders-export.csv:7', location: 'apps/api/test/fixtures/orders-export.csv:7' })],
    checks: [
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm --filter api typecheck' }),
      check('fixture tests', 'passed', true, { evidence: '2 passed, 0 failed', command: 'pnpm --filter api test -- export.snapshot' }),
    ],
    criteria: [
      crit('Golden CSV snapshots cover date-range and status filtering', 'met', 'Snapshot suite covers three filter combinations'),
      crit('Fixture includes values requiring CSV escaping (quotes, commas, newlines)', 'met', 'Orders fixture rows 3, 5, and 7 include comma, quote, and newline values'),
    ],
    confidence: 0.93,
    source: 'demo',
    createdAt: ctx.minutes(5),
  }
}
