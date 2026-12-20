/**
 * Bugfix run review fixtures, including its final gate review.
 */
import type { Review } from '../../src/core/types.ts'
import { buildReview, check, crit, finding } from './builders.ts'
import { REVIEWER_ID, REVIEWER_MODEL, type RunContext } from './shared.ts'

export function tzReproduceReview(ctx: RunContext): Review {
  return buildReview({
    id: 'rev-tz-rep-1',
    taskId: ctx.taskId('reproduce'),
    round: 1,
    verdict: 'pass',
    summary: 'The reproduction is concrete and the boundary case is isolated to a single order.',
    findings: [],
    checks: [check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm typecheck' })],
    criteria: [crit('March 2026 totals are compared against the ledger with concrete rows', 'met', 'Ledger vs report rows included in notes'), crit('The drift is traced to a specific date boundary', 'met', 'Order #4821 at 00:12 UTC is grouped into February')],
    confidence: 0.93,
    createdAt: ctx.minutes(168),
  })
}

export function tzRootCauseReview(ctx: RunContext): Review {
  return buildReview({
    id: 'rev-tz-rc-1',
    taskId: ctx.taskId('root-cause'),
    round: 1,
    verdict: 'pass',
    summary: 'Root cause is correctly identified at report.ts:54 and the fix scope stays inside the billing module.',
    findings: [],
    checks: [check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm typecheck' })],
    criteria: [crit('The faulty timezone conversion is identified with file and line', 'met', 'report.ts:54 uses local getMonth()'), crit('The fix scope is limited to the billing report module', 'met', 'Only apps/api/src/billing/report.ts needs to change')],
    confidence: 0.94,
    createdAt: ctx.minutes(162),
  })
}

export function tzFixReview1(ctx: RunContext): Review {
  return buildReview({
    id: 'rev-tz-fix-1',
    taskId: ctx.taskId('fix'),
    round: 1,
    verdict: 'revise',
    summary: 'The UTC month key fixes the reported case, but the DST boundary is not covered by a test and the fix is untested for a negative offset.',
    findings: [finding({ id: 'f-tz-1', severity: 'major', category: 'tests', title: 'DST boundary is not covered', evidence: 'apps/api/test/billing.report.test.ts:22 — only March 2026 is asserted', requiredFix: 'Add a case around the DST transition and assert the UTC month key.', location: 'apps/api/test/billing.report.test.ts:22' })],
    checks: [check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm typecheck' }), check('billing tests', 'failed', true, { evidence: '1 failed: DST boundary', command: 'pnpm --filter api test -- billing.report' })],
    criteria: [crit('Month buckets are computed in UTC', 'met', 'createdAt.slice(0, 7) yields the UTC month'), crit('March 2026 report total matches the ledger', 'not_met', 'Passes for #4821 but DST case still shifts')],
    confidence: 0.85,
    createdAt: ctx.minutes(148),
  })
}

export function tzFixReview2(ctx: RunContext): Review {
  return buildReview({
    id: 'rev-tz-fix-2',
    taskId: ctx.taskId('fix'),
    round: 2,
    verdict: 'pass',
    summary: 'UTC bucketing is correct and both the midnight and DST boundaries are now covered by regression tests.',
    findings: [],
    checks: [check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm typecheck' }), check('billing tests', 'passed', true, { evidence: '4 passed, 0 failed', command: 'pnpm --filter api test -- billing.report' })],
    criteria: [crit('Month buckets are computed in UTC', 'met', 'createdAt.slice(0, 7) yields the UTC month'), crit('March 2026 report total matches the ledger', 'met', 'Ledger check reports 128,450.00 for March 2026')],
    confidence: 0.94,
    createdAt: ctx.minutes(142),
  })
}

export function tzRegressionReview(ctx: RunContext): Review {
  return buildReview({
    id: 'rev-tz-reg-1',
    taskId: ctx.taskId('regression'),
    round: 1,
    verdict: 'pass',
    summary: 'Regression test fails on the old code path and passes with the fix; Q1 totals match the ledger.',
    findings: [],
    checks: [check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm typecheck' }), check('regression', 'passed', true, { evidence: '3 passed, 0 failed', command: 'pnpm --filter api test -- billing.report.regression' })],
    criteria: [crit('Regression test fails on the old implementation and passes now', 'met', 'Verified by temporarily restoring getMonth()'), crit('January–March 2026 totals match the ledger', 'met', 'Ledger check output attached')],
    confidence: 0.95,
    createdAt: ctx.minutes(137),
  })
}

export function tzFinalReview(ctx: RunContext): Review {
  return {
    id: 'rev-tz-final-1',
    taskId: ctx.runId,
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'All four tasks passed their gates. The regression test reproduces the original drift and now passes; Q1 2026 totals match the ledger. Ready to ship.',
    findings: [finding({ id: 'f-tz-final-1', severity: 'nit', category: 'other', title: 'Consider adding the ledger check to the nightly job.', evidence: 'apps/api/test/billing.report.regression.test.ts:1', location: 'apps/api/test/billing.report.regression.test.ts:1' })],
    checks: [
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm typecheck' }),
      check('billing tests', 'passed', true, { evidence: '7 passed, 0 failed', command: 'pnpm --filter api test -- billing' }),
      check('ledger check', 'passed', true, { evidence: 'Jan–Mar 2026 totals match the ledger', command: 'node scripts/check-ledger.mjs' }),
    ],
    criteria: [
      crit('Monthly billing report totals match the ledger for March 2026', 'met', 'Ledger check: March 2026 = 128,450.00'),
      crit('Timezone drift is covered by a regression test', 'met', 'billing.report.regression.test.ts fails on the old code path'),
      crit('No changes outside the billing report module', 'met', 'git diff --stat: 3 files, all under apps/api/src/billing or apps/api/test/billing*'),
    ],
    confidence: 0.91,
    source: 'demo',
    createdAt: ctx.minutes(136.2),
  }
}
