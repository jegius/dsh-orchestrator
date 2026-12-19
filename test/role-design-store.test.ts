/** Store-level role creation/update tests for the add-team-member feature. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { StateStore } from '../src/host/store.ts'

const root = path.resolve(import.meta.dirname, '..')

await test('store: addRole persists custom roles with unique ids and never overwrites built-ins', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'orch-role-design-'))
  try {
    const store = new StateStore({ rootDir: dir, packageRoot: root, builtinSkillsDir: path.resolve(root, 'skills') })
    await store.init()
    const before = store.getRoles().length
    const added = await store.addRole({
      title: 'Data engineer',
      description: 'Designs pipelines.',
      kind: 'expert',
      systemPrompt: 'You are a data engineer.',
      model: { kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8-Flash-Next' },
      skillIds: ['backend'],
      canReview: false,
      accent: 'cyan',
      competencies: ['Modelling', 'ETL'],
      custom: true,
      enabled: true,
    })
    assert.equal(added.id, 'data-engineer')
    assert.equal(store.getRoles().length, before + 1)
    const second = await store.addRole({ title: 'Data engineer', description: 'Another.', kind: 'expert', systemPrompt: 'Prompt.', model: { kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8-Flash-Next' }, skillIds: ['backend'], canReview: false, enabled: true })
    assert.equal(second.id, 'data-engineer-2')
    const third = await store.addRole({ title: 'Team lead', description: 'Dup builtin.', kind: 'lead', systemPrompt: 'Prompt.', model: { kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8-Flash-Next' }, skillIds: ['backend'], canReview: false, enabled: true })
    assert.equal(third.id, 'team-lead', 'built-in ids are never overwritten; a suffix is added')
    assert.equal(store.getRole('teamlead')?.title, 'Team lead')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('store: updateRole edits a custom role and preserves custom/competencies/origin fields', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'orch-role-design-'))
  try {
    const store = new StateStore({ rootDir: dir, packageRoot: root, builtinSkillsDir: path.resolve(root, 'skills') })
    await store.init()
    const added = await store.addRole({
      title: 'Data engineer',
      description: 'Designs pipelines.',
      kind: 'expert',
      systemPrompt: 'You are a data engineer.',
      model: { kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8-Flash-Next' },
      skillIds: ['backend'],
      canReview: false,
      accent: 'cyan',
      competencies: ['Modelling', 'ETL'],
      originRunId: 'run-role-design-1',
      custom: true,
      enabled: true,
    })
    const updated = await store.updateRole(added.id, { title: 'Senior data engineer', competencies: ['Modelling', 'ETL'] })
    assert.equal(updated.title, 'Senior data engineer')
    assert.deepEqual(updated.competencies, ['Modelling', 'ETL'])
    assert.equal(updated.custom, true)
    assert.equal(updated.originRunId, 'run-role-design-1')
    assert.equal(store.getRole(added.id)?.title, 'Senior data engineer')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
