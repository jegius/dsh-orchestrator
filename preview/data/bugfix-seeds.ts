/**
 * Bugfix run task seeds.
 */
import { artifact, evidenceCommand, evidenceFile } from './builders.ts'
import { tzFixReview1, tzFixReview2, tzRegressionReview, tzReproduceReview, tzRootCauseReview } from './bugfix-reviews.ts'
import type { RunContext } from './shared.ts'
import type { SeedTask } from './tasks.ts'

export function reproduceSeed(ctx: RunContext): SeedTask {
  return {
    key: 'reproduce',
    title: 'Reproduce timezone drift',
    description: 'Reproduce the reported drift: the March 2026 billing report totals differ from the ledger by one day for orders created near midnight UTC.',
    roleId: 'system-analyst',
    stage: 'reproduce',
    status: 'done',
    skills: ['requirements', 'testing'],
    criteria: ['March 2026 totals are compared against the ledger with concrete rows', 'The drift is traced to a specific date boundary'],
    scopes: ['docs/bugs/tz-drift.md'],
    attempts: 1,
    reviewRound: 1,
    artifact: artifact(
      'Reproduced the drift with three March 2026 orders created between 23:30 and 00:15 UTC; the report groups them by local time instead of UTC.',
      'Reproduction\n- Ledger total March 2026: 128,450.00\n- Report total: 127,980.00 (order #4821 missing)\n- Order #4821 created 2026-03-01T00:12:00Z; local timezone is UTC+3, so it lands in February.',
      ['docs/bugs/tz-drift.md'],
      { evidence: [evidenceCommand('repro script', 'node scripts/repro-tz.mjs → diff -470.00'), evidenceFile('notes', 'docs/bugs/tz-drift.md')] },
    ),
    reviews: [tzReproduceReview(ctx)],
    latestReviewId: 'rev-tz-rep-1',
    createdAt: ctx.minutes(171),
    startedAt: ctx.minutes(171),
    finishedAt: ctx.minutes(168),
    updatedAt: ctx.minutes(168),
  }
}

export function rootCauseSeed(ctx: RunContext): SeedTask {
  return {
    key: 'root-cause',
    title: 'Root cause: local-time bucket keys',
    description: 'Trace the aggregation path and identify why the month bucket uses local time instead of the billing timezone (UTC).',
    roleId: 'backend-dev',
    stage: 'root-cause',
    status: 'done',
    deps: ['reproduce'],
    skills: ['backend'],
    criteria: ['The faulty timezone conversion is identified with file and line', 'The fix scope is limited to the billing report module'],
    scopes: ['apps/api/src/billing/report.ts'],
    attempts: 1,
    reviewRound: 1,
    artifact: artifact(
      'Root cause: report.ts buckets orders with Date#getMonth() (local time) after a UTC parse. Switching to a UTC month key fixes the boundary; no schema change is needed.',
      'apps/api/src/billing/report.ts:54\nconst month = new Date(order.createdAt).getMonth() // local timezone\n\nFix: bucket by UTC year-month derived from the ISO timestamp; keep the existing query and totals unchanged.',
      ['apps/api/src/billing/report.ts'],
      { evidence: [evidenceCommand('inspection', 'rg "getMonth\\(|getFullYear\\(" apps/api/src/billing → 2 hits in report.ts')] },
    ),
    reviews: [tzRootCauseReview(ctx)],
    latestReviewId: 'rev-tz-rc-1',
    agentTrace: {
      entries: [
        { id: 'author:backend-dev:a1:1', kind: 'reasoning', at: ctx.minutes(167), stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 1, text: 'The totals are off only for orders created near midnight UTC. Let me inspect the billing report aggregation first and find where the month bucket is built.' },
        { id: 'author:backend-dev:a1:2', kind: 'tool_call', at: ctx.minutes(166.5), stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 1, toolName: 'run_code', toolCallId: 'call-1', arguments: '{"command":"rg -n getMonth apps/api/src/billing/report.ts"}' },
        { id: 'author:backend-dev:a1:3', kind: 'tool_result', at: ctx.minutes(166), stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 1, toolName: 'run_code', toolCallId: 'call-1', ok: true, text: 'apps/api/src/billing/report.ts:54: const month = new Date(order.createdAt).getMonth() // local timezone' },
        { id: 'author:backend-dev:a1:4', kind: 'reasoning', at: ctx.minutes(165), stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 2, text: 'Found it: report.ts parses the ISO timestamp and then calls getMonth(), which uses the local timezone. A UTC year-month key derived from the ISO string keeps the March boundary correct. Let me verify no other bucket path exists before changing it.' },
        { id: 'author:backend-dev:a1:5', kind: 'message', at: ctx.minutes(164), stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 2, text: 'Root cause: report.ts buckets orders with Date#getMonth() after parsing UTC; orders created 23:30-00:15 UTC land in the previous/next local month.' },
        { id: 'author:backend-dev:a1:6', kind: 'reasoning', at: ctx.minutes(164.5), stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 3, text: '## Проверка гипотезы\n\n- Сравнил локальный и UTC-ключ: `getMonth()` зависит от TZ.\n- Нужен ключ `YYYY-MM` из ISO-строки.\n\n```ts\nconst monthKey = new Date(order.createdAt).toISOString().slice(0, 7)\n```\n\n> Важно: схема БД не меняется, фильтры остаются прежними.' },
        { id: 'author:backend-dev:a1:7', kind: 'tool_call', at: ctx.minutes(164.4), stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 3, toolName: 'bash', toolCallId: 'call-bash-1', arguments: '{"command":"rg -n \\"getMonth|getFullYear\\" apps/api/src/billing/report.ts","description":"Найти построение месячного ключа"}' },
        { id: 'author:backend-dev:a1:8', kind: 'tool_result', at: ctx.minutes(164.3), stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 3, toolName: 'bash', toolCallId: 'call-bash-1', ok: true, text: 'apps/api/src/billing/report.ts:54: const month = new Date(order.createdAt).getMonth() // local timezone\napps/api/src/billing/report.ts:61: const year = new Date(order.createdAt).getFullYear()' },
        { id: 'author:backend-dev:a1:9', kind: 'tool_result', at: ctx.minutes(164.2), stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 3, toolName: 'read', toolCallId: 'call-read-1', ok: true, text: '<path>/Users/alfa/IdeaProjects/reading-tracker/docs/design/report-bucketing.md</path> <type>file</type> <content> 1: # Billing month bucketing\n 2: \n 3: ## Decision\n 4: \n 5: Bucket orders by **UTC year-month** derived from the ISO timestamp.\n 6: \n 7: - Fix: `new Date(order.createdAt).toISOString().slice(0, 7)`\n 8: - Scope: `apps/api/src/billing/report.ts` only\n 9: \n 10: ## Verification\n 11: \n 12: 1. Midnight UTC orders land in the correct month\n 13: 2. Existing query and totals stay unchanged\n </content>' },
        { id: 'review:reviewer:r1:1', kind: 'reasoning', at: ctx.minutes(163), stage: 'review', roleId: 'reviewer', round: 1, model: 'deepseek-account/deepseek-flash', step: 1, text: 'I will verify the line reference, confirm the UTC year-month key covers the midnight boundary, and check that no schema change is needed.' },
        { id: 'review:reviewer:r1:2', kind: 'message', at: ctx.minutes(162.5), stage: 'review', roleId: 'reviewer', round: 1, model: 'deepseek-account/deepseek-flash', step: 1, text: 'Pass. The faulty local-time bucket is identified at report.ts:54 and the UTC year-month key fixes the midnight boundary without schema changes.' },
      ],
    },
    createdAt: ctx.minutes(167.5),
    startedAt: ctx.minutes(167.5),
    finishedAt: ctx.minutes(162),
    updatedAt: ctx.minutes(162),
  }
}

export function fixSeed(ctx: RunContext): SeedTask {
  return {
    key: 'fix',
    title: 'Fix UTC month bucketing',
    description: 'Replace the local-time month bucket with a UTC-safe key and add a regression test covering the 00:12 UTC order. Keep the change minimal.',
    roleId: 'backend-dev',
    stage: 'fix',
    status: 'done',
    deps: ['root-cause'],
    skills: ['backend', 'testing'],
    criteria: ['Month buckets are computed in UTC', 'March 2026 report total matches the ledger'],
    scopes: ['apps/api/src/billing/report.ts', 'apps/api/test/billing.report.test.ts'],
    attempts: 2,
    reviewRound: 2,
    artifact: artifact(
      'Replaced local getMonth() with a UTC year-month key and added a regression test for order #4821. Second attempt also covers the DST boundary case flagged in round 1.',
      '// apps/api/src/billing/report.ts\nconst month = order.createdAt.slice(0, 7) // UTC YYYY-MM\n\n// apps/api/test/billing.report.test.ts\nit("keeps orders just after midnight UTC in the correct month", () => { ... })\nit("handles the DST boundary without shifting the month", () => { ... })',
      ['apps/api/src/billing/report.ts', 'apps/api/test/billing.report.test.ts'],
      { evidence: [evidenceCommand('billing tests', 'pnpm --filter api test -- billing.report → 4 passed'), evidenceCommand('ledger check', 'node scripts/check-ledger.mjs → March 2026: 128,450.00 (match)')] },
    ),
    reviews: [
      tzFixReview1(ctx),
      tzFixReview2(ctx),
    ],
    latestReviewId: 'rev-tz-fix-2',
    revisionFeedback: 'Cover the DST boundary with a regression test and assert the UTC month key.',
    createdAt: ctx.minutes(161.5),
    startedAt: ctx.minutes(161.5),
    finishedAt: ctx.minutes(142),
    updatedAt: ctx.minutes(142),
  }
}

export function regressionSeed(ctx: RunContext): SeedTask {
  return {
    key: 'regression',
    title: 'Regression test & ledger verification',
    description: 'Add an end-to-end regression that reproduces the original drift and fails on the old bucketing code. Re-run the ledger comparison for January–March 2026.',
    roleId: 'tester',
    stage: 'regression',
    status: 'done',
    deps: ['fix'],
    skills: ['testing'],
    criteria: ['Regression test fails on the old implementation and passes now', 'January–March 2026 totals match the ledger'],
    scopes: ['apps/api/test/billing.report.regression.test.ts'],
    attempts: 1,
    reviewRound: 1,
    artifact: artifact(
      'Added a regression that pins order #4821 to March 2026 and re-ran the ledger comparison for Q1 2026: all three months match.',
      'Regression\n- billing.report.regression.test.ts reproduces the old failure when getMonth() is restored.\n- Ledger check: Jan 104,210.00; Feb 118,770.00; Mar 128,450.00 — all match.',
      ['apps/api/test/billing.report.regression.test.ts'],
      { evidence: [evidenceCommand('regression', 'pnpm --filter api test -- billing.report.regression → 3 passed'), evidenceCommand('ledger check', 'node scripts/check-ledger.mjs → Jan–Mar 2026 all match')] },
    ),
    reviews: [tzRegressionReview(ctx)],
    latestReviewId: 'rev-tz-reg-1',
    createdAt: ctx.minutes(141.5),
    startedAt: ctx.minutes(141.5),
    finishedAt: ctx.minutes(137),
    updatedAt: ctx.minutes(137),
  }
}
