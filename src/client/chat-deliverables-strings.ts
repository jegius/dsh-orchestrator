/** Local RU/EN copy for lead-chat PR and code deliverables with review comments. */
import type { Lang } from './strings.ts'

export interface ChatDeliverablesCopy {
  title: string
  commentsAfterRun: string
  openPr: string
  commentPr: string
  openCode: string
  codeArtifact: string
  hint: string
  files: (n: number, lines: number) => string
  status: (status: string) => string
}

const STATUSES: Record<string, string> = {
  open: 'open', tested: 'tested', reviewed: 'reviewed', ready_for_merge: 'ready to merge', merged: 'merged', merge_failed: 'merge failed', closed: 'closed',
}
const STATUSES_RU: Record<string, string> = {
  open: 'открыт', tested: 'протестирован', reviewed: 'проверен', ready_for_merge: 'готов к мержу', merged: 'смержен', merge_failed: 'ошибка мержа', closed: 'закрыт',
}

const RU: ChatDeliverablesCopy = {
  title: 'Результаты задач: PR и код',
  commentsAfterRun: 'Комментарии к доработке — после завершения run',
  openPr: 'Открыть PR',
  commentPr: 'Комментировать PR',
  openCode: 'Открыть код и комментарии',
  codeArtifact: 'Код в итоговом артефакте',
  hint: 'Откройте PR или код, выделите строку/файл и отправьте комментарии — лид запустит доработку, как при просмотре артефакта.',
  files: (n, lines) => String(n) + ' файл(ов) · ' + String(lines) + ' строк',
  status: status => STATUSES_RU[status] ?? status,
}

const EN: ChatDeliverablesCopy = {
  title: 'Task deliverables: PRs and code',
  commentsAfterRun: 'Review comments become available when the run finishes',
  openPr: 'Open PR',
  commentPr: 'Comment on PR',
  openCode: 'Open code & comments',
  codeArtifact: 'Code in the final artifact',
  hint: 'Open the PR or code, select a line/file and send comments — the lead starts a revision run, just like artifact review.',
  files: (n, lines) => String(n) + ' file(s) · ' + String(lines) + ' changed lines',
  status: status => STATUSES[status] ?? status,
}

export function chatDeliverablesCopy(lang: Lang): ChatDeliverablesCopy {
  return lang === 'ru' ? RU : EN
}
