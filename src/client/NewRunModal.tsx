/**
 * New Run dialog: request, execution mode, playbook, optional working dir.
 * Demo runs go through POST /api/orchestrator/demo; live runs through /runs.
 */
import { useEffect, useRef, useState } from 'react'
import { useDialogFocus } from './dialog.ts'
import type { OrchestratorClient } from './api.ts'
import { LeadModelPicker, type LeadModelChoice } from './LeadModelPicker.tsx'
import type { PlaybookId, PlaybookSummary, RunMode } from '../core/types.ts'
import { SMALL_PR_LIMITS } from '../core/delivery.ts'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface NewRunInput {
  request: string
  mode: RunMode
  playbookId?: PlaybookId
  cwd?: string
  leadModel?: LeadModelChoice
  /** Human gate for small PRs (default false: PRs auto-merge after the final gate); demo runs ignore it. */
  humanGate: boolean
}

export interface NewRunModalProps {
  t: Translate
  playbooks: readonly PlaybookSummary[]
  client: OrchestratorClient
  defaultMode: RunMode
  liveUnavailable: boolean
  onClose: () => void
  onSubmit: (input: NewRunInput) => Promise<{ ok: boolean; error?: string }>
}

export function NewRunModal({ t, playbooks, client, defaultMode, liveUnavailable, onClose, onSubmit }: NewRunModalProps) {
  const [request, setRequest] = useState('')
  const [mode, setMode] = useState<RunMode>(defaultMode === 'live' && liveUnavailable ? 'demo' : defaultMode)
  const [playbookId, setPlaybookId] = useState('')
  const [cwd, setCwd] = useState('')
  const [leadModel, setLeadModel] = useState<LeadModelChoice | undefined>(undefined)
  const [humanGate, setHumanGate] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  useDialogFocus(modalRef)
  const submittingRef = useRef(false)

  useEffect(() => {
    textareaRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submittingRef.current) {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown); }
  }, [onClose])

  const selectedPlaybook = playbooks.find(playbook => playbook.id === playbookId)
  const trimmed = request.trim()
  const canSubmit = !submitting && trimmed.length > 0

  const submit = async () => {
    if (submittingRef.current) return
    if (trimmed.length === 0) {
      setError(t('newRun.requestRequired'))
      textareaRef.current?.focus()
      return
    }
    submittingRef.current = true
    setSubmitting(true)
    setError(null)
    try {
      const result = await onSubmit({
        request: trimmed,
        mode,
        ...(playbookId !== '' ? { playbookId } : {}),
        ...(cwd.trim() !== '' ? { cwd: cwd.trim() } : {}),
        ...(leadModel !== undefined && mode === 'live' ? { leadModel } : {}),
        humanGate,
      })
      if (result.ok) {
        onClose()
      } else {
        setError(result.error ?? t('newRun.error', { message: t('error.unknown') }))
      }
    } catch (err: unknown) {
      const message = err instanceof Error && err.message !== '' ? err.message : t('error.unknown')
      setError(t('newRun.error', { message }))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <div
      className="orch-modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !submittingRef.current) onClose()
      }}
    >
      <div className="orch-modal" role="dialog" aria-modal="true" ref={modalRef} aria-labelledby="orch-new-run-title">
        <div className="orch-modal-head">
          <span className="orch-settings-icon"><Icon name="plus" size={15} /></span>
          <div className="orch-modal-head-text">
            <h2 className="orch-modal-title" id="orch-new-run-title">{t('newRun.title')}</h2>
            <p className="orch-modal-sub">{t('newRun.subtitle')}</p>
          </div>
          <button
            type="button"
            className="orch-insp-close"
            onClick={onClose}
            disabled={submitting}
            aria-label={t('newRun.close')}
            title={t('newRun.close')}
          >
            <Icon name="x" size={15} />
          </button>
        </div>

        <div className="orch-modal-body">
          <div className="orch-field">
            <div className="orch-request-tools">
              <label className="orch-label" htmlFor="orch-new-run-request">{t('newRun.request')}</label>
              <button
                type="button"
                className="orch-toggle-link"
                onClick={() => {
                  setRequest(t('newRun.sampleRequest'))
                  setError(null)
                  textareaRef.current?.focus()
                }}
              >
                <Icon name="sparkles" size={11} />
                {t('newRun.requestSample')}
              </button>
            </div>
            <textarea
              id="orch-new-run-request"
              ref={textareaRef}
              data-autofocus
              className="orch-textarea"
              rows={4}
              value={request}
              onChange={event => {
                setRequest(event.target.value)
                if (error !== null) setError(null)
              }}
              placeholder={t('newRun.requestPlaceholder')}
              aria-invalid={error !== null && trimmed.length === 0 ? 'true' : undefined}
              disabled={submitting}
              spellCheck={false}
            />
            <div className="orch-request-tools">
              <span className="orch-hint">{t('newRun.demoNote')}</span>
              <span className="orch-char-count">{request.length}</span>
            </div>
          </div>

          <div className="orch-field">
            <span className="orch-label">{t('newRun.mode')}</span>
            <div className="orch-mode-cards" role="group" aria-label={t('newRun.mode')}>
              <button
                type="button"
                className="orch-mode-card"
                aria-pressed={mode === 'demo'}
                disabled={submitting}
                onClick={() => { setMode('demo'); }}
              >
                <span className="orch-mode-card-icon"><Icon name="play" size={13} /></span>
                <span className="orch-mode-card-text">
                  <span className="orch-mode-card-title">{t('run.mode.demo')}</span>
                  <span className="orch-mode-card-desc">{t('newRun.modeHint.demo')}</span>
                </span>
              </button>
              <button
                type="button"
                className="orch-mode-card"
                aria-pressed={mode === 'live'}
                disabled={submitting}
                onClick={() => { setMode('live'); }}
              >
                <span className="orch-mode-card-icon"><Icon name="zap" size={13} /></span>
                <span className="orch-mode-card-text">
                  <span className="orch-mode-card-title">{t('run.mode.live')}</span>
                  <span className="orch-mode-card-desc">{t('newRun.modeHint.live')}</span>
                </span>
              </button>
            </div>
            {mode === 'live' && liveUnavailable ? (
              <div className="orch-note" data-tone="warn">
                <Icon name="alert" size={13} />
                <span>{t('newRun.liveUnavailable')}</span>
              </div>
            ) : null}
            <span className="orch-hint">{mode === 'demo' ? t('run.mode.demoHint') : t('run.mode.liveHint')}</span>
          </div>

          <LeadModelPicker client={client} t={t} value={leadModel} onChange={setLeadModel} disabled={submitting} />

          <div className="orch-form-grid-2">
            <label className="orch-field">
              <span className="orch-label">{t('newRun.playbook')}</span>
              <select
                className="orch-select"
                value={playbookId}
                onChange={event => { setPlaybookId(event.target.value); }}
                disabled={submitting}
              >
                <option value="">{t('newRun.playbookAuto')}</option>
                {playbooks.map(playbook => (
                  <option key={playbook.id} value={playbook.id}>{playbook.title}</option>
                ))}
              </select>
              <span className="orch-hint">{selectedPlaybook ? selectedPlaybook.description : t('newRun.playbookAutoHint')}</span>
            </label>
            <label className="orch-field">
              <span className="orch-label">
                {t('newRun.cwd')}
                <span className="orch-optional">{t('common.optional')}</span>
              </span>
              <input
                className="orch-input"
                value={cwd}
                onChange={event => { setCwd(event.target.value); }}
                placeholder={t('newRun.cwdPlaceholder')}
                disabled={submitting}
                autoComplete="off"
                spellCheck={false}
              />
              <span className="orch-hint">{t('newRun.cwdHint')}</span>
            </label>
          </div>

          <div className="orch-field">
            <span className="orch-label">
              <Icon name="shield" size={11} />
              {t('newRun.humanGate')}
            </span>
            <label className="orch-switch">
              <input
                type="checkbox"
                checked={humanGate}
                disabled={submitting}
                onChange={event => { setHumanGate(event.target.checked) }}
                aria-label={t('newRun.humanGate')}
              />
              <span className="orch-switch-track"><span className="orch-switch-thumb" /></span>
              {humanGate ? t('newRun.humanGateOn') : t('newRun.humanGateOff')}
            </label>
            {humanGate ? (
              <span className="orch-hint">{t('newRun.humanGateHint', { files: SMALL_PR_LIMITS.maxFilesPerPr, lines: SMALL_PR_LIMITS.maxChangedLinesPerFile })}</span>
            ) : (
              <div className="orch-note" data-tone="warn" role="status">
                <Icon name="alert" size={13} />
                <span>{t('newRun.humanGateOffWarning')}</span>
              </div>
            )}
          </div>

          {error !== null ? (
            <div className="orch-modal-error" role="alert">
              <Icon name="alert" size={13} />
              <span>{error}</span>
            </div>
          ) : null}
        </div>

        <div className="orch-modal-foot">
          <span className="orch-chip">
            <Icon name="shield" size={10} />
            {mode === 'demo' ? t('run.mode.demo') : t('run.mode.live')}
          </span>
          <span className="orch-modal-foot-spacer" />
          <button type="button" className="orch-btn orch-btn-ghost" onClick={onClose} disabled={submitting}>
            {t('newRun.cancel')}
          </button>
          <button type="button" className="orch-btn orch-btn-primary" onClick={() => { void submit() }} disabled={!canSubmit}>
            <Icon name={submitting ? 'rotate' : 'play'} size={14} className={submitting ? 'orch-spin' : undefined} />
            {submitting ? t('newRun.starting') : mode === 'demo' ? t('newRun.submitDemo') : t('newRun.submit')}
          </button>
        </div>
      </div>
    </div>
  )
}
