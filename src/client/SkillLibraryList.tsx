/**
 * Skill library sidebar: search, trust filters, badges and the selectable list.
 * Extracted from SkillsPanel so the panel stays within the 300-line budget.
 */
import type { ReactElement } from 'react'
import type { OrchestratorState, SkillRecord, SkillSource, SkillTrust } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { TRUST_FILTERS, skillSourceKey, trustKey, type TrustFilter } from './model.ts'
import type { Translate } from './strings.ts'

const TRUST_TONE: Record<SkillTrust, 'success' | 'info' | 'warn' | 'danger'> = {
  curated: 'success',
  community: 'info',
  unverified: 'warn',
  quarantined: 'danger',
}

const SOURCE_TONE: Record<SkillSource, 'neutral' | 'violet' | 'cyan'> = {
  builtin: 'neutral',
  imported: 'violet',
  user: 'cyan',
}

export function TrustBadge({ trust, t }: { trust: SkillTrust; t: Translate }): ReactElement {
  return (
    <span className="orch-pill orch-pill-xs" data-tone={TRUST_TONE[trust]}>
      {trust === 'quarantined' ? <Icon name="lock" size={9} /> : <span className="orch-pill-dot" aria-hidden="true" />}
      {t(trustKey(trust))}
    </span>
  )
}

export function SourceBadge({ source, t }: { source: SkillSource; t: Translate }): ReactElement {
  return (
    <span className="orch-pill orch-pill-xs" data-tone={SOURCE_TONE[source]}>
      {t(skillSourceKey(source))}
    </span>
  )
}

export interface SkillLibraryListProps {
  state: OrchestratorState
  filtered: readonly SkillRecord[]
  counts: Record<TrustFilter, number>
  query: string
  trust: TrustFilter
  editing: string | null
  t: Translate
  onQuery: (value: string) => void
  onTrust: (value: TrustFilter) => void
  onSelect: (skill: SkillRecord) => void
}

export function SkillLibraryList({ state, filtered, counts, query, trust, editing, t, onQuery, onTrust, onSelect }: SkillLibraryListProps): ReactElement {
  return (
    <aside className="orch-card-panel" aria-label={t('skills.title')}>
      <div className="orch-card-panel-head">
        <div className="orch-search-field">
          <Icon name="search" size={14} />
          <input
            className="orch-input"
            type="search"
            value={query}
            onChange={event => { onQuery(event.target.value) }}
            placeholder={t('skills.search')}
            aria-label={t('skills.searchAria')}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      </div>
      <div className="orch-filter-chips" role="group" aria-label={t('skills.filterAria')}>
        {TRUST_FILTERS.map(filter => {
          const label = filter === 'all' ? t('skills.filter.all') : t(trustKey(filter))
          return (
            <button
              key={filter}
              type="button"
              className="orch-filter-chip"
              aria-pressed={trust === filter}
              onClick={() => { onTrust(filter) }}
            >
              {label}
              <span className="orch-filter-chip-count">{counts[filter]}</span>
            </button>
          )
        })}
      </div>
      <div className="orch-skill-list">
        {filtered.length === 0 ? (
          <div className="orch-skill-list-empty">
            <Icon name="search" size={18} />
            <span>{t('skills.empty')}</span>
            <span>{t('skills.emptyHint')}</span>
          </div>
        ) : (
          filtered.map(skill => (
            <button
              key={skill.id}
              type="button"
              className="orch-skill-item"
              aria-current={editing === skill.id ? 'true' : undefined}
              aria-label={t('skills.selectAria', { name: skill.name })}
              onClick={() => { onSelect(skill) }}
            >
              <span className="orch-skill-item-top">
                <span className="orch-skill-name">{skill.name}</span>
                <span className="orch-skill-version">{t('skills.versionBadge', { version: skill.version })}</span>
                <span className="orch-role-head-spacer" />
                <TrustBadge trust={skill.trust} t={t} />
                <SourceBadge source={skill.source} t={t} />
              </span>
              <span className="orch-skill-desc">{skill.description}</span>
              {skill.tags.length > 0 || skill.roles.length > 0 ? (
                <span className="orch-skill-tags">
                  {skill.tags.slice(0, 4).map(tag => (
                    <span className="orch-tag" key={tag}>{tag}</span>
                  ))}
                  {skill.tags.length > 4 ? <span className="orch-tag">+{skill.tags.length - 4}</span> : null}
                  {skill.roles.length > 0 ? (
                    <span className="orch-tag">{skill.roles.map(roleId => state.roles.find(role => role.id === roleId)?.title ?? roleId).join(' · ')}</span>
                  ) : null}
                </span>
              ) : null}
            </button>
          ))
        )}
      </div>
      <div className="orch-skill-list-count">{t('skills.count', { shown: filtered.length, total: state.skills.length })}</div>
    </aside>
  )
}
