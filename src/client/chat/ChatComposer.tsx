/** Chat composer: comment to the lead on the bound run, or a new task in a draft thread. */
import type { KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react'
import type { RunMode } from '../../core/types.ts'
import { Icon } from '../icons.tsx'
import type { Translate } from '../strings.ts'

export interface ChatComposerProps {
  t: Translate
  input: string
  mode: RunMode
  sending: boolean
  commentMode: boolean
  commentRunning: boolean
  waitingInput?: boolean
  error: string | null
  inputRef: (element: HTMLTextAreaElement | null) => void
  onInputChange: (value: string) => void
  onModeChange: (mode: RunMode) => void
  onSubmit: () => void
}

function onTextareaKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>, sending: boolean, onSubmit: () => void): void {
  if (event.key !== 'Enter' || event.shiftKey) return
  event.preventDefault()
  if (sending) return
  onSubmit()
}

function ComposerError({ error }: { error: string | null }): ReactElement | null {
  if (error === null) return null
  return (
    <div className="orch-note" data-tone="danger" role="alert">
      <Icon name="alert" size={13} />
      <span>{error}</span>
    </div>
  )
}

function ModeToggle({ t, mode, sending, onModeChange }: { t: Translate; mode: RunMode; sending: boolean; onModeChange: (mode: RunMode) => void }): ReactElement {
  return (
    <div className="orch-seg orch-chat-mode" role="group" aria-label={t('chat.modeAria')}>
      <button type="button" className="orch-seg-btn" aria-pressed={mode === 'live'} onClick={() => { onModeChange('live'); }} disabled={sending} title={t('run.mode.liveHint')}>
        <Icon name="zap" size={11} />
        {t('chat.mode.live')}
      </button>
      <button type="button" className="orch-seg-btn" aria-pressed={mode === 'demo'} onClick={() => { onModeChange('demo'); }} disabled={sending} title={t('run.mode.demoHint')}>
        <Icon name="play" size={11} />
        {t('chat.mode.demo')}
      </button>
    </div>
  )
}

function sendLabel(t: Translate, commentMode: boolean, commentRunning: boolean, waitingInput: boolean): string {
  if (waitingInput) return t('chat.sendAnswer')
  if (!commentMode) return t('chat.send')
  return commentRunning ? t('chat.sendComment') : t('chat.sendFollowUp')
}

function SendButton({ t, input, sending, commentMode, commentRunning, waitingInput, onSubmit }: { t: Translate; input: string; sending: boolean; commentMode: boolean; commentRunning: boolean; waitingInput: boolean; onSubmit: () => void }): ReactElement {
  const label = sendLabel(t, commentMode, commentRunning, waitingInput)
  return (
    <button type="button" className="orch-btn orch-btn-primary orch-chat-send" onClick={onSubmit} disabled={sending || input.trim() === ''} title={label}>
      <Icon name={sending ? 'rotate' : 'arrowRight'} size={15} className={sending ? 'orch-spin' : undefined} />
      <span>{sending ? t('chat.sending') : label}</span>
    </button>
  )
}

function composerHint(t: Translate, commentMode: boolean, commentRunning: boolean, waitingInput: boolean): string {
  if (waitingInput) return t('chat.answerHint')
  if (!commentMode) return t('chat.enterHint')
  return commentRunning ? t('chat.commentActiveHint') : t('chat.followUpHint')
}

export function ChatComposer(props: ChatComposerProps): ReactElement {
  const { t, input, mode, sending, commentMode, commentRunning, waitingInput = false, error, inputRef, onInputChange, onModeChange, onSubmit } = props
  const placeholder = waitingInput ? t('chat.answerPlaceholder') : commentMode ? (commentRunning ? t('chat.commentPlaceholder') : t('chat.followUpPlaceholder')) : t('chat.inputPlaceholder')
  return (
    <div className="orch-chat-composer">
      <ComposerError error={error} />
      {waitingInput ? (
        <div className="orch-chat-await" role="status"><Icon name="message" size={12} /><span>{t('chat.inputRequest.composerHint')}</span></div>
      ) : null}
      <div className="orch-chat-input-row">
        <textarea
          ref={inputRef} className="orch-textarea orch-chat-input" value={input}
          onChange={event => { onInputChange(event.target.value); }} onKeyDown={event => { onTextareaKeyDown(event, sending, onSubmit); }}
          placeholder={placeholder} aria-label={placeholder} rows={2} disabled={sending} autoComplete="off"
        />
        <SendButton t={t} input={input} sending={sending} commentMode={commentMode} commentRunning={commentRunning} waitingInput={waitingInput} onSubmit={onSubmit} />
      </div>
      <div className="orch-chat-composer-foot">
        {commentMode ? <span className="orch-pill orch-pill-xs" data-tone="violet"><Icon name="message" size={9} />{commentRunning ? t('chat.commentMode') : t('chat.followUpMode')}</span> : <ModeToggle t={t} mode={mode} sending={sending} onModeChange={onModeChange} />}
        <span className="orch-hint">{composerHint(t, commentMode, commentRunning, waitingInput)}</span>
      </div>
    </div>
  )
}
