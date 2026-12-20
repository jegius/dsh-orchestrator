/**
 * Main run seeds for implementation tasks.
 */
import { artifact, evidenceCommand, evidenceFile } from './builders.ts'
import { beReview1, beTestsReview1, beTestsReview2, feReview1, feReview2 } from './main-reviews-impl.ts'
import type { RunContext } from './shared.ts'
import type { SeedTask } from './tasks.ts'

export function beExportSeed(ctx: RunContext): SeedTask {
  return {
    key: 'be-export',
    title: 'Backend CSV export endpoint',
    description: 'Implement GET /api/orders/export with validation, cursor streaming, CSV escaping, and structured errors. Add unit tests for escaping and inverted ranges.',
    roleId: 'backend-dev',
    stage: 'implementation',
    status: 'in_review',
    deps: ['architecture'],
    skills: ['backend', 'testing'],
    criteria: ['GET /api/orders/export streams CSV with the documented headers', 'Filters apply before pagination and reject inverted ranges with 400', 'CSV cells are escaped against spreadsheet formula injection'],
    scopes: ['apps/api/src/export/orders.ts', 'apps/api/src/routes/orders.ts', 'apps/api/src/export/stream.ts'],
    attempts: 2,
    reviewRound: 2,
    artifact: artifact(
      'Endpoint streams CSV through a cursor, validates the date range, and escapes cells. Second attempt addresses round-1 findings: formula prefixes are neutralized and from > to returns 400 invalid_range.',
      '// apps/api/src/export/orders.ts (excerpt)\nconst FORMULA_PREFIX = /^[=+\\-@]/\nexport function csvCell(value: unknown): string {\n  let text = value === null || value === undefined ? "" : String(value)\n  if (FORMULA_PREFIX.test(text)) text = "\'" + text\n  return "\"" + text.replace(/"/g, "\"\"") + "\""\n}\n\n// apps/api/src/routes/orders.ts (excerpt)\nif (from > to) return problem(400, "invalid_range", "from must be on or before to")\nconst rows = await streamOrders({ from, to, status }, res)',
      ['apps/api/src/export/orders.ts', 'apps/api/src/export/stream.ts', 'apps/api/src/routes/orders.ts', 'apps/api/test/export.spec.ts'],
      { evidence: [evidenceCommand('api typecheck', 'pnpm --filter api typecheck → 0 errors'), evidenceCommand('api unit tests', 'pnpm --filter api test -- export.spec → 5 passed (previously 2 failed)'), evidenceCommand('diff', 'git diff --stat → 4 files changed, 286 insertions(+), 18 deletions(-)')] },
    ),
    reviews: [beReview1(ctx)],
    latestReviewId: 'rev-be-1',
    revisionFeedback: 'Neutralize =, +, -, @ prefixes in CSV cells and validate from <= to before querying. Cover both with unit tests.',
    createdAt: ctx.minutes(4.98),
    startedAt: ctx.minutes(4.98),
    updatedAt: ctx.minutes(1.2),
  }
}

export function feExportDialogSeed(ctx: RunContext): SeedTask {
  return {
    key: 'fe-export-dialog',
    title: 'Export dialog & filter controls',
    description: 'Build the export dialog with date-range and status filters, validation, progress, error handling, and accessible names. Cover with component tests.',
    roleId: 'frontend-dev',
    stage: 'implementation',
    status: 'changes_requested',
    deps: ['architecture'],
    skills: ['frontend', 'testing'],
    criteria: ['Dialog exposes date-range and status filters with validation', 'Export action shows progress, errors, and is keyboard accessible', 'All controls have accessible names and visible focus states'],
    scopes: ['apps/web/src/features/orders/ExportDialog.tsx', 'apps/web/src/features/orders/export-api.ts'],
    attempts: 2,
    reviewRound: 2,
    artifact: artifact(
      'Second attempt adds inline range validation, aria-invalid on both date inputs, and a labelled status select. Round-2 review still blocks on progress announcements and range limits.',
      '// apps/web/src/features/orders/ExportDialog.tsx (excerpt)\n<label htmlFor="export-from">From</label>\n<input id="export-from" type="date" aria-invalid={rangeError !== null} aria-describedby="range-error" />\n<p id="range-error" role="alert">{rangeError}</p>\n<label htmlFor="export-status">Status</label>\n<select id="export-status" value={status} onChange={...}>...</select>',
      ['apps/web/src/features/orders/ExportDialog.tsx', 'apps/web/src/features/orders/export-api.ts', 'apps/web/src/features/orders/ExportDialog.test.tsx'],
      { evidence: [evidenceCommand('web typecheck', 'pnpm --filter web typecheck → 0 errors'), evidenceCommand('component tests', 'pnpm --filter web test -- ExportDialog → 6 passed'), evidenceCommand('axe audit', 'pnpm --filter web test:a11y → 1 violation (aria-progressbar-name)', false)] },
    ),
    reviews: [feReview1(ctx), feReview2(ctx)],
    latestReviewId: 'rev-fe-2',
    revisionFeedback: 'Add a polite live region for export progress, cap ranges at 366 days with an inline message, and restore focus to the trigger on close.',
    createdAt: ctx.minutes(4.96),
    startedAt: ctx.minutes(4.96),
    updatedAt: ctx.minutes(0.8),
  }
}

export function beExportTestsSeed(ctx: RunContext): SeedTask {
  return {
    key: 'be-export-tests',
    title: 'API contract tests for CSV filters',
    description: 'Cover date-range, status, and combined filters against the streaming endpoint, including escaping and invalid ranges. Assert stable error codes.',
    roleId: 'tester',
    stage: 'implementation',
    status: 'blocked',
    deps: ['architecture', 'contract-fixtures'],
    skills: ['testing', 'backend'],
    criteria: ['Tests cover date-range, status, and combined filters', 'CSV formula injection and escaping are asserted', 'Inverted ranges return 400 with a stable error code'],
    scopes: ['apps/api/test/export.filters.test.ts'],
    attempts: 3,
    reviewRound: 2,
    artifact: artifact(
      'Added a filter matrix over the streaming endpoint. Round 2 still fails: the inverted-range test expects 200 instead of 400 invalid_range, and the formula case omits the leading "=".',
      '// apps/api/test/export.filters.test.ts (excerpt)\nit("rejects inverted ranges", async () => {\n  const res = await request(app).get("/api/orders/export?from=2026-03-10&to=2026-03-01")\n  expect(res.status).toBe(200) // BUG: contract requires 400 invalid_range\n})\n\nit("escapes formula prefixes", async () => {\n  const csv = await exportWithCell("sum(A1:A2)") // BUG: value does not start with "="\n  expect(csv).toContain("sum(A1:A2)")\n})',
      ['apps/api/test/export.filters.test.ts'],
      { evidence: [evidenceCommand('contract tests', 'pnpm --filter api test -- export.filters → 1 passed, 2 failed', false), evidenceFile('test file', 'apps/api/test/export.filters.test.ts')] },
    ),
    reviews: [beTestsReview1(ctx), beTestsReview2(ctx)],
    latestReviewId: 'rev-betests-2',
    revisionFeedback: 'Expect 400 invalid_range for inverted ranges; use "=SUM(A1:A2)" for the formula case and assert the leading quote.',
    blockedReason: 'Revision budget exhausted (2 of 2 revisions). 1 blocker remains: the inverted-range test expects 200 instead of 400 invalid_range.',
    createdAt: ctx.minutes(4.94),
    startedAt: ctx.minutes(4.9),
    updatedAt: ctx.minutes(2.1),
  }
}

export function perfExportSeed(ctx: RunContext): SeedTask {
  return {
    key: 'perf-export',
    title: 'Streaming & memory guard for large exports',
    description: 'Verify the cursor-based streaming path against a 50,000-row export: bound heap usage, close the cursor on abort, and add a benchmark note to the ADR.',
    roleId: 'backend-dev',
    stage: 'implementation',
    status: 'in_progress',
    deps: ['architecture'],
    skills: ['backend'],
    criteria: ['Export of 50k rows stays under 150 MB heap', 'Abort signal closes the database cursor'],
    scopes: ['apps/api/src/export/stream.ts', 'apps/api/test/export.memory.test.ts'],
    attempts: 1,
    reviewRound: 0,
    reviews: [],
    createdAt: ctx.minutes(3.3),
    startedAt: ctx.minutes(3.3),
    updatedAt: ctx.minutes(0.4),
  }
}
