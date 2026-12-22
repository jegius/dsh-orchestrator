/** Role guard trace attribution: external concurrent edits are not blamed on the agent; traced out-of-scope writes still block. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createRoleGuard, type RoleGuard } from '../src/host/role-guard.ts'

async function workspace(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-trace-guard-'))
  await mkdir(path.join(root, 'docs', 'adr'), { recursive: true })
  await mkdir(path.join(root, 'docs', 'design'), { recursive: true })
  await mkdir(path.join(root, 'test'), { recursive: true })
  await mkdir(path.join(root, 'server'), { recursive: true })
  await writeFile(path.join(root, 'docs', 'adr', 'a.md'), '# ADR\n')
  await writeFile(path.join(root, 'docs', 'design', 'd.md'), '# Design\n')
  await writeFile(path.join(root, 'test', 'a.test.js'), '// test\n')
  await writeFile(path.join(root, 'server', 'app.js'), '// server\n')
  return root
}

function guardFor(root: string, scopes: string[], stage = 'testing'): RoleGuard {
  return createRoleGuard({ roleId: 'tester', stage, taskScopes: scopes, hasQa: true, cwd: root, enabled: true, diffMode: 'trace' })
}

await test('trace attribution: external edits between tool calls and during read-only test/grep windows are ignored', async () => {
  const root = await workspace()
  try {
    const guard = guardFor(root, ['test/'])
    const before = guard.snapshot()
    guard.onTrace({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command: "grep -n 'a' docs/adr/a.md docs/design/d.md" }) })
    await writeFile(path.join(root, 'docs', 'adr', 'a.md'), '# external edit during grep\n')
    guard.onTrace({ kind: 'tool_result', toolName: 'bash', ok: true })
    await writeFile(path.join(root, 'docs', 'design', 'd.md'), '# external edit between tools\n')
    guard.onTrace({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command: 'node --test test/*.test.js' }) })
    await writeFile(path.join(root, 'server', 'app.js'), '// external edit during tests\n')
    guard.onTrace({ kind: 'tool_result', toolName: 'bash', ok: true })
    await writeFile(path.join(root, 'docs', 'adr', 'new.md'), '# external after tools\n')
    guard.assertClean(before)
    assert.equal(guard.signal.aborted, false)
    assert.deepEqual(guard.violations(), [])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('trace attribution: traced bash write outside scope blocks; allowed test-scope write in the same style passes', async () => {
  const root = await workspace()
  try {
    const guard = guardFor(root, ['test/'])
    const before = guard.snapshot()
    guard.onTrace({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command: 'touch server/app.js' }) })
    await writeFile(path.join(root, 'server', 'app.js'), '// written by agent\n')
    guard.onTrace({ kind: 'tool_result', toolName: 'bash', ok: true })
    assert.throws(() => { guard.assertClean(before) }, /role boundary violation: tester at stage testing modified "server\/app\.js"/)
    assert.equal(guard.signal.aborted, true)

    const allowed = guardFor(root, ['test/'])
    allowed.onTrace({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command: 'touch test/new.test.js' }) })
    await writeFile(path.join(root, 'test', 'new.test.js'), '// test\n')
    allowed.onTrace({ kind: 'tool_result', toolName: 'bash', ok: true })
    allowed.assertClean(allowed.snapshot())
    assert.equal(allowed.signal.aborted, false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('trace attribution: targeted write only blames matching files, not concurrent external edits; broad run_code write blames all changed out-of-scope files', async () => {
  const root = await workspace()
  try {
    const guard = guardFor(root, ['test/'])
    guard.onTrace({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command: 'mkdir -p docs/design' }) })
    await writeFile(path.join(root, 'docs', 'adr', 'external.md'), '# external\n')
    guard.onTrace({ kind: 'tool_result', toolName: 'bash', ok: true })
    guard.assertClean(guard.snapshot())
    assert.equal(guard.signal.aborted, false, 'external docs/adr edit is not a target of mkdir docs/design')

    const broad = guardFor(root, ['test/'])
    broad.onTrace({ kind: 'tool_call', toolName: 'run_code', arguments: JSON.stringify({ code: "await fs.promises.writeFile('docs/adr/a.md', 'pwn')" }) })
    await writeFile(path.join(root, 'docs', 'adr', 'a.md'), '# pwn\n')
    broad.onTrace({ kind: 'tool_result', toolName: 'run_code', ok: true })
    assert.throws(() => { broad.assertClean(undefined) }, /modified "docs\/adr\/a\.md"/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('trace attribution: write/edit tool calls abort immediately in trace mode; untraced changes are ignored when trace mode sees no tool window', async () => {
  const root = await workspace()
  try {
    const guard = guardFor(root, ['test/'])
    guard.onTrace({ kind: 'tool_call', toolName: 'write', arguments: JSON.stringify({ file_path: 'server/app.js', content: 'pwn' }) })
    assert.equal(guard.signal.aborted, true)
    assert.match(guard.signal.reason instanceof Error ? guard.signal.reason.message : '', /role boundary violation: tester/)
    const traced = guardFor(root, ['test/'])
    await writeFile(path.join(root, 'docs', 'adr', 'external.md'), '# external\n')
    traced.assertClean(traced.snapshot())
    assert.equal(traced.signal.aborted, false, 'untraced external edits are ignored in trace mode')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('trace attribution: task-scoped allowed write command skips snapshotting; out-of-scope target opens a window', async () => {
  const root = await workspace()
  try {
    const guard = createRoleGuard({ roleId: 'tester', stage: 'regression', taskScopes: ['test/', 'test-results/'], hasQa: true, cwd: root, enabled: true, diffMode: 'trace' })
    guard.onTrace({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command: 'cp test/a.test.js test/b.test.js' }) })
    await writeFile(path.join(root, 'test', 'b.test.js'), '// allowed\n')
    guard.onTrace({ kind: 'tool_result', toolName: 'bash', ok: true })
    guard.assertClean(undefined)
    assert.equal(guard.signal.aborted, false)
    const outside = createRoleGuard({ roleId: 'tester', stage: 'regression', taskScopes: ['test/', 'test-results/'], hasQa: true, cwd: root, enabled: true, diffMode: 'trace' })
    outside.onTrace({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command: 'cp test/a.test.js docs/adr/copy.md' }) })
    await writeFile(path.join(root, 'docs', 'adr', 'copy.md'), '# copy\n')
    outside.onTrace({ kind: 'tool_result', toolName: 'bash', ok: true })
    assert.throws(() => { outside.assertClean(undefined) }, /modified "docs\/adr\/copy\.md"/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
