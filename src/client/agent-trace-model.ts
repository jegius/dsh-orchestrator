/** Pure grouping for the per-task agent trace (author attempts and review rounds). */
import type { AgentTrace, AgentTraceEntry } from '../core/agent-trace.ts'
import type { Task } from '../core/types.ts'

export interface AgentTraceGroup {
  key: string
  stage: AgentTraceEntry['stage']
  roleId: string
  attempt: number | undefined
  round: number | undefined
  models: string[]
  entries: AgentTraceEntry[]
  reasoningCount: number
  toolCount: number
  incompleteCount: number
}

function groupKey(entry: AgentTraceEntry): string {
  const scope = entry.stage === 'review' ? 'r' + String(entry.round ?? 1) : 'a' + String(entry.attempt ?? 1)
  return entry.stage + ':' + entry.roleId + ':' + scope
}

function addToGroup(group: AgentTraceGroup, entry: AgentTraceEntry): void {
  group.entries.push(entry)
  if (entry.model !== undefined && entry.model !== '' && !group.models.includes(entry.model)) group.models.push(entry.model)
  if (entry.kind === 'reasoning') group.reasoningCount += 1
  if (entry.kind === 'tool_call' || entry.kind === 'tool_result') group.toolCount += 1
  if (entry.incomplete === true) group.incompleteCount += 1
}

/** Groups entries by stage + role + attempt/round, preserving first-seen order. */
export function traceGroups(entries: readonly AgentTraceEntry[]): AgentTraceGroup[] {
  const groups: AgentTraceGroup[] = []
  const byKey = new Map<string, AgentTraceGroup>()
  for (const entry of entries) {
    const key = groupKey(entry)
    let group = byKey.get(key)
    if (group === undefined) {
      group = {
        key,
        stage: entry.stage,
        roleId: entry.roleId,
        attempt: entry.attempt,
        round: entry.round,
        models: [],
        entries: [],
        reasoningCount: 0,
        toolCount: 0,
        incompleteCount: 0,
      }
      byKey.set(key, group)
      groups.push(group)
    }
    addToGroup(group, entry)
  }
  return groups
}

export function traceEntryCount(trace: AgentTrace | undefined): number {
  return trace?.entries.length ?? 0
}

export function taskHasTrace(task: Task): boolean {
  return traceEntryCount(task.agentTrace) > 0
}
