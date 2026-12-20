/** Role authoring operations: create a custom role and apply validated owner edits. */
import type { RoleConfig } from '../core/types.ts'
import type { RoleCreateRequest } from '../core/index.ts'
import type { UpdateRoleRequest } from '../core/protocol.ts'
import { badRequest } from './errors.ts'
import type { RunEventEmitter, RunPersister } from './ops-types.ts'
import { clearLeadModelOverrides } from './role-overrides.ts'
import { validateModelBinding } from './settings-ops.ts'
import type { StateStore } from './store.ts'

export interface RoleOpsDeps extends RunEventEmitter, RunPersister {
  store: StateStore
}

function requireString(value: unknown, key: string): string {
  if (typeof value !== 'string') throw badRequest(key + ' has an invalid type.')
  return value
}

function requireBoolean(value: unknown, key: string): boolean {
  if (typeof value !== 'boolean') throw badRequest(key + ' must be a boolean.')
  return value
}

function assertStringArray(value: unknown, message: string): void {
  if (!Array.isArray(value) || value.some(id => typeof id !== 'string')) throw badRequest(message)
}

function assertRoleId(roleId: string): void {
  if (typeof roleId !== 'string' || roleId.length === 0) throw badRequest('roleId is required.')
}

function assertReviewerInvariants(roleId: string, patch: Omit<UpdateRoleRequest, 'roleId'>): void {
  if (roleId !== 'reviewer') return
  if (patch.enabled === false) throw badRequest('The independent reviewer role cannot be disabled: every task requires an independent review gate.')
  if (patch.canReview === false) throw badRequest('The independent reviewer role must keep canReview=true: every task requires an independent review gate.')
  if (patch.reviewSkillIds?.length === 0) throw badRequest('The independent reviewer role must keep at least one review skill.')
}

function validateRolePatch(roleId: string, patch: Omit<UpdateRoleRequest, 'roleId'>): void {
  if (patch === null || typeof patch !== 'object') throw badRequest('Expected a JSON object.')
  if (patch.model !== undefined) validateModelBinding(patch.model)
  if (patch.skillIds !== undefined) assertStringArray(patch.skillIds, 'skillIds must be an array of skill ids.')
  if (patch.reviewSkillIds !== undefined) assertStringArray(patch.reviewSkillIds, 'reviewSkillIds must be an array of skill ids.')
  assertReviewerInvariants(roleId, patch)
}

function cleanRolePatch(patch: Omit<UpdateRoleRequest, 'roleId'>): Partial<RoleConfig> {
  const clean: Partial<RoleConfig> = {}
  if (patch.title !== undefined) clean.title = requireString(patch.title, 'title')
  if (patch.description !== undefined) clean.description = requireString(patch.description, 'description')
  if (patch.systemPrompt !== undefined) clean.systemPrompt = requireString(patch.systemPrompt, 'systemPrompt')
  if (patch.model !== undefined) clean.model = patch.model
  if (patch.skillIds !== undefined) clean.skillIds = patch.skillIds
  if (patch.reviewSkillIds !== undefined) clean.reviewSkillIds = patch.reviewSkillIds
  if (patch.canReview !== undefined) clean.canReview = requireBoolean(patch.canReview, 'canReview')
  if (patch.accent !== undefined) clean.accent = requireString(patch.accent, 'accent')
  if (patch.enabled !== undefined) clean.enabled = requireBoolean(patch.enabled, 'enabled')
  return clean
}

/** Persist a role created manually or by the teamlead role_design pipeline. */
export async function createRoleOp(store: StateStore, input: RoleCreateRequest): Promise<RoleConfig> {
  return store.addRole({
    title: input.title,
    description: input.description,
    kind: input.kind,
    systemPrompt: input.systemPrompt,
    model: { kind: 'dsh', provider: input.model.provider, model: input.model.model },
    ...(input.fallbackModel !== undefined ? { fallbackModel: { kind: 'dsh', provider: input.fallbackModel.provider, model: input.fallbackModel.model } } : {}),
    skillIds: input.skillIds,
    ...(input.reviewSkillIds !== undefined ? { reviewSkillIds: input.reviewSkillIds } : {}),
    ...(input.competencies !== undefined ? { competencies: input.competencies } : {}),
    ...(input.originRunId !== undefined ? { originRunId: input.originRunId } : {}),
    canReview: input.canReview,
    ...(input.accent !== undefined ? { accent: input.accent } : {}),
    custom: true,
    enabled: input.enabled ?? true,
  })
}

/** Apply a validated owner patch; changing Team Lead's model clears stale per-run lead model pins. */
export async function updateRoleOp(deps: RoleOpsDeps, roleId: string, patch: Omit<UpdateRoleRequest, 'roleId'>): Promise<RoleConfig> {
  assertRoleId(roleId)
  validateRolePatch(roleId, patch)
  const clean = cleanRolePatch(patch)
  const role = await deps.store.updateRole(roleId, clean)
  if (roleId === 'teamlead' && patch.model !== undefined) {
    const changedRuns = clearLeadModelOverrides(deps.store.getRuns(), roleId)
    for (const run of changedRuns) deps.emit(run, 'run.model_policy', 'Team model updated; per-run lead model override cleared — run now uses current team models', undefined, { roleId })
    await Promise.all(changedRuns.map(run => deps.persist(run)))
  }
  return role
}
