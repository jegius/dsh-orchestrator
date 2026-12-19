/**
 * Settings tab: Jev adapter configuration + connection test, execution
 * defaults, review budgets, and planning mode. Numeric inputs are strings in
 * the draft and validated into the typed SettingsPatch before saving.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { EditorChoice, JevMode, JevStatus, OrchestratorSettings, OrchestratorState, RunMode } from '../core/types.ts'
import type { SettingsPatch } from '../core/protocol.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import { describeError, formatClock } from './model.ts'
import type { Lang, Translate } from './strings.ts'

interface SettingsDraft {
  jev: {
    enabled: boolean
    mode: JevMode
    baseUrl: string
    systemOnePath: string
    model: string
    apiKeyEnv: string
    timeoutMs: string
    confidenceThreshold: string
  }
  execution: {
    defaultMode: RunMode
    memberProvider: string
    maxConcurrentTasks: string
    demoDelayMs: string
  }
  review: {
    maxRevisionsPerTask: string
    maxRevisionsPerRun: string
    maxTasksPerRun: string
    reviewerTimeoutMs: string
    taskTimeoutMs: string
  }
  planning: {
    mode: 'template' | 'llm'
  }
  editor: {
    default: EditorChoice
  }
}

type FieldKey =
  | 'jev.baseUrl'
  | 'jev.apiKeyEnv'
  | 'jev.timeoutMs'
  | 'jev.confidenceThreshold'
  | 'execution.memberProvider'
  | 'execution.maxConcurrentTasks'
  | 'execution.demoDelayMs'
  | 'review.maxRevisionsPerTask'
  | 'review.maxRevisionsPerRun'
  | 'review.maxTasksPerRun'
  | 'review.reviewerTimeoutMs'
  | 'review.taskTimeoutMs'

type FieldErrors = Partial<Record<FieldKey, string>>

function draftFromSettings(settings: OrchestratorSettings): SettingsDraft {
  return {
    jev: {
      enabled: settings.jev.enabled,
      mode: settings.jev.mode,
      baseUrl: settings.jev.baseUrl,
      systemOnePath: settings.jev.systemOnePath,
      model: settings.jev.model,
      apiKeyEnv: settings.jev.apiKeyEnv,
      timeoutMs: String(settings.jev.timeoutMs),
      confidenceThreshold: String(settings.jev.confidenceThreshold),
    },
    execution: {
      defaultMode: settings.execution.defaultMode,
      memberProvider: settings.execution.memberProvider,
      maxConcurrentTasks: String(settings.execution.maxConcurrentTasks),
      demoDelayMs: String(settings.execution.demoDelayMs ?? 300),
    },
    review: {
      maxRevisionsPerTask: String(settings.review.maxRevisionsPerTask),
      maxRevisionsPerRun: String(settings.review.maxRevisionsPerRun),
      maxTasksPerRun: String(settings.review.maxTasksPerRun),
      reviewerTimeoutMs: String(settings.review.reviewerTimeoutMs),
      taskTimeoutMs: String(settings.review.taskTimeoutMs),
    },
    planning: { mode: settings.planning.mode },
    editor: { default: settings.editor.default },
  }
}

function buildPatch(draft: SettingsDraft, t: Translate): { patch: SettingsPatch | null; errors: FieldErrors } {
  const errors: FieldErrors = {}
  const integer = (key: FieldKey, raw: string, min: number, max: number, errorKey: 'settings.error.number' | 'settings.error.range' = 'settings.error.range'): number | undefined => {
    const trimmed = raw.trim()
    const value = Number(trimmed)
    if (trimmed === '' || !Number.isFinite(value)) {
      errors[key] = t('settings.error.number', { min })
      return undefined
    }
    if (!Number.isInteger(value)) {
      errors[key] = t('settings.error.integer')
      return undefined
    }
    if (value < min || value > max) {
      errors[key] = t(errorKey, { min, max })
      return undefined
    }
    return value
  }
  const fraction = (key: FieldKey, raw: string): number | undefined => {
    const trimmed = raw.trim()
    const value = Number(trimmed)
    if (trimmed === '' || !Number.isFinite(value)) {
      errors[key] = t('settings.error.number', { min: 0 })
      return undefined
    }
    if (value < 0 || value > 1) {
      errors[key] = t('settings.error.fraction')
      return undefined
    }
    return value
  }

  const baseUrl = draft.jev.baseUrl.trim()
  if (baseUrl !== '' && !/^https?:\/\//i.test(baseUrl)) {
    errors['jev.baseUrl'] = t('settings.error.url')
  } else if (draft.jev.enabled && draft.jev.mode !== 'auto' && draft.jev.mode !== 'heuristic' && baseUrl === '') {
    errors['jev.baseUrl'] = t('settings.error.urlRequired')
  }
  const apiKeyEnv = draft.jev.apiKeyEnv.trim()
  if (apiKeyEnv !== '' && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(apiKeyEnv)) {
    errors['jev.apiKeyEnv'] = t('settings.error.env')
  }
  const timeoutMs = integer('jev.timeoutMs', draft.jev.timeoutMs, 100, 120_000)
  const confidenceThreshold = fraction('jev.confidenceThreshold', draft.jev.confidenceThreshold)

  const memberProvider = draft.execution.memberProvider.trim()
  if (memberProvider === '') errors['execution.memberProvider'] = t('settings.error.required')
  const maxConcurrentTasks = integer('execution.maxConcurrentTasks', draft.execution.maxConcurrentTasks, 1, 16)
  const demoDelayMs = integer('execution.demoDelayMs', draft.execution.demoDelayMs, 0, 10_000)

  const maxRevisionsPerTask = integer('review.maxRevisionsPerTask', draft.review.maxRevisionsPerTask, 0, 10)
  const maxRevisionsPerRun = integer('review.maxRevisionsPerRun', draft.review.maxRevisionsPerRun, 0, 100)
  const maxTasksPerRun = integer('review.maxTasksPerRun', draft.review.maxTasksPerRun, 1, 100)
  const reviewerTimeoutMs = integer('review.reviewerTimeoutMs', draft.review.reviewerTimeoutMs, 1000, 3_600_000)
  const taskTimeoutMs = integer('review.taskTimeoutMs', draft.review.taskTimeoutMs, 1000, 7_200_000)

  if (Object.keys(errors).length > 0) return { patch: null, errors }
  return {
    patch: {
      jev: {
        enabled: draft.jev.enabled,
        mode: draft.jev.mode,
        baseUrl,
        systemOnePath: draft.jev.systemOnePath.trim() === '' ? '/v1/systemone' : draft.jev.systemOnePath.trim(),
        model: draft.jev.model.trim(),
        apiKeyEnv,
        timeoutMs: timeoutMs ?? 20000,
        confidenceThreshold: confidenceThreshold ?? 0.7,
      },
      execution: {
        defaultMode: draft.execution.defaultMode,
        memberProvider,
        maxConcurrentTasks: maxConcurrentTasks ?? 2,
        demoDelayMs: demoDelayMs ?? 300,
      },
      review: {
        maxRevisionsPerTask: maxRevisionsPerTask ?? 2,
        maxRevisionsPerRun: maxRevisionsPerRun ?? 12,
        maxTasksPerRun: maxTasksPerRun ?? 40,
        reviewerTimeoutMs: reviewerTimeoutMs ?? 360_000,
        taskTimeoutMs: taskTimeoutMs ?? 900_000,
      },
      planning: { mode: draft.planning.mode },
      editor: { default: draft.editor.default },
    },
    errors,
  }
}

export interface SettingsPanelProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  lang: Lang
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
}

export function SettingsPanel({ state, client, t, lang, onSnapshot, notify }: SettingsPanelProps) {
  const [draft, setDraft] = useState<SettingsDraft>(() => draftFromSettings(state.settings))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<JevStatus | null>(null)
  const [testError, setTestError] = useState<string | null>(null)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)

  // Polling must not overwrite unsaved edits.
  useEffect(() => {
    if (dirtyRef.current || savingRef.current) return
    setDraft(prev => {
      const fresh = draftFromSettings(state.settings)
      return JSON.stringify(fresh) === JSON.stringify(prev) ? prev : fresh
    })
  }, [state.settings])

  const markDirty = (errorKey?: FieldKey) => {
    dirtyRef.current = true
    setDirty(true)
    setSavedAt(null)
    setSaveError(null)
    if (errorKey !== undefined) {
      setErrors(prev => {
        if (!(errorKey in prev)) return prev
        const next = { ...prev }
        delete next[errorKey]
        return next
      })
    }
  }

  const editJev = (patch: Partial<SettingsDraft['jev']>, errorKey?: FieldKey) => {
    setDraft(prev => ({ ...prev, jev: { ...prev.jev, ...patch } }))
    markDirty(errorKey)
  }
  const editExecution = (patch: Partial<SettingsDraft['execution']>, errorKey?: FieldKey) => {
    setDraft(prev => ({ ...prev, execution: { ...prev.execution, ...patch } }))
    markDirty(errorKey)
  }
  const editReview = (patch: Partial<SettingsDraft['review']>, errorKey?: FieldKey) => {
    setDraft(prev => ({ ...prev, review: { ...prev.review, ...patch } }))
    markDirty(errorKey)
  }
  const editPlanning = (patch: Partial<SettingsDraft['planning']>) => {
    setDraft(prev => ({ ...prev, planning: { ...prev.planning, ...patch } }))
    markDirty()
  }
  const editEditor = (defaultEditor: EditorChoice) => {
    setDraft(prev => ({ ...prev, editor: { default: defaultEditor } }))
    markDirty()
  }

  const reset = () => {
    dirtyRef.current = false
    setDirty(false)
    setSavedAt(null)
    setErrors({})
    setSaveError(null)
    setDraft(draftFromSettings(state.settings))
  }

  const save = async () => {
    if (savingRef.current) return
    const { patch, errors: nextErrors } = buildPatch(draft, t)
    if (patch === null) {
      setErrors(nextErrors)
      setSaveError(t('settings.invalid'))
      return
    }
    setErrors({})
    setSaveError(null)
    savingRef.current = true
    setSaving(true)
    try {
      const result = await client.updateSettings(patch)
      dirtyRef.current = false
      setDirty(false)
      setSavedAt(Date.now())
      setDraft(draftFromSettings(result.state.settings))
      onSnapshot(result.state)
      notify('success', t('settings.savedToast'))
    } catch (error: unknown) {
      const text = t('settings.saveError', { message: describeError(t, error) })
      setSaveError(text)
      notify('error', text)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const runJevTest = async () => {
    if (testing) return
    setTesting(true)
    setTestError(null)
    try {
      const baseUrl = draft.jev.baseUrl.trim()
      const result = await client.testJev({
        mode: draft.jev.mode,
        ...(baseUrl !== '' ? { baseUrl } : {}),
      })
      setTestResult(result.status)
      onSnapshot(result.state)
    } catch (error: unknown) {
      setTestError(t('settings.jev.testError', { message: describeError(t, error) }))
    } finally {
      setTesting(false)
    }
  }

  const jevDisabled = !draft.jev.enabled || draft.jev.mode === 'heuristic'
  const liveUnavailable = !state.capabilities.liveExecution
  const result = useMemo(() => testResult, [testResult])

  const fieldError = (key: FieldKey): string | undefined => errors[key]
  const invalid = (key: FieldKey): 'true' | undefined => (errors[key] !== undefined ? 'true' : undefined)
  const errorLine = (key: FieldKey) => {
    const message = fieldError(key)
    return message !== undefined ? (
      <span className="orch-error-text" role="alert"><Icon name="alert" size={11} /><span>{message}</span></span>
    ) : null
  }

  return (
    <div className="orch-settings">
      <div className="orch-panel-intro">
        <div>
          <h1 className="orch-h1">{t('settings.title')}</h1>
          <p className="orch-sub">{t('settings.subtitle')}</p>
        </div>
        <div className="orch-panel-intro-actions">
          <span className="orch-chip"><Icon name="shield" size={11} />{state.version}</span>
        </div>
      </div>

      <div className="orch-settings-grid">
        <section className="orch-settings-card" data-span="2" aria-labelledby="orch-settings-jev">
          <div className="orch-settings-head">
            <span className="orch-settings-icon"><Icon name="zap" size={14} /></span>
            <div className="orch-settings-head-text">
              <h2 className="orch-settings-title" id="orch-settings-jev">{t('settings.jev.title')}</h2>
              <p className="orch-settings-desc">{t('settings.jev.desc')}</p>
            </div>
          </div>
          <div className="orch-settings-body">
            <div className="orch-form-grid orch-form-grid-4">
              <div className="orch-field">
                <span className="orch-label">{t('settings.jev.enabled')}</span>
                <label className="orch-switch">
                  <input type="checkbox" checked={draft.jev.enabled} onChange={event => { editJev({ enabled: event.target.checked }); }} />
                  <span className="orch-switch-track"><span className="orch-switch-thumb" /></span>
                  {draft.jev.enabled ? t('team.enabled') : t('common.none')}
                </label>
                <span className="orch-hint">{draft.jev.enabled ? t('jev.connectedHint', { mode: draft.jev.mode }) : t('settings.jev.enabledOff')}</span>
              </div>
              <label className="orch-field">
                <span className="orch-label">{t('settings.jev.mode')}</span>
                <select className="orch-select" value={draft.jev.mode} onChange={event => { editJev({ mode: event.target.value as JevMode }); }}>
                  <option value="auto">{t('settings.jev.mode.auto')}</option>
                  <option value="systemone">{t('settings.jev.mode.systemone')}</option>
                  <option value="decide">{t('settings.jev.mode.decide')}</option>
                  <option value="openai">{t('settings.jev.mode.openai')}</option>
                  <option value="heuristic">{t('settings.jev.mode.heuristic')}</option>
                </select>
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.jev.baseUrl')}</span>
                <input
                  className="orch-input"
                  value={draft.jev.baseUrl}
                  onChange={event => { editJev({ baseUrl: event.target.value }, 'jev.baseUrl'); }}
                  placeholder={t('settings.jev.baseUrlPlaceholder')}
                  aria-invalid={invalid('jev.baseUrl')}
                  autoComplete="off"
                  spellCheck={false}
                />
                {errorLine('jev.baseUrl')}
                <span className="orch-hint">{t('settings.jev.testHint')}</span>
              </label>
              {draft.jev.mode === 'systemone' && (
                <label className="orch-field">
                  <span className="orch-label">{t('settings.jev.systemOnePath')}</span>
                  <input
                    className="orch-input"
                    value={draft.jev.systemOnePath}
                    onChange={event => { editJev({ systemOnePath: event.target.value }); }}
                    placeholder={t('settings.jev.systemOnePathPlaceholder')}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
              )}
              <label className="orch-field">
                <span className="orch-label">{t('settings.jev.model')}</span>
                <input
                  className="orch-input"
                  value={draft.jev.model}
                  onChange={event => { editJev({ model: event.target.value }); }}
                  placeholder={t('settings.jev.modelPlaceholder')}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.jev.apiKeyEnv')}</span>
                <input
                  className="orch-input"
                  value={draft.jev.apiKeyEnv}
                  onChange={event => { editJev({ apiKeyEnv: event.target.value }, 'jev.apiKeyEnv'); }}
                  placeholder="JEV_API_KEY"
                  aria-invalid={invalid('jev.apiKeyEnv')}
                  autoComplete="off"
                  spellCheck={false}
                />
                {errorLine('jev.apiKeyEnv')}
                <span className="orch-hint">{t('settings.jev.apiKeyEnvHint')}</span>
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.jev.timeout')}</span>
                <input
                  className="orch-input"
                  type="number"
                  min={100}
                  max={120000}
                  step={100}
                  value={draft.jev.timeoutMs}
                  onChange={event => { editJev({ timeoutMs: event.target.value }, 'jev.timeoutMs'); }}
                  aria-invalid={invalid('jev.timeoutMs')}
                />
                {errorLine('jev.timeoutMs')}
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.jev.threshold')}</span>
                <input
                  className="orch-input"
                  type="number"
                  min={0}
                  max={1}
                  step={0.01}
                  value={draft.jev.confidenceThreshold}
                  onChange={event => { editJev({ confidenceThreshold: event.target.value }, 'jev.confidenceThreshold'); }}
                  aria-invalid={invalid('jev.confidenceThreshold')}
                />
                {errorLine('jev.confidenceThreshold')}
                <span className="orch-hint">{t('settings.jev.thresholdHint')}</span>
              </label>
            </div>

            {jevDisabled ? (
              <div className="orch-note" data-tone="info">
                <Icon name="info" size={13} />
                <span>{t('settings.jev.enabledOff')}</span>
              </div>
            ) : null}

            <div className="orch-jev-actions">
              <button type="button" className="orch-btn orch-btn-secondary" onClick={() => { void runJevTest() }} disabled={testing}>
                <Icon name={testing ? 'rotate' : 'activity'} size={13} className={testing ? 'orch-spin' : undefined} />
                {testing ? t('settings.jev.testing') : t('settings.jev.test')}
              </button>
              <span className="orch-hint">{t('settings.jev.testHint')}</span>
            </div>
            {testError !== null ? (
              <div className="orch-note" data-tone="danger" role="alert">
                <Icon name="alert" size={13} />
                <span>{testError}</span>
              </div>
            ) : null}
            {result !== null ? (
              <div className="orch-jev-result" data-ok={result.reachable ? 'true' : 'false'} role="status" aria-live="polite">
                <div className="orch-jev-result-head">
                  <Icon name={result.reachable ? 'check' : 'alert'} size={14} />
                  <span className="orch-jev-result-title">
                    {t('settings.jev.testResult')}: {result.reachable ? t('settings.jev.testOk') : t('settings.jev.testFail')}
                  </span>
                </div>
                <div className="orch-jev-result-meta">
                  <span className="orch-pill orch-pill-xs" data-tone="neutral">{t('settings.jev.modeLabel')}: {result.mode}</span>
                  {result.latencyMs !== undefined ? (
                    <span className="orch-pill orch-pill-xs" data-tone="neutral">{t('settings.jev.testLatency', { n: result.latencyMs })}</span>
                  ) : null}
                  <span className="orch-pill orch-pill-xs" data-tone={result.configured ? 'info' : 'neutral'}>
                    {t('settings.jev.configured')}: {result.configured ? t('settings.jev.configuredYes') : t('settings.jev.configuredNo')}
                  </span>
                  {result.checkedAt !== undefined ? (
                    <span>{t('settings.jev.checkedAt', { time: formatClock(result.checkedAt, lang, true) })}</span>
                  ) : null}
                </div>
                {result.endpoint !== undefined && result.endpoint !== '' ? (
                  <div className="orch-jev-result-meta"><code>{result.endpoint}</code></div>
                ) : null}
                {result.detail !== undefined && result.detail !== '' ? (
                  <div className="orch-jev-result-detail">{result.detail}</div>
                ) : null}
              </div>
            ) : null}
            <div className="orch-jev-current">
              <Icon name="zap" size={11} />
              <span>{t('settings.jev.current')}:</span>
              <span className="orch-pill orch-pill-xs" data-tone={state.jev.reachable ? 'success' : 'warn'}>
                {state.jev.reachable ? t('jev.connected') : t('jev.fallback')}
              </span>
              <span>{t('settings.jev.modeLabel')}: {state.jev.mode}</span>
              {state.jev.checkedAt !== undefined ? (
                <span>· {t('settings.jev.checkedAt', { time: formatClock(state.jev.checkedAt, lang) })}</span>
              ) : null}
              {state.jev.endpoint !== undefined && state.jev.endpoint !== '' ? <code>{state.jev.endpoint}</code> : null}
            </div>
          </div>
        </section>

        <section className="orch-settings-card" aria-labelledby="orch-settings-execution">
          <div className="orch-settings-head">
            <span className="orch-settings-icon"><Icon name="play" size={14} /></span>
            <div className="orch-settings-head-text">
              <h2 className="orch-settings-title" id="orch-settings-execution">{t('settings.execution.title')}</h2>
              <p className="orch-settings-desc">{t('settings.execution.desc')}</p>
            </div>
          </div>
          <div className="orch-settings-body">
            <div className="orch-form-grid orch-form-grid-tight">
              <label className="orch-field">
                <span className="orch-label">{t('settings.execution.defaultMode')}</span>
                <select className="orch-select" value={draft.execution.defaultMode} onChange={event => { editExecution({ defaultMode: event.target.value as RunMode }); }}>
                  <option value="demo">{t('run.mode.demo')}</option>
                  <option value="live">{t('run.mode.live')}</option>
                </select>
                <span className="orch-hint">{draft.execution.defaultMode === 'demo' ? t('run.mode.demoHint') : t('run.mode.liveHint')}</span>
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.execution.memberProvider')}</span>
                <input
                  className="orch-input"
                  value={draft.execution.memberProvider}
                  onChange={event => { editExecution({ memberProvider: event.target.value }, 'execution.memberProvider'); }}
                  placeholder={t('settings.execution.memberProviderPlaceholder')}
                  aria-invalid={invalid('execution.memberProvider')}
                  autoComplete="off"
                  spellCheck={false}
                />
                {errorLine('execution.memberProvider')}
                <span className="orch-hint">{t('settings.execution.memberProviderHint')}</span>
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.execution.maxConcurrent')}</span>
                <input
                  className="orch-input"
                  type="number"
                  min={1}
                  max={16}
                  step={1}
                  value={draft.execution.maxConcurrentTasks}
                  onChange={event => { editExecution({ maxConcurrentTasks: event.target.value }, 'execution.maxConcurrentTasks'); }}
                  aria-invalid={invalid('execution.maxConcurrentTasks')}
                />
                {errorLine('execution.maxConcurrentTasks')}
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.execution.demoDelay')}</span>
                <input
                  className="orch-input"
                  type="number"
                  min={0}
                  max={10000}
                  step={50}
                  value={draft.execution.demoDelayMs}
                  onChange={event => { editExecution({ demoDelayMs: event.target.value }, 'execution.demoDelayMs'); }}
                  aria-invalid={invalid('execution.demoDelayMs')}
                />
                {errorLine('execution.demoDelayMs')}
                <span className="orch-hint">{t('settings.execution.demoDelayHint')}</span>
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.editor.default')}</span>
                <select className="orch-select" value={draft.editor.default} onChange={event => { editEditor(event.target.value as EditorChoice); }}>
                  <option value="vscode">{t('settings.editor.vscode')}</option>
                  <option value="idea">{t('settings.editor.idea')}</option>
                </select>
                <span className="orch-hint">{t('settings.editor.hint')}</span>
              </label>
            </div>
            {liveUnavailable ? (
              <div className="orch-note" data-tone="warn">
                <Icon name="alert" size={13} />
                <span>{t('settings.execution.liveUnavailable')}</span>
              </div>
            ) : null}
          </div>
        </section>

        <section className="orch-settings-card" aria-labelledby="orch-settings-planning">
          <div className="orch-settings-head">
            <span className="orch-settings-icon"><Icon name="gitBranch" size={14} /></span>
            <div className="orch-settings-head-text">
              <h2 className="orch-settings-title" id="orch-settings-planning">{t('settings.planning.title')}</h2>
              <p className="orch-settings-desc">{t('settings.planning.desc')}</p>
            </div>
          </div>
          <div className="orch-settings-body">
            <label className="orch-field">
              <span className="orch-label">{t('settings.planning.mode')}</span>
              <select className="orch-select" value={draft.planning.mode} onChange={event => { editPlanning({ mode: event.target.value as 'template' | 'llm' }); }}>
                <option value="template">{t('settings.planning.template')}</option>
                <option value="llm">{t('settings.planning.llm')}</option>
              </select>
            </label>
          </div>
        </section>

        <section className="orch-settings-card" data-span="2" aria-labelledby="orch-settings-review">
          <div className="orch-settings-head">
            <span className="orch-settings-icon"><Icon name="shield" size={14} /></span>
            <div className="orch-settings-head-text">
              <h2 className="orch-settings-title" id="orch-settings-review">{t('settings.review.title')}</h2>
              <p className="orch-settings-desc">{t('settings.review.desc')}</p>
            </div>
          </div>
          <div className="orch-settings-body">
            <div className="orch-form-grid">
              <label className="orch-field">
                <span className="orch-label">{t('settings.review.maxRevisionsTask')}</span>
                <input
                  className="orch-input"
                  type="number"
                  min={0}
                  max={10}
                  step={1}
                  value={draft.review.maxRevisionsPerTask}
                  onChange={event => { editReview({ maxRevisionsPerTask: event.target.value }, 'review.maxRevisionsPerTask'); }}
                  aria-invalid={invalid('review.maxRevisionsPerTask')}
                />
                {errorLine('review.maxRevisionsPerTask')}
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.review.maxRevisionsRun')}</span>
                <input
                  className="orch-input"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={draft.review.maxRevisionsPerRun}
                  onChange={event => { editReview({ maxRevisionsPerRun: event.target.value }, 'review.maxRevisionsPerRun'); }}
                  aria-invalid={invalid('review.maxRevisionsPerRun')}
                />
                {errorLine('review.maxRevisionsPerRun')}
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.review.maxTasks')}</span>
                <input
                  className="orch-input"
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={draft.review.maxTasksPerRun}
                  onChange={event => { editReview({ maxTasksPerRun: event.target.value }, 'review.maxTasksPerRun'); }}
                  aria-invalid={invalid('review.maxTasksPerRun')}
                />
                {errorLine('review.maxTasksPerRun')}
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.review.reviewerTimeout')}</span>
                <input
                  className="orch-input"
                  type="number"
                  min={1000}
                  max={3600000}
                  step={1000}
                  value={draft.review.reviewerTimeoutMs}
                  onChange={event => { editReview({ reviewerTimeoutMs: event.target.value }, 'review.reviewerTimeoutMs'); }}
                  aria-invalid={invalid('review.reviewerTimeoutMs')}
                />
                {errorLine('review.reviewerTimeoutMs')}
              </label>
              <label className="orch-field">
                <span className="orch-label">{t('settings.review.taskTimeout')}</span>
                <input
                  className="orch-input"
                  type="number"
                  min={1000}
                  max={7200000}
                  step={1000}
                  value={draft.review.taskTimeoutMs}
                  onChange={event => { editReview({ taskTimeoutMs: event.target.value }, 'review.taskTimeoutMs'); }}
                  aria-invalid={invalid('review.taskTimeoutMs')}
                />
                {errorLine('review.taskTimeoutMs')}
                <span className="orch-hint">{t('settings.review.maxRevisionsHint')}</span>
              </label>
            </div>
          </div>
        </section>
      </div>

      {saveError !== null ? (
        <div className="orch-note" data-tone="danger" role="alert">
          <Icon name="alert" size={14} />
          <span>{saveError}</span>
        </div>
      ) : null}

      <div className="orch-savebar">
        {dirty ? (
          <span className="orch-dirty">{t('settings.unsaved')}</span>
        ) : savedAt !== null ? (
          <span className="orch-saved"><Icon name="check" size={12} />{t('settings.saved')}</span>
        ) : (
          <span className="orch-hint">{t('settings.subtitle')}</span>
        )}
        <span className="orch-savebar-spacer" />
        <button type="button" className="orch-btn orch-btn-ghost" onClick={reset} disabled={!dirty || saving}>
          <Icon name="rotate" size={13} />
          {t('settings.reset')}
        </button>
        <button type="button" className="orch-btn orch-btn-primary" onClick={() => { void save() }} disabled={saving || !dirty}>
          <Icon name={saving ? 'rotate' : 'save'} size={13} className={saving ? 'orch-spin' : undefined} />
          {saving ? t('settings.saving') : t('settings.save')}
        </button>
      </div>
    </div>
  )
}
