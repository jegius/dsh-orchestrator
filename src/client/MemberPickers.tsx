/** Reusable skill/model pickers for the manual add-member form. */
import type { ReactElement } from 'react'
import type { ModelCatalogResponse } from '../core/protocol.ts'
import type { OrchestratorState } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { isSkillSelectable } from './model.ts'
import type { MemberCopy } from './member-strings.ts'

export interface SkillPickerProps {
  label: string
  hint: string
  skills: OrchestratorState['skills']
  selected: string[]
  onToggle: (id: string) => void
  copy: MemberCopy
}

export function SkillPicker({ label, hint, skills, selected, onToggle, copy }: SkillPickerProps): ReactElement {
  return (
    <div className="orch-field">
      <span className="orch-label">{label}<span className="orch-optional">{selected.length}</span></span>
      {skills.length === 0 ? <div className="orch-detail-empty">{copy.noSkills}</div> : (
        <div className="orch-skill-picker" role="group" aria-label={label}>
          {skills.map(skill => {
            const selectable = isSkillSelectable(skill)
            const on = selected.includes(skill.id)
            return (
              <button
                key={skill.id}
                type="button"
                className="orch-pick"
                data-trust={skill.trust}
                aria-pressed={on}
                disabled={!selectable && !on}
                title={skill.description}
                onClick={() => { onToggle(skill.id) }}
              >
                <span className="orch-pick-dot" aria-hidden="true" />
                {skill.name}
                {!selectable ? <Icon name="lock" size={9} /> : null}
              </button>
            )
          })}
        </div>
      )}
      <span className="orch-hint">{hint}</span>
    </div>
  )
}

export interface ProviderOption {
  id: string
  name: string
  models: { id: string; name: string }[]
}

export interface ModelPickerProps {
  copy: MemberCopy
  catalog: ModelCatalogResponse | null
  providers: ProviderOption[]
  provider: string
  model: string
  fbProvider: string
  fbModel: string
  onProvider: (id: string) => void
  onModel: (id: string) => void
  onFbProvider: (id: string) => void
  onFbModel: (id: string) => void
}

export function ModelPicker(props: ModelPickerProps): ReactElement {
  const { copy } = props
  const providerModels = props.providers.find(item => item.id === props.provider)?.models ?? []
  const fbModels = props.providers.find(item => item.id === props.fbProvider)?.models ?? []
  const providerLabel = (item: ProviderOption): string => (item.name !== item.id ? item.name + ' · ' + item.id : item.id)
  const modelLabel = (item: { id: string; name: string }): string => (item.name !== item.id ? item.name + ' · ' + item.id : item.id)
  return (
    <div className="orch-field">
      <span className="orch-label">{copy.model}</span>
      {props.catalog === null ? <div className="orch-hint">{copy.modelsLoading}</div> : (
        <div className="orch-form-grid-2">
          <label className="orch-field">
            <span className="orch-label">{copy.provider}</span>
            <select className="orch-select" value={props.provider} onChange={event => { props.onProvider(event.target.value) }}>
              {props.providers.map(item => <option key={item.id} value={item.id}>{providerLabel(item)}</option>)}
            </select>
          </label>
          <label className="orch-field">
            <span className="orch-label">{copy.modelSelect}</span>
            <select className="orch-select" value={props.model} onChange={event => { props.onModel(event.target.value) }}>
              {providerModels.map(item => <option key={item.id} value={item.id}>{modelLabel(item)}</option>)}
            </select>
          </label>
          <label className="orch-field">
            <span className="orch-label">{copy.fallback}</span>
            <select className="orch-select" value={props.fbProvider} onChange={event => { props.onFbProvider(event.target.value) }}>
              <option value="">{copy.noFallback}</option>
              {props.providers.map(item => <option key={item.id} value={item.id}>{providerLabel(item)}</option>)}
            </select>
          </label>
          <label className="orch-field">
            <span className="orch-label">{copy.modelSelect}</span>
            <select className="orch-select" value={props.fbModel} disabled={props.fbProvider === ''} onChange={event => { props.onFbModel(event.target.value) }}>
              {fbModels.map(item => <option key={item.id} value={item.id}>{modelLabel(item)}</option>)}
            </select>
          </label>
        </div>
      )}
    </div>
  )
}
