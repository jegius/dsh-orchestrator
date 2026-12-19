/**
 * Team tab: editable role archetypes.
 *
 * Each card is an independent draft with its own Save/Reset. Edits are local
 * until saved; polling never overwrites a dirty card. A reviewer model that
 * matches an author's model is surfaced as an independence warning.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { ModelBinding, OrchestratorState, RoleConfig, RoleId } from '../core/types.ts'
import type { DshModelOption, ModelCatalogResponse } from '../core/protocol.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon, type IconName } from './icons.tsx'
import {
  ACCENTS,
  accentColor,
  accentId,
  accentNameKey,
  conflictForRole,
  describeError,
  findRoleConflicts,
  isSkillSelectable,
  type ConflictRole,
} from './model.ts'
import { roleAccentStyle } from './ui.tsx'
import type { StringKey, Translate } from './strings.ts'

interface RoleDraft {
  title: string
  description: string
  systemPrompt: string
  modelKind: 'dsh' | 'openai'
  provider: string
  model: string
  baseUrl: string
  apiKeyEnv: string
  reasoningEffort: string
  skillIds: string[]
  reviewSkillIds: string[]
  canReview: boolean
  enabled: boolean
  accent: string
}

function draftFromRole(role: RoleConfig): RoleDraft {
  const model = role.model
  return {
    title: role.title,
    description: role.description,
    systemPrompt: role.systemPrompt,
    modelKind: model.kind,
    provider: model.kind === 'dsh' ? model.provider : '',
    model: model.model,
    baseUrl: model.kind === 'openai' ? model.baseUrl : '',
    apiKeyEnv: model.kind === 'openai' ? (model.apiKeyEnv ?? '') : '',
    reasoningEffort: model.kind === 'dsh' ? (model.reasoningEffort ?? '') : '',
    skillIds: [...role.skillIds],
    reviewSkillIds: [...(role.reviewSkillIds ?? [])],
    canReview: role.canReview,
    enabled: role.enabled,
    accent: accentId(role.accent),
  }
}

function modelFromDraft(draft: RoleDraft): ModelBinding {
  if (draft.modelKind === 'openai') {
    return {
      kind: 'openai',
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim(),
      ...(draft.apiKeyEnv.trim() !== '' ? { apiKeyEnv: draft.apiKeyEnv.trim() } : {}),
    }
  }
  return {
    kind: 'dsh',
    provider: draft.provider.trim(),
    model: draft.model.trim(),
    ...(draft.reasoningEffort.trim() !== '' ? { reasoningEffort: draft.reasoningEffort.trim() } : {}),
  }
}

function isProtectedReviewer(role: RoleConfig): boolean {
  return role.kind === 'reviewer' || role.id === 'reviewer'
}

function validateDraft(draft: RoleDraft, t: Translate, protectedReviewer = false): string | undefined {
  if (draft.title.trim() === '') return t('team.nameEmpty')
  // The review gate requires an independent reviewer with at least one review skill.
  if (protectedReviewer && draft.reviewSkillIds.length === 0) return t('team.reviewSkillsRequired')
  if (draft.modelKind === 'dsh') {
    if (draft.provider.trim() === '' || draft.model.trim() === '') return t('team.modelEmpty')
  } else {
    if (draft.baseUrl.trim() === '' || draft.model.trim() === '') return t('team.baseUrlEmpty')
    if (!/^https?:\/\//i.test(draft.baseUrl.trim())) return t('team.baseUrlInvalid')
  }
  return undefined
}

const KIND_ICON: Record<RoleConfig['kind'], IconName> = { lead: 'briefcase', expert: 'users', reviewer: 'shield' }

export interface TeamPanelProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
}

export function TeamPanel({ state, client, t, onSnapshot, notify }: TeamPanelProps) {
  const [drafts, setDrafts] = useState<Record<RoleId, RoleDraft>>(() => {
    const initial: Record<RoleId, RoleDraft> = {}
    for (const role of state.roles) initial[role.id] = draftFromRole(role)
    return initial
  })
  const dirtyRef = useRef<Set<RoleId>>(new Set())
  const savingRef = useRef<Set<RoleId>>(new Set())
  const [dirtyIds, setDirtyIds] = useState<Set<RoleId>>(new Set())
  const [savingIds, setSavingIds] = useState<Set<RoleId>>(new Set())
  const [errors, setErrors] = useState<Record<RoleId, string | undefined>>({})
  const [savedAt, setSavedAt] = useState<Record<RoleId, number>>({})
  const [catalog, setCatalog] = useState<ModelCatalogResponse | null>(null)
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState<string | null>(null)

  const loadCatalog = async () => {
    setCatalogLoading(true)
    try {
      const value = await client.listModels()
      setCatalog(value)
      setCatalogError(value.providers.length === 0 ? (value.detail ?? t('team.modelsEmpty')) : null)
    } catch (err: unknown) {
      setCatalogError(describeError(t, err))
    } finally {
      setCatalogLoading(false)
    }
  }

  useEffect(() => {
    let alive = true
    setCatalogLoading(true)
    client.listModels()
      .then(value => {
        if (!alive) return
        setCatalog(value)
        setCatalogError(value.providers.length === 0 ? (value.detail ?? t('team.modelsEmpty')) : null)
      })
      .catch((err: unknown) => { if (alive) setCatalogError(describeError(t, err)) })
      .finally(() => { if (alive) setCatalogLoading(false) })
    return () => { alive = false }
    // Reload only when the client or the translator changes; refresh re-reads the catalog.
  }, [client, t])

  // Keep non-dirty drafts in sync with server snapshots (other tab, poll, save).
  useEffect(() => {
    setDrafts(prev => {
      let changed = false
      const next = { ...prev }
      for (const role of state.roles) {
        if (dirtyRef.current.has(role.id) || savingRef.current.has(role.id)) continue
        const fresh = draftFromRole(role)
        if (JSON.stringify(next[role.id]) !== JSON.stringify(fresh)) {
          next[role.id] = fresh
          changed = true
        }
      }
      for (const id of Object.keys(next)) {
        if (!state.roles.some(role => role.id === id)) {
          delete next[id]
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [state.roles])

  const editDraft = (roleId: RoleId, patch: Partial<RoleDraft>) => {
    setDrafts(prev => {
      const current = prev[roleId]
      if (!current) return prev
      return { ...prev, [roleId]: { ...current, ...patch } }
    })
    dirtyRef.current.add(roleId)
    setDirtyIds(new Set(dirtyRef.current))
    setErrors(prev => (prev[roleId] === undefined ? prev : { ...prev, [roleId]: undefined }))
    setSavedAt(prev => {
      if (!(roleId in prev)) return prev
      const next = { ...prev }
      delete next[roleId]
      return next
    })
  }

  const toggleSkill = (roleId: RoleId, skillId: string, field: 'skillIds' | 'reviewSkillIds') => {
    const current = drafts[roleId]
    if (!current) return
    const role = state.roles.find(entry => entry.id === roleId)
    const list = current[field]
    const next = list.includes(skillId) ? list.filter(id => id !== skillId) : [...list, skillId]
    // Keep the protected reviewer review-capable: never allow zero review skills.
    if (field === 'reviewSkillIds' && role !== undefined && isProtectedReviewer(role) && next.length === 0) {
      setErrors(prev => ({ ...prev, [roleId]: t('team.reviewSkillsRequired') }))
      return
    }
    editDraft(roleId, { [field]: next })
  }

  const resetRole = (role: RoleConfig) => {
    dirtyRef.current.delete(role.id)
    setDirtyIds(new Set(dirtyRef.current))
    setErrors(prev => ({ ...prev, [role.id]: undefined }))
    setDrafts(prev => ({ ...prev, [role.id]: draftFromRole(role) }))
    setSavedAt(prev => {
      if (!(role.id in prev)) return prev
      const next = { ...prev }
      delete next[role.id]
      return next
    })
  }

  const saveRole = async (role: RoleConfig) => {
    const draft = drafts[role.id]
    if (!draft || savingRef.current.has(role.id)) return
    const protectedReviewer = isProtectedReviewer(role)
    const validation = validateDraft(draft, t, protectedReviewer)
    if (validation !== undefined) {
      setErrors(prev => ({ ...prev, [role.id]: validation }))
      return
    }
    savingRef.current.add(role.id)
    setSavingIds(new Set(savingRef.current))
    setErrors(prev => ({ ...prev, [role.id]: undefined }))
    try {
      const result = await client.updateRole(role.id, {
        title: draft.title.trim(),
        description: draft.description.trim(),
        systemPrompt: draft.systemPrompt,
        model: modelFromDraft(draft),
        skillIds: draft.skillIds,
        reviewSkillIds: draft.reviewSkillIds,
        // The host rejects disabling the reviewer or removing its review rights.
        canReview: protectedReviewer ? true : draft.canReview,
        accent: draft.accent,
        enabled: protectedReviewer ? true : draft.enabled,
      })
      dirtyRef.current.delete(role.id)
      setDirtyIds(new Set(dirtyRef.current))
      setDrafts(prev => ({ ...prev, [role.id]: draftFromRole(result.role) }))
      setSavedAt(prev => ({ ...prev, [role.id]: Date.now() }))
      onSnapshot(result.state)
      notify('success', t('team.savedToast', { title: result.role.title }))
    } catch (error: unknown) {
      const message = describeError(t, error)
      const text = t('team.saveError', { message })
      setErrors(prev => ({ ...prev, [role.id]: text }))
      notify('error', text)
    } finally {
      savingRef.current.delete(role.id)
      setSavingIds(new Set(savingRef.current))
    }
  }

  // Conflicts reflect unsaved drafts too, so the warning appears while editing.
  const conflicts = useMemo(() => {
    const conflictRoles: ConflictRole[] = state.roles.map(role => {
      const draft = drafts[role.id] ?? draftFromRole(role)
      return {
        id: role.id,
        title: draft.title.trim() !== '' ? draft.title.trim() : role.title,
        kind: role.kind,
        canReview: draft.canReview,
        enabled: draft.enabled,
        model: modelFromDraft(draft),
      }
    })
    return findRoleConflicts(conflictRoles)
  }, [state.roles, drafts])

  return (
    <div className="orch-team">
      <div className="orch-panel-intro">
        <div>
          <h1 className="orch-h1">{t('team.title')}</h1>
          <p className="orch-sub">{t('team.subtitle')}</p>
        </div>
        <div className="orch-panel-intro-actions">
          <span className="orch-chip"><Icon name="users" size={11} />{t('team.count', { n: state.roles.length })}</span>
          <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => void loadCatalog()} disabled={catalogLoading}>
            <Icon name={catalogLoading ? 'rotate' : 'cpu'} size={12} className={catalogLoading ? 'orch-spin' : undefined} />
            {t('team.modelsRefresh')}
          </button>
        </div>
      </div>

      {catalogError !== null ? (
        <div className="orch-note" data-tone="warn" role="status">
          <Icon name="alert" size={14} />
          <span><strong>{t('team.modelsErrorTitle')}:</strong> {catalogError}</span>
        </div>
      ) : null}

      {conflicts.length > 0 ? (
        <div className="orch-note" data-tone="warn" role="status">
          <Icon name="alert" size={14} />
          <span><strong>{t('team.conflictTitle')}.</strong> {t('team.conflictBanner', { count: conflicts.length })}</span>
        </div>
      ) : null}

      <div className="orch-role-grid">
        {state.roles.map(role => {
          const draft = drafts[role.id]
          if (!draft) return null
          const conflict = conflictForRole(conflicts, role.id)
          const dirty = dirtyIds.has(role.id)
          const saving = savingIds.has(role.id)
          const error = errors[role.id]
          const titleInvalid = draft.title.trim() === ''
          const modelInvalid = draft.modelKind === 'dsh'
            ? draft.provider.trim() === '' || draft.model.trim() === ''
            : draft.baseUrl.trim() === '' || draft.model.trim() === ''
          const accent = accentColor(draft.accent)
          const protectedReviewer = isProtectedReviewer(role)
          const providerModels: DshModelOption[] = draft.modelKind === 'dsh' ? (catalog?.providers.find(provider => provider.id === draft.provider)?.models ?? []) : []
          const providerChoices = catalog?.providers ?? []
          const providerInCatalog = providerChoices.some(provider => provider.id === draft.provider)
          const modelInCatalog = providerModels.some(model => model.id === draft.model)
          const showModelSelectors = draft.modelKind === 'dsh' && catalog !== null && providerChoices.length > 0
          const modelCount = providerChoices.reduce((total, provider) => total + provider.models.length, 0)
          const fallback = role.fallbackModel
          const fallbackLabel = fallback === undefined ? undefined : fallback.kind === 'dsh' ? `${fallback.provider} / ${fallback.model}` : fallback.model
          return (
            <article
              className="orch-role-card"
              key={role.id}
              data-disabled={draft.enabled ? undefined : 'true'}
              style={roleAccentStyle(accent)}
              aria-label={t('team.roleAria', { title: draft.title !== '' ? draft.title : role.title })}
            >
              <div className="orch-role-head">
                <span className="orch-role-dot" aria-hidden="true" />
                <span className="orch-chip">
                  <Icon name={KIND_ICON[role.kind]} size={10} />
                  {t(`team.kind.${role.kind}` as StringKey)}
                </span>
                <span className="orch-role-id">{role.id}</span>
                {role.kind === 'reviewer' ? (
                  <span className="orch-pill orch-pill-xs" data-tone="violet">
                    <Icon name="shield" size={9} />
                    {t('team.independent')}
                  </span>
                ) : null}
                <span className="orch-role-head-spacer" />
                <div className="orch-role-toggles">
                  <label className="orch-switch" title={protectedReviewer ? t('team.reviewerProtected') : t('team.disableHint')}>
                    <input
                      type="checkbox"
                      checked={protectedReviewer ? true : draft.enabled}
                      disabled={protectedReviewer}
                      onChange={event => { editDraft(role.id, { enabled: event.target.checked }); }}
                    />
                    <span className="orch-switch-track"><span className="orch-switch-thumb" /></span>
                    {t('team.enabled')}
                  </label>
                  <label className="orch-switch" title={protectedReviewer ? t('team.reviewerProtected') : undefined}>
                    <input
                      type="checkbox"
                      checked={protectedReviewer ? true : draft.canReview}
                      disabled={protectedReviewer}
                      onChange={event => { editDraft(role.id, { canReview: event.target.checked }); }}
                    />
                    <span className="orch-switch-track"><span className="orch-switch-thumb" /></span>
                    {t('team.canReview')}
                  </label>
                </div>
              </div>

              {protectedReviewer ? <div className="orch-hint">{t('team.reviewerProtected')}</div> : null}

              {conflict ? (
                <div className="orch-note orch-role-conflict" data-tone="warn" role="status">
                  <Icon name="alert" size={13} />
                  <span>
                    <strong>{t('team.conflictTitle')}.</strong>{' '}
                    {t('team.conflictBody', { roles: conflict.authors.map(author => author.title).join(', ') })}
                  </span>
                </div>
              ) : null}

              <div className="orch-form-grid-2">
                <label className="orch-field">
                  <span className="orch-label">{t('team.titleField')}</span>
                  <input
                    className="orch-input"
                    value={draft.title}
                    onChange={event => { editDraft(role.id, { title: event.target.value }); }}
                    aria-invalid={titleInvalid ? 'true' : undefined}
                    autoComplete="off"
                  />
                </label>
                <label className="orch-field">
                  <span className="orch-label">{t('team.description')}</span>
                  <input
                    className="orch-input"
                    value={draft.description}
                    onChange={event => { editDraft(role.id, { description: event.target.value }); }}
                    autoComplete="off"
                  />
                </label>
              </div>

              <div className="orch-field">
                <span className="orch-label">{t('team.modelKind')}</span>
                <div className="orch-seg" role="group" aria-label={t('team.modelKind')}>
                  <button
                    type="button"
                    className="orch-seg-btn"
                    aria-pressed={draft.modelKind === 'dsh'}
                    onClick={() => { editDraft(role.id, { modelKind: 'dsh' }); }}
                  >
                    <Icon name="cpu" size={12} />
                    {t('team.modelKind.dsh')}
                  </button>
                  <button
                    type="button"
                    className="orch-seg-btn"
                    aria-pressed={draft.modelKind === 'openai'}
                    onClick={() => { editDraft(role.id, { modelKind: 'openai' }); }}
                  >
                    <Icon name="zap" size={12} />
                    {t('team.modelKind.openai')}
                  </button>
                </div>
                {draft.modelKind === 'dsh' ? (
                  showModelSelectors ? (
                    <div className="orch-form-grid-2">
                      <label className="orch-field">
                        <span className="orch-label">{t('team.provider')}</span>
                        <select
                          className="orch-select"
                          value={draft.provider}
                          onChange={event => {
                            const next = event.target.value
                            const models = catalog?.providers.find(provider => provider.id === next)?.models ?? []
                            editDraft(role.id, { provider: next, model: models.some(model => model.id === draft.model) ? draft.model : (models[0]?.id ?? '') })
                          }}
                          aria-invalid={modelInvalid ? 'true' : undefined}
                        >
                          {!providerInCatalog && draft.provider !== '' ? <option value={draft.provider}>{draft.provider} — {t('team.modelsCurrent')}</option> : null}
                          {providerChoices.map(provider => (
                            <option key={provider.id} value={provider.id}>{provider.name !== provider.id ? `${provider.name} · ${provider.id}` : provider.id}</option>
                          ))}
                        </select>
                      </label>
                      <label className="orch-field">
                        <span className="orch-label">{t('team.model')}</span>
                        <select
                          className="orch-select"
                          value={draft.model}
                          onChange={event => { editDraft(role.id, { model: event.target.value }); }}
                          aria-invalid={modelInvalid ? 'true' : undefined}
                        >
                          {!modelInCatalog && draft.model !== '' ? <option value={draft.model}>{draft.model} — {t('team.modelsCurrent')}</option> : null}
                          {providerModels.map(model => (
                            <option key={model.id} value={model.id}>{model.name !== model.id ? `${model.name} · ${model.id}` : model.id}</option>
                          ))}
                          {providerModels.length === 0 && draft.model === '' ? <option value="">{t('team.modelsNoneForProvider')}</option> : null}
                        </select>
                      </label>
                      <span className="orch-hint orch-span-2">
                        {t('team.modelsHint', { models: modelCount, providers: providerChoices.length })}
                        {fallbackLabel !== undefined ? ` ${t('team.fallbackHint', { model: fallbackLabel })}` : ''}
                      </span>
                    </div>
                  ) : (
                    <div className="orch-form-grid-2">
                      <label className="orch-field">
                        <span className="orch-label">{t('team.provider')}</span>
                        <input
                          className="orch-input"
                          value={draft.provider}
                          placeholder={t('team.providerPlaceholder')}
                          onChange={event => { editDraft(role.id, { provider: event.target.value }); }}
                          aria-invalid={modelInvalid ? 'true' : undefined}
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </label>
                      <label className="orch-field">
                        <span className="orch-label">{t('team.model')}</span>
                        <input
                          className="orch-input"
                          value={draft.model}
                          placeholder={t('team.modelPlaceholder')}
                          onChange={event => { editDraft(role.id, { model: event.target.value }); }}
                          aria-invalid={modelInvalid ? 'true' : undefined}
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </label>
                      <span className="orch-hint orch-span-2">{catalogLoading ? t('team.modelsLoading') : t('team.modelsFallbackInputs')}</span>
                    </div>
                  )
                ) : (
                  <div className="orch-form-grid-2">
                    <label className="orch-field orch-span-2">
                      <span className="orch-label">{t('team.baseUrl')}</span>
                      <input
                        className="orch-input"
                        value={draft.baseUrl}
                        placeholder={t('team.baseUrlPlaceholder')}
                        onChange={event => { editDraft(role.id, { baseUrl: event.target.value }); }}
                        aria-invalid={modelInvalid ? 'true' : undefined}
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </label>
                    <label className="orch-field">
                      <span className="orch-label">{t('team.model')}</span>
                      <input
                        className="orch-input"
                        value={draft.model}
                        placeholder={t('team.modelPlaceholder')}
                        onChange={event => { editDraft(role.id, { model: event.target.value }); }}
                        aria-invalid={modelInvalid ? 'true' : undefined}
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </label>
                    <label className="orch-field">
                      <span className="orch-label">{t('team.apiKeyEnv')}</span>
                      <input
                        className="orch-input"
                        value={draft.apiKeyEnv}
                        placeholder="JEV_API_KEY"
                        onChange={event => { editDraft(role.id, { apiKeyEnv: event.target.value }); }}
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <span className="orch-hint">{t('team.apiKeyEnvHint')}</span>
                    </label>
                  </div>
                )}
              </div>

              <div className="orch-field">
                <span className="orch-label">
                  {t('team.skills')}
                  <span className="orch-optional">{t('team.skillsSelected', { n: draft.skillIds.length })}</span>
                </span>
                {state.skills.length === 0 ? (
                  <div className="orch-detail-empty">{t('team.noSkills')}</div>
                ) : (
                  <div className="orch-skill-picker" role="group" aria-label={t('team.skills')}>
                    {state.skills.map(skill => {
                      const selectable = isSkillSelectable(skill)
                      const selected = draft.skillIds.includes(skill.id)
                      return (
                        <button
                          key={skill.id}
                          type="button"
                          className="orch-pick"
                          data-trust={skill.trust}
                          aria-pressed={selected}
                          disabled={!selectable && !selected}
                          title={!selectable ? `${skill.description} — ${t('skills.quarantinedCannotSelect')}` : skill.description}
                          onClick={() => { toggleSkill(role.id, skill.id, 'skillIds'); }}
                        >
                          <span className="orch-pick-dot" aria-hidden="true" />
                          {skill.name}
                          {!selectable ? <Icon name="lock" size={9} /> : null}
                        </button>
                      )
                    })}
                  </div>
                )}
                <span className="orch-hint">{t('team.skillsHint')}</span>
              </div>

              {draft.canReview || role.kind === 'reviewer' ? (
                <div className="orch-field">
                  <span className="orch-label">
                    {t('team.reviewSkills')}
                    <span className="orch-optional">{t('team.skillsSelected', { n: draft.reviewSkillIds.length })}</span>
                  </span>
                  <div className="orch-skill-picker" role="group" aria-label={t('team.reviewSkills')}>
                    {state.skills.map(skill => {
                      const selectable = isSkillSelectable(skill)
                      const selected = draft.reviewSkillIds.includes(skill.id)
                      return (
                        <button
                          key={skill.id}
                          type="button"
                          className="orch-pick"
                          data-trust={skill.trust}
                          aria-pressed={selected}
                          disabled={!selectable && !selected}
                          title={!selectable ? `${skill.description} — ${t('skills.quarantinedCannotSelect')}` : skill.description}
                          onClick={() => { toggleSkill(role.id, skill.id, 'reviewSkillIds'); }}
                        >
                          <span className="orch-pick-dot" aria-hidden="true" />
                          {skill.name}
                          {!selectable ? <Icon name="lock" size={9} /> : null}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}

              <label className="orch-field orch-prompt-field">
                <span className="orch-label">{t('team.systemPrompt')}</span>
                <textarea
                  className="orch-textarea"
                  rows={5}
                  value={draft.systemPrompt}
                  onChange={event => { editDraft(role.id, { systemPrompt: event.target.value }); }}
                  spellCheck={false}
                />
                <span className="orch-hint">{t('team.systemPromptHint')}</span>
              </label>

              <div className="orch-field">
                <span className="orch-label">{t('team.accent')}</span>
                <div className="orch-accent-swatches" role="group" aria-label={t('team.accent')}>
                  {ACCENTS.map(entry => {
                    const name = t(accentNameKey(entry.id))
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        className="orch-swatch"
                        style={{ '--swatch': entry.color } as CSSProperties}
                        aria-pressed={draft.accent === entry.id}
                        aria-label={t('team.accentAria', { name })}
                        title={name}
                        onClick={() => { editDraft(role.id, { accent: entry.id }); }}
                      />
                    )
                  })}
                </div>
              </div>

              {error !== undefined ? (
                <div className="orch-error-text" role="alert">
                  <Icon name="alert" size={12} />
                  <span>{error}</span>
                </div>
              ) : null}

              <div className="orch-role-foot">
                {dirty ? (
                  <span className="orch-dirty">{t('team.unsaved')}</span>
                ) : savedAt[role.id] !== undefined ? (
                  <span className="orch-saved"><Icon name="check" size={11} />{t('team.saved')}</span>
                ) : (
                  <span className="orch-hint">{t('team.readOnlyHint')}</span>
                )}
                <span className="orch-role-foot-spacer" />
                <button
                  type="button"
                  className="orch-btn orch-btn-ghost orch-btn-sm"
                  onClick={() => { resetRole(role); }}
                  disabled={!dirty || saving}
                >
                  <Icon name="rotate" size={12} />
                  {t('team.reset')}
                </button>
                <button
                  type="button"
                  className="orch-btn orch-btn-primary orch-btn-sm"
                  onClick={() => { void saveRole(role) }}
                  disabled={!dirty || saving}
                >
                  <Icon name={saving ? 'rotate' : 'save'} size={12} className={saving ? 'orch-spin' : undefined} />
                  {saving ? t('team.saving') : t('team.save')}
                </button>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
