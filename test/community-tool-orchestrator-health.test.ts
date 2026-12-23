import assert from 'node:assert/strict'
import { test } from 'node:test'
import registerHealthTool from '../src/host/community-tools/orchestrator-health.ts'

await test('orchestrator_health registers and returns compact counters', async () => {
  const names: string[] = []
  let tool: { name: string; execute: (args: Record<string, unknown>) => Promise<Record<string, unknown>> } | undefined
  const fakeCtx = { tools: { register: (registered: { name: string; execute: (args: Record<string, unknown>) => Promise<Record<string, unknown>> }) => { names.push(registered.name); tool = registered } } }
  const fakeService = { getState: () => ({ version: '1.2.3', runs: [{}, {}], roles: [{}, {}, {}], skills: [{}], playbooks: [{}, {}] }) }
  registerHealthTool(fakeCtx as never, fakeService as never)
  assert.deepEqual(names, ['orchestrator_health'])
  assert.ok(tool)
  assert.deepEqual(await tool.execute({}), { version: '1.2.3', runs: 2, roles: 3, skills: 1, playbooks: 2 })
})
