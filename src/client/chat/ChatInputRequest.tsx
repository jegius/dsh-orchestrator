/** Teamlead question bubble: an agent's ask_lead request relayed to the user in the run chat, with an optional selector. */
import { useState, type ReactElement } from 'react'
import { legacyChoiceOptions, recommendedOptionIndex, type InputRequest, type InputRequestOption } from '../../core/input-requests.ts'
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
  onAnswer?: (answer: string) => void
  sending?: boolean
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

function resolveOptions(request: InputRequest): InputRequestOption[] {
  return request.options ?? legacyChoiceOptions(request.question) ?? []
}

function toggleChoice(selected: readonly string[], label: string, multi: boolean): string[] {
  if (!multi) return [label]
  return selected.includes(label) ? selected.filter(item => item !== label) : [...selected, label]
}

function RequestHint({ request, open, hasOptions, t }: { request: InputRequest; open: boolean; hasOptions: boolean; t: Translate }): ReactElement {
  if (!open) {
    return (
      <div className="orch-chat-request-note" data-tone="success">
        <Icon name="check" size={12} />
        <span>{t('chat.inputRequest.answeredHint')}</span>
      </div>
    )
  }
  const key: StringKey = hasOptions
    ? (request.multiSelect === true ? 'chat.inputRequest.multiHint' : 'chat.inputRequest.chooseHint')
    : (request.kind === 'credential' ? 'chat.inputRequest.credentialHint' : 'chat.inputRequest.answerHint')
  return (
    <div className="orch-chat-request-note" data-tone="warn" role="status">
      <Icon name="message" size={12} />
      <span>{t(key)}</span>
    </div>
  )
}

function choicesVisible(open: boolean, options: readonly InputRequestOption[], onAnswer: ((answer: string) => void) | undefined): boolean {
  return open && options.length > 0 && onAnswer !== undefined
}

function choicesAnswered(open: boolean, request: InputRequest): boolean {
  return !open && request.answer !== undefined
}

function RequestHead({ open, request, leadTitle, t, lang }: { open: boolean; request: InputRequest; leadTitle: string; t: Translate; lang: Lang }): ReactElement {
  return (
    <div className="orch-chat-bubble-head">
      <strong>{leadTitle}</strong>
      <span className="orch-pill orch-pill-xs" data-tone="violet">{t('chat.inputRequest.asked')}</span>
      <span className="orch-role-head-spacer" />
      <span className="orch-pill orch-pill-xs" data-tone={open ? 'warn' : 'success'}>
        <Icon name={open ? 'clock' : 'check'} size={9} />{open ? t('chat.inputRequest.pending') : t('chat.inputRequest.answered')}
      </span>
      <span className="orch-chat-time">{formatClock(request.askedAt, lang, true)}</span>
    </div>
  )
}

function RequestTarget({ request, role, kindKey, t }: { request: InputRequest; role: string; kindKey: StringKey; t: Translate }): ReactElement {
  return (
    <div className="orch-chat-request-for">
      <span className="orch-chip"><Icon name={kindIcon(request)} size={10} />{t(kindKey)}</span>
      <span>{t('chat.inputRequest.from', { role, task: request.taskKey })}</span>
    </div>
  )
}

function AnsweredRow({ request, t }: { request: InputRequest; t: Translate }): ReactElement {
  return (
    <div className="orch-chat-request-answer">
      <span className="orch-pill orch-pill-xs" data-tone="success"><Icon name="check" size={9} />{t('chat.inputRequest.answer')}</span>
      <span className="orch-chat-request-answer-text">{request.answer}</span>
    </div>
  )
}

function ChoiceButton({ option, active, multi, sending, recommended, t, onToggle }: { option: InputRequestOption; active: boolean; multi: boolean; sending: boolean; recommended: boolean; t: Translate; onToggle: (label: string) => void }): ReactElement {
  return (
    <button
      type="button" className="orch-chat-choice" role={multi ? 'checkbox' : 'radio'} aria-checked={active} disabled={sending}
      data-recommended={recommended ? 'true' : undefined} onClick={() => { onToggle(option.label); }}
    >
      <span className="orch-chat-choice-mark" aria-hidden="true">{active ? <Icon name="check" size={10} /> : null}</span>
      <span className="orch-chat-choice-body">
        <span className="orch-chat-choice-label-row">
          <span className="orch-chat-choice-label">{option.label}</span>
          {recommended ? (
            <span className="orch-pill orch-pill-xs orch-chat-choice-rec" data-tone="success" title={t('chat.inputRequest.recommendedAria')}>
              <Icon name="check" size={9} />{t('chat.inputRequest.recommended')}
            </span>
          ) : null}
        </span>
        {option.description !== undefined ? <span className="orch-chat-choice-desc">{option.description}</span> : null}
      </span>
    </button>
  )
}

function ChoiceList({ request, options, selected, sending, t, onToggle, onSubmit }: {
  request: InputRequest
  options: readonly InputRequestOption[]
  selected: readonly string[]
  sending: boolean
  t: Translate
  onToggle: (label: string) => void
  onSubmit: () => void
}): ReactElement {
  const multi = request.multiSelect === true
  const recommended = recommendedOptionIndex(options, multi)
  return (
    <div className="orch-chat-choices" role={multi ? 'group' : 'radiogroup'} aria-label={t('chat.inputRequest.choicesAria')}>
      {options.map((option, index) => (
        <ChoiceButton key={option.label + ':' + String(index)} option={option} active={selected.includes(option.label)} multi={multi} sending={sending} recommended={index === recommended} t={t} onToggle={onToggle} />
      ))}
      <div className="orch-chat-choice-actions">
        <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" disabled={sending || selected.length === 0} onClick={onSubmit}>
          <Icon name="arrowRight" size={12} />{t('chat.sendAnswer')}
        </button>
        <span className="orch-hint">{t('chat.inputRequest.customHint')}</span>
      </div>
    </div>
  )
}

/** Lead-attributed question card with kind, target agent/task, waiting/answered state and selector options. */
export function ChatInputRequest({ request, state, run, leadTitle, t, lang, onAnswer, sending = false }: ChatInputRequestProps): ReactElement {
  const open = isOpen(request, run)
  const options = resolveOptions(request)
  const [selected, setSelected] = useState<string[]>([])
  const role = roleNameFor(state, request.roleId, leadTitle)
  const kindKey = ('chat.inputRequest.kind.' + request.kind) as StringKey
  const multi = request.multiSelect === true
  const submitChoice = (): void => {
    const text = selected.join(', ')
    if (text !== '') onAnswer?.(text)
  }
  return (
    <div className="orch-chat-exchange orch-chat-request" data-input-request="true" data-state={open ? 'pending' : 'answered'}>
      <div className="orch-chat-msg orch-chat-msg-lead">
        <div className="orch-chat-avatar" aria-hidden="true"><Icon name="message" size={15} /></div>
        <div className="orch-chat-bubble orch-chat-bubble-lead orch-chat-bubble-request">
          <RequestHead open={open} request={request} leadTitle={leadTitle} t={t} lang={lang} />
          <RequestTarget request={request} role={role} kindKey={kindKey} t={t} />
          <div className="orch-chat-request-question">{request.question}</div>
          {request.details !== undefined ? <div className="orch-chat-request-details">{request.details}</div> : null}
          {choicesVisible(open, options, onAnswer) ? (
            <ChoiceList
              request={request} options={options} selected={selected} sending={sending} t={t}
              onToggle={label => { setSelected(previous => toggleChoice(previous, label, multi)); }} onSubmit={submitChoice}
            />
          ) : null}
          {choicesAnswered(open, request) ? <AnsweredRow request={request} t={t} /> : null}
          <RequestHint request={request} open={open} hasOptions={options.length > 0} t={t} />
        </div>
      </div>
    </div>
  )
}
