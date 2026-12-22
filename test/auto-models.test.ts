/** Auto model selection: built-in role archetypes resolve DSH routes + fallback from the registered catalog, not hardcoded vendors. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILTIN_ROLES, applyAutoRoleModels, mergeRoleConfig } from '../src/core/index.ts'
import type { ModelCatalogResponse, RoleConfig } from '../src/core/index.ts'
import { modelCandidates } from '../src/host/runner-dsh.ts'

const CATALOG: ModelCatalogResponse = {
  providers: [
    { id: 'provider-a', name: 'A', models: [{ provider: 'provider-a', id: 'model-a1', name: 'A1' }] },
    { id: 'provider-b', name: 'B', models: [{ provider: 'provider-b', id: 'model-b1', name: 'B1' }] },
  ],
  fetchedAt: '2026-12-20T00:00:00.000Z',
}

function autoRoles(): RoleConfig[] {
  return BUILTIN_ROLES.map(role => ({ ...role, model: { ...role.model }, ...(role.fallbackModel !== undefined ? { fallbackModel: { ...role.fallbackModel } } : {}) }))
}

function roleOf(roles: RoleConfig[], id: string): RoleConfig {
  const found = roles.find(role => role.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

await test('auto roles resolve primary and fallback from the registered DSH catalog, distributing roles across models', () => {
  const roles = autoRoles()
  assert.equal(applyAutoRoleModels(roles, CATALOG), true)
  assert.equal(applyAutoRoleModels(roles, CATALOG), false, 'second pass is a no-op')
  const lead = roleOf(roles, 'teamlead')
  const backend = roleOf(roles, 'backend-dev')
  assert.equal(lead.modelAuto, true)
  assert.equal(lead.fallbackAuto, true, 'fallback is registry-auto')
  assert.deepEqual(lead.model, { kind: 'dsh', provider: 'provider-a', model: 'model-a1' })
  assert.deepEqual(lead.fallbackModel, { kind: 'dsh', provider: 'provider-b', model: 'model-b1' }, 'fallback is another registered provider')
  assert.deepEqual(backend.model, { kind: 'dsh', provider: 'provider-b', model: 'model-b1' }, 'auto roles distribute across registered models')
  assert.deepEqual(backend.fallbackModel, { kind: 'dsh', provider: 'provider-a', model: 'model-a1' })
  assert.deepEqual(modelCandidates(lead).map(item => item.fallback), [false, true])
  assert.equal(modelCandidates({ ...lead, fallbackModel: { ...lead.model } }).length, 1, 'identical fallback is skipped')
  const singleRoles = autoRoles()
  assert.equal(applyAutoRoleModels(singleRoles, { ...CATALOG, providers: CATALOG.providers.slice(0, 1) }), true)
  assert.equal(roleOf(singleRoles, 'teamlead').fallbackModel, undefined, 'one registered model means no fallback')
})

await test('explicit primary gets a registered fallback; explicit user primary and fallback are never replaced', () => {
  const roles = autoRoles()
  applyAutoRoleModels(roles, CATALOG)
  const lead = roleOf(roles, 'teamlead')
  const pinned: RoleConfig = { ...lead, model: { kind: 'dsh', provider: 'user-provider', model: 'user-model' }, modelAuto: false }
  delete pinned.fallbackModel
  delete pinned.fallbackAuto
  assert.equal(applyAutoRoleModels([pinned], CATALOG), true)
  assert.equal(pinned.model.kind === 'dsh' ? pinned.model.provider : undefined, 'user-provider')
  assert.deepEqual(pinned.fallbackModel, { kind: 'dsh', provider: 'provider-a', model: 'model-a1' }, 'fallback comes from the registered catalog')
  assert.equal(pinned.fallbackAuto, true)
  const explicit: RoleConfig = { ...lead, model: { kind: 'dsh', provider: 'user-provider', model: 'user-model' }, fallbackModel: { kind: 'dsh', provider: 'user-fallback', model: 'user-fb' }, modelAuto: false, fallbackAuto: false }
  assert.equal(applyAutoRoleModels([explicit], CATALOG), false)
  assert.deepEqual(explicit.fallbackModel, { kind: 'dsh', provider: 'user-fallback', model: 'user-fb' })
})

await test('mergeRoleConfig: auto stays auto unless a model is saved; explicit primary/fallback pin the auto flags', () => {
  const lead = roleOf(autoRoles(), 'teamlead')
  const renamed = mergeRoleConfig(lead, { title: 'Lead' })
  assert.equal(renamed.modelAuto, true)
  const pinned = mergeRoleConfig(lead, { model: { kind: 'dsh', provider: 'user-provider', model: 'user-model' } })
  assert.equal(pinned.modelAuto, false)
  assert.deepEqual(pinned.model, { kind: 'dsh', provider: 'user-provider', model: 'user-model' })
  const withFallback = mergeRoleConfig(lead, { fallbackModel: { kind: 'dsh', provider: 'user-fb', model: 'fb' } })
  assert.equal(withFallback.fallbackAuto, false)
})

await test('built-in roles stay auto and empty until the DSH catalog provides models', () => {
  const lead = roleOf(autoRoles(), 'teamlead')
  assert.equal(lead.modelAuto, true)
  assert.equal(lead.model.kind === 'dsh' ? lead.model.provider : undefined, '')
  assert.equal(lead.model.kind === 'dsh' ? lead.model.model : undefined, '')
  assert.equal(lead.fallbackModel, undefined)
  assert.equal(applyAutoRoleModels(autoRoles(), { providers: [], fetchedAt: '2026-12-23T00:00:00.000Z' }), false, 'empty catalog leaves roles untouched')
})
