/** Localized copy for the teamlead skill review panel (kept out of strings.ts to preserve its size ratchet). */
import type { Translate } from './strings.ts'

export type SkillReviewLang = 'ru' | 'en'

export function detectReviewLang(t: Translate): SkillReviewLang {
  return t('tab.chat') === 'Чат' ? 'ru' : 'en'
}

export interface SkillReviewCopy {
  title: string
  subtitle: string
  analyze: string
  analyzing: string
  rerun: string
  verdictApprove: string
  verdictRevise: string
  verdictReject: string
  summary: string
  answer: string
  recommendations: string
  risks: string
  finalGate: string
  passed: string
  failed: string
  noReport: string
  rawAnswer: string
  agreeApprove: string
  agreeRevise: string
  agreeDelete: string
  delete: string
  confirmDelete: string
  confirmDeleteHint: string
  cancel: string
  alreadyTrusted: string
  quarantineNote: string
  started: string
  startFailed: string
  approveFailed: string
  deleteFailed: string
  approved: string
  deleted: string
  progress: string
  runLabel: string
  needsHuman: string
  noRecommendations: string
  noRisks: string
  taskAnalyze: string
  taskVerify: string
  taskGate: string
  leaveInQuarantine: string
  editableHint: string
}

const RU: SkillReviewCopy = {
  title: 'Анализ скила тимлидом',
  subtitle: 'Тимлид прогонит SKILL.md через пайплайн (анализ → независимое ревью → финальный гейт) и вынесет вердикт с рекомендациями.',
  analyze: 'Анализ тимлидом',
  analyzing: 'Тимлид анализирует скил…',
  rerun: 'Повторить анализ',
  verdictApprove: 'Рекомендую принять',
  verdictRevise: 'Принять после доработки',
  verdictReject: 'Рекомендую отклонить',
  summary: 'Вердикт',
  answer: 'Ответ тимлида',
  recommendations: 'Рекомендации',
  risks: 'Риски',
  finalGate: 'Финальный гейт',
  passed: 'пройден',
  failed: 'не пройден',
  noReport: 'Тимлид не вернул структурированный вердикт. Ниже — сырой ответ; выводы можно сделать вручную или перезапустить анализ.',
  rawAnswer: 'Сырой ответ',
  agreeApprove: 'Согласиться и вывести из карантина',
  agreeRevise: 'Согласиться и вывести из карантина (с рекомендациями)',
  agreeDelete: 'Согласиться и удалить скилл',
  delete: 'Удалить скилл',
  confirmDelete: 'Подтвердить удаление',
  confirmDeleteHint: 'Скил будет удалён из библиотеки. Это действие нельзя отменить.',
  cancel: 'Отмена',
  alreadyTrusted: 'Скил уже вне карантина. Анализ можно повторить или удалить скил.',
  quarantineNote: 'Пока скил в карантине, он не подключается к задачам. Решение принимаете вы — тимлид только рекомендует.',
  started: 'Тимлид запустил анализ скила',
  startFailed: 'Не удалось запустить анализ: {message}',
  approveFailed: 'Не удалось вывести скил из карантина: {message}',
  deleteFailed: 'Не удалось удалить скил: {message}',
  approved: 'Скил выведен из карантина',
  deleted: 'Скил удалён',
  progress: 'Пайплайн: {done}/{total} задач',
  runLabel: 'Run: {runId}',
  needsHuman: 'Пайплайн остановился и требует решения: {reason}',
  noRecommendations: 'Рекомендаций нет.',
  noRisks: 'Явных рисков не отмечено.',
  taskAnalyze: 'Тимлид: анализ',
  taskVerify: 'Ревьюер: проверка',
  taskGate: 'Финальный гейт',
  leaveInQuarantine: 'Можно оставить скил в карантине и не принимать решение.',
  editableHint: 'После вывода из карантина скил можно отредактировать в форме ниже.',
}

const EN: SkillReviewCopy = {
  title: 'Teamlead skill review',
  subtitle: 'The teamlead runs SKILL.md through the pipeline (analysis → independent review → final gate) and returns a verdict with recommendations.',
  analyze: 'Review with teamlead',
  analyzing: 'Teamlead is analyzing the skill…',
  rerun: 'Run review again',
  verdictApprove: 'Recommend to approve',
  verdictRevise: 'Approve after improvements',
  verdictReject: 'Recommend to reject',
  summary: 'Verdict',
  answer: 'Teamlead answer',
  recommendations: 'Recommendations',
  risks: 'Risks',
  finalGate: 'Final gate',
  passed: 'passed',
  failed: 'failed',
  noReport: 'The teamlead did not return a structured verdict. The raw answer is shown below; decide manually or rerun the review.',
  rawAnswer: 'Raw answer',
  agreeApprove: 'Agree and remove from quarantine',
  agreeRevise: 'Agree and remove from quarantine (with recommendations)',
  agreeDelete: 'Agree and delete the skill',
  delete: 'Delete skill',
  confirmDelete: 'Confirm delete',
  confirmDeleteHint: 'The skill will be removed from the library. This cannot be undone.',
  cancel: 'Cancel',
  alreadyTrusted: 'The skill is already out of quarantine. You can rerun the review or delete it.',
  quarantineNote: 'While quarantined, the skill is not attached to tasks. The decision is yours — the teamlead only recommends.',
  started: 'Teamlead started the skill review',
  startFailed: 'Could not start the review: {message}',
  approveFailed: 'Could not approve the skill: {message}',
  deleteFailed: 'Could not delete the skill: {message}',
  approved: 'Skill removed from quarantine',
  deleted: 'Skill deleted',
  progress: 'Pipeline: {done}/{total} tasks',
  runLabel: 'Run: {runId}',
  needsHuman: 'Pipeline stopped and needs a decision: {reason}',
  noRecommendations: 'No recommendations.',
  noRisks: 'No explicit risks found.',
  taskAnalyze: 'Teamlead: analysis',
  taskVerify: 'Reviewer: verification',
  taskGate: 'Final gate',
  leaveInQuarantine: 'You can keep the skill in quarantine without acting.',
  editableHint: 'After approval you can edit the skill in the form below.',
}

export function reviewCopy(lang: SkillReviewLang): SkillReviewCopy {
  return lang === 'en' ? EN : RU
}
