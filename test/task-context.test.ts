/** Planning context: existing task graph + previous-attempt failure in prompts; design-stage JSON inspection guidance (jq/read; only read-only inline node -e is allowed). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildExpertPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { bashViolation } from '../src/core/execution-guard.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

function roleOf(id: string): (typeof BUILTIN_ROLES)[number] {
  const role = BUILTIN_ROLES.find(candidate => candidate.id === id)
  if (role === undefined) throw new Error('missing role ' + id)
  return role
}

await test('teamlead planning prompt includes the existing task graph and the previous attempt failure', () => {
  const run = codingRun('/tmp/plan-context')
  const plan = taskOf(run, 'plan')
  plan.attempts = 3
  plan.retryContext = 'Execution failed: role boundary violation: teamlead at stage planning — bash was not allowed (command "python3" is not in the read-only allowlist... for JSON use jq/cat/grep or the read tool)'
  const prompt = buildExpertPrompt({ run, task: plan, role: roleOf('teamlead'), skills: [] })
  assert.match(prompt, /# Run task graph \(existing tasks; align follow-up dependencies with these keys\)/)
  assert.match(prompt, /- plan — planning · teamlead · ready · attempts 3 \(this task\)/)
  assert.match(prompt, /- impl-backend — implementation · backend-dev · backlog/)
  assert.match(prompt, /# Previous attempt failure \(avoid repeating it; use supported tools\)/)
  assert.match(prompt, /for JSON use jq\/cat\/grep or the read tool/)
  assert.match(prompt, /Read-only inline node -e\/-p inspection .* is allowed ONLY without file writes, project requires\/imports, child processes or network; python\/python3 snippets and heredocs stay blocked/)
})

await test('non-teamlead prompts get the retry failure but no task graph; teamlead lead-review gets the graph', () => {
  const run = codingRun('/tmp/plan-context2')
  const frontend = taskOf(run, 'impl-backend')
  frontend.retryContext = 'previous failure details'
  const frontendPrompt = buildExpertPrompt({ run, task: frontend, role: roleOf('backend-dev'), skills: [] })
  assert.doesNotMatch(frontendPrompt, /# Run task graph/)
  assert.match(frontendPrompt, /# Previous attempt failure/)
  assert.match(frontendPrompt, /previous failure details/)
  const lead = taskOf(run, 'lead-review')
  const leadPrompt = buildExpertPrompt({ run, task: lead, role: roleOf('teamlead'), skills: [] })
  assert.match(leadPrompt, /# Run task graph/)
  assert.match(leadPrompt, /lead-review — lead_review · teamlead/)
  assert.doesNotMatch(leadPrompt, /# Previous attempt failure/)
})

await test('python snippets and code-writing node stay blocked; read-only inline node -e and jq are allowed for inspection', () => {
  for (const command of ["python3 - <<'PY'\nimport json\nprint(json.load(open('/tmp/x.json')))\nPY", "python3 -c 'import json; print(1)'", "node -e \"require('fs').writeFileSync('/tmp/x','1')\""]) {
    const problem = bashViolation(command)
    assert.ok(problem !== undefined, command)
    assert.match(problem, /for JSON use jq\/cat\/grep or the read tool/)
  }
  assert.equal(bashViolation("jq '.tasks[] | .key' /tmp/run.json"), undefined)
  assert.equal(bashViolation("node -e \"const fs=require('fs'); console.log(fs.readdirSync('docs').length)\""), undefined)
})
