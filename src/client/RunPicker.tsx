/** Run selector, mode badge and cancel/delete lifecycle controls in the top bar. */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { runPickerLabel } from './model/board.ts'
import { RunLifecycleBar } from './RunLifecycleBar.tsx'
import type { Lang, Translate } from './strings.ts'

export interface RunPickerProps {
  state: OrchestratorState
  selectedRun: Run | undefined
  t: Translate
  lang: Lang
  onSelectRun: (runId: string) => void
  cancelRun: () => Promise<boolean>
  deleteRun: () => Promise<boolean>
}

export function RunPicker({ state, selectedRun, t, lang, onSelectRun, cancelRun, deleteRun }: RunPickerProps): ReactElement {
  return (
    <div className="orch-run-picker">
      <span className="orch-run-picker-icon" aria-hidden="true"><Icon name="layers" size={15} /></span>
      <span className="orch-select-shell">
        <select
          className="orch-select"
          value={selectedRun?.id ?? ''}
          onChange={event => { onSelectRun(event.target.value); }}
          aria-label={t('run.selectorAria')}
          title={selectedRun?.request}
          disabled={state.runs.length === 0}
        >
          {state.runs.length === 0 ? (
            <option value="">{t('run.selectorEmpty')}</option>
          ) : (
            <>
              {selectedRun === undefined ? <option value="">{t('run.selectorDraft')}</option> : null}
              {state.runs.map(run => (
                <option key={run.id} value={run.id} title={run.request}>{runPickerLabel(run)}</option>
              ))}
            </>
          )}
        </select>
        <span className="orch-select-chevron" aria-hidden="true"><Icon name="chevronDown" size={13} /></span>
      </span>
      {selectedRun !== undefined ? <ModeBadge run={selectedRun} t={t} /> : null}
      <RunLifecycleBar run={selectedRun} t={t} lang={lang} onCancel={cancelRun} onDelete={deleteRun} />
    </div>
  )
}

function ModeBadge({ run, t }: { run: Run; t: Translate }): ReactElement {
  const demo = run.mode === 'demo'
  return (
    <span
      className="orch-mode-badge"
      data-mode={run.mode}
      title={demo ? t('run.mode.demoHint') : t('run.mode.liveHint')}
      aria-label={t('run.mode.aria', { mode: demo ? t('run.mode.demo') : t('run.mode.live') })}
    >
      <Icon name={demo ? 'play' : 'zap'} size={11} />
      {demo ? t('run.mode.demo') : t('run.mode.live')}
    </span>
  )
}
