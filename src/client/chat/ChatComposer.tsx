/** Chat composer: error note, textarea, send button and live/demo mode toggle. */
import type { KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react'
import type { RunMode } from '../../core/types.ts'
import { Icon } from '../icons.tsx'
import type { Translate } from '../strings.ts'

export interface ChatComposerProps {
  t: Translate
  input: string
  mode: RunMode
  sending: boolean
  busy: boolean
  error: string | null
  inputRef: (element: HTMLTextAreaElement | null) => void
  onInputChange: (value: string) => void
  onModeChange: (mode: RunMode) => void
  onSubmit: () => void
}

function onTextareaKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>, busy: boolean, sending: boolean, onSubmit: () => void): void {
  if (event.key !== 'Enter' || event.shiftKey) return
  event.preventDefault()
  if (busy || sending) return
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

function ModeToggle({ t, mode, sending, busy, onModeChange }: { t: Translate; mode: RunMode; sending: boolean; busy: boolean; onModeChange: (mode: RunMode) => void }): ReactElement {
  return (
    <div className="orch-seg orch-chat-mode" role="group" aria-label={t('chat.modeAria')}>
      <button type="button" className="orch-seg-btn" aria-pressed={mode === 'live'} onClick={() => { onModeChange('live'); }} disabled={sending || busy} title={t('run.mode.liveHint')}>
        <Icon name="zap" size={11} />
        {t('chat.mode.live')}
      </button>
      <button type="button" className="orch-seg-btn" aria-pressed={mode === 'demo'} onClick={() => { onModeChange('demo'); }} disabled={sending || busy} title={t('run.mode.demoHint')}>
        <Icon name="play" size={11} />
        {t('chat.mode.demo')}
      </button>
    </div>
  )
}

function SendButton({ t, input, sending, busy, onSubmit }: { t: Translate; input: string; sending: boolean; busy: boolean; onSubmit: () => void }): ReactElement {
  return (
    <button type="button" className="orch-btn orch-btn-primary orch-chat-send" onClick={onSubmit} disabled={sending || busy || input.trim() === ''} title={busy ? t('chat.inputBusy') : t('chat.send')}>
      <Icon name={sending ? 'rotate' : 'arrowRight'} size={15} className={sending ? 'orch-spin' : undefined} />
      <span>{sending ? t('chat.sending') : t('chat.send')}</span>
    </button>
  )
}

export function ChatComposer(props: ChatComposerProps): ReactElement {
  const { t, input, mode, sending, busy, error, inputRef, onInputChange, onModeChange, onSubmit } = props
  return (
    <div className="orch-chat-composer">
      <ComposerError error={error} />
      <div className="orch-chat-input-row">
        <textarea
          ref={inputRef} className="orch-textarea orch-chat-input" value={input}
          onChange={event => { onInputChange(event.target.value); }} onKeyDown={event => { onTextareaKeyDown(event, busy, sending, onSubmit); }}
          placeholder={busy ? t('chat.inputBusy') : t('chat.inputPlaceholder')} aria-label={t('chat.inputAria')} rows={2} disabled={sending} autoComplete="off"
        />
        <SendButton t={t} input={input} sending={sending} busy={busy} onSubmit={onSubmit} />
      </div>
      <div className="orch-chat-composer-foot">
        <ModeToggle t={t} mode={mode} sending={sending} busy={busy} onModeChange={onModeChange} />
        <span className="orch-hint">{t('chat.enterHint')}</span>
      </div>
    </div>
  )
}