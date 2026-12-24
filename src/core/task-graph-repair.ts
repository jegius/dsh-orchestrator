/** Repair dependency cycles in a task graph (reviewer follow-ups deferred onto their own downstream) and demote blocked ready tasks. */
import type { Run, Task } from './types.ts'

export interface TaskGraphRepair {
  removed: string[]
  demoted: string[]
}

interface FollowUpEdge {
  addedId: string
  sourceKey: string
}

function followUpEdges(run: Run): FollowUpEdge[] {
  const out: FollowUpEdge[] = []
  for (const event of run.events) {
    if (event.type !== 'task.added' || event.data?.['reviewerFollowup'] !== true) continue
    const from = event.data['from']
    if (event.taskId !== undefined && typeof from === 'string' && run.tasks.some(task => task.id === event.taskId)) out.push({ addedId: event.taskId, sourceKey: from })
  }
  return out
}

function preferredEdges(run: Run): Set<string> {
  const keyById = new Map(run.tasks.map(task => [task.id, task.key]))
  const out = new Set<string>()
  for (const edge of followUpEdges(run)) {
    const addedKey = keyById.get(edge.addedId)
    if (addedKey !== undefined) out.add(edge.sourceKey + '->' + addedKey)
  }
  return out
}

/** True when `fromId` transitively depends on `targetId` (so adding edge taskId→fromId would close a cycle). */
function dependsTransitively(run: Run, fromId: string, targetId: string): boolean {
  const seen = new Set<string>()
  const stack = [fromId]
  while (stack.length > 0) {
    const id = stack.pop() ?? ''
    if (id === targetId) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const dep of run.tasks.find(task => task.id === id)?.dependsOn ?? []) stack.push(dep)
  }
  return false
}

/** Original (non-follow-up) tasks downstream of a source task; reviewer follow-up edges must not point at them. */
function originalDownstream(run: Run, sourceId: string, added: ReadonlySet<string>): Set<string> {
  const out = new Set<string>()
  let grew = true
  while (grew) {
    grew = false
    for (const task of run.tasks) {
      if (task.id === sourceId || added.has(task.id) || out.has(task.id)) continue
      if (task.dependsOn.some(dep => dep === sourceId || out.has(dep))) { out.add(task.id); grew = true }
    }
  }
  return out
}

function badEdges(run: Run): Set<string> {
  const edges = followUpEdges(run)
  const added = new Set(edges.map(edge => edge.addedId))
  const keyById = new Map(run.tasks.map(task => [task.id, task.key]))
  const out = new Set<string>()
  for (const edge of edges) {
    const source = run.tasks.find(task => task.key === edge.sourceKey && !added.has(task.id))
    if (source === undefined) continue
    const downstream = originalDownstream(run, source.id, added)
    for (const task of run.tasks) {
      if (task.id !== edge.addedId && task.key !== edge.sourceKey) continue
      for (const depId of task.dependsOn) {
        if (depId === edge.addedId || !downstream.has(depId)) continue
        out.add(task.key + '->' + (keyById.get(depId) ?? depId))
      }
    }
  }
  return out
}

interface DropInput {
  run: Run
  mode: 'bad' | 'unprotected' | 'any'
  bad: ReadonlySet<string>
  preferred: ReadonlySet<string>
  removed: string[]
}

function skippedEdge(mode: DropInput['mode'], key: string, bad: ReadonlySet<string>, preferred: ReadonlySet<string>): boolean {
  if (mode === 'bad') return !bad.has(key)
  if (mode === 'unprotected') return bad.has(key) || preferred.has(key)
  return false
}

function dropCycleEdges(input: DropInput): boolean {
  const { run, mode, bad, preferred, removed } = input
  let changed = false
  for (const task of run.tasks) {
    for (const depId of task.dependsOn) {
      if (!dependsTransitively(run, depId, task.id)) continue
      const key = task.key + '->' + (run.tasks.find(candidate => candidate.id === depId)?.key ?? depId)
      if (skippedEdge(mode, key, bad, preferred)) continue
      task.dependsOn = task.dependsOn.filter(id => id !== depId)
      removed.push(key)
      changed = true
    }
  }
  return changed
}

function depsDone(run: Run, task: Task): boolean {
  return task.dependsOn.every(id => run.tasks.find(candidate => candidate.id === id)?.status === 'done')
}

/** Remove bad/reviewer-conflicting cycle edges first, then unprotected and finally any remaining cycle edge; demote ready tasks whose deps are not done. */
export function repairTaskGraph(run: Run): TaskGraphRepair {
  const removed: string[] = []
  const bad = badEdges(run)
  const preferred = preferredEdges(run)
  let changed = true
  while (changed) {
    changed = dropCycleEdges({ run, mode: 'bad', bad, preferred, removed })
    if (!changed) changed = dropCycleEdges({ run, mode: 'unprotected', bad, preferred, removed })
    if (!changed) changed = dropCycleEdges({ run, mode: 'any', bad, preferred, removed })
  }
  const demoted: string[] = []
  for (const task of run.tasks) {
    if (task.status === 'ready' && !depsDone(run, task)) { task.status = 'backlog'; demoted.push(task.key) }
  }
  return { removed, demoted }
}
