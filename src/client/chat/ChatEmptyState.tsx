/** Empty chat state: suggestions and the existing-run shortcut card. */
import type { ReactElement } from 'react'
import type { Run } from '../../core/types.ts'
import { Icon } from '../icons.tsx'
import { clip } from '../model.ts'
import type { StringKey, Translate } from '../strings.ts'

export interface ChatEmptyStateProps {
  t: Translate
  suggestions: readonly StringKey[]
  existingRun: Run | undefined
  onSuggestion: (key: StringKey) => void
  onOpenRun: (runId: string) => void
  onOpenArtifact: (runId: string, file?: string) => void
}

export function ChatEmptyState({ t, suggestions, existingRun, onSuggestion, onOpenRun, onOpenArtifact }: ChatEmptyStateProps): ReactElement {
  return (
    <div className="orch-chat-empty">
      <div className="orch-chat-empty-avatar" aria-hidden="true"><Icon name="users" size={24} /></div>
      <h2 className="orch-chat-empty-title">{t('chat.emptyTitle')}</h2>
      <p className="orch-chat-empty-body">{t('chat.emptyBody')}</p>
      <div className="orch-chat-suggestions" role="group" aria-label={t('chat.suggestionsAria')}>
        {suggestions.map(key => (
          <button key={key} type="button" className="orch-chat-suggestion" onClick={() => { onSuggestion(key); }}>
            <Icon name="sparkles" size={12} />
            {t(key)}
          </button>
        ))}
      </div>
      {existingRun !== undefined ? (
        <div className="orch-chat-existing">
          <div className="orch-chat-existing-text">
            <Icon name="layers" size={13} />
            <span>{t('chat.existingRun', { request: clip(existingRun.request, 70) })}</span>
          </div>
          <div className="orch-chat-existing-actions">
            <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { onOpenRun(existingRun.id); }}>
              <Icon name="board" size={12} />
              {t('chat.openProcess')}
            </button>
            {existingRun.artifact !== undefined ? (
              <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={() => { onOpenArtifact(existingRun.id); }}>
                <Icon name="file" size={12} />
                {t('chat.openArtifact')}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="orch-chat-empty-hint"><Icon name="shield" size={12} />{t('chat.emptyHint')}</div>
    </div>
  )
}
