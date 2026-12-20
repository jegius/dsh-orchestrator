/** Execution defaults card: run mode, subagent provider, concurrency, demo pacing and default editor. */
import type { ReactElement } from 'react'
import type { EditorChoice, RunMode } from '../core/types.ts'
import { Icon } from './icons.tsx'
import type { FieldErrors, FieldKey, SettingsDraft } from './settings-draft.ts'
import { SettingsNumberField, SettingsTextField } from './settings-fields.tsx'
import type { Translate } from './strings.ts'

export interface SettingsExecutionSectionProps {
  execution: SettingsDraft['execution']
  editor: SettingsDraft['editor']['default']
  errors: FieldErrors
  liveUnavailable: boolean
  t: Translate
  onEditExecution: (patch: Partial<SettingsDraft['execution']>, errorKey?: FieldKey) => void
  onEditEditor: (defaultEditor: EditorChoice) => void
}

export function SettingsExecutionSection(props: SettingsExecutionSectionProps): ReactElement {
  const { execution, editor, errors, liveUnavailable, t, onEditExecution, onEditEditor } = props
  return (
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
            <select className="orch-select" value={execution.defaultMode} onChange={event => { onEditExecution({ defaultMode: event.target.value as RunMode }) }}>
              <option value="demo">{t('run.mode.demo')}</option>
              <option value="live">{t('run.mode.live')}</option>
            </select>
            <span className="orch-hint">{execution.defaultMode === 'demo' ? t('run.mode.demoHint') : t('run.mode.liveHint')}</span>
          </label>
          <SettingsTextField
            labelKey="settings.execution.memberProvider"
            value={execution.memberProvider}
            placeholder={t('settings.execution.memberProviderPlaceholder')}
            error={errors['execution.memberProvider']}
            hintKey="settings.execution.memberProviderHint"
            t={t}
            onChange={value => { onEditExecution({ memberProvider: value }, 'execution.memberProvider') }}
          />
          <SettingsNumberField
            labelKey="settings.execution.maxConcurrent"
            value={execution.maxConcurrentTasks}
            min={1}
            max={16}
            step={1}
            error={errors['execution.maxConcurrentTasks']}
            t={t}
            onChange={value => { onEditExecution({ maxConcurrentTasks: value }, 'execution.maxConcurrentTasks') }}
          />
          <SettingsNumberField
            labelKey="settings.execution.demoDelay"
            value={execution.demoDelayMs}
            min={0}
            max={10000}
            step={50}
            error={errors['execution.demoDelayMs']}
            hintKey="settings.execution.demoDelayHint"
            t={t}
            onChange={value => { onEditExecution({ demoDelayMs: value }, 'execution.demoDelayMs') }}
          />
          <label className="orch-field">
            <span className="orch-label">{t('settings.editor.default')}</span>
            <select className="orch-select" value={editor} onChange={event => { onEditEditor(event.target.value as EditorChoice) }}>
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
  )
}
