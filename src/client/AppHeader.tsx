/** Header composition: top bar + tab strip. */
import type { ReactElement } from 'react'
import type { AppHeaderProps } from './app-header-types.ts'
import { AppTabs } from './AppTabs.tsx'
import { AppTopbar } from './AppTopbar.tsx'

export function AppHeader(props: AppHeaderProps): ReactElement {
  const { state, selectedRun, tab, tabs, t, onSelectTab, onTabKeyDown } = props
  return (
    <header className="orch-header">
      <AppTopbar {...props} />
      <AppTabs state={state} selectedRun={selectedRun} tab={tab} tabs={tabs} t={t} onSelectTab={onSelectTab} onTabKeyDown={onTabKeyDown} />
    </header>
  )
}
