/** Per-run teamlead model picker: DSH catalogue models, including local neural providers. */
import { useEffect, useState, type ReactElement } from 'react'
import type { ModelCatalogResponse } from '../core/protocol.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface LeadModelChoice {
  provider: string
  model: string
}

export interface LeadModelPickerProps {
  client: OrchestratorClient
  t: Translate
  value: LeadModelChoice | undefined
  onChange: (value: LeadModelChoice | undefined) => void
  disabled?: boolean
}

const COPY = {
  ru: {
    label: 'Модель тимлида на этот запуск',
    default: 'Как в роли Team Lead',
    hint: 'Выбор применяется только к этому run: тимлид-автор, тимлид-ревьюер и финальный гейт. Сохранённые роли не меняются.',
    localHint: 'Локальная нейросеть: выбор провайдера qwen-tailscale/qwen-station или другого локального DSH-провайдера позволяет оркестрировать без облака.',
    local: 'локальная',
    loading: 'Загружаем модели DSH…',
    error: 'Каталог моделей недоступен: {message}. Будет использована модель из роли Team Lead.',
    aria: 'Модель тимлида на запуск',
  },
  en: {
    label: 'Teamlead model for this run',
    default: 'Use the Team Lead role model',
    hint: 'Applies only to this run: teamlead author, teamlead reviewer and the final gate. Stored roles are not changed.',
    localHint: 'Local neural network: pick a qwen-tailscale/qwen-station or another local DSH provider to orchestrate without the cloud.',
    local: 'local',
    loading: 'Loading DSH models…',
    error: 'Model catalogue is unavailable: {message}. The Team Lead role model will be used.',
    aria: 'Teamlead model for this run',
  },
} as const

function isLocalProvider(id: string): boolean {
  return /qwen|ollama|local|lmstudio|vllm|llama/i.test(id)
}

interface Group {
  id: string
  name: string
  models: { id: string; name: string }[]
}

function groups(catalog: ModelCatalogResponse | null): Group[] {
  return (catalog?.providers ?? []).filter(item => item.models.length > 0)
}

function choiceValue(value: LeadModelChoice | undefined): string {
  return value === undefined ? '' : value.provider + '/' + value.model
}

function parseChoice(next: string): LeadModelChoice | undefined {
  if (next === '') return undefined
  const slash = next.indexOf('/')
  return slash <= 0 ? undefined : { provider: next.slice(0, slash), model: next.slice(slash + 1) }
}

function ModelSelect({ copy, providers, value, disabled, onChange }: { copy: typeof COPY.ru | typeof COPY.en; providers: Group[]; value: LeadModelChoice | undefined; disabled: boolean; onChange: (value: LeadModelChoice | undefined) => void }): ReactElement {
  const current = choiceValue(value)
  return (
    <select className="orch-select" value={current} onChange={event => { onChange(parseChoice(event.target.value)) }} disabled={disabled} aria-label={copy.aria}>
      <option value="">{copy.default}</option>
      {providers.map(provider => (
        <optgroup key={provider.id} label={provider.name !== provider.id ? provider.name + ' · ' + provider.id + (isLocalProvider(provider.id) ? ' (' + copy.local + ')' : '') : provider.id}>
          {provider.models.map(model => (
            <option key={provider.id + '/' + model.id} value={provider.id + '/' + model.id}>{model.name !== model.id ? model.name + ' · ' + model.id : model.id}</option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

export function LeadModelPicker({ client, t, value, onChange, disabled = false }: LeadModelPickerProps): ReactElement {
  const copy = COPY[t('tab.chat') === 'Чат' ? 'ru' : 'en']
  const [catalog, setCatalog] = useState<ModelCatalogResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void client.listModels().then(result => { if (alive) setCatalog(result) }).catch((err: unknown) => { if (alive) setError(err instanceof Error ? err.message : String(err)) })
    return () => { alive = false }
  }, [client])
  const providers = groups(catalog)
  const modelCount = providers.reduce((total, provider) => total + provider.models.length, 0)
  const selected = value;
  const localSelected = selected !== undefined && isLocalProvider(selected.provider)
  const hasLocal = providers.some(provider => isLocalProvider(provider.id))
  const note = copy.hint + (hasLocal ? ' ' + copy.localHint : '') + (modelCount > 0 ? ' (' + String(modelCount) + ')' : '')
  return (
    <div className="orch-field">
      <span className="orch-label">
        {copy.label}
        <span className="orch-optional">{selected === undefined ? copy.default : selected.provider + (localSelected ? ' · ' + copy.local : '')}</span>
      </span>
      {error !== null ? (
        <div className="orch-note" data-tone="warn" role="status"><Icon name="alert" size={13} /><span>{copy.error.replace('{message}', error)}</span></div>
      ) : catalog === null ? (
        <span className="orch-hint">{copy.loading}</span>
      ) : (
        <ModelSelect copy={copy} providers={providers} value={value} disabled={disabled} onChange={onChange} />
      )}
      <span className="orch-hint">{note}</span>
    </div>
  )
}
