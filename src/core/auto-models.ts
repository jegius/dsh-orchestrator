/** Auto model selection for built-in role archetypes: fill empty/auto DSH routes from the models registered in DSH. */
import type { ModelCatalogResponse } from './protocol.ts'
import type { DshModelBinding, ModelBinding, RoleConfig } from './types.ts'

/** Sentinel for a built-in role whose provider/model are chosen from the running DSH registry. */
export const AUTO_DSH_MODEL: DshModelBinding = { kind: 'dsh', provider: '', model: '' }

/** True when the role's model is not pinned and should be resolved from the DSH catalog. */
export function isAutoModel(role: RoleConfig): boolean {
  if (role.modelAuto === true) return true
  return role.model.kind === 'dsh' && (role.model.provider.trim() === '' || role.model.model.trim() === '')
}

function bindingKey(binding: ModelBinding | undefined): string {
  if (binding === undefined) return ''
  return binding.kind === 'dsh' ? 'dsh:' + binding.provider + '/' + binding.model : 'openai:' + binding.baseUrl + '/' + binding.model
}

/** Registered DSH models flattened in catalog order (deduplicated by provider/model). */
export function registeredModelBindings(catalog: ModelCatalogResponse): DshModelBinding[] {
  const out: DshModelBinding[] = []
  const seen = new Set<string>()
  for (const provider of catalog.providers) {
    for (const model of provider.models) {
      const key = provider.id + '/' + model.id
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ kind: 'dsh', provider: provider.id, model: model.id })
    }
  }
  return out
}

/** Fallback pick: a model on another registered provider first, otherwise another registered model. */
function fallbackFor(models: readonly DshModelBinding[], primary: ModelBinding): DshModelBinding | undefined {
  if (primary.kind !== 'dsh') return models[0]
  const differentProvider = models.find(model => model.provider !== primary.provider)
  if (differentProvider !== undefined) return differentProvider
  return models.find(model => model.provider !== primary.provider || model.model !== primary.model)
}

function assignAutoPrimary(role: RoleConfig, models: readonly DshModelBinding[], primary: DshModelBinding): boolean {
  const fallback = fallbackFor(models, primary)
  const same = bindingKey(role.model) === bindingKey(primary) && bindingKey(role.fallbackModel) === bindingKey(fallback) && role.modelAuto === true && role.fallbackAuto === true
  if (same) return false
  role.model = { ...primary }
  role.modelAuto = true
  applyFallback(role, fallback)
  return true
}

function assignAutoFallback(role: RoleConfig, models: readonly DshModelBinding[]): boolean {
  if (role.fallbackModel !== undefined && role.fallbackAuto !== true) return false
  const fallback = fallbackFor(models, role.model)
  const same = bindingKey(role.fallbackModel) === bindingKey(fallback) && (fallback === undefined ? role.fallbackAuto === undefined : role.fallbackAuto === true)
  if (same) return false
  applyFallback(role, fallback)
  return true
}

/**
 * Resolve auto models from the registered DSH catalog:
 * - auto roles get a primary (distributed round-robin across registered models) and a registered fallback;
 * - explicit primaries without an explicit fallback get a registered fallback automatically;
 * - explicit user models and explicit user fallbacks are never changed.
 * Returns true when any role changed; resolution is in-memory (not persisted).
 */
export function applyAutoRoleModels(roles: readonly RoleConfig[], catalog: ModelCatalogResponse): boolean {
  const models = registeredModelBindings(catalog)
  if (models.length === 0) return false
  let autoIndex = 0
  let changed = false
  for (const role of roles) {
    if (!isAutoModel(role)) {
      if (assignAutoFallback(role, models)) changed = true
      continue
    }
    const primary = models[autoIndex % models.length]
    autoIndex += 1
    if (primary !== undefined && assignAutoPrimary(role, models, primary)) changed = true
  }
  return changed
}

function applyFallback(role: RoleConfig, fallback: DshModelBinding | undefined): void {
  if (fallback === undefined) {
    delete role.fallbackModel
    delete role.fallbackAuto
  } else {
    role.fallbackModel = { ...fallback }
    role.fallbackAuto = true
  }
}
