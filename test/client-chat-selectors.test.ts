/** Pure chat view-model selectors (extracted from ChatPanel): overview, revision view, roles, busy state. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ArtifactRevision, ChatTurn, OrchestratorState, Run, Task } from '../src/core/types.ts'
import { deriveChatLeadView, deriveChatOverview, leadTitleFor, roleNameFor } from '../src/client/chat/chat-selectors.ts'
import { buildInitialState } from '../preview/mock-data.ts'

const NOW = 1797790000000

function baseState(): OrchestratorState {
  return buildInitialState(NOW)
}

function run(overrides: Partial<Run>): Run {
  const base = baseState().runs[0]
  assert.ok(base)
  return { ...base, ...overrides }
}

function firstTask(state: OrchestratorState): Task {
  const task = state.runs[0]?.tasks[0]
  assert.ok(task)
  return task
}

function firstRun(state: OrchestratorState): Run {
  const first = state.runs[0]
  assert.ok(first)
  return first
}

function turn(runId: string): ChatTurn {
  return { id: 'turn-1', roleId: 'teamlead', text: 'Explain closures', runId, mode: 'live', createdAt: new Date(NOW).toISOString() }
}

await test('leadTitleFor/roleNameFor localize the teamlead and map routing roles to display titles', () => {
  const state = baseState()
  assert.equal(leadTitleFor(state, 'ru'), 'Тимлид')
  assert.equal(leadTitleFor(state, 'en'), state.roles.find(role => role.id === 'teamlead')?.title ?? 'Team Lead')
  assert.equal(roleNameFor(state, 'teamlead', 'Тимлид'), 'Тимлид')
  assert.notEqual(roleNameFor(state, 'reviewer', 'Тимлид'), 'reviewer')
  assert.equal(roleNameFor(state, 'unknown-role', 'Тимлид'), 'unknown-role')
})

await test('deriveChatOverview: turns, existing run shortcut, busy flag and revision progress', () => {
  const base = baseState()
  const active = run({ id: 'run-a', status: 'running', tasks: [{ ...firstTask(base), status: 'in_progress' }] })
  const state: OrchestratorState = { ...base, runs: [active], chat: [turn('run-a')], activeRunId: 'run-a', chatSessions: [{ id: 's1', title: '', createdAt: '', updatedAt: '', turnCount: 1 }] }
  const overview = deriveChatOverview(state, 'ru')
  assert.equal(overview.turns.length, 1)
  assert.equal(overview.leadTitle, 'Тимлид')
  assert.equal(overview.existingRun?.id, 'run-a')
  assert.equal(overview.busy, true)
  assert.equal(overview.lastViewRun?.id, 'run-a')
  assert.match(overview.lastProgress, /^in_progress:running:/)

  const multi: OrchestratorState = { ...state, chatSessions: [{ id: 's1', title: 'A', createdAt: '', updatedAt: '', turnCount: 1 }, { id: 's2', title: 'B', createdAt: '', updatedAt: '', turnCount: 0 }] }
  assert.equal(deriveChatOverview(multi, 'ru').existingRun, undefined, 'multi-session chat hides the existing-run shortcut card')
})

await test('deriveChatLeadView: completed run exposes artifact, playbook, roles, stats; unknown run degrades', () => {
  const base = baseState()
  const completed = run({ id: 'run-done', status: 'completed', artifact: { summary: 'Done', content: '# Article' }, routing: { ...firstRun(base).routing, roleIds: ['researcher', 'researcher-reviewer'] } })
  const state: OrchestratorState = { ...base, runs: [completed] }
  const view = deriveChatLeadView(state, turn('run-done'), 'Тимлид')
  assert.equal(view.run?.id, 'run-done')
  assert.equal(view.viewRun?.id, 'run-done')
  assert.equal(view.running, false)
  assert.equal(view.isRevisionView, false)
  assert.equal(view.artifactRun?.id, 'run-done')
  assert.equal(view.playbookTitle.length > 0, true)
  assert.match(view.roles, /Researcher/)
  assert.equal(view.stats.total, completed.tasks.length)
  assert.equal(deriveChatLeadView(state, turn('missing'), 'Тимлид').run, undefined)
})

await test('deriveChatLeadView: an active revision run overrides the source run in the chat bubble', () => {
  const base = baseState()
  const sourceTask = base.runs[0]?.tasks[0]
  assert.ok(sourceTask)
  const revision: ArtifactRevision = {
    id: 'rev-1', sourceRunId: 'run-src', revisionRunId: 'run-rev', comments: [], createdAt: new Date(NOW).toISOString(),
    status: 'running', planSource: 'heuristic', plannedRoleId: 'researcher', plannedSkillIds: ['research'], planRationale: 'fix terms', taskTitle: 'Revise article',
  }
  const source = run({ id: 'run-src', status: 'completed', artifact: { summary: 'Old', content: 'Old article' }, artifactRevisions: [revision] })
  const revisionRun = run({ id: 'run-rev', status: 'running', tasks: [{ ...sourceTask, status: 'in_progress', title: 'Revise article' }] })
  const state: OrchestratorState = { ...base, runs: [source, revisionRun] }
  const view = deriveChatLeadView(state, turn('run-src'), 'Тимлид')
  assert.equal(view.run?.id, 'run-src')
  assert.equal(view.viewRun?.id, 'run-rev')
  assert.equal(view.isRevisionView, true)
  assert.equal(view.running, true)
  assert.equal(view.artifactRun, undefined, 'revision run has no artifact yet')
  assert.equal(view.currentTask?.title, 'Revise article')
  assert.equal(view.latestRevision?.id, 'rev-1')
  assert.equal(view.revisions.length, 1)
})
