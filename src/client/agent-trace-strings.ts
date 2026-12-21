/** Local RU/EN copy for the agent reasoning section and browser modal. */
import type { Lang } from './strings.ts'

export interface AgentTraceCopy {
  sectionTitle: string
  sectionHint: string
  sectionEmpty: string
  open: string
  title: string
  close: string
  groupsAria: string
  viewAria: string
  subtitle: (key: string, title: string) => string
  author: string
  review: string
  attempt: (n: number) => string
  round: (n: number) => string
  entries: (n: number) => string
  reasoning: string
  message: string
  toolCall: (name: string) => string
  toolResult: (name: string) => string
  toolResultUnknown: string
  toolArgs: string
  toolOutput: string
  toolOutputEmpty: string
  toolError: string
  incomplete: string
  truncated: string
  model: (model: string) => string
  step: (n: number) => string
  noReasoning: string
  copyCode: string
  copied: string
  terminalTitle: string
  terminalOutput: string
  document: string
  empty: string
  emptyHint: string
}

const RU: AgentTraceCopy = {
  sectionTitle: 'Рассуждения агентов',
  sectionHint: 'Ход работы автора и ревьюера: рассуждения, сообщения и вызовы инструментов.',
  sectionEmpty: 'Пока нет записей: трасса пишется в live-режиме по событиям дочерних агентов (demo и старые запуски её не содержат).',
  open: 'Открыть рассуждения',
  title: 'Рассуждения агентов',
  close: 'Закрыть рассуждения',
  groupsAria: 'Агенты задачи',
  viewAria: 'Рассуждения агента',
  subtitle: (key, title) => 'Задача ' + key + ': ' + title,
  author: 'Автор',
  review: 'Ревьюер',
  attempt: n => 'попытка ' + String(n),
  round: n => 'раунд ' + String(n),
  entries: n => 'записей: ' + String(n),
  reasoning: 'Рассуждение',
  message: 'Сообщение агента',
  toolCall: name => 'Вызов инструмента: ' + name,
  toolResult: name => 'Результат: ' + name,
  toolResultUnknown: 'Результат инструмента',
  toolArgs: 'Аргументы',
  toolOutput: 'Результат',
  toolOutputEmpty: 'Результат пуст',
  toolError: 'ошибка',
  incomplete: 'незавершённая попытка',
  truncated: 'Трасса усечена: показаны последние записи (достигнут лимит записей или символов).',
  model: model => 'модель: ' + model,
  step: n => 'шаг ' + String(n),
  noReasoning: 'Провайдер не вернул текстовые рассуждения для этого агента — показаны сообщения и вызовы инструментов.',
  copyCode: 'Копировать',
  copied: 'Скопировано',
  terminalTitle: 'Терминал — bash',
  terminalOutput: 'Вывод терминала',
  document: 'Документ',
  empty: 'Записей о рассуждениях пока нет.',
  emptyHint: 'Трасса пишется в live-режиме из событий дочерних агентов (DSH subagents). В demo-режиме и у старых запусков её нет.',
}

const EN: AgentTraceCopy = {
  sectionTitle: 'Agent reasoning',
  sectionHint: 'How the author and reviewer worked: reasoning, messages and tool calls.',
  sectionEmpty: 'No records yet: the trace is recorded live from child agent events (demo runs and older runs have none).',
  open: 'Open reasoning',
  title: 'Agent reasoning',
  close: 'Close reasoning',
  groupsAria: 'Task agents',
  viewAria: 'Agent reasoning',
  subtitle: (key, title) => 'Task ' + key + ': ' + title,
  author: 'Author',
  review: 'Reviewer',
  attempt: n => 'attempt ' + String(n),
  round: n => 'round ' + String(n),
  entries: n => String(n) + ' entries',
  reasoning: 'Reasoning',
  message: 'Agent message',
  toolCall: name => 'Tool call: ' + name,
  toolResult: name => 'Result: ' + name,
  toolResultUnknown: 'Tool result',
  toolArgs: 'Arguments',
  toolOutput: 'Output',
  toolOutputEmpty: 'Output is empty',
  toolError: 'error',
  incomplete: 'unfinished attempt',
  truncated: 'Trace truncated: showing the latest entries (entry or character limit reached).',
  model: model => 'model: ' + model,
  step: n => 'step ' + String(n),
  noReasoning: 'The provider returned no textual reasoning for this agent — messages and tool calls are shown.',
  copyCode: 'Copy',
  copied: 'Copied',
  terminalTitle: 'Terminal — bash',
  terminalOutput: 'Terminal output',
  document: 'Document',
  empty: 'No reasoning records yet.',
  emptyHint: 'The trace is recorded live from child agent (DSH subagent) events. Demo runs and older runs have none.',
}

export function agentTraceCopy(lang: Lang): AgentTraceCopy {
  return lang === 'ru' ? RU : EN
}
