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
  const header = context.startsWith('[guard-redirect]')
    ? '# Guard redirect from previous attempt (you cannot perform the blocked action; use the listed capable subagents / handoff)'
    : context.startsWith('[artifact-rejected]')
      ? '# Incomplete artifact from previous attempt (you returned a progress note/monologue; continue working and submit the FULL deliverable)'
      : context.startsWith('[auto-retry]')
        ? '# Automatic retry after block (diagnose and fix the cause; fresh budgets apply)'
        : context.startsWith('[lead-triage]')
          ? '# Lead triage completed (follow the decomposition/guidance; do not repeat the stuck behavior)'
          : '# Previous attempt failure (avoid repeating it; use supported tools)'
  return [header, context]
}

function answerLines(task: Task): string[] {
  const input = task.inputAnswer
  if (input === undefined) return []
  return ['# Answer from the user (relayed by the teamlead)', 'Earlier request: ' + input.question, 'User answer: ' + input.answer]
}

/** Task graph for teamlead plans/lead reviews, the user's ask_lead answer and the last failure for retried tasks. */
export function taskContextBlock(run: Run, task: Task): string[] {
  const sections = [task.roleId === 'teamlead' ? taskGraphLines(run, task) : [], answerLines(task), failureLines(task)].filter(section => section.length > 0)
  return sections.flatMap((section, index) => index === 0 ? section : ['', ...section])
}
