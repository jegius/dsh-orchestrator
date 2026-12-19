/** Top-bar run actions: cancel (existing control) and delete for finished runs. */
import { useState, type ReactElement } from 'react'
import type { Run } from '../core/types.ts'
import { isActiveRunStatus } from './model.ts'
import type { Lang, Translate } from './strings.ts'
import { Icon } from './icons.tsx'
import { CancelRunButton } from './ui.tsx'
import { runLifecycleCopy } from './run-lifecycle-strings.ts'

export interface RunLifecycleBarProps {
  run: Run | undefined
  t: Translate
  lang: Lang
  onCancel: () => Promise<boolean>
  onDelete: () => Promise<boolean>
}

const CSS = `
.orch-run-lifecycle { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.orch-run-delete { color: var(--orch-danger, #e5484d); }
`

/** Cancel + delete controls for the selected run (delete is disabled while the run is active). */
export function RunLifecycleBar({ run, t, lang, onCancel, onDelete }: RunLifecycleBarProps): ReactElement | null {
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  if (run === undefined) return null
  const copy = runLifecycleCopy(lang)
  const active = isActiveRunStatus(run.status)
  return (
    <span className="orch-run-lifecycle" role="group" aria-label={copy.actionsAria}>
      <style>{CSS}</style>
      <CancelRunButton run={run} t={t} onCancel={onCancel} />
      {pending ? (
        <button type="button" className="orch-btn orch-btn-danger orch-btn-sm" disabled>
          <Icon name="rotate" size={12} className="orch-spin" />
          {copy.deleting}
        </button>
      ) : confirming ? (
        <span className="orch-cancel-confirm" role="group" aria-label={copy.deleteRun}>
          <span>{copy.deleteConfirm}</span>
          <button
            type="button"
            className="orch-btn orch-btn-danger orch-btn-sm"
            onClick={() => {
              setPending(true)
              void onDelete().then(ok => { if (!ok) setConfirming(false) }).finally(() => { setPending(false) })
            }}
          >
            {copy.deleteYes}
          </button>
          <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={() => { setConfirming(false); }}>
            {copy.deleteNo}
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="orch-btn orch-btn-ghost orch-btn-sm orch-run-delete"
          disabled={active}
          title={active ? copy.deleteActiveHint : copy.deleteConfirm}
          onClick={() => { setConfirming(true) }}
        >
          <Icon name="x" size={12} />
          {copy.deleteRun}
        </button>
      )}
    </span>
  )
}
