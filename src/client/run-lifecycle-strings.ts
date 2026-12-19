/** Local RU/EN copy for run cancel/delete controls (kept out of strings.ts). */
import type { Lang } from './strings.ts'

export interface RunLifecycleCopy {
  deleteRun: string
  deleteConfirm: string
  deleteYes: string
  deleteNo: string
  deleting: string
  deletedToast: string
  deleteError: string
  deleteActiveHint: string
  actionsAria: string
}

const RU: RunLifecycleCopy = {
  deleteRun: 'Удалить запуск',
  deleteConfirm: 'Удалить запуск и его артефакт?',
  deleteYes: 'Удалить',
  deleteNo: 'Оставить',
  deleting: 'Удаление…',
  deletedToast: 'Запуск удалён',
  deleteError: 'Не удалось удалить запуск',
  deleteActiveHint: 'Сначала отмените активный запуск, затем удалите его',
  actionsAria: 'Действия с запуском',
}

const EN: RunLifecycleCopy = {
  deleteRun: 'Delete run',
  deleteConfirm: 'Delete this run and its artifact?',
  deleteYes: 'Delete',
  deleteNo: 'Keep',
  deleting: 'Deleting…',
  deletedToast: 'Run deleted',
  deleteError: 'Could not delete the run',
  deleteActiveHint: 'Cancel the active run first, then delete it',
  actionsAria: 'Run actions',
}

export function runLifecycleCopy(lang: Lang): RunLifecycleCopy {
  return lang === 'ru' ? RU : EN
}
