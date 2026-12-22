/** Prompt context for planning/lead-review: existing task graph and previous-attempt failure (so agents do not parse run.json with interpreters). */
import type { Run, Task } from './types.ts'

function taskGraphLines(run: Run, task: Task): string[] {
  const lines = ['# Run task graph (existing tasks; align follow-up dependencies with these keys)']
  for (const candidate of run.tasks) {
    const deps = candidate.dependsOn.length > 0 ? ` · deps ${candidate.dependsOn.join(', ')}` : ''
    const current = candidate.id === task.id ? ' (this task)' : ''
    lines.push(`- ${candidate.key} — ${candidate.stage} · ${candidate.roleId} · ${candidate.status} · attempts ${String(candidate.attempts)}${deps}${current}`)
  }
  return lines
}

function failureLines(task: Task): string[] {
  const context = task.retryContext
  if (context === undefined || context.trim() === '') return []
  return ['# Previous attempt failure (avoid repeating it; use supported tools)', context]
}

/** Task graph for teamlead plans/lead reviews + the last failure for retried tasks. */
export function taskContextBlock(run: Run, task: Task): string[] {
  const lines = task.roleId === 'teamlead' ? taskGraphLines(run, task) : []
  const failure = failureLines(task)
  if (failure.length === 0) return lines
  if (lines.length > 0) lines.push('')
  return [...lines, ...failure]
}
