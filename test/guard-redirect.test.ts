/** Guard redirect: violation -> capable subagents + handoff, Jev decision with fallback, loop protection, documentation stage. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ADDABLE_STAGES, stageRoleAllowed, stageRule } from '../src/core/competencies.ts'
import { buildGuardJevPayload, buildGuardRedirectContext, planGuardRedirect, routeGuardDecision } from '../src/core/guard-redirect.ts'
import { effectiveAllowedScopes, isWriteAllowed } from '../src/core/write-guard.ts'
import { taskContextBlock } from '../src/core/task-context.ts'
import { submitArtifact } from '../src/core/run.ts'
import { redirectGuardViolation, MAX_GUARD_REDIRECTS_PER_RUN, type GuardRedirectDeps } from '../src/host/guard-redirect.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import type { RoleConfig, Run } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const roles: RoleConfig[] = BUILTIN_ROLES.map(role => ({ ...role }))
const README_MSG = 'role boundary violation: teamlead at stage planning — modified "README.md", outside its allowed scope (docs/plans/, notes/)'

function sourceRun(): Run { return codingRun('/tmp/guard-redirect') }

function redirectDeps(overrides: Partial<GuardRedirectDeps> = {}): { deps: GuardRedirectDeps; events: { type: string; message: string; data?: Record<string, unknown> }[]; persisted: () => number } {
  const run = overrides.run ?? sourceRun()
  const task = overrides.task ?? taskOf(run, 'plan')
  task.status = 'in_progress'
  const events: { type: string; message: string; data?: Record<string, unknown> }[] = []
  let persisted = 0
  const deps: GuardRedirectDeps = {
    run, task, roles, now: '2026-12-23T01:00:00.000Z', reason: 'Execution failed: ' + README_MSG,
    emit: (type, message, _id, data) => { events.push({ type, message, ...(data !== undefined ? { data } : {}) }) },
    persist: () => { persisted += 1; return Promise.resolve() },
    ...overrides,
  }
  return { deps, events, persisted: () => persisted }
}

await test('documentation stage: docs roles may own root docs; root config/code needs implementation; stage is addable and described', () => {
  assert.equal(ADDABLE_STAGES.has('documentation'), true)
  assert.ok(stageRule('documentation').length > 20)
  assert.equal(stageRoleAllowed('system-analyst', 'documentation'), true)
  assert.equal(stageRoleAllowed('backend-dev', 'documentation'), false)
  const docs = effectiveAllowedScopes({ roleId: 'system-analyst', stage: 'documentation', taskScopes: ['README.md', 'LICENSE', 'package.json', 'scripts/x.sh'], hasQa: true })
  assert.ok(docs !== undefined)
  assert.equal(isWriteAllowed('README.md', docs), true)
  assert.equal(isWriteAllowed('LICENSE', docs), true)
  assert.equal(isWriteAllowed('package.json', docs), false, 'root config is not allowed on the documentation (non-code) stage')
  assert.equal(isWriteAllowed('scripts/x.sh', docs), false)
})

await test('planGuardRedirect: README violation -> documentation subagents + handoff to system-analyst; Jev payload offers handoff/retry choices', () => {
  const run = sourceRun(); const plan = planGuardRedirect({ message: README_MSG, cwd: '/repo', roles, run, task: taskOf(run, 'plan') })
  assert.equal(plan.target, 'README.md')
  assert.equal(plan.handoff?.roleId, 'system-analyst')
  assert.equal(plan.handoff?.stage, 'documentation')
  assert.ok(plan.capable.some(role => role.roleId === 'solution-architect' && role.stage === 'documentation'))
  const payload = buildGuardJevPayload(run, taskOf(run, 'plan'), plan)
  const question = payload.questions[0]
  assert.ok(question?.choices?.includes('handoff:system-analyst:documentation'))
  assert.ok(question?.choices?.includes('retry'))
})

await test('Jev guard decision routing: handoff/retry/invalid fallback + agent prompt lists capable subagents and handoff', () => {
  const run = sourceRun()
  const plan = planGuardRedirect({ message: README_MSG, cwd: '/repo', roles, run, task: taskOf(run, 'plan') })
  const picked = routeGuardDecision({ guard_action: { choice: 'handoff:solution-architect:documentation', confidence: 0.9 } }, plan)
  assert.equal(picked.action, 'handoff')
  assert.equal(picked.handoff?.roleId, 'solution-architect')
  assert.equal(picked.capable[0]?.roleId, 'solution-architect')
  assert.equal(picked.routedBy, 'jev')
  const retry = routeGuardDecision({ guard_action: { choice: 'retry', confidence: 0.9 } }, plan)
  assert.equal(retry.action, 'retry')
  assert.equal(retry.handoff, undefined)
  const invalid = routeGuardDecision({ guard_action: { choice: 'nonsense', confidence: 0.9 } }, plan)
  assert.equal(invalid.routedBy, 'heuristic')
  assert.equal(invalid.handoff?.roleId, 'system-analyst')
  const context = buildGuardRedirectContext({ message: README_MSG, plan, handoff: { key: 'handoff-readme-md', roleId: 'system-analyst', stage: 'documentation', target: 'README.md', reused: false } })
  assert.match(context, /\[guard-redirect\]/)
  assert.match(context, /Subagents in this run that can perform this action/)
  assert.match(context, /system-analyst \(Team lead\)|system-analyst \(System analyst\)/)
  assert.match(context, /handoff task handoff-readme-md/)
  assert.match(context, /do NOT retry/i)
})

await test('planGuardRedirect: the violating role/stage is excluded from capable subagents (no self-handoff)', () => {
  const run = sourceRun(); const analyst = taskOf(run, 'analysis')
  const plan = planGuardRedirect({ message: 'role boundary violation: system-analyst at stage analysis — modified "README.md", outside its allowed scope (docs/analysis/)', cwd: '/repo', roles, run, task: analyst })
  assert.equal(plan.capable.some(role => role.roleId === 'system-analyst' && role.stage === 'analysis'), false)
  assert.equal(plan.handoff?.roleId, 'solution-architect')
  assert.equal(plan.handoff?.stage, 'documentation')
})

await test('planGuardRedirect: code/test/config targets map to implementation/tester; commands list capable roles or none for git writes', () => {
  const run = sourceRun(); const backend = taskOf(run, 'impl-backend')
  const client = planGuardRedirect({ message: 'role boundary violation: backend-dev at stage implementation — modified "src/client/App.tsx", outside its allowed scope (src/core/)', cwd: '/repo', roles, run, task: backend })
  assert.equal(client.target, 'src/client/App.tsx')
  assert.equal(client.handoff?.roleId, 'frontend-dev')
  assert.equal(client.handoff?.stage, 'implementation')
  const testFile = planGuardRedirect({ message: 'role boundary violation: backend-dev at stage implementation — modified "test/unit/app.test.ts", outside its allowed scope (src/core/)', cwd: '/repo', roles, run, task: backend })
  assert.equal(testFile.handoff?.roleId, 'tester')
  assert.equal(testFile.handoff?.stage, 'testing')
  const config = planGuardRedirect({ message: 'role boundary violation: system-analyst at stage analysis — modified "package.json", outside its allowed scope (docs/)', cwd: '/repo', roles, run, task: taskOf(run, 'analysis') })
  assert.equal(config.handoff?.roleId, 'backend-dev')
  assert.equal(config.handoff?.stage, 'implementation')
  const python = planGuardRedirect({ message: 'role boundary violation: teamlead at stage planning — bash was not allowed (command "python3" is not in the read-only allowlist): python3 -c 1', cwd: '/repo', roles, run, task: taskOf(run, 'plan') })
  assert.equal(python.target, undefined)
  assert.equal(python.handoff, undefined)
  assert.ok(python.capable.some(role => role.roleId === 'tester'))
  const gitWrite = planGuardRedirect({ message: 'role boundary violation: teamlead at stage planning — bash was not allowed (git write/mutating command): git commit -m x', cwd: '/repo', roles, run, task: taskOf(run, 'plan') })
  assert.equal(gitWrite.capable.length, 0, 'no subagent may run git writes; host owns delivery')
  const outside = planGuardRedirect({ message: 'role boundary violation: backend-dev at stage implementation — modified "/etc/passwd", outside its allowed scope', cwd: '/repo', roles, run, task: backend })
  assert.equal(outside.target, '/etc/passwd')
  assert.equal(outside.handoff, undefined)
  assert.equal(outside.capable.length, 0)
})

await test('redirectGuardViolation: retries the task, adds a handoff task, emits guard_redirect; prompt and context list capable subagents', async () => {
  const { deps, events, persisted } = redirectDeps()
  assert.equal(await redirectGuardViolation(deps), true)
  assert.equal(deps.task.status, 'ready')
  assert.equal(deps.task.guardRedirects, 1)
  assert.match(deps.task.retryContext ?? '', /\[guard-redirect\]/)
  assert.match(deps.task.retryContext ?? '', /system-analyst/)
  const handoff = deps.run.tasks.find(task => task.key.startsWith('handoff-'))
  assert.ok(handoff)
  assert.equal(handoff.roleId, 'system-analyst')
  assert.equal(handoff.stage, 'documentation')
  assert.deepEqual(handoff.writeScopes, ['README.md'])
  assert.deepEqual(handoff.dependsOn, [deps.task.id])
  assert.equal(handoff.status, 'backlog')
  assert.equal(events.some(event => event.type === 'task.guard_redirect'), true)
  assert.equal(events.some(event => event.type === 'task.added' && event.data?.['guardHandoff'] === true), true)
  assert.equal(events.some(event => event.type === 'task.blocked'), false)
  assert.equal(persisted(), 1)
  const prompt = taskContextBlock(deps.run, deps.task).join('\n')
  assert.match(prompt, /# Guard redirect from previous attempt/)
  assert.match(prompt, /Subagents in this run that can perform this action/)
})

await test('command violations: action/signature use the command text after ): so different commands are distinct and repeated ones match', () => {
  const run = sourceRun(); const planTask = taskOf(run, 'plan')
  const python = planGuardRedirect({ message: 'role boundary violation: teamlead at stage planning — bash was not allowed (command "python3" is not in the read-only allowlist ...): python3 -c 1', cwd: '/repo', roles, run, task: planTask })
  assert.equal(python.action, 'run blocked command: python3 -c 1')
  assert.match(python.signature, /python3 -c 1$/)
  const same = planGuardRedirect({ message: 'role boundary violation: teamlead at stage planning — bash was not allowed (command "python3" is not in the read-only allowlist ...): python3 -c 1', cwd: '/repo', roles, run, task: planTask })
  assert.equal(same.signature, python.signature, 'same command gives the same loop signature')
  const tests = planGuardRedirect({ message: 'role boundary violation: teamlead at stage planning — bash was not allowed (command "node" is not in the read-only allowlist ...): node scripts/check-architecture.mjs', cwd: '/repo', roles, run, task: planTask })
  assert.notEqual(tests.signature, python.signature, 'different blocked commands get different signatures')
  assert.equal(tests.action, 'run blocked command: node scripts/check-architecture.mjs')
  const context = buildGuardRedirectContext({ message: 'role boundary violation: teamlead at stage planning — bash was not allowed (command "node" is not in the read-only allowlist ...): node scripts/check-architecture.mjs', plan: tests })
  assert.match(context, /This is a command execution block, not a file write/)
})

await test('deadlock protection: same violation twice blocks; per-task/per-run budgets; handoff dedupe reuses the task', async () => {
  const same = redirectDeps()
  assert.equal(await redirectGuardViolation(same.deps), true)
  assert.equal(await redirectGuardViolation(same.deps), true)
  assert.equal(same.deps.task.status, 'blocked')
  assert.match(same.deps.task.blockedReason ?? '', /loop protection: the same role boundary violation repeated/)
  assert.equal(same.deps.run.tasks.filter(task => task.key.startsWith('handoff-')).length, 1, 'no duplicate handoff')
  assert.equal(same.events.some(event => event.type === 'task.blocked' && event.data?.['guardLoop'] === true), true)
  const perTask = redirectDeps()
  perTask.deps.task.guardRedirects = 3
  assert.equal(await redirectGuardViolation(perTask.deps), true)
  assert.equal(perTask.deps.task.status, 'blocked')
  assert.match(perTask.deps.task.blockedReason ?? '', /task plan reached 3 guard redirects \(max 3\)/)
  const perRun = redirectDeps()
  const other = taskOf(perRun.deps.run, 'analysis')
  other.guardRedirects = MAX_GUARD_REDIRECTS_PER_RUN
  assert.equal(await redirectGuardViolation(perRun.deps), true)
  assert.equal(perRun.deps.task.status, 'blocked')
  assert.match(perRun.deps.task.blockedReason ?? '', /run reached 6 guard redirects \(max 6\)/)
})

await test('handoff dedupe: a second violation on the same target reuses the pending handoff task (no duplicates)', async () => {
  const dedupe = redirectDeps()
  assert.equal(await redirectGuardViolation(dedupe.deps), true)
  const source = taskOf(dedupe.deps.run, 'analysis')
  source.status = 'in_progress'
  const second: GuardRedirectDeps = { ...dedupe.deps, task: source, reason: 'Execution failed: role boundary violation: system-analyst at stage analysis — cp target "README.md" is outside the allowed write scopes' }
  assert.equal(await redirectGuardViolation(second), true)
  assert.equal(dedupe.deps.run.tasks.filter(task => task.key.startsWith('handoff-')).length, 1, 'existing target handoff is reused')
  assert.equal(source.status, 'ready')
  assert.match(source.retryContext ?? '', /existing handoff task reused/)
})

await test('artifact submission resets guard redirect counters and stale guard retry context (fresh budget per review cycle)', async () => {
  const { deps } = redirectDeps()
  assert.equal(await redirectGuardViolation(deps), true)
  assert.equal(deps.task.guardRedirects, 1)
  deps.task.status = 'in_progress'
  submitArtifact(deps.run, deps.task.id, { summary: 'Plan ready' }, '2026-12-23T01:10:00.000Z')
  assert.equal(deps.task.status, 'in_review')
  assert.equal(deps.task.guardRedirects, 0, 'review revision starts with a fresh redirect budget')
  assert.deepEqual(deps.task.guardSignatures, [])
  assert.equal(deps.task.retryContext, undefined, 'stale guard retry context is cleared by artifact submission')
})

await test('Jev chooses the handoff role among capable subagents; failed/low-confidence Jev falls back to the heuristic owner', async () => {
  const picked = redirectDeps({ jev: { decidePayload: () => Promise.resolve({ answers: { guard_action: { choice: 'handoff:solution-architect:documentation', confidence: 0.93 } } }) } })
  assert.equal(await redirectGuardViolation(picked.deps), true)
  const handoff = picked.deps.run.tasks.find(task => task.key.startsWith('handoff-'))
  assert.equal(handoff?.roleId, 'solution-architect')
  assert.equal(picked.events.find(event => event.type === 'task.guard_redirect')?.data?.['routedBy'], 'jev')
  const failed = redirectDeps({ jev: { decidePayload: () => Promise.reject(new Error('jev down')) } })
  assert.equal(await redirectGuardViolation(failed.deps), true)
  assert.equal(failed.deps.run.tasks.find(task => task.key.startsWith('handoff-'))?.roleId, 'system-analyst')
  assert.equal(failed.events.find(event => event.type === 'task.guard_redirect')?.data?.['routedBy'], 'heuristic')
  const low = redirectDeps({ jev: { decidePayload: () => Promise.resolve({ answers: { guard_action: { choice: 'handoff:solution-architect:documentation', confidence: 0.2 } } }) } })
  assert.equal(await redirectGuardViolation(low.deps), true)
  assert.equal(low.deps.run.tasks.find(task => task.key.startsWith('handoff-'))?.roleId, 'system-analyst')
})
