/** Local RU/EN copy for the task token/activity panel (kept out of strings.ts). */
import type { Lang } from './strings.ts'

export interface TaskUsageCopy {
  title: string
  live: string
  liveHint: string
  waiting: string
  input: string
  output: string
  reasoning: string
  reasoningMissing: string
  reasoningPartial: string
  total: string
  totalHint: string
  cache: string
  cacheRead: string
  cacheWrite: string
  requests: string
  steps: string
  toolCalls: string
  models: string
  limits: string
  noUsage: string
  runTotal: string
  loopTitle: string
  none: string
}

const RU: TaskUsageCopy = {
  title: 'Токены и активность модели',
  live: 'идёт работа',
  liveHint: 'Счётчики обновляются по мере ответов модели',
  waiting: 'Ожидаем первый ответ модели…',
  input: 'Вход',
  output: 'Выход',
  reasoning: 'Рассуждения',
  reasoningMissing: 'провайдер не сообщил',
  reasoningPartial: 'в {reported} из {requests} запросов',
  total: 'Всего',
  totalHint: 'вход + кэш + выход',
  cache: 'Кэш',
  cacheRead: 'чтение',
  cacheWrite: 'запись',
  requests: 'Запросов',
  steps: 'Шагов',
  toolCalls: 'Инструментов',
  models: 'Модели',
  limits: 'Защита от зацикливания: {steps} шагов · {tools} вызовов инструментов · таймаут {seconds} с',
  noUsage: 'Провайдер не сообщил usage для этой задачи (demo или старый run).',
  runTotal: 'Итого по run (включая финальный гейт): {total} токенов · {requests} запросов · {steps} шагов',
  loopTitle: 'Сработала защита от зацикливания',
  none: '—',
}

const EN: TaskUsageCopy = {
  title: 'Model tokens & activity',
  live: 'working',
  liveHint: 'Counters update as the model responds',
  waiting: 'Waiting for the first model response…',
  input: 'Input',
  output: 'Output',
  reasoning: 'Reasoning',
  reasoningMissing: 'not reported by provider',
  reasoningPartial: 'in {reported} of {requests} requests',
  total: 'Total',
  totalHint: 'input + cache + output',
  cache: 'Cache',
  cacheRead: 'read',
  cacheWrite: 'write',
  requests: 'Requests',
  steps: 'Steps',
  toolCalls: 'Tool calls',
  models: 'Models',
  limits: 'Loop protection: {steps} steps · {tools} tool calls · {seconds}s timeout',
  noUsage: 'The provider reported no usage for this task (demo or legacy run).',
  runTotal: 'Run total (incl. final gate): {total} tokens · {requests} requests · {steps} steps',
  loopTitle: 'Loop guard triggered',
  none: '—',
}

export function taskUsageCopy(lang: Lang): TaskUsageCopy {
  return lang === 'ru' ? RU : EN
}
