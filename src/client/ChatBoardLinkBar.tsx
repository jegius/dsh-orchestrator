/** Chat -> board link: shows the run of the current chat transcript and jumps to its board. */
import type { ReactElement } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import { chatBoardLink } from './chat/chat-board.ts'
import { Icon } from './icons.tsx'
import { clip } from './model.ts'
import type { Translate } from './strings.ts'
import { RunStatusPill } from './ui.tsx'

export interface ChatBoardLinkBarProps {
  state: OrchestratorState
  t: Translate
  onOpenBoard: () => void
}

export function ChatBoardLinkBar({ state, t, onOpenBoard }: ChatBoardLinkBarProps): ReactElement | null {
  const link = chatBoardLink(state)
  const run = link.latestRun
  if (run === undefined) return null
  return (
    <div className="orch-chat-board-bar" role="status">
      <Icon name="board" size={13} />
      <span className="orch-chat-board-bar-label">{t('chat.linkedBoard')}:</span>
      <span className="orch-chat-board-bar-run" title={run.request}>{clip(run.request, 78)}</span>
      <RunStatusPill run={run} t={t} />
      <span className="orch-action-row-spacer" />
      <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={onOpenBoard}>
        <Icon name="board" size={12} />{t('chat.openLinkedBoard')}
      </button>
    </div>
  )
}
