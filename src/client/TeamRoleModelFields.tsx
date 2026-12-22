/** Role card model route: DSH catalog selectors, manual DSH inputs, or OpenAI-compatible fields. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { RoleDraft } from './role-draft.ts'
import type { TeamRoleView } from './team-role-view.ts'
import type { Translate } from './strings.ts'

interface ModelKindControlProps {
  modelKind: RoleDraft['modelKind']
  t: Translate
  onEdit: (patch: Partial<RoleDraft>) => void
}

function ModelKindControl({ modelKind, t, onEdit }: ModelKindControlProps): ReactElement {
  return (
    <div className="orch-seg" role="group" aria-label={t('team.modelKind')}>
      <button type="button" className="orch-seg-btn" aria-pressed={modelKind === 'dsh'} onClick={() => { onEdit({ modelKind: 'dsh' }) }}>
        <Icon name="cpu" size={12} />
        {t('team.modelKind.dsh')}
      </button>
      <button type="button" className="orch-seg-btn" aria-pressed={modelKind === 'openai'} onClick={() => { onEdit({ modelKind: 'openai' }) }}>
        <Icon name="zap" size={12} />
        {t('team.modelKind.openai')}
      </button>
    </div>
  )
}

function optionLabel(name: string, id: string): string {
  return name !== id ? `${name} · ${id}` : id
}

function TeamModelsHint({ view, t }: { view: TeamRoleView; t: Translate }): ReactElement {
  return (
    <span className="orch-hint orch-span-2">
      {view.modelAuto ? t('team.modelsAutoHint') + ' ' : ''}{t('team.modelsHint', { models: view.modelCount, providers: view.providerChoices.length })}
      {view.fallbackLabel !== undefined ? ` ${t('team.fallbackHint', { model: view.fallbackLabel })}` : ''}
    </span>
  )
}

interface DshCatalogSelectorsProps {
  draft: RoleDraft
  view: TeamRoleView
  t: Translate
  onEdit: (patch: Partial<RoleDraft>) => void
  onChangeProvider: (providerId: string) => void
}

function AutoOption({ value, t }: { value: string; t: Translate }): ReactElement | null {
  return value === '' ? <option value="">{t('team.modelsAuto')}</option> : null
}

function DshCatalogSelectors({ draft, view, t, onEdit, onChangeProvider }: DshCatalogSelectorsProps): ReactElement {
  return (
    <div className="orch-form-grid-2">
      <label className="orch-field">
        <span className="orch-label">{t('team.provider')}</span>
        <select
          className="orch-select"
          value={draft.provider}
          onChange={event => { onChangeProvider(event.target.value) }}
          aria-invalid={view.modelInvalid ? 'true' : undefined}
        >
          <AutoOption value={draft.provider} t={t} />
          {!view.providerInCatalog && draft.provider !== '' ? <option value={draft.provider}>{draft.provider} — {t('team.modelsCurrent')}</option> : null}
          {view.providerChoices.map(provider => (
            <option key={provider.id} value={provider.id}>{optionLabel(provider.name, provider.id)}</option>
          ))}
        </select>
      </label>
      <label className="orch-field">
        <span className="orch-label">{t('team.model')}</span>
        <select
          className="orch-select"
          value={draft.model}
          onChange={event => { onEdit({ model: event.target.value }) }}
          aria-invalid={view.modelInvalid ? 'true' : undefined}
        >
          <AutoOption value={draft.model} t={t} />
          {!view.modelInCatalog && draft.model !== '' ? <option value={draft.model}>{draft.model} — {t('team.modelsCurrent')}</option> : null}
          {view.providerModels.map(model => (
            <option key={model.id} value={model.id}>{optionLabel(model.name, model.id)}</option>
          ))}
          {view.providerModels.length === 0 && draft.model === '' ? <option value="">{t('team.modelsNoneForProvider')}</option> : null}
        </select>
      </label>
      <TeamModelsHint view={view} t={t} />
    </div>
  )
}

interface DshManualInputsProps {
  draft: RoleDraft
  modelInvalid: boolean
  catalogLoading: boolean
  t: Translate
  onEdit: (patch: Partial<RoleDraft>) => void
}

function DshManualInputs({ draft, modelInvalid, catalogLoading, t, onEdit }: DshManualInputsProps): ReactElement {
  return (
    <div className="orch-form-grid-2">
      <label className="orch-field">
        <span className="orch-label">{t('team.provider')}</span>
        <input
          className="orch-input"
          value={draft.provider}
          placeholder={t('team.providerPlaceholder')}
          onChange={event => { onEdit({ provider: event.target.value }) }}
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
          onChange={event => { onEdit({ model: event.target.value }) }}
          aria-invalid={modelInvalid ? 'true' : undefined}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <span className="orch-hint orch-span-2">{catalogLoading ? t('team.modelsLoading') : t('team.modelsFallbackInputs')}</span>
    </div>
  )
}

interface OpenAiInputsProps {
  draft: RoleDraft
  modelInvalid: boolean
  t: Translate
  onEdit: (patch: Partial<RoleDraft>) => void
}

function OpenAiInputs({ draft, modelInvalid, t, onEdit }: OpenAiInputsProps): ReactElement {
  return (
    <div className="orch-form-grid-2">
      <label className="orch-field orch-span-2">
        <span className="orch-label">{t('team.baseUrl')}</span>
        <input
          className="orch-input"
          value={draft.baseUrl}
          placeholder={t('team.baseUrlPlaceholder')}
          onChange={event => { onEdit({ baseUrl: event.target.value }) }}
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
          onChange={event => { onEdit({ model: event.target.value }) }}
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
          onChange={event => { onEdit({ apiKeyEnv: event.target.value }) }}
          autoComplete="off"
          spellCheck={false}
        />
        <span className="orch-hint">{t('team.apiKeyEnvHint')}</span>
      </label>
    </div>
  )
}

export interface TeamRoleModelFieldsProps {
  view: TeamRoleView
  t: Translate
  onEdit: (patch: Partial<RoleDraft>) => void
  onChangeProvider: (providerId: string) => void
}

export function TeamRoleModelFields({ view, t, onEdit, onChangeProvider }: TeamRoleModelFieldsProps): ReactElement {
  const { draft } = view
  return (
    <div className="orch-field">
      <span className="orch-label">{t('team.modelKind')}</span>
      <ModelKindControl modelKind={draft.modelKind} t={t} onEdit={onEdit} />
      {draft.modelKind === 'dsh' ? (
        view.showModelSelectors ? (
          <DshCatalogSelectors draft={draft} view={view} t={t} onEdit={onEdit} onChangeProvider={onChangeProvider} />
        ) : (
          <DshManualInputs draft={draft} modelInvalid={view.modelInvalid} catalogLoading={view.catalogLoading} t={t} onEdit={onEdit} />
        )
      ) : (
        <OpenAiInputs draft={draft} modelInvalid={view.modelInvalid} t={t} onEdit={onEdit} />
      )}
    </div>
  )
}
