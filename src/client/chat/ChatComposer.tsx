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

function SendButton({ t, input, sending, commentMode, onSubmit }: { t: Translate; input: string; sending: boolean; commentMode: boolean; onSubmit: () => void }): ReactElement {
  return (
    <button type="button" className="orch-btn orch-btn-primary orch-chat-send" onClick={onSubmit} disabled={sending || input.trim() === ''} title={commentMode ? t('chat.sendComment') : t('chat.send')}>
      <Icon name={sending ? 'rotate' : 'arrowRight'} size={15} className={sending ? 'orch-spin' : undefined} />
      <span>{sending ? t('chat.sending') : (commentMode ? t('chat.sendComment') : t('chat.send'))}</span>
    </button>
  )
}

function composerHint(t: Translate, commentMode: boolean, commentRunning: boolean): string {
  if (!commentMode) return t('chat.enterHint')
  return commentRunning ? t('chat.commentActiveHint') : t('chat.commentTerminalHint')
}

export function ChatComposer(props: ChatComposerProps): ReactElement {
  const { t, input, mode, sending, commentMode, commentRunning, error, inputRef, onInputChange, onModeChange, onSubmit } = props
  const placeholder = commentMode ? t('chat.commentPlaceholder') : t('chat.inputPlaceholder')
  return (
    <div className="orch-chat-composer">
      <ComposerError error={error} />
      <div className="orch-chat-input-row">
        <textarea
          ref={inputRef} className="orch-textarea orch-chat-input" value={input}
          onChange={event => { onInputChange(event.target.value); }} onKeyDown={event => { onTextareaKeyDown(event, sending, onSubmit); }}
          placeholder={placeholder} aria-label={placeholder} rows={2} disabled={sending} autoComplete="off"
        />
        <SendButton t={t} input={input} sending={sending} commentMode={commentMode} onSubmit={onSubmit} />
      </div>
      <div className="orch-chat-composer-foot">
        {commentMode ? <span className="orch-pill orch-pill-xs" data-tone="violet"><Icon name="message" size={9} />{t('chat.commentMode')}</span> : <ModeToggle t={t} mode={mode} sending={sending} onModeChange={onModeChange} />}
        <span className="orch-hint">{composerHint(t, commentMode, commentRunning)}</span>
      </div>
    </div>
  )
}
