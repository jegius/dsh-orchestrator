/** Local RU/EN copy for the chat artifact button and generation status (kept out of strings.ts). */
import type { Lang } from './strings.ts'

export interface ChatArtifactCopy {
  generating: string
  generatingRevision: string
  artifactGenerating: string
  artifactUnavailable: string
  artifactPendingTitle: string
}

const RU: ChatArtifactCopy = {
  generating: 'Идёт генерация итогового артефакта…',
  generatingRevision: 'Идёт генерация итогового артефакта доработки…',
  artifactGenerating: 'Итоговый артефакт генерируется…',
  artifactUnavailable: 'Итоговый артефакт недоступен',
  artifactPendingTitle: 'Артефакт ещё не сгенерирован — кнопка станет доступна, когда run завершится',
}

const EN: ChatArtifactCopy = {
  generating: 'Generating the final artifact…',
  generatingRevision: 'Generating the revised final artifact…',
  artifactGenerating: 'Final artifact is generating…',
  artifactUnavailable: 'Final artifact is unavailable',
  artifactPendingTitle: 'The artifact has not been generated yet — the button becomes available when the run finishes',
}

export function chatArtifactCopy(lang: Lang): ChatArtifactCopy {
  return lang === 'ru' ? RU : EN
}
