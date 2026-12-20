/** Top bar: brand, run picker and global actions. */
import type { ReactElement } from 'react'
import { AppBrand } from './AppBrand.tsx'
import { AppTopbarActions } from './AppTopbarActions.tsx'
import type { AppHeaderProps } from './app-header-types.ts'
import { RunPicker } from './RunPicker.tsx'

export function AppTopbar(props: AppHeaderProps): ReactElement {
  const { t, preview, state, selectedRun, lang, onSelectRun, cancelRun, deleteRun } = props
  return (
    <div className="orch-topbar">
      <AppBrand t={t} preview={preview} />
      <RunPicker state={state} selectedRun={selectedRun} t={t} lang={lang} onSelectRun={onSelectRun} cancelRun={cancelRun} deleteRun={deleteRun} />
      <AppTopbarActions {...props} />
    </div>
  )
}
