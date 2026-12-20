/** Presentational identity section: role/model, attempts, dates, dependencies, skills and scopes. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'
import type { IdentityView } from './task-detail-model.ts'

export interface TaskIdentitySectionProps {
  identity: IdentityView
  t: Translate
}

export function TaskIdentitySection({ identity, t }: TaskIdentitySectionProps): ReactElement {
  return (
    <section className="orch-section" aria-label={t('detail.attemptInfo')}>
      <div className="orch-section-title"><Icon name="layers" size={11} />{t('detail.identity')}</div>
      <dl className="orch-kv">
        <dt>{t('detail.role')}</dt>
        <dd>{identity.roleTitle}</dd>
        <dt>{t('detail.model')}</dt>
        <dd>{identity.model}</dd>
        <dt>{t('detail.attempts')}</dt>
        <dd>{t('detail.attemptValue', { current: identity.attempts, max: identity.maxAttempts })}</dd>
        <dt>{t('detail.reviewHistory')}</dt>
        <dd>{t('detail.reviewRoundValue', { n: identity.currentRound, max: identity.roundBudget })}</dd>
        <dt>{t('detail.created')}</dt>
        <dd>{identity.createdText}</dd>
        {identity.startedText !== undefined ? (<><dt>{t('detail.started')}</dt><dd>{identity.startedText}</dd></>) : null}
        {identity.finishedText !== undefined ? (<><dt>{t('detail.finished')}</dt><dd>{identity.finishedText}</dd></>) : null}
        {identity.updatedText !== undefined ? (<><dt>{t('detail.updated')}</dt><dd>{identity.updatedText}</dd></>) : null}
      </dl>
      <div className="orch-artifact-block">
        <div className="orch-artifact-label">{t('detail.deps')}</div>
        {identity.deps.length === 0 ? (
          <div className="orch-detail-empty">{t('detail.depsEmpty')}</div>
        ) : (
          <div className="orch-dep-row">
            <Icon name="gitBranch" size={11} />
            {identity.deps.map(dep => (
              <span className="orch-chip" key={dep.id} title={dep.title}>
                <Icon name={dep.icon} size={9} />
                {dep.text}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="orch-artifact-block">
        <div className="orch-artifact-label">{t('detail.skills')}</div>
        {identity.skills.length === 0 ? (
          <div className="orch-detail-empty">{t('detail.skillsEmpty')}</div>
        ) : (
          <div className="orch-scope-list">
            {identity.skills.map(skill => (
              <span className="orch-chip" key={skill.key}>{skill.name}</span>
            ))}
          </div>
        )}
      </div>
      {identity.writeScopes.length > 0 ? (
        <div className="orch-artifact-block">
          <div className="orch-artifact-label">{t('detail.writeScopes')}</div>
          <div className="orch-scope-list">
            {identity.writeScopes.map(scope => (
              <span className="orch-chip" key={scope}>{scope}</span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}
