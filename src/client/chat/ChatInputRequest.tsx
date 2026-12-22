/** Teamlead question bubble: an agent's ask_lead request relayed to the user in the run chat. */
import type { ReactElement } from 'react'
import type { InputRequest } from '../../core/input-requests.ts'
import type { OrchestratorState, Run } from '../../core/types.ts'
import { Icon } from '../icons.tsx'
import { formatClock } from '../model.ts'
import type { Lang, StringKey, Translate } from '../strings.ts'
import { roleNameFor } from './chat-selectors.ts'

export interface ChatInputRequestProps {
  request: InputRequest
  state: OrchestratorState
  run: Run
  leadTitle: string
  t: Translate
  lang: Lang
}

function isOpen(request: InputRequest, run: Run): boolean {
  return request.status === 'pending' && run.status !== 'completed' && run.status !== 'failed' && run.status !== 'cancelled'
}

function kindIcon(request: InputRequest): 'lock' | 'shield' | 'info' | 'check' {
  if (request.kind === 'credential') return 'lock'
  if (request.kind === 'access') return 'shield'
  if (request.kind === 'decision') return 'check'
  return 'info'
}

function RequestHint({ request, open, t }: { request: InputRequest; open: boolean; t: Translate }): ReactElement {
  if (!open) {
    return (
      <div className="orch-chat-request-note" data-tone="success">
        <Icon name="check" size={12} />
        <span>{t('chat.inputRequest.answeredHint')}</span>
      </div>
    )
  }
  const hint = request.kind === 'credential' ? 'chat.inputRequest.credentialHint' : 'chat.inputRequest.answerHint'
  return (
    <div className="orch-chat-request-note" data-tone="warn" role="status">
      <Icon name="message" size={12} />
      <span>{t(hint)}</span>
    </div>
  )
}

/** Lead-attributed question card with kind, target agent/task and waiting/answered state. */
export function ChatInputRequest({ request, state, run, leadTitle, t, lang }: ChatInputRequestProps): ReactElement {
  const open = isOpen(request, run)
  const role = roleNameFor(state, request.roleId, leadTitle)
  const kindKey = ('chat.inputRequest.kind.' + request.kind) as StringKey
  return (
    <div className="orch-chat-exchange orch-chat-request" data-input-request="true" data-state={open ? 'pending' : 'answered'}>
      <div className="orch-chat-msg orch-chat-msg-lead">
        <div className="orch-chat-avatar" aria-hidden="true"><Icon name="message" size={15} /></div>
        <div className="orch-chat-bubble orch-chat-bubble-lead orch-chat-bubble-request">
          <div className="orch-chat-bubble-head">
            <strong>{leadTitle}</strong>
            <span className="orch-pill orch-pill-xs" data-tone="violet">{t('chat.inputRequest.asked')}</span>
            <span className="orch-role-head-spacer" />
            <span className="orch-pill orch-pill-xs" data-tone={open ? 'warn' : 'success'}>
              <Icon name={open ? 'clock' : 'check'} size={9} />{open ? t('chat.inputRequest.pending') : t('chat.inputRequest.answered')}
            </span>
            <span className="orch-chat-time">{formatClock(request.askedAt, lang, true)}</span>
          </div>
          <div className="orch-chat-request-for">
            <span className="orch-chip"><Icon name={kindIcon(request)} size={10} />{t(kindKey)}</span>
            <span>{t('chat.inputRequest.from', { role, task: request.taskKey })}</span>
          </div>
          <div className="orch-chat-request-question">{request.question}</div>
          {request.details !== undefined ? <div className="orch-chat-request-details">{request.details}</div> : null}
          <RequestHint request={request} open={open} t={t} />
        </div>
      </div>
    </div>
  )
}
