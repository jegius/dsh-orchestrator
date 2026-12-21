/** Role write-scope policy and hard guard: effective scopes, tool-call abort, workspace diff, read-only roles. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { toolWritePath } from '../src/core/competencies.ts'
import { effectiveAllowedScopes, isWriteAllowed, matchesScope } from '../src/core/write-guard.ts'
import { createRoleGuard, type RoleGuard } from '../src/host/role-guard.ts'

const scope = (roleId: string, stage: string, taskScopes: string[], hasQa: boolean): string[] | undefined => effectiveAllowedScopes({ roleId, stage, taskScopes, hasQa })

await test('effectiveAllowedScopes: task scopes are narrowed by role competence and stage', () => {
  assert.deepEqual(scope('solution-architect', 'architecture', ['src/frontend/'], true), [], 'architect cannot get code scope')
  assert.deepEqual(scope('solution-architect', 'architecture', ['docs/architecture/'], true), ['docs/architecture/'])
  assert.deepEqual(scope('system-analyst', 'analysis', [], true), ['docs/', 'notes/'], 'analyst writes docs/notes only')
  assert.deepEqual(scope('backend-dev', 'implementation', ['server/'], true), ['server/'])
  assert.deepEqual(scope('backend-dev', 'implementation', ['src/client/'], true), [], 'backend cannot get frontend scope')
  assert.deepEqual(scope('frontend-dev', 'implementation', ['src/client/'], true), ['src/client/'])
  assert.deepEqual(scope('frontend-dev', 'implementation', ['src/host/'], true), [], 'frontend cannot get backend scope')
  assert.deepEqual(scope('tester', 'testing', ['server/'], true), [], 'tester cannot get production scope')
  assert.deepEqual(scope('tester', 'testing', ['test/', 'src/'], true), ['test/'], 'only the test part of the task scope survives')
  assert.deepEqual(scope('backend-dev', 'rootcause', [], true), [], 'root-cause is read-only for a developer')
  assert.deepEqual(scope('reviewer', 'review', ['docs/'], true), [], 'reviewer is read-only')
  assert.equal(scope('custom-role', 'implementation', [], true), undefined, 'custom roles are prompt-governed only')
})

await test('effectiveAllowedScopes: developers get test scopes only when the run has no QA task', () => {
  const withQa = scope('backend-dev', 'implementation', ['server/', 'test/'], true)
  assert.deepEqual(withQa, ['server/'], 'QA owns tests: the test scope is dropped')
  const noQa = scope('backend-dev', 'implementation', ['server/', 'test/'], false) ?? []
  assert.ok(noQa.includes('server/') && noQa.includes('test/'), 'single-expert run may add tests: ' + noQa.join(','))
  const quick = scope('frontend-dev', 'answer', [], false) ?? []
  assert.ok(quick.some(item => item.startsWith('src/frontend/')) && quick.includes('test/'), 'quick answer may write frontend + tests')
  const quickBackend = scope('backend-dev', 'answer', [], false) ?? []
  assert.ok(quickBackend.some(item => item.startsWith('server/')) && quickBackend.includes('test/'))
})

await test('matchesScope/toolWritePath: prefixes, test globs and write/edit tool calls', () => {
  assert.equal(matchesScope('src/frontend/app.tsx', 'src/frontend/'), true)
  assert.equal(matchesScope('src/backend/app.ts', 'src/frontend/'), false)
  assert.equal(matchesScope('src/frontend/app.test.ts', '**/*.test.*'), true)
  assert.equal(matchesScope('test/api.test.js', '**/*.test.*'), true)
  assert.equal(matchesScope('src/frontend/app.test.ts', 'src/frontend/'), true)
  assert.equal(matchesScope('src/frontend/app.ts', '**/*.test.*'), false)
  assert.equal(isWriteAllowed('docs/plans/plan.md', ['docs/plans/']), true)
  assert.equal(toolWritePath({ kind: 'tool_call', toolName: 'write', arguments: '{"file_path":"src/frontend/x.ts"}' }), 'src/frontend/x.ts')
  assert.equal(toolWritePath({ kind: 'tool_call', toolName: 'edit', arguments: '{"path":"server/app.js","old":"a","new":"b"}' }), 'server/app.js')
  assert.equal(toolWritePath({ kind: 'tool_call', toolName: 'bash', arguments: '{"command":"echo hi > x"}' }), undefined)
  assert.equal(toolWritePath({ kind: 'tool_call', toolName: 'write', arguments: 'not-json' }), undefined)
  assert.equal(toolWritePath({ kind: 'tool_result', toolName: 'write', arguments: '{"file_path":"x"}' }), undefined)
})

async function workspace(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-role-guard-'))
  await mkdir(path.join(root, 'src', 'frontend'), { recursive: true })
  await mkdir(path.join(root, 'docs', 'architecture'), { recursive: true })
  await mkdir(path.join(root, 'server'), { recursive: true })
  await mkdir(path.join(root, 'test'), { recursive: true })
  await writeFile(path.join(root, 'src', 'frontend', 'app.tsx'), 'export const a = 1\n')
  await writeFile(path.join(root, 'server', 'app.js'), '// server\n')
  return root
}

await test('role guard: an out-of-scope write/edit tool call aborts the child with a role boundary violation', async () => {
  const root = await workspace()
  try {
    const guard = createRoleGuard({ roleId: 'solution-architect', stage: 'architecture', taskScopes: ['docs/architecture/'], hasQa: true, cwd: root, enabled: true })
    assert.equal(guard.enabled, true)
    guard.onTrace({ kind: 'tool_call', toolName: 'write', step: 3, arguments: '{"file_path":"leetcode-2060/v2.js","content":"..."}' })
    assert.equal(guard.signal.aborted, true, 'architect writing source code is aborted immediately')
    const reason: unknown = guard.signal.reason
    assert.ok(reason instanceof Error)
    assert.match(reason.message, /role boundary violation: solution-architect at stage architecture modified "leetcode-2060\/v2\.js", outside its allowed scope \(docs\/architecture\/\)/)
    assert.equal(guard.violations().length, 1)
    assert.throws(() => { guard.assertClean(new Map()) }, /role boundary violation/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('role guard: allowed docs writes pass; bash/run_code writes outside scope are caught by the workspace diff', async () => {
  const root = await workspace()
  try {
    const guard = createRoleGuard({ roleId: 'solution-architect', stage: 'architecture', taskScopes: ['docs/architecture/'], hasQa: true, cwd: root, enabled: true })
    const before = guard.snapshot()
    assert.ok(before !== undefined)
    await writeFile(path.join(root, 'docs', 'architecture', 'design.md'), '# Design\n')
    guard.onTrace({ kind: 'tool_call', toolName: 'write', arguments: '{"file_path":"docs/architecture/design.md"}' })
    assert.equal(guard.signal.aborted, false)
    guard.assertClean(before)
    const before2 = guard.snapshot()
    await mkdir(path.join(root, 'leetcode-2060'), { recursive: true })
    await writeFile(path.join(root, 'leetcode-2060', 'v2.js'), 'process.exit(0)\n')
    assert.throws(() => { guard.assertClean(before2) }, /role boundary violation: solution-architect at stage architecture modified "leetcode-2060\/v2\.js"/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('role guard: dev changed files stay in their layer; QA/production cross-edits are violations; generated dirs are ignored', async () => {
  const root = await workspace()
  const frontend = (): RoleGuard => createRoleGuard({ roleId: 'frontend-dev', stage: 'implementation', taskScopes: ['src/frontend/', 'test/'], hasQa: true, cwd: root, enabled: true })
  try {
    const g1 = frontend()
    const before = g1.snapshot()
    await writeFile(path.join(root, 'src', 'frontend', 'app.tsx'), 'export const a = 2\n')
    g1.assertClean(before)
    const g2 = frontend()
    const before2 = g2.snapshot()
    await writeFile(path.join(root, 'test', 'client.test.js'), 'test()\n')
    assert.throws(() => { g2.assertClean(before2) }, /role boundary violation: frontend-dev at stage implementation modified "test\/client\.test\.js", outside its allowed scope \(src\/frontend\/\)/)
    const g3 = frontend()
    const before3 = g3.snapshot()
    await writeFile(path.join(root, 'server', 'app.js'), '// hacked\n')
    assert.throws(() => { g3.assertClean(before3) }, /server\/app\.js/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('role guard: QA may not edit production code; generated dirs are ignored', async () => {
  const root = await workspace()
  try {
    const tester = createRoleGuard({ roleId: 'tester', stage: 'testing', taskScopes: ['test/'], hasQa: true, cwd: root, enabled: true })
    const before4 = tester.snapshot()
    await writeFile(path.join(root, 'src', 'frontend', 'app.tsx'), '// qa edit\n')
    assert.throws(() => { tester.assertClean(before4) }, /role boundary violation: tester at stage testing modified "src\/frontend\/app\.tsx"/)
    const g5 = createRoleGuard({ roleId: 'tester', stage: 'testing', taskScopes: ['test/'], hasQa: true, cwd: root, enabled: true })
    const before5 = g5.snapshot()
    await mkdir(path.join(root, 'dist'), { recursive: true })
    await writeFile(path.join(root, 'dist', 'bundle.js'), 'built\n')
    await mkdir(path.join(root, 'node_modules', 'x'), { recursive: true })
    await writeFile(path.join(root, 'node_modules', 'x', 'index.js'), 'module\n')
    g5.assertClean(before5)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('role guard: read-only roles, outside-workspace paths, tmp scratch, custom roles and demo mode', async () => {
  const root = await workspace()
  try {
    const reviewer = createRoleGuard({ roleId: 'reviewer', stage: 'review', taskScopes: [], hasQa: true, cwd: root, enabled: true })
    reviewer.onTrace({ kind: 'tool_call', toolName: 'write', arguments: '{"file_path":"test/verify.test.js"}' })
    assert.equal(reviewer.signal.aborted, true, 'reviewer may not modify workspace files')
    const custom = createRoleGuard({ roleId: 'my-custom-role', stage: 'implementation', taskScopes: ['src/'], hasQa: true, cwd: root, enabled: true })
    assert.equal(custom.enabled, false, 'custom roles are prompt-governed')
    assert.equal(custom.snapshot(), undefined)
    custom.onTrace({ kind: 'tool_call', toolName: 'write', arguments: '{"file_path":"src/frontend/app.tsx"}' })
    assert.equal(custom.signal.aborted, false)
    const demo = createRoleGuard({ roleId: 'backend-dev', stage: 'implementation', taskScopes: ['server/'], hasQa: true, cwd: root, enabled: false })
    assert.equal(demo.enabled, false, 'demo mode has no child writes to guard')
    const backend = createRoleGuard({ roleId: 'backend-dev', stage: 'implementation', taskScopes: ['server/'], hasQa: true, cwd: root, enabled: true })
    backend.onTrace({ kind: 'tool_call', toolName: 'write', arguments: '{"file_path":"/etc/passwd"}' })
    assert.equal(backend.signal.aborted, true, 'writing outside cwd and tmp is a violation')
    assert.match(backend.signal.reason instanceof Error ? backend.signal.reason.message : '', /outside working directory/)
    const scratch = createRoleGuard({ roleId: 'backend-dev', stage: 'implementation', taskScopes: ['server/'], hasQa: true, cwd: root, enabled: true })
    scratch.onTrace({ kind: 'tool_call', toolName: 'write', arguments: JSON.stringify({ file_path: path.join(tmpdir(), 'scratch-role-guard.txt') }) })
    assert.equal(scratch.signal.aborted, false, 'tmp scratch is allowed')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
await test('role guard: scoped mkdir/touch and read-only awk are allowed for the architect; mkdir outside docs is a violation', async () => {
  const root = await workspace()
  try {
    const guard = createRoleGuard({ roleId: 'solution-architect', stage: 'architecture', taskScopes: ['docs/architecture/', 'docs/design/', 'docs/adr/'], hasQa: true, cwd: root, enabled: true })
    const bash = (command: string): { kind: 'tool_call'; toolName: string; arguments: string } => ({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command }) })
    guard.onTrace(bash('mkdir -p docs/design docs/architecture docs/adr && ls docs'))
    assert.equal(guard.signal.aborted, false, 'mkdir -p inside the allowed docs scopes is benign setup and must not block the architect')
    guard.onTrace(bash("awk '{ if (length($0) > 100) print }' docs/analysis/x.md"))
    assert.equal(guard.signal.aborted, false, 'read-only awk inspection is allowed')
    guard.onTrace(bash('touch docs/architecture/DESIGN.md'))
    assert.equal(guard.signal.aborted, false, 'touch inside the allowed write scope is allowed')
    guard.onTrace(bash('mkdir -p src/feature'))
    assert.equal(guard.signal.aborted, true, 'mkdir outside the allowed scopes is still a role boundary violation')
    const reason: unknown = guard.signal.reason
    assert.ok(reason instanceof Error)
    assert.match(reason.message, /role boundary violation: solution-architect at stage architecture — bash was not allowed \(mkdir target "src\/feature" is outside the allowed write scopes \(docs\/architecture\/, docs\/design\/, docs\/adr\/\)\)/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
await test('role guard: architect heredoc doc write inside docs is allowed; heredoc to src/tmp is a violation', async () => {
  const root = await workspace()
  try {
    const guard = createRoleGuard({ roleId: 'solution-architect', stage: 'architecture', taskScopes: ['docs/architecture/', 'docs/design/', 'docs/adr/'], hasQa: true, cwd: root, enabled: true })
    const bash = (command: string): { kind: 'tool_call'; toolName: string; arguments: string } => ({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command }) })
    guard.onTrace(bash("cat > docs/design/design.md <<'EOF'\n# Design\nconst x = 1\nEOF"))
    assert.equal(guard.signal.aborted, false, 'heredoc to an allowed docs path is a scoped doc write')
    guard.onTrace(bash("cat > src/design.js <<'EOF'\nconst x = 1\nEOF"))
    assert.equal(guard.signal.aborted, true, 'heredoc outside the allowed scopes is blocked')
    const reason: unknown = guard.signal.reason
    assert.ok(reason instanceof Error)
    assert.match(reason.message, /role boundary violation: solution-architect at stage architecture — bash was not allowed \(shell redirection writes outside the allowed write scopes: src\/design\.js/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('role guard: /tmp scratch writes are allowed for implementation stages (macOS /tmp is outside os.tmpdir) but not for design-only stages', async () => {
  const root = await workspace()
  try {
    const scratchPath = '/tmp/dsh-role-guard-scratch-' + String(process.pid) + '.txt'
    const backend = createRoleGuard({ roleId: 'backend-dev', stage: 'implementation', taskScopes: ['server/'], hasQa: true, cwd: root, enabled: true })
    backend.onTrace({ kind: 'tool_call', toolName: 'write', arguments: JSON.stringify({ file_path: scratchPath }) })
    assert.equal(backend.signal.aborted, false, '/tmp scratch must be allowed for implementation stages')
    const architect = createRoleGuard({ roleId: 'solution-architect', stage: 'architecture', taskScopes: ['docs/'], hasQa: true, cwd: root, enabled: true })
    architect.onTrace({ kind: 'tool_call', toolName: 'write', arguments: JSON.stringify({ file_path: scratchPath }) })
    assert.equal(architect.signal.aborted, true, 'design-only stages may not write /tmp')
    assert.match(architect.signal.reason instanceof Error ? architect.signal.reason.message : '', /outside working directory/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('role guard: writes inside ANOTHER in-flight task\'s scope are not attributed to this agent (concurrent workspace diff)', async () => {
  const root = await workspace()
  try {
    const guard = createRoleGuard({ roleId: 'backend-dev', stage: 'implementation', taskScopes: ['server/'], hasQa: true, cwd: root, enabled: true, otherActiveScopes: ['src/frontend/'] })
    const before = guard.snapshot()
    await writeFile(path.join(root, 'src', 'frontend', 'app.tsx'), 'export const a = 2\n')
    guard.assertClean(before)
    assert.equal(guard.signal.aborted, false, 'frontend change during a concurrent frontend task is not a backend violation')
    const strict = createRoleGuard({ roleId: 'backend-dev', stage: 'implementation', taskScopes: ['server/'], hasQa: true, cwd: root, enabled: true })
    const strictBefore = strict.snapshot()
    await writeFile(path.join(root, 'src', 'frontend', 'app.tsx'), 'export const a = 3\n')
    assert.throws(() => { strict.assertClean(strictBefore) }, /role boundary violation: backend-dev at stage implementation modified "src\/frontend\/app\.tsx"/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
