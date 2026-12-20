/**
 * Settings tab: Jev adapter configuration + connection test, execution
 * defaults, review budgets, and planning mode. State, validation and save/test
 * actions live in hooks; this component composes the presentational sections.
 */
import type { ReactElement } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import { SettingsExecutionSection } from './SettingsExecutionSection.tsx'
import { SettingsJevSection } from './SettingsJevSection.tsx'
import { SettingsPlanningSection } from './SettingsPlanningSection.tsx'
import { SettingsReviewSection } from './SettingsReviewSection.tsx'
import { SettingsSaveBar } from './SettingsSaveBar.tsx'
import { useSettingsController } from './useSettingsController.ts'
import type { Lang, Translate } from './strings.ts'

export interface SettingsPanelProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  lang: Lang
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
}

export function SettingsPanel({ state, client, t, lang, onSnapshot, notify }: SettingsPanelProps): ReactElement {
  const settings = useSettingsController({ state, client, t, onSnapshot, notify })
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
        <SettingsJevSection
          draft={settings.draft.jev}
          errors={settings.errors}
          jev={state.jev}
          lang={lang}
          jevDisabled={settings.jevDisabled}
          testing={settings.testing}
          testResult={settings.testResult}
          testError={settings.testError}
          t={t}
          onEditJev={settings.editJev}
          onTest={() => { void settings.runJevTest() }}
        />
        <SettingsExecutionSection
          execution={settings.draft.execution}
          editor={settings.draft.editor.default}
          errors={settings.errors}
          liveUnavailable={settings.liveUnavailable}
          t={t}
          onEditExecution={settings.editExecution}
          onEditEditor={settings.editEditor}
        />
        <SettingsPlanningSection
          mode={settings.draft.planning.mode}
          t={t}
          onChange={mode => { settings.editPlanning({ mode }) }}
        />
        <SettingsReviewSection
          draft={settings.draft.review}
          errors={settings.errors}
          t={t}
          onEditReview={settings.editReview}
        />
      </div>

      {settings.saveError !== null ? (
        <div className="orch-note" data-tone="danger" role="alert">
          <Icon name="alert" size={14} />
          <span>{settings.saveError}</span>
        </div>
      ) : null}

      <SettingsSaveBar
        dirty={settings.dirty}
        savedAt={settings.savedAt}
        saving={settings.saving}
        t={t}
        onReset={settings.reset}
        onSave={() => { void settings.save() }}
      />
    </div>
  )
}
