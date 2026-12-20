/**
 * Main run review fixtures for backend and frontend implementation tasks.
 */
import type { Review } from '../../src/core/types.ts'
import { check, crit, finding } from './builders.ts'
import { REVIEWER_ID, REVIEWER_MODEL, type RunContext } from './shared.ts'

export function beReview1(ctx: RunContext): Review {
  return {
    id: 'rev-be-1',
    taskId: ctx.taskId('be-export'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'The endpoint shape is right, but two major defects block the pass: formula injection escaping and inverted date-range handling.',
    findings: [
      finding({ id: 'f-be-1', severity: 'major', category: 'security', title: 'CSV escaping does not neutralize spreadsheet formula prefixes', evidence: 'apps/api/src/export/orders.ts:118 — cell values are quoted, but values starting with =, +, -, or @ are written verbatim', requiredFix: 'Prefix dangerous cells with a single quote and cover each prefix with a unit test.', location: 'apps/api/src/export/orders.ts:118' }),
      finding({ id: 'f-be-2', severity: 'major', category: 'correctness', title: 'Inverted date range returns 500 instead of 400', evidence: 'apps/api/src/routes/orders.ts:64 — from > to reaches the query builder and throws', requiredFix: 'Validate from <= to and return 400 with code invalid_range.', location: 'apps/api/src/routes/orders.ts:64' }),
    ],
    checks: [
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm --filter api typecheck' }),
      check('unit tests', 'failed', true, { evidence: '2 failed: export.spec.ts > escapes formula prefixes; export.spec.ts > rejects inverted range', command: 'pnpm --filter api test -- export.spec' }),
      check('lint', 'skipped', false, { evidence: 'Lint runs in CI on the final diff', command: 'pnpm --filter api lint' }),
    ],
    criteria: [
      crit('GET /api/orders/export streams CSV with the documented headers', 'met', 'Snapshot matches the documented header order'),
      crit('Filters apply before pagination and reject inverted ranges with 400', 'not_met', 'from > to throws before validation'),
      crit('CSV cells are escaped against spreadsheet formula injection', 'not_met', '=, +, -, @ prefixes are not neutralized'),
    ],
    confidence: 0.88,
    source: 'demo',
    createdAt: ctx.minutes(2.6),
  }
}

export function feReview1(ctx: RunContext): Review {
  return {
    id: 'rev-fe-1',
    taskId: ctx.taskId('fe-export-dialog'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'The dialog works for the happy path, but invalid ranges are silent and the status select has no accessible name.',
    findings: [
      finding({ id: 'f-fe-1', severity: 'major', category: 'correctness', title: 'Invalid date range is not surfaced to the user', evidence: 'apps/web/src/features/orders/ExportDialog.tsx:71 — submit is disabled, but no inline error or aria-describedby is rendered', requiredFix: 'Show an inline error, set aria-invalid on both date inputs, and describe the constraint.', location: 'apps/web/src/features/orders/ExportDialog.tsx:71' }),
      finding({ id: 'f-fe-2', severity: 'minor', category: 'requirements', title: 'Status filter has no accessible name', evidence: 'apps/web/src/features/orders/ExportDialog.tsx:96 — select has no label or aria-label', requiredFix: 'Add a visible label associated with the select.', location: 'apps/web/src/features/orders/ExportDialog.tsx:96' }),
    ],
    checks: [
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm --filter web typecheck' }),
      check('component tests', 'failed', true, { evidence: '1 failed: ExportDialog > shows an error for inverted ranges', command: 'pnpm --filter web test -- ExportDialog' }),
    ],
    criteria: [
      crit('Dialog exposes date-range and status filters with validation', 'not_met', 'Invalid range disables submit without explaining why'),
      crit('Export action shows progress, errors, and is keyboard accessible', 'met', 'Progress bar has aria-valuenow; Escape closes the dialog'),
      crit('All controls have accessible names and visible focus states', 'not_met', 'Status select lacks an accessible name'),
    ],
    confidence: 0.86,
    source: 'demo',
    createdAt: ctx.minutes(2.35),
  }
}

export function feReview2(ctx: RunContext): Review {
  return {
    id: 'rev-fe-2',
    taskId: ctx.taskId('fe-export-dialog'),
    round: 2,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'Validation is visible now, but progress announcements are still missing, long ranges are accepted, and focus is not restored on close. One major and two minor findings remain.',
    findings: [
      finding({ id: 'f-fe-3', severity: 'major', category: 'requirements', title: 'Progress state is not announced to assistive technology', evidence: 'apps/web/src/features/orders/ExportDialog.tsx:122 — progress bar updates aria-valuenow, but there is no aria-live region', requiredFix: 'Add a polite live region that announces export start, completion, and failure.', location: 'apps/web/src/features/orders/ExportDialog.tsx:122' }),
      finding({ id: 'f-fe-4', severity: 'minor', category: 'correctness', title: 'Ranges longer than 366 days are accepted', evidence: 'apps/web/src/features/orders/ExportDialog.tsx:66 — only from <= to is validated', requiredFix: 'Cap the range at 366 days and explain the limit inline.', location: 'apps/web/src/features/orders/ExportDialog.tsx:66' }),
      finding({ id: 'f-fe-5', severity: 'minor', category: 'integration', title: 'Focus is not returned to the trigger after closing the dialog', evidence: 'apps/web/src/features/orders/ExportDialog.tsx:48 — dialog unmounts without restoring focus', requiredFix: 'Return focus to the export button when the dialog closes.', location: 'apps/web/src/features/orders/ExportDialog.tsx:48' }),
    ],
    checks: [
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm --filter web typecheck' }),
      check('component tests', 'passed', true, { evidence: '6 passed, 0 failed', command: 'pnpm --filter web test -- ExportDialog' }),
      check('axe audit', 'failed', true, { evidence: '1 violation: aria-progressbar-name on the export progress bar', command: 'pnpm --filter web test:a11y -- ExportDialog' }),
    ],
    criteria: [
      crit('Dialog exposes date-range and status filters with validation', 'met', 'Inline error and aria-invalid now render for inverted ranges'),
      crit('Export action shows progress, errors, and is keyboard accessible', 'met', 'Progress, error, and cancel states are reachable by keyboard'),
      crit('All controls have accessible names and visible focus states', 'not_met', 'Progress announcement and focus restoration are missing'),
    ],
    confidence: 0.9,
    source: 'demo',
    createdAt: ctx.minutes(0.8),
  }
}

export function beTestsReview1(ctx: RunContext): Review {
  return {
    id: 'rev-betests-1',
    taskId: ctx.taskId('be-export-tests'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'Filter coverage is solid, but formula injection is not exercised and the empty-result case has no assertion.',
    findings: [
      finding({ id: 'f-bet-1', severity: 'major', category: 'tests', title: 'No test asserts formula-injection escaping', evidence: 'apps/api/test/export.filters.test.ts — no case starts with =, +, -, or @', requiredFix: 'Add a case with =SUM(A1:A2) and assert the leading quote in the CSV cell.', location: 'apps/api/test/export.filters.test.ts:1' }),
      finding({ id: 'f-bet-2', severity: 'minor', category: 'tests', title: 'Empty result set is not asserted', evidence: 'apps/api/test/export.filters.test.ts:41 — suite assumes at least one row', requiredFix: 'Assert the header-only CSV for a filter with no matches.', location: 'apps/api/test/export.filters.test.ts:41' }),
    ],
    checks: [
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm --filter api typecheck' }),
      check('contract tests', 'failed', true, { evidence: '1 failed: export.filters.test.ts > handles formula prefixes', command: 'pnpm --filter api test -- export.filters' }),
    ],
    criteria: [
      crit('Tests cover date-range, status, and combined filters', 'met', 'Three filter combinations are asserted against the snapshot'),
      crit('CSV formula injection and escaping are asserted', 'not_met', 'No formula-prefix case exists'),
      crit('Inverted ranges return 400 with a stable error code', 'not_met', 'Inverted range case expects 200'),
    ],
    confidence: 0.9,
    source: 'demo',
    createdAt: ctx.minutes(3.3),
  }
}

export function beTestsReview2(ctx: RunContext): Review {
  return {
    id: 'rev-betests-2',
    taskId: ctx.taskId('be-export-tests'),
    round: 2,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'Budget exhausted with one blocker open: the inverted-range test encodes the wrong expected status and contradicts the contract.',
    findings: [
      finding({ id: 'f-bet-3', severity: 'blocker', category: 'tests', title: 'Inverted-range test expects 200, contradicting the contract', evidence: 'apps/api/test/export.filters.test.ts:88 — expects status 200 for from=2026-03-10&to=2026-03-01', requiredFix: 'Expect 400 with body code invalid_range and align with route validation.', location: 'apps/api/test/export.filters.test.ts:88' }),
      finding({ id: 'f-bet-4', severity: 'major', category: 'tests', title: 'Formula-injection case uses a value that does not start with =', evidence: 'apps/api/test/export.filters.test.ts:64 — value is "sum(A1:A2)" without the leading =', requiredFix: 'Use "=SUM(A1:A2)" and assert the leading quote in the serialized cell.', location: 'apps/api/test/export.filters.test.ts:64' }),
    ],
    checks: [
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm --filter api typecheck' }),
      check('contract tests', 'failed', false, { evidence: '1 passed, 2 failed: inverted range; formula prefix', command: 'pnpm --filter api test -- export.filters' }),
    ],
    criteria: [
      crit('Tests cover date-range, status, and combined filters', 'met', 'Filter matrix passes for valid ranges'),
      crit('CSV formula injection and escaping are asserted', 'not_met', 'Case uses sum(A1:A2) without a leading ='),
      crit('Inverted ranges return 400 with a stable error code', 'not_met', 'Test still expects 200'),
    ],
    confidence: 0.93,
    source: 'demo',
    createdAt: ctx.minutes(2.1),
  }
}
