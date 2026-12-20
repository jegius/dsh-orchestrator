/** Tab strip + selected-run request line. */
import type { KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { playbookFor } from './model.ts'
import type { StringKey, Translate } from './strings.ts'
import type { TabDef, TabId } from './useAppNavigation.ts'

export interface AppTabsProps {
  state: OrchestratorState
  selectedRun: Run | undefined
  tab: TabId
  tabs: TabDef[]
  t: Translate
  onSelectTab: (tab: TabId) => void
  onTabKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => void
}

function requestMeta(state: OrchestratorState, run: Run, t: Translate): { playbook: string; depth: string } {
  return { playbook: playbookFor(state, run).title, depth: t(('depth.' + run.routing.reviewDepth) as StringKey) }
}

export function AppTabs({ state, selectedRun, tab, tabs, t, onSelectTab, onTabKeyDown }: AppTabsProps): ReactElement {
  const meta = selectedRun === undefined ? undefined : requestMeta(state, selectedRun, t)
  return (
    <div className="orch-tabbar">
      <div className="orch-tabs" role="tablist" aria-label={t('tabs.aria')}>
        {tabs.map((tabDef, index) => (
          <button
            key={tabDef.id}
            id={'orch-tab-' + tabDef.id}
            type="button"
            role="tab"
            className="orch-tab"
            aria-selected={tab === tabDef.id}
            aria-controls={'orch-panel-' + tabDef.id}
            tabIndex={tab === tabDef.id ? 0 : -1}
            onClick={() => { onSelectTab(tabDef.id); }}
            onKeyDown={event => { onTabKeyDown(event, index); }}
          >
            <Icon name={tabDef.icon} size={14} />
            {t(tabDef.labelKey)}
            {tabDef.count !== undefined ? <span className="orch-tab-count">{tabDef.count}</span> : null}
          </button>
        ))}
      </div>
      {selectedRun !== undefined && meta !== undefined && tab !== 'board' && tab !== 'chat' ? (
        <div className="orch-request-line">
          <span className="orch-request-label">{t('run.requestLabel')}</span>
          <span className="orch-request-text" title={selectedRun.request}>“{selectedRun.request}”</span>
          <span className="orch-request-meta">
            <span className="orch-chip"><Icon name="briefcase" size={10} />{meta.playbook}</span>
            <span className="orch-chip"><Icon name="shield" size={10} />{meta.depth}</span>
          </span>
        </div>
      ) : null}
    </div>
  )
}
