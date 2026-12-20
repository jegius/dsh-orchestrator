/**
 * Bilingual copy (RU/EN) — Toasts, common actions, time, and errors.
 *
 * Split from src/client/strings.ts; key order is preserved by the aggregator.
 */
export const COMMON_EN = {

  // Toasts / common
  'toast.dismiss': 'Dismiss notification',
  'toast.errorTitle': 'Action failed',
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.retry': 'Retry',
  'common.save': 'Save',
  'common.all': 'All',
  'common.none': 'None',
  'common.loading': 'Loading…',
  'common.unknown': 'Unknown',
  'common.optional': 'optional',
  'common.required': 'required',
  'common.you': 'you',
  'common.dash': '—',

  // Time
  'time.justNow': 'just now',
  'time.secondsAgo': '{n}s ago',
  'time.minutesAgo': '{n}m ago',
  'time.hoursAgo': '{n}h ago',
  'time.daysAgo': '{n}d ago',
  'time.now': 'now',

  // Errors
  'error.network': 'Network error — the orchestrator host did not respond.',
  'error.invalidResponse': 'The host returned an unexpected response.',
  'error.unknown': 'Unknown error',
  'error.aborted': 'Request was cancelled.',
} as const

export const COMMON_RU: Record<keyof typeof COMMON_EN, string> = {

  'toast.dismiss': 'Скрыть уведомление',
  'toast.errorTitle': 'Действие не выполнено',
  'common.cancel': 'Отмена',
  'common.close': 'Закрыть',
  'common.retry': 'Повторить',
  'common.save': 'Сохранить',
  'common.all': 'Все',
  'common.none': 'Нет',
  'common.loading': 'Загрузка…',
  'common.unknown': 'Неизвестно',
  'common.optional': 'опционально',
  'common.required': 'обязательно',
  'common.you': 'вы',
  'common.dash': '—',

  'time.justNow': 'только что',
  'time.secondsAgo': '{n} с назад',
  'time.minutesAgo': '{n} мин назад',
  'time.hoursAgo': '{n} ч назад',
  'time.daysAgo': '{n} дн назад',
  'time.now': 'сейчас',

  'error.network': 'Сетевая ошибка — хост оркестратора не ответил.',
  'error.invalidResponse': 'Хост вернул неожиданный ответ.',
  'error.unknown': 'Неизвестная ошибка',
  'error.aborted': 'Запрос отменён.',
}
