/** Manual "+ Add member" form: title, competencies, skills, model, prompt. */
import { useEffect, useState, type ReactElement } from 'react'
import type { ModelCatalogResponse } from '../core/protocol.ts'
import type { OrchestratorState, RoleConfig } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import { ACCENTS } from './model.ts'
import { detectMemberLang, memberCopy, type MemberCopy } from './member-strings.ts'
import { ModelPicker, SkillPicker, type ProviderOption } from './MemberPickers.tsx'
import type { Translate } from './strings.ts'

export interface ManualFormProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  onCreated: (role: RoleConfig) => void
}

interface FormState {
  title: string
  description: string
  systemPrompt: string
  kind: RoleConfig['kind']
  canReview: boolean
  competencies: string
  skills: string[]
  reviewSkills: string[]
  provider: string
  model: string
  fbProvider: string
  fbModel: string
  accent: string
}

const INITIAL: FormState = {
  title: '', description: '', systemPrompt: '', kind: 'expert', canReview: false, competencies: '', skills: [], reviewSkills: [],
  provider: '', model: '', fbProvider: '', fbModel: '', accent: 'violet',
}

interface DerivedModels {
  provider: string
  providerModels: { id: string; name: string }[]
  model: string
  fbProvider: string
  fbModels: { id: string; name: string }[]
  fbModel: string
}

function splitList(text: string): string[] {
  const out: string[] = []
  for (const part of text.split(/[\n,;]+/)) {
    const value = part.trim()
    if (value !== '' && !out.includes(value)) out.push(value)
  }
  return out
}

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter(item => item !== id) : [...list, id]
}

function usableProviders(catalog: ModelCatalogResponse | null): ProviderOption[] {
  return (catalog?.providers ?? []).filter(item => item.models.length > 0)
}

function pickId(options: readonly { id: string }[], preferred: string, allowEmpty: boolean): string {
  if (preferred !== '' && options.some(item => item.id === preferred)) return preferred
  return allowEmpty ? '' : (options[0]?.id ?? '')
}

function deriveModels(form: FormState, providers: ProviderOption[]): DerivedModels {
  const provider = pickId(providers, form.provider, false)
  const providerModels = providers.find(item => item.id === provider)?.models ?? []
  const fbProvider = pickId(providers, form.fbProvider, true)
  const fbModels = providers.find(item => item.id === fbProvider)?.models ?? []
  return {
    provider,
    providerModels,
    model: pickId(providerModels, form.model, false),
    fbProvider,
    fbModels,
    fbModel: fbProvider === '' ? '' : pickId(fbModels, form.fbModel, false),
  }
}

function validate(form: FormState, derived: DerivedModels, copy: MemberCopy): string | undefined {
  if (form.title.trim() === '') return copy.validationTitle
  if (form.description.trim() === '') return copy.validationDesc
  if (form.systemPrompt.trim() === '') return copy.validationPrompt
  if (form.skills.length === 0) return copy.validationSkills
  return derived.provider === '' || derived.model === '' ? copy.validationModel : undefined
}

interface BasicFieldsProps {
  copy: MemberCopy
  form: FormState
  patch: (next: Partial<FormState>) => void
}

function BasicFields({ copy, form, patch }: BasicFieldsProps): ReactElement {
  return (
    <>
      <div className="orch-form-grid-2">
        <label className="orch-field">
          <span className="orch-label">{copy.title}</span>
          <input className="orch-input" value={form.title} placeholder={copy.titlePlaceholder} onChange={event => { patch({ title: event.target.value }) }} autoComplete="off" />
        </label>
        <label className="orch-field">
          <span className="orch-label">{copy.description}</span>
          <input className="orch-input" value={form.description} placeholder={copy.descriptionPlaceholder} onChange={event => { patch({ description: event.target.value }) }} autoComplete="off" />
        </label>
        <label className="orch-field">
          <span className="orch-label">{copy.kind}</span>
          <select className="orch-select" value={form.kind} onChange={event => { patch({ kind: event.target.value as RoleConfig['kind'] }) }}>
            <option value="expert">{copy.kindExpert}</option>
            <option value="lead">{copy.kindLead}</option>
            <option value="reviewer">{copy.kindReviewer}</option>
          </select>
        </label>
        <label className="orch-field">
          <span className="orch-label">{copy.accent}</span>
          <select className="orch-select" value={form.accent} onChange={event => { patch({ accent: event.target.value }) }}>
            {ACCENTS.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
          </select>
        </label>
      </div>
      <label className="orch-switch">
        <input type="checkbox" checked={form.kind === 'reviewer' ? true : form.canReview} disabled={form.kind === 'reviewer'} onChange={event => { patch({ canReview: event.target.checked }) }} />
        <span className="orch-switch-track"><span className="orch-switch-thumb" /></span>
        {copy.canReview}
      </label>
      <span className="orch-hint">{copy.canReviewHint}</span>
      <label className="orch-field">
        <span className="orch-label">{copy.competencies}</span>
        <textarea className="orch-textarea" rows={2} value={form.competencies} placeholder={copy.competenciesPlaceholder} onChange={event => { patch({ competencies: event.target.value }) }} />
        <span className="orch-hint">{copy.competenciesHint}</span>
      </label>
    </>
  )
}

function useCatalog(client: OrchestratorClient): { catalog: ModelCatalogResponse | null; catalogError: string | null } {
  const [catalog, setCatalog] = useState<ModelCatalogResponse | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void client.listModels().then(result => { if (alive) setCatalog(result) }).catch((err: unknown) => { if (alive) setCatalogError(err instanceof Error ? err.message : String(err)) })
    return () => { alive = false }
  }, [client])
  return { catalog, catalogError }
}

interface Controller {
  copy: MemberCopy
  catalog: ModelCatalogResponse | null
  catalogError: string | null
  form: FormState
  patch: (next: Partial<FormState>) => void
  providers: ProviderOption[]
  derived: DerivedModels
  submitting: boolean
  error: string | null
  selectProvider: (id: string) => void
  selectFbProvider: (id: string) => void
  toggleSkill: (id: string) => void
  toggleReviewSkill: (id: string) => void
  submit: () => Promise<void>
}

function useManualRole({ client, t, onSnapshot, onCreated }: ManualFormProps): Controller {
  const copy = memberCopy(detectMemberLang(t))
  const { catalog, catalogError } = useCatalog(client)
  const [form, setForm] = useState<FormState>(INITIAL)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const providers = usableProviders(catalog)
  const derived = deriveModels(form, providers)
  const patch = (next: Partial<FormState>): void => { setForm(prev => ({ ...prev, ...next })) }
  const selectProvider = (id: string): void => {
    patch({ provider: id, model: providers.find(item => item.id === id)?.models[0]?.id ?? '' })
  }
  const selectFbProvider = (id: string): void => {
    patch({ fbProvider: id, fbModel: id === '' ? '' : (providers.find(item => item.id === id)?.models[0]?.id ?? '') })
  }
  const submit = async (): Promise<void> => {
    if (submitting) return
    const validation = validate(form, derived, copy)
    if (validation !== undefined) { setError(validation); return }
    setSubmitting(true)
    setError(null)
    try {
      const result = await client.createRole({
        title: form.title.trim(),
        description: form.description.trim(),
        systemPrompt: form.systemPrompt.trim(),
        kind: form.kind,
        canReview: form.kind === 'reviewer' ? true : form.canReview,
        competencies: splitList(form.competencies),
        skillIds: form.skills,
        reviewSkillIds: form.reviewSkills,
        model: { provider: derived.provider, model: derived.model },
        ...(derived.fbProvider !== '' && derived.fbModel !== '' ? { fallbackModel: { provider: derived.fbProvider, model: derived.fbModel } } : {}),
        accent: form.accent,
      })
      onSnapshot(result.state)
      onCreated(result.role)
    } catch (err: unknown) {
      setError(copy.createError.replace('{message}', err instanceof Error ? err.message : String(err)))
    } finally {
      setSubmitting(false)
    }
  }
  return {
    copy, catalog, catalogError, form, patch, providers, derived, submitting, error,
    selectProvider, selectFbProvider,
    toggleSkill: id => { patch({ skills: toggle(form.skills, id) }) },
    toggleReviewSkill: id => { patch({ reviewSkills: toggle(form.reviewSkills, id) }) },
    submit,
  }
}

export function MemberManualForm(props: ManualFormProps): ReactElement {
  const c = useManualRole(props)
  return (
    <form className="orch-member-form" onSubmit={event => { event.preventDefault(); void c.submit() }}>
      <BasicFields copy={c.copy} form={c.form} patch={c.patch} />
      <SkillPicker label={c.copy.skills} hint={c.copy.skillsHint} skills={props.state.skills} selected={c.form.skills} onToggle={c.toggleSkill} copy={c.copy} />
      <SkillPicker label={c.copy.reviewSkills} hint={c.copy.reviewSkillsHint} skills={props.state.skills} selected={c.form.reviewSkills} onToggle={c.toggleReviewSkill} copy={c.copy} />
      <ModelPicker
        copy={c.copy}
        catalog={c.catalog}
        providers={c.providers}
        provider={c.derived.provider}
        model={c.derived.model}
        fbProvider={c.derived.fbProvider}
        fbModel={c.derived.fbModel}
        onProvider={c.selectProvider}
        onModel={id => { c.patch({ model: id }) }}
        onFbProvider={c.selectFbProvider}
        onFbModel={id => { c.patch({ fbModel: id }) }}
      />
      {c.catalogError !== null ? <div className="orch-note" data-tone="warn" role="status"><Icon name="alert" size={13} /><span>{c.copy.modelsError.replace('{message}', c.catalogError)}</span></div> : null}
      <label className="orch-field orch-prompt-field">
        <span className="orch-label">{c.copy.systemPrompt}</span>
        <textarea className="orch-textarea" rows={4} value={c.form.systemPrompt} placeholder={c.copy.systemPromptPlaceholder} onChange={event => { c.patch({ systemPrompt: event.target.value }) }} />
      </label>
      {c.error !== null ? <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{c.error}</span></div> : null}
      <div className="orch-member-actions">
        <button type="submit" className="orch-btn orch-btn-primary orch-btn-sm" disabled={c.submitting || c.catalogError !== null}>
          <Icon name={c.submitting ? 'rotate' : 'plus'} size={12} className={c.submitting ? 'orch-spin' : undefined} />
          {c.submitting ? c.copy.creating : c.copy.create}
        </button>
      </div>
    </form>
  )
}
