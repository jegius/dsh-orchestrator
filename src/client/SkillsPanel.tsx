/**
 * Skills tab: searchable library, SKILL.md editor, new-user-skill flow, and
 * URL import into quarantine. Built-ins are read-only; saving a quarantined
 * imported skill is the explicit human confirmation that activates it.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { OrchestratorState, SkillRecord, SkillSource, SkillTrust } from '../core/types.ts'
import type { SkillScoutResponse, UpsertSkillRequest } from '../core/protocol.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import {
  TRUST_FILTERS,
  describeError,
  filterSkills,
  joinTags,
  parseTags,
  skillSourceKey,
  trustCounts,
  trustKey,
  type TrustFilter,
} from './model.ts'
import type { Translate } from './strings.ts'

interface SkillDraft {
  name: string
  description: string
  content: string
  roles: string[]
  tags: string
  version: string
  license: string
}

function emptyDraft(): SkillDraft {
  return { name: '', description: '', content: '', roles: [], tags: '', version: '1.0.0', license: '' }
}

function draftFromSkill(skill: SkillRecord | undefined): SkillDraft {
  if (!skill) return emptyDraft()
  return {
    name: skill.name,
    description: skill.description,
    content: skill.content,
    roles: [...skill.roles],
    tags: joinTags(skill.tags),
    version: skill.version,
    license: skill.license ?? '',
  }
}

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

function TrustBadge({ trust, t }: { trust: SkillTrust; t: Translate }) {
  return (
    <span className="orch-pill orch-pill-xs" data-tone={TRUST_TONE[trust]}>
      {trust === 'quarantined' ? <Icon name="lock" size={9} /> : <span className="orch-pill-dot" aria-hidden="true" />}
      {t(trustKey(trust))}
    </span>
  )
}

function SourceBadge({ source, t }: { source: SkillSource; t: Translate }) {
  return (
    <span className="orch-pill orch-pill-xs" data-tone={SOURCE_TONE[source]}>
      {t(skillSourceKey(source))}
    </span>
  )
}

export interface SkillsPanelProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
}

export function SkillsPanel({ state, client, t, onSnapshot, notify }: SkillsPanelProps) {
  const initialSkill = state.skills.find(skill => skill.source !== 'builtin') ?? state.skills[0]
  const [query, setQuery] = useState('')
  const [trust, setTrust] = useState<TrustFilter>('all')
  const [editing, setEditing] = useState<string | 'new' | null>(initialSkill?.id ?? 'new')
  const [draft, setDraft] = useState<SkillDraft>(() => (initialSkill ? draftFromSkill(initialSkill) : emptyDraft()))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [importUrl, setImportUrl] = useState('')
  const [importTags, setImportTags] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importResult, setImportResult] = useState<{ name: string; quarantine: boolean } | null>(null)
  const [scoutQuery, setScoutQuery] = useState('')
  const [scoutRole, setScoutRole] = useState('')
  const [scouting, setScouting] = useState(false)
  const [scoutError, setScoutError] = useState<string | null>(null)
  const [scoutResult, setScoutResult] = useState<SkillScoutResponse | null>(null)
  const dirtyRef = useRef(false)

  const counts = useMemo(() => trustCounts(state.skills), [state.skills])
  const filtered = useMemo(() => filterSkills(state.skills, query, trust), [state.skills, query, trust])
  const selectedSkill = editing !== null && editing !== 'new' ? state.skills.find(skill => skill.id === editing) : undefined
  const readOnly = editing !== 'new' && selectedSkill !== undefined && (selectedSkill.builtin === true || selectedSkill.source === 'builtin')
  const quarantined = editing !== 'new' && selectedSkill?.trust === 'quarantined'

  // Reconcile the editor with fresh snapshots: drop deleted selections, refresh
  // clean drafts from the server, never overwrite in-progress edits or a new draft.
  useEffect(() => {
    if (editing === null || editing === 'new') return
    const skill = state.skills.find(entry => entry.id === editing)
    if (!skill) {
      const fallback = state.skills.find(entry => entry.source !== 'builtin') ?? state.skills[0]
      if (fallback) {
        setEditing(fallback.id)
        setDraft(draftFromSkill(fallback))
        dirtyRef.current = false
        setDirty(false)
        setError(null)
      } else {
        setEditing('new')
        setDraft(emptyDraft())
        dirtyRef.current = false
        setDirty(false)
        setError(null)
      }
      return
    }
    if (dirtyRef.current) return
    setDraft(prev => {
      const fresh = draftFromSkill(skill)
      return JSON.stringify(fresh) === JSON.stringify(prev) ? prev : fresh
    })
  }, [state.skills, editing])

  const markDirty = () => {
    dirtyRef.current = true
    setDirty(true)
    setError(null)
  }

  const updateDraft = (patch: Partial<SkillDraft>) => {
    setDraft(prev => ({ ...prev, ...patch }))
    markDirty()
  }

  const selectSkill = (skill: SkillRecord) => {
    setEditing(skill.id)
    setDraft(draftFromSkill(skill))
    dirtyRef.current = false
    setDirty(false)
    setError(null)
    setImportResult(null)
  }

  const startNew = () => {
    setEditing('new')
    setDraft(emptyDraft())
    dirtyRef.current = false
    setDirty(false)
    setError(null)
    setImportResult(null)
  }

  const duplicateSkill = () => {
    if (!selectedSkill) return
    setEditing('new')
    setDraft({
      name: t('skills.copyName', { name: selectedSkill.name }),
      description: selectedSkill.description,
      content: selectedSkill.content,
      roles: [...selectedSkill.roles],
      tags: joinTags(selectedSkill.tags),
      version: selectedSkill.version,
      license: selectedSkill.license ?? '',
    })
    dirtyRef.current = true
    setDirty(true)
    setError(null)
    setImportResult(null)
  }

  const resetDraft = () => {
    if (editing === 'new') {
      setDraft(emptyDraft())
    } else {
      setDraft(draftFromSkill(selectedSkill))
    }
    dirtyRef.current = false
    setDirty(false)
    setError(null)
    setImportResult(null)
  }

  const toggleRole = (roleId: string) => {
    if (readOnly) return
    const next = draft.roles.includes(roleId) ? draft.roles.filter(id => id !== roleId) : [...draft.roles, roleId]
    updateDraft({ roles: next })
  }

  const saveSkill = async () => {
    if (saving || readOnly) return
    const name = draft.name.trim()
    const content = draft.content.trim()
    if (name === '') {
      setError(t('skills.nameRequired'))
      return
    }
    if (content === '') {
      setError(t('skills.contentRequired'))
      return
    }
    setSaving(true)
    setError(null)
    const tags = parseTags(draft.tags)
    const version = draft.version.trim()
    const license = draft.license.trim()
    const payload: UpsertSkillRequest = {
      ...(editing !== 'new' && editing !== null ? { id: editing } : {}),
      name,
      description: draft.description.trim(),
      content,
      roles: draft.roles,
      tags,
      ...(version !== '' ? { version } : {}),
      ...(license !== '' ? { license } : {}),
    }
    try {
      const result = await client.upsertSkill(payload)
      dirtyRef.current = false
      setDirty(false)
      setEditing(result.skill.id)
      setDraft(draftFromSkill(result.skill))
      setImportResult(null)
      onSnapshot(result.state)
      notify('success', t('skills.savedToast', { name: result.skill.name }))
    } catch (err: unknown) {
      const message = describeError(t, err)
      const text = t('skills.saveError', { message })
      setError(text)
      notify('error', text)
    } finally {
      setSaving(false)
    }
  }

  const handleImport = async () => {
    if (importing) return
    const url = importUrl.trim()
    if (!/^https?:\/\//i.test(url)) {
      setImportError(t('skills.importUrlRequired'))
      return
    }
    setImporting(true)
    setImportError(null)
    setImportResult(null)
    try {
      const result = await client.importSkill({
        url,
        ...(parseTags(importTags).length > 0 ? { tags: parseTags(importTags) } : {}),
        // Never auto-activate: imported instructions are untrusted until a human confirms them.
        activate: false,
      })
      dirtyRef.current = false
      setDirty(false)
      setEditing(result.skill.id)
      setDraft(draftFromSkill(result.skill))
      setImportUrl('')
      setImportTags('')
      setImportResult({ name: result.skill.name, quarantine: result.quarantine })
      setImportError(null)
      onSnapshot(result.state)
      notify(result.quarantine ? 'info' : 'success', t('skills.imported', { name: result.skill.name }))
    } catch (err: unknown) {
      const text = t('skills.importError', { message: describeError(t, err) })
      setImportError(text)
      notify('error', text)
    } finally {
      setImporting(false)
    }
  }

  const openScoutedSkill = (skillId: string) => {
    const skill = state.skills.find(entry => entry.id === skillId)
    if (skill) selectSkill(skill)
  }

  const handleScout = async () => {
    if (scouting) return
    const query = scoutQuery.trim()
    if (query.length < 3) {
      setScoutError(t('skills.scoutQueryRequired'))
      return
    }
    setScouting(true)
    setScoutError(null)
    setScoutResult(null)
    try {
      const result = await client.scoutSkills({
        query,
        ...(scoutRole !== '' ? { roles: [scoutRole] } : {}),
        limit: 3,
      })
      setScoutResult(result)
      onSnapshot(result.state)
      notify(result.imported > 0 ? 'success' : 'info', t('skills.scoutDone', { n: result.imported }))
    } catch (err: unknown) {
      const text = t('skills.scoutFailed', { message: describeError(t, err) })
      setScoutError(text)
      notify('error', text)
    } finally {
      setScouting(false)
    }
  }

  const nameInvalid = error !== null && draft.name.trim() === ''
  const contentInvalid = error !== null && draft.content.trim() === ''
  const canSave = !saving && !readOnly && (dirty || editing === 'new' || quarantined)

  return (
    <div className="orch-skills">
      <div className="orch-panel-intro">
        <div>
          <h1 className="orch-h1">{t('skills.title')}</h1>
          <p className="orch-sub">{t('skills.subtitle')}</p>
        </div>
        <div className="orch-panel-intro-actions">
          <span className="orch-chip"><Icon name="book" size={11} />{t('skills.count', { shown: filtered.length, total: state.skills.length })}</span>
        </div>
      </div>

      <div className="orch-skills-toolbar">
        <button type="button" className="orch-btn orch-btn-primary" onClick={startNew}>
          <Icon name="plus" size={14} />
          {t('skills.new')}
        </button>
        <form
          className="orch-import-form"
          noValidate
          onSubmit={event => {
            event.preventDefault()
            void handleImport()
          }}
        >
          <input
            className="orch-input"
            type="url"
            inputMode="url"
            value={importUrl}
            onChange={event => {
              setImportUrl(event.target.value)
              if (importError !== null) setImportError(null)
            }}
            placeholder={t('skills.importPlaceholder')}
            aria-label={t('skills.importUrlAria')}
            aria-invalid={importError !== null ? 'true' : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <input
            className="orch-input orch-import-tags"
            value={importTags}
            onChange={event => { setImportTags(event.target.value); }}
            placeholder={t('skills.importTagsPlaceholder')}
            aria-label={t('skills.importTags')}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="orch-btn orch-btn-secondary" disabled={importing}>
            <Icon name={importing ? 'rotate' : 'upload'} size={13} className={importing ? 'orch-spin' : undefined} />
            {importing ? t('skills.importing') : t('skills.importButton')}
          </button>
        </form>
      </div>

      {importError !== null ? (
        <div className="orch-note" data-tone="danger" role="alert">
          <Icon name="alert" size={14} />
          <span>{importError}</span>
        </div>
      ) : null}
      {importResult !== null ? (
        <div className="orch-note orch-import-result" data-tone={importResult.quarantine ? 'warn' : 'success'} role="status">
          <Icon name={importResult.quarantine ? 'lock' : 'check'} size={14} />
          <span>
            <strong>{t('skills.importSuccessTitle')}: {importResult.name}.</strong> {t('skills.importSuccessBody')}
          </span>
        </div>
      ) : null}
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
          {scoutResult !== null ? (
            <span className="orch-chip"><Icon name="check" size={11} />{t('skills.scoutImportedChip', { n: scoutResult.imported })}</span>
          ) : null}
        </div>
        <form
          className="orch-scout-form"
          noValidate
          onSubmit={event => {
            event.preventDefault()
            void handleScout()
          }}
        >
          <input
            className="orch-input"
            value={scoutQuery}
            onChange={event => { setScoutQuery(event.target.value); if (scoutError !== null) setScoutError(null) }}
            placeholder={t('skills.scoutPlaceholder')}
            aria-label={t('skills.scoutQueryAria')}
            aria-invalid={scoutError !== null ? 'true' : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <select
            className="orch-select"
            value={scoutRole}
            onChange={event => { setScoutRole(event.target.value); }}
            aria-label={t('skills.scoutRoleAria')}
          >
            <option value="">{t('skills.scoutRoleAny')}</option>
            {state.roles.filter(role => role.enabled).map(role => (
              <option key={role.id} value={role.id}>{role.title}</option>
            ))}
          </select>
          <button type="submit" className="orch-btn orch-btn-primary" disabled={scouting}>
            <Icon name={scouting ? 'rotate' : 'search'} size={14} className={scouting ? 'orch-spin' : undefined} />
            {scouting ? t('skills.scouting') : t('skills.scoutButton')}
          </button>
        </form>
        {scoutError !== null ? (
          <div className="orch-note" data-tone="danger" role="alert">
            <Icon name="alert" size={14} />
            <span>{scoutError}</span>
          </div>
        ) : null}
        {scoutResult !== null ? (
          <div className="orch-scout-result" role="status">
            <div className="orch-note" data-tone={scoutResult.imported > 0 ? 'info' : 'warn'}>
              <Icon name={scoutResult.analysis === 'llm' ? 'sparkles' : 'search'} size={14} />
              <span>{scoutResult.report}</span>
            </div>
            {scoutResult.candidates.length > 0 ? (
              <div className="orch-scout-list">
                {scoutResult.candidates.map(candidate => {
                  const tone = candidate.status === 'imported' ? 'success' : candidate.status === 'rejected' || candidate.status === 'error' ? 'danger' : 'neutral'
                  const statusLabel = candidate.status === 'imported'
                    ? t('skills.scoutStatusImported')
                    : candidate.status === 'rejected'
                      ? t('skills.scoutStatusRejected')
                      : candidate.status === 'error'
                        ? t('skills.scoutStatusError')
                        : t('skills.scoutStatusSkipped')
                  return (
                    <div className="orch-scout-item" key={candidate.url} data-status={candidate.status}>
                      <div className="orch-scout-item-top">
                        <span className="orch-scout-item-name">{candidate.name}</span>
                        <span className="orch-pill orch-pill-xs" data-tone={tone}>{statusLabel}</span>
                        <span className="orch-scout-score">{Math.round(candidate.score * 100)}%</span>
                      </div>
                      {candidate.description !== '' ? <div className="orch-scout-item-desc">{candidate.description}</div> : null}
                      <div className="orch-scout-item-why">{candidate.why}</div>
                      <div className="orch-scout-item-foot">
                        <a className="orch-scout-link" href={candidate.url} target="_blank" rel="noreferrer noopener">{candidate.repo}</a>
                        {candidate.stars > 0 ? <span className="orch-scout-stars">★ {candidate.stars}</span> : null}
                        {candidate.tags.slice(0, 4).map(tag => <span className="orch-tag" key={tag}>{tag}</span>)}
                        {candidate.risk !== undefined && candidate.risk.length > 0 ? <span className="orch-scout-risk">{candidate.risk.join(', ')}</span> : null}
                        {candidate.error !== undefined ? <span className="orch-hint">{candidate.error}</span> : null}
                        {candidate.status === 'imported' && candidate.skillId !== undefined ? (
                          <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { openScoutedSkill(candidate.skillId!); }}>
                            <Icon name="edit" size={11} />{t('skills.scoutOpen')}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="orch-hint">{t('skills.scoutNoCandidates')}</div>
            )}
            {scoutResult.imported > 0 ? <div className="orch-hint">{t('skills.scoutQuarantineNote')}</div> : null}
          </div>
        ) : null}
      </section>

      <div className="orch-note" data-tone="info">
        <Icon name="shield" size={14} />
        <span><strong>{t('skills.auditTitle')}:</strong> {t('skills.audit')}</span>
      </div>

      <div className="orch-skills-layout">
        <aside className="orch-card-panel" aria-label={t('skills.title')}>
          <div className="orch-card-panel-head">
            <div className="orch-search-field">
              <Icon name="search" size={14} />
              <input
                className="orch-input"
                type="search"
                value={query}
                onChange={event => { setQuery(event.target.value); }}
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
                  onClick={() => { setTrust(filter); }}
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
                  onClick={() => { selectSkill(skill); }}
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

        {editing === null ? (
          <section className="orch-card-panel orch-editor-card" aria-label={t('skills.editorAria')}>
            <div className="orch-editor-empty">{t('skills.editorEmpty')}</div>
          </section>
        ) : (
          <section className="orch-card-panel orch-editor-card" aria-label={t('skills.editorAria')}>
            <div className="orch-card-panel-head">
              <span className="orch-card-panel-title">
                <Icon name={editing === 'new' ? 'plus' : 'edit'} size={13} />
                {editing === 'new' ? t('skills.editorTitleNew') : t('skills.editorTitle')}
              </span>
              {selectedSkill ? (
                <>
                  <span className="orch-role-id">{selectedSkill.id}</span>
                  <TrustBadge trust={selectedSkill.trust} t={t} />
                  <SourceBadge source={selectedSkill.source} t={t} />
                </>
              ) : null}
              {dirty ? <span className="orch-dirty">{t('team.unsaved')}</span> : null}
              <span className="orch-role-head-spacer" />
              {readOnly ? (
                <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={duplicateSkill}>
                  <Icon name="copy" size={12} />
                  {t('skills.duplicate')}
                </button>
              ) : null}
            </div>
            <div className="orch-editor-body">
              {readOnly ? (
                <div className="orch-note" data-tone="info">
                  <Icon name="lock" size={13} />
                  <span>{t('skills.readOnly')}</span>
                </div>
              ) : null}
              {quarantined ? (
                <div className="orch-quarantine-banner" role="status">
                  <Icon name="lock" size={14} />
                  <div>
                    <strong>{t('skills.quarantineBanner')}</strong>
                    {t('skills.quarantineHint')}
                  </div>
                </div>
              ) : null}
              <div className="orch-form-grid-2">
                <label className="orch-field">
                  <span className="orch-label">{t('skills.name')}</span>
                  <input
                    className="orch-input"
                    value={draft.name}
                    onChange={event => { updateDraft({ name: event.target.value }); }}
                    readOnly={readOnly}
                    aria-invalid={nameInvalid ? 'true' : undefined}
                    autoComplete="off"
                  />
                </label>
                <label className="orch-field">
                  <span className="orch-label">{t('skills.version')}</span>
                  <input
                    className="orch-input"
                    value={draft.version}
                    onChange={event => { updateDraft({ version: event.target.value }); }}
                    readOnly={readOnly}
                    placeholder="1.0.0"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <label className="orch-field orch-span-2">
                  <span className="orch-label">{t('skills.description')}</span>
                  <input
                    className="orch-input"
                    value={draft.description}
                    onChange={event => { updateDraft({ description: event.target.value }); }}
                    readOnly={readOnly}
                    autoComplete="off"
                  />
                </label>
              </div>

              <div className="orch-field">
                <span className="orch-label">{t('skills.roles')}</span>
                <div className="orch-role-picker" role="group" aria-label={t('skills.roles')}>
                  {state.roles.map(role => (
                    <button
                      key={role.id}
                      type="button"
                      className="orch-pick"
                      aria-pressed={draft.roles.includes(role.id)}
                      disabled={readOnly}
                      title={role.description}
                      onClick={() => { toggleRole(role.id); }}
                    >
                      {role.title}
                    </button>
                  ))}
                </div>
              </div>

              <div className="orch-form-grid-2">
                <label className="orch-field">
                  <span className="orch-label">{t('skills.tags')}</span>
                  <input
                    className="orch-input"
                    value={draft.tags}
                    onChange={event => { updateDraft({ tags: event.target.value }); }}
                    placeholder={t('skills.tagsPlaceholder')}
                    readOnly={readOnly}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <label className="orch-field">
                  <span className="orch-label">
                    {t('skills.license')}
                    <span className="orch-optional">{t('common.optional')}</span>
                  </span>
                  <input
                    className="orch-input"
                    value={draft.license}
                    onChange={event => { updateDraft({ license: event.target.value }); }}
                    placeholder="MIT"
                    readOnly={readOnly}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
              </div>

              <label className="orch-field">
                <span className="orch-label">{t('skills.content')}</span>
                <textarea
                  className="orch-textarea orch-code-input"
                  rows={12}
                  value={draft.content}
                  onChange={event => { updateDraft({ content: event.target.value }); }}
                  placeholder={t('skills.contentPlaceholder')}
                  readOnly={readOnly}
                  aria-invalid={contentInvalid ? 'true' : undefined}
                  spellCheck={false}
                />
                <span className="orch-hint">{t('skills.contentHint')}</span>
              </label>

              {error !== null ? (
                <div className="orch-error-text" role="alert">
                  <Icon name="alert" size={13} />
                  <span>{error}</span>
                </div>
              ) : null}
            </div>
            <div className="orch-editor-foot">
              {dirty ? (
                <span className="orch-dirty">{t('team.unsaved')}</span>
              ) : selectedSkill ? (
                <span className="orch-hint">
                  {t('skills.idLabel')}: {selectedSkill.id}
                  {selectedSkill.hash !== undefined && selectedSkill.hash !== '' ? ` · ${t('skills.hash')} ${selectedSkill.hash.slice(0, 10)}` : ''}
                </span>
              ) : (
                <span className="orch-hint">{t('skills.newDraftHint')}</span>
              )}
              <span className="orch-editor-foot-spacer" />
              {editing === 'new' || dirty ? (
                <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={resetDraft} disabled={saving}>
                  <Icon name="rotate" size={12} />
                  {t('skills.discard')}
                </button>
              ) : null}
              <button
                type="button"
                className="orch-btn orch-btn-primary orch-btn-sm"
                onClick={() => { void saveSkill() }}
                disabled={!canSave}
                title={quarantined && !dirty ? t('skills.confirmHint') : undefined}
              >
                <Icon name={saving ? 'rotate' : 'save'} size={12} className={saving ? 'orch-spin' : undefined} />
                {saving ? t('skills.saving') : t('skills.save')}
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
