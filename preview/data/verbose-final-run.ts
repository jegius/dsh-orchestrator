/** Preview-only third run: verbose final-gate escalation (escalate) to demonstrate the compact plaque + scrollable modal. */
import type { Finding, GateDecision, OrchestratorSettings, Run } from '../../src/core/types.ts'
import { buildBugfixRun } from './bugfix-run.ts'
import { iso } from './shared.ts'

const LONG_SUMMARY = [
  'Проверка не пройдена: итоговый критерий AC-6/N2 остаётся частично выполненным, а два объявленных follow-up не были выполнены до финального гейта.',
  'Подробности: в файле docs/analysis/leetcode-2060-analysis.md раздел 7 по-прежнему ссылается на снятое требование RSS-монотонности; в docs/design/leetcode-2060-design.md остались устаревшие ссылки на AC-6/RSS; в test-results/leetcode-2060/TEST-REPORT.md отсутствует переназначение AC-6-M/N2-b.',
  'Кроме того, в HANDOFF.md разработчика указан неверный размер исчерпывающего корпуса (340 вместо 324), а в плане перечислены артефакты leetcode-2060/final/, которых нет в рабочей папке.',
  'Рекомендация: переформулировать N2/AC-6 как измеримый критерий стабильности памяти, синхронизировать анализ, дизайн и QA-отчёт, исправить HANDOFF и удалить/создать заявленные артефакты, после чего повторить финальный гейт.',
  'Технические доказательства: server/leetcode-2060/solution.js (SHA-256 f35f0fa0…9f44), 80/80 тестов, oracle 14/14, 488 601 пара, независимый oracle — 0 расхождений; сложность O(n·m·(B1+B2+1)), auxiliary O((J+1)(min(n,m)+1)(B1+B2+1)).',
  'Этот длинный текст нужен, чтобы проверить, что плашка остаётся компактной (не более 500 символов), а полное описание открывается в модальном окне с прокруткой.',
].join(' ')

const FINDINGS: Finding[] = [
  {
    id: 'f-verbose-1',
    severity: 'major',
    category: 'requirements',
    title: 'AC-6/N2 остаётся частично выполненным: в анализе и дизайне остались ссылки на снятое требование RSS-монотонности, а измеримый критерий памяти не синхронизирован с QA-отчётом.',
    evidence: 'docs/analysis/leetcode-2060-analysis.md §7; docs/design/leetcode-2060-design.md §8; test-results/leetcode-2060/TEST-REPORT.md §4',
    requiredFix: 'Переформулировать AC-6/N2 как измеримый критерий стабильности памяти и синхронизировать все три документа; отчёт QA должен явно переназначить AC-6-M/N2-b.',
    location: 'docs/analysis/leetcode-2060-analysis.md:341',
  },
  {
    id: 'f-verbose-2',
    severity: 'major',
    category: 'correctness',
    title: 'Объявленные lead-review follow-up задачи не были выполнены до финального гейта: анализ и QA-отчёт не закрывают D1–D3.',
    evidence: 'events run.final_review_started; docs/reviews/leetcode-2060-lead-review.md',
    requiredFix: 'Выполнить follow-up задачи, приложить артефакты и повторить финальный гейт.',
    location: 'docs/reviews/leetcode-2060-lead-review.md:88',
  },
  {
    id: 'f-verbose-3',
    severity: 'minor',
    category: 'other',
    title: 'В HANDOFF.md указан неверный размер исчерпывающего корпуса (340 вместо 324).',
    evidence: 'server/leetcode-2060/HANDOFF.md:18',
    location: 'server/leetcode-2060/HANDOFF.md:18',
  },
]

const DECISION: GateDecision = {
  outcome: 'escalate',
  reasons: [
    'final reviewer requested changes; M0/M1 escalates final-gate revisions to a human instead of auto-reopening tasks',
    'final review does not trace task criterion: plan: Every task is assigned to the right archetype',
    'final review does not trace task criterion: analysis: Acceptance criteria are testable and traceable for every downstream layer',
  ],
  blockingFindingIds: ['f-verbose-1'],
}

export function buildVerboseFinalRun(now: number, limits: OrchestratorSettings['review']): Run {
  const base = buildBugfixRun(now, limits)
  const baseReview = base.finalReviewRecord
  if (baseReview === undefined) throw new Error('bugfix run fixture has no final review')
  const run: Run = {
    ...base,
    id: 'run-verbose-final-5e2a',
    request: 'Fix timezone drift in the monthly billing report — verbose final gate escalation demo',
    status: 'needs_human',
    finalReviewRecord: { ...baseReview, id: 'rev-verbose-final', verdict: 'revise', summary: LONG_SUMMARY, findings: FINDINGS, confidence: 0.78 },
    finalReviewDecision: DECISION,
    statusReason: 'Final gate did not pass: ' + DECISION.reasons.join('; '),
    events: [
      ...base.events,
      { seq: base.eventSeq + 1, runId: 'run-verbose-final-5e2a', at: iso(now), type: 'run.final_review_started', message: 'Final delivery gate by teamlead' },
      { seq: base.eventSeq + 2, runId: 'run-verbose-final-5e2a', at: iso(now), type: 'run.final_reviewed', message: 'Final review revise: ' + LONG_SUMMARY.slice(0, 160) },
      { seq: base.eventSeq + 3, runId: 'run-verbose-final-5e2a', at: iso(now), type: 'run.needs_human', message: 'Final gate did not pass: ' + DECISION.reasons.join('; ') },
    ],
    eventSeq: base.eventSeq + 3,
  }
  delete run.artifact
  return run
}
