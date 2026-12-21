/** Human-gate/final-gate language: system default (RU) for prompts, PR docs, human-gate statuses/events and final artifact summaries. */
import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { test } from 'node:test'
import { prSummaryLines, renderPrMarkdown, type PullRequest, type PullRequestFile } from '../src/core/delivery.ts'
import { buildRunArtifact } from '../src/core/run-artifact.ts'
import { competencePromptBlock, wholeAppFinalBlock } from '../src/core/competencies.ts'
import { buildFinalReviewPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { detectSystemLanguage, ENGLISH_LANGUAGE, humanGateCopy, RUSSIAN_LANGUAGE } from '../src/core/human-gate-text.ts'
import { initRunDelivery, prepareTaskPullRequests } from '../src/host/pr-delivery.ts'
import { approveMergeAction, completeDeliveryAfterGate } from '../src/host/pr-merge.ts'
import { codingRun, initRepo, markAllDone, put, recorder, setArtifact, taskOf, type Recorder } from './pr-test-helpers.ts'

const NOW = '2026-12-21T15:00:00.000Z'
process.env['ORCHESTRATOR_LANGUAGE'] = 'ru'

function fileOf(path: string): PullRequestFile {
  return { path, status: 'modified', additions: 3, deletions: 0, changedLines: 3, totalLines: 13 }
}

function fakePr(): PullRequest {
  const files = [fileOf('server/app.js')]
  return {
    id: 'PR-01', runId: 'run-x', taskId: 't4', taskKey: 'impl-backend', roleId: 'backend-dev', stage: 'implementation', part: 1, parts: 1,
    title: 'Implement backend', branch: 'orchestrator/x/impl-backend-p1', baseBranch: 'main', baseCommit: 'abc123', commit: 'def456',
    files, changedLines: 3, diff: '+export const x = 1\n', summary: 'small PR', status: 'ready_for_merge', createdAt: NOW,
  }
}

function messageOf(rec: Recorder, type: string): string {
  return rec.events.find(event => event.type === type)?.message ?? ''
}

async function heldRun(): Promise<{ repo: string; run: ReturnType<typeof codingRun>; rec: Recorder }> {
  const repo = await initRepo()
  const run = codingRun(repo, true)
  const rec = recorder()
  await initRunDelivery({ run, now: NOW, emit: rec.emit, persist: rec.persist })
  await put(repo, 'server/app.js', 'export function app() { return 42 }\n')
  await put(repo, 'test/rate-limit.test.js', '// QA test PR\n')
  await prepareTaskPullRequests({ run, task: taskOf(run, 'impl-backend'), now: NOW, emit: rec.emit, persist: rec.persist })
  await prepareTaskPullRequests({ run, task: taskOf(run, 'tests'), now: NOW, emit: rec.emit, persist: rec.persist })
  markAllDone(run)
  setArtifact(run, 'All tasks passed', '# Result\n')
  await completeDeliveryAfterGate({ run, now: NOW, emit: rec.emit, persist: rec.persist })
  return { repo, run, rec }
}

await test('system language detection: override -> env locale -> macOS AppleLanguages -> Intl fallback', () => {
  assert.equal(detectSystemLanguage({ env: { LANG: 'ru_RU.UTF-8' } }).code, 'ru')
  assert.equal(detectSystemLanguage({ env: { LC_ALL: 'en_US.UTF-8', LANG: 'ru_RU.UTF-8' } }).code, 'en', 'LC_ALL wins over LANG')
  assert.equal(detectSystemLanguage({ env: { ORCHESTRATOR_LANGUAGE: 'ru' }, appleLanguages: ['en-US'] }).code, 'ru', 'explicit override wins')
  assert.equal(detectSystemLanguage({ env: {}, appleLanguages: ['ru-RU'], intlLocale: 'en-US' }).code, 'ru', 'macOS system language beats Node Intl')
  assert.equal(detectSystemLanguage({ env: {}, appleLanguages: [], intlLocale: 'en-US' }).code, 'en')
  assert.equal(detectSystemLanguage({ env: {}, appleLanguages: ['de-DE'] }).name, 'German')
  assert.ok(humanGateCopy(RUSSIAN_LANGUAGE).promptLine.includes('русский'))
  assert.ok(humanGateCopy(RUSSIAN_LANGUAGE).promptLine.includes('ЯЗЫКЕ СИСТЕМЫ'))
})

await test('prompts: final gate and teamlead/author blocks require the final summary, user-facing answer and human-gate docs in Russian', () => {
  const run = codingRun('/tmp', true)
  const teamlead = BUILTIN_ROLES.find(role => role.id === 'teamlead')
  if (teamlead === undefined) throw new Error('missing teamlead')
  const finalPrompt = buildFinalReviewPrompt({ run, role: teamlead, skills: [] })
  assert.match(finalPrompt, /Язык human gate/)
  assert.match(finalPrompt, /финальное резюме гейта/)
  assert.match(finalPrompt, /русский/)
  assert.match(competencePromptBlock('teamlead', 'lead_review', undefined).join('\n'), /итоговый ответ пользователю/)
  assert.match(wholeAppFinalBlock().join('\n'), /ЯЗЫКЕ СИСТЕМЫ ПО УМОЛЧАНИЮ/)
})

await test('prompts: an English system default asks for English human-gate/final text', () => {
  process.env['ORCHESTRATOR_LANGUAGE'] = 'en'
  try {
    const run = codingRun('/tmp', true)
    const teamlead = BUILTIN_ROLES.find(role => role.id === 'teamlead')
    if (teamlead === undefined) throw new Error('missing teamlead')
    assert.match(buildFinalReviewPrompt({ run, role: teamlead, skills: [] }), /SYSTEM DEFAULT LANGUAGE \(English\)/)
  } finally {
    process.env['ORCHESTRATOR_LANGUAGE'] = 'ru'
  }
})

await test('PR docs and human-gate summary are Russian in a Russian system: headings, limits, push status, checklist', () => {
  const pr = fakePr()
  const run = codingRun('/tmp', true)
  run.delivery = { humanGate: true, prs: [pr], humanGateStatus: 'pending' }
  const doc = renderPrMarkdown(pr, run)
  assert.match(doc, /## Файлы/)
  assert.match(doc, /## Ревью и тестовые доказательства/)
  assert.match(doc, /## Чек-лист human gate/)
  assert.match(doc, /Лимиты маленького PR: максимум 5 файлов на PR, максимум 300 изменённых строк на файл/)
  assert.match(doc, /человеком/)
  const summary = prSummaryLines(run).join('\n')
  assert.match(summary, /## Маленькие pull request \(human gate: ВКЛ\)/)
  assert.match(summary, /Базовая ветка: main/)
  assert.match(summary, /пуш: не запушен/)
})

await test('human gate hold in Russian: status, events, artifact summary, PR block and task counter are localized', async () => {
  const { repo, run, rec } = await heldRun()
  try {
    assert.equal(run.status, 'needs_human')
    assert.match(String(run.statusReason), /Human gate: 2 маленьких PR готовы к ревью/)
    assert.match(messageOf(rec, 'delivery.enabled'), /human gate ВКЛ/)
    assert.match(messageOf(rec, 'run.human_gate'), /Human gate: 2 маленьких PR/)
    assert.match(String(run.artifact?.content), /## Маленькие pull request \(human gate: ВКЛ\)/)
    assert.match(String(run.artifact?.summary), /задач выполнено/)
    assert.ok(String(run.artifact?.summary).includes('Human gate: 2 маленьких PR'))
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('human gate approval in Russian: merge status/event and artifact summary are localized; EN fallback uses tasks done', async () => {
  const { repo, run, rec } = await heldRun()
  try {
    await approveMergeAction({ run, reason: 'Проверено человеком, ок', emit: rec.emit, persist: rec.persist, releaseRunner: () => undefined, notifyWaiters: () => undefined })
    assert.equal(run.status, 'completed')
    assert.match(run.statusReason ?? '', /Human gate одобрен: 2 маленьких PR смержены в main/)
    assert.match(run.artifact?.summary ?? '', /Human gate одобрен владельцем: Проверено человеком, ок/)
    assert.ok(rec.events.some(event => event.type === 'pr.merged' && event.message.includes('смержен в main')))
    assert.match(buildRunArtifact(run, 'PASS', RUSSIAN_LANGUAGE).summary, /\(\d+\/\d+ задач выполнено\)$/)
    assert.match(buildRunArtifact(run, 'PASS', ENGLISH_LANGUAGE).summary, /\(\d+\/\d+ tasks done\)$/)
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})
