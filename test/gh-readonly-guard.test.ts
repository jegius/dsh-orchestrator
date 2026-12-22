/** Design-stage read-only inspection for gh and common shell probes (env/command/printenv): no false positives, writes stay blocked. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AgentTraceEvent } from '../src/core/agent-trace.ts'
import { bashViolation, executionViolation } from '../src/core/execution-guard.ts'

const ALLOWED = [
  'gh issue list', 'gh issue list --state open --limit 50', 'gh issue list -R owner/repo', 'gh -R owner/repo issue list',
  'gh issue view 12', 'gh issue view 12 --comments', 'gh issue status', 'gh repo view', 'gh repo list', 'gh repo view --json nameWithOwner',
  'gh pr list', 'gh pr view 3', 'gh pr checks 3', 'gh pr diff 3', 'gh label list', 'gh milestone list',
  'gh search issues "rate limit"', 'gh search prs "fix"', 'gh release list', 'gh release view v1', 'gh run list', 'gh workflow list',
  'gh project list', 'gh project view 1', 'gh config get editor', 'gh config list', 'gh alias list', 'gh auth status',
  'gh api repos/owner/repo', 'gh api -X GET repos/owner/repo/issues', 'gh api --method GET repos/owner/repo', 'gh --version', 'gh issue create --help',
  'command -v git', 'command -v git jq gh', 'command -V git', 'printenv', 'printenv PATH', 'id', 'env', 'env -0', 'env FOO=bar',
]

const BLOCKED = [
  'gh issue create --title x', 'gh issue comment 1 -b x', 'gh issue close 1', 'gh issue edit 1 --title y', 'gh issue delete 1',
  'gh pr create', 'gh pr merge 1', 'gh pr comment 1 -b x', 'gh pr checkout 1', 'gh repo create', 'gh repo delete owner/repo',
  'gh release create v1', 'gh label create x', 'gh workflow run ci', 'gh run rerun 1', 'gh auth login', 'gh auth token', 'gh config set editor vim',
  'gh secret set X', 'gh alias set x y', 'gh extension install x', 'gh issue develop 1',
  'gh api -X POST repos/owner/repo/issues', 'gh api --method PATCH repos/owner/repo', 'gh api repos/owner/repo -f title=x', 'gh api graphql -f query=x', 'gh api graphql',
  'gh unknown', 'env node -e 1', 'command node -e 1', 'command -p node -e 1',
]

await test('read-only gh inspection and env/command/printenv probes are allowed at design stages', () => {
  for (const command of ALLOWED) assert.equal(bashViolation(command), undefined, command)
})

await test('mutating gh commands, gh api writes, env command execution and non-probe command are blocked', () => {
  for (const command of BLOCKED) {
    const problem = bashViolation(command)
    assert.ok(problem !== undefined, 'must block: ' + command)
    assert.match(problem, /gh |env |command "/, command + ' → ' + problem)
  }
})

await test('planning trace: gh issue list and git/read-only probes pass executionViolation for teamlead', () => {
  for (const command of ['gh issue list', 'gh repo view', 'command -v gh', 'git branch -vv && git remote -v']) {
    const event = { id: 't1', kind: 'tool_call' as const, at: '2026-12-22T20:36:54.000Z', stage: 'author' as const, roleId: 'teamlead', toolName: 'bash', arguments: JSON.stringify({ command }) }
    assert.equal(executionViolation(event, 'planning', []), undefined, command)
  }
  const write = { id: 't1', kind: 'tool_call' as const, at: '2026-12-22T20:36:54.000Z', stage: 'author' as const, roleId: 'teamlead', toolName: 'bash', arguments: JSON.stringify({ command: 'gh pr merge 1' }) }
  assert.match(executionViolation(write, 'planning', []) ?? '', /gh write\/mutating/)
})

await test('GitHub backlog writes: plan/lead_review may create/edit/comment/close issues; analysis/architecture and PR/repo/api writes stay blocked', () => {
  const event = (command: string): AgentTraceEvent => ({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command }) })
  const backlog = [
    'gh issue create --title "Backlog: README" --body "..."',
    'gh issue create --title x --label backlog -R owner/repo',
    'gh issue edit 12 --add-label backlog',
    'gh issue comment 12 -b "planned"',
    'gh issue close 12',
    'gh issue reopen 12',
  ]
  for (const command of backlog) {
    assert.equal(executionViolation(event(command), 'planning', []), undefined, 'planning: ' + command)
    assert.equal(executionViolation(event(command), 'lead_review', []), undefined, 'lead_review: ' + command)
    assert.ok(bashViolation(command) !== undefined, 'bare bashViolation stays read-only: ' + command)
  }
  for (const stage of ['analysis', 'architecture']) {
    assert.match(executionViolation(event('gh issue create --title x'), stage, []) ?? '', /gh write\/mutating/, stage)
  }
  for (const command of ['gh pr create --title x', 'gh pr merge 1', 'gh repo delete owner/repo', 'gh release create v1', 'gh api -X POST repos/owner/repo/issues', 'gh issue delete 12']) {
    assert.ok(executionViolation(event(command), 'planning', []) !== undefined, 'blocked even at planning: ' + command)
  }
})
