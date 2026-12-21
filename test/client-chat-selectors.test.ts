/** Pure chat view-model selectors: active run thread, draft, full current team, comments and lead view. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ArtifactRevision, ChatSessionSummary, ChatTurn, OrchestratorState, Run, Task } from '../src/core/types.ts'
import { deriveChatLeadView, deriveChatOverview, leadTitleFor, roleNameFor, teamRoleIds, teamRoleNames } from '../src/client/chat/chat-selectors.ts'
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

function turn(runId: string, kind: ChatTurn['kind'] = 'request', text = 'Explain closures'): ChatTurn {
  return { id: 'turn-1', roleId: 'teamlead', text, runId, mode: 'live', createdAt: new Date(NOW).toISOString(), kind }
}

function session(runId?: string, id = 's1'): ChatSessionSummary {
  return { id, title: 'Чат', createdAt: '', updatedAt: '', turnCount: 0, ...(runId !== undefined ? { runId } : {}) }
}

await test('leadTitleFor/roleNameFor/teamRoleIds: team aggregation is the entire current enabled team, lead first', () => {
  const state = baseState()
  assert.equal(leadTitleFor(state, 'ru'), 'Тимлид')
  assert.equal(leadTitleFor(state, 'en'), state.roles.find(role => role.id === 'teamlead')?.title ?? 'Team Lead')
  assert.equal(roleNameFor(state, 'teamlead', 'Тимлид'), 'Тимлид')
  assert.notEqual(roleNameFor(state, 'reviewer', 'Тимлид'), 'reviewer')
  assert.equal(roleNameFor(state, 'unknown-role', 'Тимлид'), 'unknown-role')
  const ids = teamRoleIds(state)
  assert.equal(ids[0], 'teamlead', 'lead comes first')
  const enabled = state.roles.filter(role => role.enabled).map(role => role.id)
  assert.deepEqual([...ids].sort(), [...enabled].sort(), 'every enabled team role is included regardless of run routing')
  const names = teamRoleNames(state, 'Тимлид')
  for (const role of state.roles.filter(item => item.enabled)) assert.ok(role.id === 'teamlead' || names.includes(role.title) || names.includes(role.id), role.id)
})

await test('deriveChatOverview: bound running thread exposes run, request, comments and busy; a draft has no run', () => {
  const base = baseState()
  const active = run({ id: 'run-a', status: 'running', tasks: [{ ...firstTask(base), status: 'in_progress' }] })
  const bound: OrchestratorState = {
    ...base, runs: [active], activeRunId: 'run-a',
    chat: [turn('run-a'), turn('run-a', 'comment', 'Check the tests')],
    chatSessions: [session('run-a')], activeChatSessionId: 's1',
  }
  const overview = deriveChatOverview(bound, 'ru')
  assert.equal(overview.run?.id, 'run-a')
  assert.equal(overview.draft, false)
  assert.equal(overview.busy, true)
  assert.equal(overview.request?.text, 'Explain closures')
  assert.deepEqual(overview.comments.map(item => item.text), ['Check the tests'])
  assert.equal(overview.existingRun, undefined, 'no existing-run shortcut inside a bound thread')
  assert.match(overview.lastProgress, /^in_progress:running/)

  const draft: OrchestratorState = { ...base, runs: [active], activeRunId: 'run-a', chat: [], chatSessions: [session(undefined, 'draft')], activeChatSessionId: 'draft' }
  const draftOverview = deriveChatOverview(draft, 'ru')
  assert.equal(draftOverview.run, undefined)
  assert.equal(draftOverview.draft, true)
  assert.equal(draftOverview.busy, false)
  assert.equal(draftOverview.existingRun?.id, 'run-a', 'draft offers a shortcut to the current run')
})

await test('deriveChatLeadView: completed run exposes artifact, full team roles, stats and comments', () => {
  const base = baseState()
  const completed = run({ id: 'run-done', status: 'completed', artifact: { summary: 'Done', content: '# Article' } })
  const state: OrchestratorState = { ...base, runs: [completed] }
  const view = deriveChatLeadView(state, completed, 'Тимлид', ['Please keep it short'])
  assert.equal(view.run.id, 'run-done')
  assert.equal(view.running, false)
  assert.equal(view.isRevisionView, false)
  assert.equal(view.artifactRun?.id, 'run-done')
  assert.equal(view.playbookTitle.length > 0, true)
  assert.equal(view.roles, teamRoleNames(state, 'Тимлид'), 'chat bubble shows the whole current team')
  assert.deepEqual(view.comments, ['Please keep it short'])
  assert.equal(view.stats.total, completed.tasks.length)
})

await test('deriveChatLeadView: the source run lists revisions; a revision run shows its own revision view, not the source view', () => {
  const base = baseState()
  const sourceTask = base.runs[0]?.tasks[0]
  assert.ok(sourceTask)
  const revision: ArtifactRevision = {
    id: 'rev-1', sourceRunId: 'run-src', revisionRunId: 'run-rev', comments: [], createdAt: new Date(NOW).toISOString(),
    status: 'running', planSource: 'heuristic', plannedRoleId: 'researcher', plannedSkillIds: ['research'], planRationale: 'fix terms', taskTitle: 'Revise article',
  }
  const source = run({ id: 'run-src', status: 'completed', artifact: { summary: 'Old', content: 'Old article' }, artifactRevisions: [revision] })
  const revisionRun = run({ id: 'run-rev', revisionOf: 'run-src', status: 'running', tasks: [{ ...sourceTask, status: 'in_progress', title: 'Revise article' }] })
  const state: OrchestratorState = { ...base, runs: [source, revisionRun] }
  const sourceView = deriveChatLeadView(state, source, 'Тимлид')
  assert.equal(sourceView.run.id, 'run-src')
  assert.equal(sourceView.isRevisionView, false, 'the selected source run keeps its own view')
  assert.equal(sourceView.artifactRun?.id, 'run-src')
  assert.equal(sourceView.running, false)
  assert.equal(sourceView.latestRevision?.id, 'rev-1')
  assert.equal(sourceView.revisions.length, 1)
  const revisionView = deriveChatLeadView(state, revisionRun, 'Тимлид')
  assert.equal(revisionView.run.id, 'run-rev')
  assert.equal(revisionView.running, true)
  assert.equal(revisionView.currentTask?.title, 'Revise article')
  assert.equal(revisionView.isRevisionView, true, 'revision run shows the revision view')
  assert.equal(revisionView.artifactRun, undefined, 'revision run has no artifact yet')
  assert.equal(revisionView.latestRevision?.id, 'rev-1', 'revision run links to its own revision record')
  assert.equal(revisionView.revisions.length, 1)
})

await test('deriveChatLeadView: a completed revision run exposes its own new artifact and the revision metadata', () => {
  const base = baseState()
  const sourceTask = base.runs[0]?.tasks[0]
  assert.ok(sourceTask)
  const revision: ArtifactRevision = {
    id: 'rev-1', sourceRunId: 'run-src', revisionRunId: 'run-rev', comments: [], createdAt: new Date(NOW).toISOString(),
    status: 'completed', planSource: 'heuristic', plannedRoleId: 'researcher', plannedSkillIds: ['research'], planRationale: 'fix terms', taskTitle: 'Revise article',
  }
  const source = run({ id: 'run-src', status: 'completed', artifact: { summary: 'Old', content: 'Old article' }, artifactRevisions: [revision] })
  const revisionRun = run({ id: 'run-rev', revisionOf: 'run-src', status: 'completed', artifact: { summary: 'New', content: 'New article' }, tasks: [{ ...sourceTask, status: 'done', title: 'Revise article' }] })
  const state: OrchestratorState = { ...base, runs: [source, revisionRun] }
  const view = deriveChatLeadView(state, revisionRun, 'Тимлид')
  assert.equal(view.isRevisionView, true)
  assert.equal(view.running, false)
  assert.equal(view.artifactRun?.id, 'run-rev', 'the new revision artifact wins over the source artifact')
  assert.equal(view.artifactRun?.artifact?.summary, 'New')
  assert.equal(view.latestRevision?.id, 'rev-1')
  const sourceView = deriveChatLeadView(state, source, 'Тимлид')
  assert.equal(sourceView.isRevisionView, false)
  assert.equal(sourceView.artifactRun?.id, 'run-src')
})
