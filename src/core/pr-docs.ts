/** Human-gate PR documents and summaries (localized to the system/default language). */
import type { PullRequest } from './delivery.ts'
import type { Run } from './types.ts'
import { humanGateCopy, systemLanguage, type SystemLanguage } from './human-gate-text.ts'

export const SMALL_PR_LIMITS = { maxFilesPerPr: 5, maxChangedLinesPerFile: 300 } as const

export function prDocPath(pr: Pick<PullRequest, 'id' | 'taskKey'>): string {
  return 'pull-requests/' + pr.id + '-' + pr.taskKey + '.md'
}

/** Plain-text PR diff file in the bundle: line-numbered, so owner comments can anchor to diff lines. */
export function prDiffPath(pr: Pick<PullRequest, 'id' | 'taskKey'>): string {
  return 'pull-requests/' + pr.id + '-' + pr.taskKey + '.diff'
}

export function prLimitsLine(language: SystemLanguage = systemLanguage()): string {
  const copy = humanGateCopy(language)
  return copy.limitsLine + '. ' + (language.code === 'ru' ? 'Предпочитайте несколько маленьких PR одному большому.' : 'Prefer several small PRs over one large PR.')
}

export function prPushStatus(pr: Pick<PullRequest, 'pushedAt' | 'pushError' | 'remote'>, language: SystemLanguage = systemLanguage()): string {
  return humanGateCopy(language).pushStatus(pr)
}

function remoteSuffix(pr: PullRequest): string {
  return pr.reviewUrl !== undefined && pr.reviewUrl !== '' ? ' · PR: ' + pr.reviewUrl : ''
}

export function prListLines(prs: readonly PullRequest[], language: SystemLanguage = systemLanguage()): string[] {
  const copy = humanGateCopy(language)
  return prs.map(pr => copy.listLine({ id: pr.id, status: pr.status, title: pr.title, branch: pr.branch, baseBranch: pr.baseBranch, files: pr.files.length, changedLines: pr.changedLines, ...(pr.pushedAt !== undefined ? { pushedAt: pr.pushedAt } : {}), ...(pr.pushError !== undefined ? { pushError: pr.pushError } : {}), ...(pr.remote !== undefined ? { remote: pr.remote } : {}) }) + ' · ' + (language.code === 'ru' ? 'коммит ' : 'commit ') + pr.commit.slice(0, 10) + ' · ' + (language.code === 'ru' ? 'файлы: ' : 'files: ') + pr.files.map(file => file.path + ' (' + String(file.changedLines) + '/' + String(file.totalLines) + (language.code === 'ru' ? ' строк)' : ' lines)')).join(', ') + remoteSuffix(pr))
}

/** Localized summary block appended to the run artifact and shown to the human gate. */
export function prSummaryLines(run: Run, language: SystemLanguage = systemLanguage()): string[] {
  const delivery = run.delivery
  if (delivery === undefined || delivery.prs.length === 0) return []
  const copy = humanGateCopy(language)
  const base = delivery.baseline?.baseBranch ?? 'main'
  return [
    copy.summaryTitle(delivery.humanGate),
    prLimitsLine(language),
    copy.baseLine(base, delivery.prs.length, copy.basePush(delivery)),
    ...prListLines(delivery.prs, language),
    '',
  ]
}

export function prDiffFence(diff: string): string[] {
  const fence = String.fromCodePoint(96).repeat(3)
  return [fence + 'diff', diff.trimEnd(), fence]
}

function prGateLine(deliveryHumanGate: boolean | undefined, language: SystemLanguage): string {
  return deliveryHumanGate === false ? (language.code === 'ru' ? 'ВЫКЛ (авто-мерж после финального гейта)' : 'OFF (auto-merge after final gate)') : (language.code === 'ru' ? 'ВКЛ (ревью человеком + одобрение перед мержем)' : 'ON (human review + approval before merge)')
}

function prHeaderLines(pr: PullRequest, deliveryHumanGate: boolean | undefined, language: SystemLanguage): string[] {
  const doc = humanGateCopy(language).doc
  const maxFiles = SMALL_PR_LIMITS.maxFilesPerPr
  const maxLines = SMALL_PR_LIMITS.maxChangedLinesPerFile
  const ru = language.code === 'ru'
  return [
    '# ' + pr.id + ': ' + pr.title,
    '',
    '- ' + doc.task + ': ' + pr.taskKey + ' (' + pr.roleId + ' · ' + pr.stage + ')',
    '- ' + doc.branch + ': ' + pr.branch + ' → ' + pr.baseBranch + ' (base ' + pr.baseCommit.slice(0, 10) + ', commit ' + pr.commit.slice(0, 10) + ') · ' + (ru ? 'пуш: ' : 'push: ') + prPushStatus(pr, language),
    '- ' + doc.status + ': ' + pr.status + (pr.mergedAt !== undefined ? (ru ? ' (смержен ' : ' (merged at ') + pr.mergedAt + ')' : ''),
    '- ' + doc.size + ': ' + String(pr.files.length) + '/' + String(maxFiles) + (ru ? ' файлов · ' : ' files · ') + String(pr.changedLines) + (ru ? ' изменённых строк · лимит на файл ' : ' changed lines · per-file limit ') + String(maxLines),
    '- ' + doc.gate + ': ' + prGateLine(deliveryHumanGate, language),
    '- ' + prLimitsLine(language),
    ...(pr.reviewUrl !== undefined && pr.reviewUrl !== '' ? ['- ' + (ru ? 'Удалённый PR' : 'Remote PR') + ': ' + (pr.remoteNumber !== undefined ? '#' + String(pr.remoteNumber) + ' — ' : '') + pr.reviewUrl] : []),
  ]
}

function prEvidenceLines(pr: PullRequest, language: SystemLanguage): string[] {
  const doc = humanGateCopy(language).doc
  const pending = doc.pending
  return [
    '- ' + doc.reviewed + ': ' + (pr.reviewedAt ?? pending),
    '- ' + doc.tested + ': ' + (pr.testedAt ?? pending),
    '- ' + doc.ready + ': ' + (pr.readyAt ?? pending),
    '- ' + doc.merged + ': ' + (pr.mergedAt ?? doc.notMerged),
  ]
}

/** Localized Markdown PR document for the artifact bundle and human review. */
export function renderPrMarkdown(pr: PullRequest, run: Run, language: SystemLanguage = systemLanguage()): string {
  const delivery = run.delivery
  const doc = humanGateCopy(language).doc
  const maxFiles = SMALL_PR_LIMITS.maxFilesPerPr
  const maxLines = SMALL_PR_LIMITS.maxChangedLinesPerFile
  return [
    ...prHeaderLines(pr, delivery?.humanGate, language),
    '',
    doc.files,
    '',
    doc.fileHead,
    '| --- | --- | --- | --- | --- | --- |',
    ...pr.files.map(file => '| ' + file.path + ' | ' + file.status + ' | ' + String(file.additions) + ' | ' + String(file.deletions) + ' | ' + String(file.changedLines) + ' | ' + String(file.totalLines) + ' |'),
    '',
    doc.evidence,
    '',
    ...prEvidenceLines(pr, language),
    '',
    doc.diff,
    '',
    ...prDiffFence(pr.diff),
    '',
    doc.checklist,
    '',
    ...doc.checklistItems(pr.baseBranch, maxFiles, maxLines),
    '',
  ].join('\n')
}
