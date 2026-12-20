/** Local RU/EN copy for the chat session switcher (kept out of strings.ts). */
import type { Lang } from './strings.ts'

export interface ChatSessionCopy {
  label: string
  aria: string
  newChat: string
  newHint: string
  untitled: string
  created: string
  error: string
  delete: string
  deleteAria: string
  deleteConfirm: string
  deleteYes: string
  deleteNo: string
  deleting: string
  deleted: string
  deleteError: string
}

const RU: ChatSessionCopy = {
  label: 'Сессия',
  aria: 'Сессия чата',
  newChat: 'Новый чат',
  newHint: 'Открыть новую сессию чата с пустым контекстом',
  untitled: 'Новый чат',
  created: 'Новая сессия чата создана — контекст сброшен',
  error: 'Не удалось переключить сессию чата',
  delete: 'Удалить чат',
  deleteAria: 'Удалить чат',
  deleteConfirm: 'Удалить чат и его запуски?',
  deleteYes: 'Удалить',
  deleteNo: 'Оставить',
  deleting: 'Удаление…',
  deleted: 'Чат и его запуски удалены',
  deleteError: 'Не удалось удалить чат',
}

const EN: ChatSessionCopy = {
  label: 'Session',
  aria: 'Chat session',
  newChat: 'New chat',
  newHint: 'Open a new chat session with an empty context',
  untitled: 'New chat',
  created: 'New chat session created — context reset',
  error: 'Could not switch chat session',
  delete: 'Delete chat',
  deleteAria: 'Delete chat',
  deleteConfirm: 'Delete this chat and its runs?',
  deleteYes: 'Delete',
  deleteNo: 'Keep',
  deleting: 'Deleting…',
  deleted: 'Chat and its runs deleted',
  deleteError: 'Could not delete chat',
}

export function chatSessionCopy(lang: Lang): ChatSessionCopy {
  return lang === 'ru' ? RU : EN
}

/** RU pluralization for message counts (1 сообщение / 2 сообщения / 5 сообщений). */
export function chatMessagesLabel(lang: Lang, count: number): string {
  if (lang !== 'ru') return count === 1 ? '1 message' : String(count) + ' messages'
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return String(count) + ' сообщение'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return String(count) + ' сообщения'
  return String(count) + ' сообщений'
}
