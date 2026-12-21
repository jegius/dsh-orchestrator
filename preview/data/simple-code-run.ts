/** Preview-only run: simple LeetCode-style function task — artifact viewer shows code output, not a project tree. */
import type { OrchestratorSettings, Run, Task } from '../../src/core/types.ts'
import { buildBugfixRun } from './bugfix-run.ts'
import { iso } from './shared.ts'

const SOLUTION_FILES = ['server/leetcode-2060/solution.js', 'server/leetcode-2060/HANDOFF.md']
const SUMMARY = 'Решение готово: функция possiblyEquals реализована на JavaScript, 80/80 тестов и независимый oracle подтверждают корректность; сложность — best known.'

export function buildSimpleCodeRun(now: number, limits: OrchestratorSettings['review']): Run {
  const base = buildBugfixRun(now, limits)
  const source = base.tasks.find(task => task.stage === 'fix') ?? base.tasks[0]
  if (source === undefined) throw new Error('bugfix fixture has no tasks')
  const task: Task = {
    ...source,
    id: 't-simple-impl',
    key: 'impl-backend',
    title: 'Implement possiblyEquals (LeetCode 2060)',
    roleId: 'backend-dev',
    stage: 'implementation',
    status: 'done',
    dependsOn: [],
    writeScopes: ['server/'],
    artifact: {
      summary: 'Функция possiblyEquals реализована; 80/80 тестов, oracle 14/14, сложность best known.',
      content: '# Решение LeetCode 2060\n\n- server/leetcode-2060/solution.js экспортирует possiblyEquals(s1, s2).\n- Время: O(n·m·(B1+B2+1)); память: auxiliary O((J+1)(min(n,m)+1)(B1+B2+1)) — best known.\n- Проверено: 80/80 тестов, oracle 14/14, 488 601 пара в differential-пробе.\n',
      files: SOLUTION_FILES,
    },
    reviews: source.reviews,
  }
  const baseReview = base.finalReviewRecord
  if (baseReview === undefined) throw new Error('bugfix fixture has no final review')
  return {
    ...base,
    id: 'run-simple-code-2060',
    request: 'Solve LeetCode 2060 (possiblyEquals) in JavaScript — return true iff some original string can be encoded as both s1 and s2',
    playbookId: 'coding',
    status: 'completed',
    tasks: [task],
    counters: { revisions: 0, tasksTotal: 1, tasksDone: 1 },
    finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: ['review-core', 'review-final'] },
    finalReviewRecord: {
      ...baseReview,
      id: 'rev-final-simple',
      taskId: 'run-simple-code-2060',
      verdict: 'pass',
      summary: 'Проверка пройдена: решение корректно, тесты и независимый oracle совпадают, сложность best known.',
      findings: [],
      criteria: [],
    },
    finalReviewDecision: { outcome: 'pass', reasons: ['all criteria traced'], blockingFindingIds: [] },
    artifact: {
      summary: SUMMARY,
      content: '# LeetCode 2060 — решение\n\n' + SUMMARY + '\n\nФайл: server/leetcode-2060/solution.js.\n',
      files: SOLUTION_FILES,
    },
    events: [],
    eventSeq: 0,
    createdAt: iso(now - 600_000),
    startedAt: iso(now - 590_000),
    finishedAt: iso(now - 60_000),
    updatedAt: iso(now - 60_000),
  }
}
