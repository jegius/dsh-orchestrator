/** Role card footer: dirty/saved/read-only marker and Reset / Save role actions. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface TeamRoleFooterProps {
  dirty: boolean
  saving: boolean
  saved: boolean
  t: Translate
  onReset: () => void
  onSave: () => void
}

export function TeamRoleFooter({ dirty, saving, saved, t, onReset, onSave }: TeamRoleFooterProps): ReactElement {
  return (
    <div className="orch-role-foot">
      {dirty ? (
        <span className="orch-dirty">{t('team.unsaved')}</span>
      ) : saved ? (
        <span className="orch-saved"><Icon name="check" size={11} />{t('team.saved')}</span>
      ) : (
        <span className="orch-hint">{t('team.readOnlyHint')}</span>
      )}
      <span className="orch-role-foot-spacer" />
      <button
        type="button"
        className="orch-btn orch-btn-ghost orch-btn-sm"
        onClick={onReset}
        disabled={!dirty || saving}
      >
        <Icon name="rotate" size={12} />
        {t('team.reset')}
      </button>
      <button
        type="button"
        className="orch-btn orch-btn-primary orch-btn-sm"
        onClick={onSave}
        disabled={!dirty || saving}
      >
        <Icon name={saving ? 'rotate' : 'save'} size={12} className={saving ? 'orch-spin' : undefined} />
        {saving ? t('team.saving') : t('team.save')}
      </button>
    </div>
  )
}
