/** Add-team-member dialog: manual form or teamlead-driven role design. */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { useDialogFocus } from './dialog.ts'
import { Icon } from './icons.tsx'
import { MemberDesignPanel } from './MemberDesignPanel.tsx'
import { MemberManualForm } from './MemberManualForm.tsx'
import { detectMemberLang, memberCopy } from './member-strings.ts'
import { MEMBER_CSS } from './member-styles.ts'
import type { Translate } from './strings.ts'

export interface AddMemberModalProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onClose: () => void
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
}

type Tab = 'manual' | 'design'

export function AddMemberModal({ state, client, t, onClose, onSnapshot, notify }: AddMemberModalProps): ReactElement {
  const copy = memberCopy(detectMemberLang(t))
  const [tab, setTab] = useState<Tab>('manual')
  const modalRef = useRef<HTMLDivElement>(null)
  useDialogFocus(modalRef)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [onClose])

  return (
    <div className="orch-modal-backdrop">
      <div className="orch-modal" role="dialog" aria-modal="true" aria-labelledby="orch-add-member-title" ref={modalRef}>
        <style>{MEMBER_CSS}</style>
        <div className="orch-modal-head">
          <span className="orch-modal-icon" aria-hidden="true"><Icon name="users" size={16} /></span>
          <div className="orch-modal-head-text">
            <h2 className="orch-modal-title" id="orch-add-member-title">{copy.modalTitle}</h2>
            <p className="orch-modal-sub">{copy.modalSub}</p>
          </div>
          <button type="button" className="orch-icon-btn" onClick={onClose} aria-label={copy.close}><Icon name="x" size={14} /></button>
        </div>
        <div className="orch-modal-body">
          <div className="orch-seg orch-member-tabs" role="group" aria-label={copy.modalTitle}>
            <button type="button" className="orch-seg-btn" aria-pressed={tab === 'manual'} onClick={() => { setTab('manual') }}>
              <Icon name="edit" size={12} />{copy.tabManual}
            </button>
            <button type="button" className="orch-seg-btn" aria-pressed={tab === 'design'} onClick={() => { setTab('design') }}>
              <Icon name="sparkles" size={12} />{copy.tabTeamlead}
            </button>
          </div>
          {tab === 'manual' ? (
            <MemberManualForm
              state={state}
              client={client}
              t={t}
              onSnapshot={onSnapshot}
              onCreated={role => {
                notify('success', copy.created + ': ' + role.title)
                onClose()
              }}
            />
          ) : (
            <MemberDesignPanel state={state} client={client} t={t} onSnapshot={onSnapshot} onClose={onClose} />
          )}
        </div>
        <div className="orch-modal-foot">
          <span className="orch-hint">{copy.modalSub}</span>
          <span className="orch-modal-foot-spacer" />
          <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={onClose}>{copy.cancel}</button>
        </div>
      </div>
    </div>
  )
}
