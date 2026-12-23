/** Design-stage scratch data: temp JSON/text in /tmp allowed (extract/validate plan JSON); executable scratch stays blocked. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { bashViolation } from '../src/core/execution-guard.ts'
import type { AgentTraceEvent } from '../src/core/agent-trace.ts'
import { createRoleGuard } from '../src/host/role-guard.ts'

const scopes = ['docs/plans/', 'notes/']

await test('design guard allows temp data files in /tmp for JSON validation (redirection/tee/sed/rm), matching the attempt-15 workflow', () => {
  const workflow = "cd /Users/alfa/IdeaProjects/dsh-orchestrator && sed -n '228,234p' docs/plans/PLAN-publish-readiness.md | sed '1d;$d' > /tmp/fu.json && node -e 'const fs=require(\"fs\"); const d=JSON.parse(fs.readFileSync(\"/tmp/fu.json\",\"utf8\")); console.log(d.followUpTasks.length)' && echo JSON_VALID"
  assert.equal(bashViolation(workflow, scopes), undefined)
  for (const command of [
    'ls ~/.dsh/orchestrator/ 2>/dev/null; echo ---; RUN=$(ls -d ~/.dsh/orchestrator/runs/run-6bb3f7a1 2>/dev/null || true); echo "RUN=$RUN"; ls "$RUN" 2>/dev/null',
    "F=docs/plans/PLAN-publish-readiness.md\nsed -i '' 's|a|b|' $F\necho done",
    "mkdir -p /tmp/plan-a417 && cat > /tmp/plan-a417/fu-block.json <<'EOF'\n{\"a\":1}\nEOF",
    "echo '{}' > /tmp/fu.json",
    "cat > /tmp/fu.json <<'EOF'\n{\"followUpTasks\":[]}\nEOF",
    'printf x | tee /tmp/out.log',
    "sed -i '' 's/a/b/' /tmp/fu.json",
    'rm -f /tmp/fu.json',
    'cp docs/plans/PLAN-publish-readiness.md /tmp/plan.json 2>/dev/null',
    'cp ~/.dsh/orchestrator/runs/run-6bb3f7a1/run.json /tmp/plancheck-6bb3f7a1/run.json',
    "diff <(jq -r '.tasks[].key' /tmp/plancheck-6bb3f7a1/run.json) docs/plans/PLAN-publish-readiness.md",
  ]) assert.equal(bashViolation(command, scopes), undefined, command)
})

await test('design guard still blocks executable or unknown scratch files in /tmp', () => {
  for (const [command, expected] of [
    ['echo "x" > /tmp/probe.js', /redirection writes outside/],
    ['printf x | tee /tmp/probe.py', /redirection\/tee writes outside/],
    ["sed -i '' 's/a/b/' /tmp/probe.sh", /sed -i target .*outside the allowed write scopes/],
    ['rm -f /tmp/probe.js', /rm target .*outside the allowed write scopes/],
    ['echo x > /tmp/fu', /redirection writes outside/],
  ] as [string, RegExp][]) {
    const problem = bashViolation(command, scopes)
    assert.ok(problem !== undefined, 'must block: ' + command)
    assert.match(problem, expected, command + ' -> ' + problem)
  }
})

await test('role guard allows write tool to /tmp data JSON at design stages but blocks executable scratch', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-scratch-data-'))
  try {
    const guard = createRoleGuard({ roleId: 'teamlead', stage: 'planning', taskScopes: scopes, hasQa: true, cwd: root, enabled: true })
    const writeEvent = (file: string): AgentTraceEvent => ({ kind: 'tool_call', toolName: 'write', arguments: JSON.stringify({ file_path: file }) })
    guard.onTrace(writeEvent('/tmp/fu.json'))
    assert.equal(guard.signal.aborted, false, 'temp data JSON in /tmp is allowed at planning')
    const blocked = createRoleGuard({ roleId: 'teamlead', stage: 'planning', taskScopes: scopes, hasQa: true, cwd: root, enabled: true })
    blocked.onTrace(writeEvent('/tmp/probe.js'))
    assert.equal(blocked.signal.aborted, true, 'executable scratch in /tmp stays blocked at planning')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
