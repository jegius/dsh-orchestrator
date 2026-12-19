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
}

const RU: ChatSessionCopy = {
  label: 'Сессия',
  aria: 'Сессия чата',
  newChat: 'Новый чат',
  newHint: 'Открыть новую сессию чата с пустым контекстом',
  untitled: 'Новый чат',
  created: 'Новая сессия чата создана — контекст сброшен',
  error: 'Не удалось переключить сессию чата',
}

const EN: ChatSessionCopy = {
  label: 'Session',
  aria: 'Chat session',
  newChat: 'New chat',
  newHint: 'Open a new chat session with an empty context',
  untitled: 'New chat',
  created: 'New chat session created — context reset',
  error: 'Could not switch chat session',
}

export function chatSessionCopy(lang: Lang): ChatSessionCopy {
  return lang === 'ru' ? RU : EN
}
