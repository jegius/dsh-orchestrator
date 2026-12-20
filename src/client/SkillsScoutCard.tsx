/** Skill Scout card: topic/role form, validation note and result panel. */
import type { ReactElement } from 'react'
import type { RoleConfig } from '../core/types.ts'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'
import { SkillsScoutResult } from './SkillsScoutResult.tsx'
import type { SkillsScoutState } from './useSkillsScout.ts'

export interface SkillsScoutCardProps {
  t: Translate
  roles: readonly RoleConfig[]
  scout: SkillsScoutState
  onOpenSkill: (skillId: string) => void
}

export function SkillsScoutCard({ t, roles, scout, onOpenSkill }: SkillsScoutCardProps): ReactElement {
  return (
    <section className="orch-scout-card" aria-label={t('skills.scoutTitle')}>
      <div className="orch-scout-head">
        <span className="orch-scout-icon"><Icon name="search" size={15} /></span>
        <div className="orch-scout-head-text">
          <div className="orch-scout-title">
            {t('skills.scoutTitle')}
            <span className="orch-pill orch-pill-xs" data-tone="violet"><Icon name="sparkles" size={9} />GitHub + LLM</span>
          </div>
          <div className="orch-hint">{t('skills.scoutHint')}</div>
        </div>
        {scout.scoutResult !== null ? (
          <span className="orch-chip"><Icon name="check" size={11} />{t('skills.scoutImportedChip', { n: scout.scoutResult.imported })}</span>
        ) : null}
      </div>
      <form
        className="orch-scout-form"
        noValidate
        onSubmit={event => {
          event.preventDefault()
          void scout.submitScout()
        }}
      >
        <input
          className="orch-input"
          value={scout.scoutQuery}
          onChange={event => { scout.changeScoutQuery(event.target.value) }}
          placeholder={t('skills.scoutPlaceholder')}
          aria-label={t('skills.scoutQueryAria')}
          aria-invalid={scout.scoutError !== null ? 'true' : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        <select
          className="orch-select"
          value={scout.scoutRole}
          onChange={event => { scout.changeScoutRole(event.target.value) }}
          aria-label={t('skills.scoutRoleAria')}
        >
          <option value="">{t('skills.scoutRoleAny')}</option>
          {roles.filter(role => role.enabled).map(role => (
            <option key={role.id} value={role.id}>{role.title}</option>
          ))}
        </select>
        <button type="submit" className="orch-btn orch-btn-primary" disabled={scout.scouting}>
          <Icon name={scout.scouting ? 'rotate' : 'search'} size={14} className={scout.scouting ? 'orch-spin' : undefined} />
          {scout.scouting ? t('skills.scouting') : t('skills.scoutButton')}
        </button>
      </form>
      {scout.scoutError !== null ? (
        <div className="orch-note" data-tone="danger" role="alert">
          <Icon name="alert" size={14} />
          <span>{scout.scoutError}</span>
        </div>
      ) : null}
      {scout.scoutResult !== null ? <SkillsScoutResult t={t} result={scout.scoutResult} onOpenSkill={onOpenSkill} /> : null}
    </section>
  )
}
