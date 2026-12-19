/**
 * Model-facing orchestrator tools.
 *
 * 'orchestrator_run' blocks until the run reaches a terminal or needs-human
 * state, so the calling model receives one compact outcome instead of a noisy
 * stream of child notices. The canvas remains the primary UI; these tools make
 * the orchestrator usable from chat/headless profiles too.
 */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { Run, RunStatus, TaskStatus } from '../core/types.ts'
import type { OrchestratorService } from './service.ts'
import { loadCommunityTools } from './community-tools.ts'

const RUN_STATUSES: RunStatus[] = ['planning', 'running', 'needs_human', 'completed', 'failed', 'cancelled']
const TASK_STATUSES: TaskStatus[] = ['backlog', 'ready', 'in_progress', 'in_review', 'changes_requested', 'blocked', 'done', 'failed', 'cancelled']

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

function reviewCount(run: Run): number {
  return run.tasks.reduce((total, task) => total + task.reviews.length, 0) + (run.finalReviewRecord ? 1 : 0)
}

function summaryText(run: Run): string {
  const done = run.tasks.filter(task => task.status === 'done').length
  const artifact = run.artifact?.summary ?? run.statusReason ?? 'No artifact was produced.'
  return clip(artifact, 1800) + ' [' + done + '/' + run.tasks.length + ' tasks done, ' + reviewCount(run) + ' review rounds]'
}

export function registerOrchestratorTools(ctx: Context, service: OrchestratorService): void {
  ctx.tools.register(defineTool({
    name: 'orchestrator_run',
    description: 'Run a self-validating multi-agent pipeline for a request. The orchestrator routes to a playbook (quick_answer, research, design, bugfix, coding, fullstack, review_only), creates a task DAG, assigns expert roles, and forces every artifact through an independent reviewer gate before delivery. Blocks until the run completes or needs human attention. Use it for substantial multi-step work; use plain subagents for one trivial lookup. Returns the run id, status, summary and review count. Live mode requires a calling agent and uses DSH subagents; demo mode is a deterministic simulation for UI/UX checks.',
    parameters: {
      request: { type: 'string', required: true, description: 'The user request in full. Include relevant constraints, acceptance criteria and repository context the experts need.' },
      playbookId: { type: 'string', description: 'Optional explicit playbook override: quick_answer, research, design, bugfix, coding, fullstack or review_only. Omit to let Jev/heuristics route.' },
      mode: { type: 'string', enum: ['live', 'demo'], description: 'live (default): real DSH subagents and models. demo: deterministic simulation without models.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          runId: { type: 'string', required: true },
          status: { type: 'string', required: true, enum: RUN_STATUSES },
          playbookId: { type: 'string', required: true },
          summary: { type: 'string', required: true },
          taskCount: { type: 'integer', required: true },
          doneCount: { type: 'integer', required: true },
          reviewCount: { type: 'integer', required: true },
          artifact: { type: 'string' },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: 'Orchestrator run ' + value.runId + ' (' + value.playbookId + '): ' + value.status + '. ' + value.summary + '\nTasks: ' + value.doneCount + '/' + value.taskCount + ' done · ' + value.reviewCount + ' review rounds.'
          + (value.artifact ? '\n\nArtifact:\n' + value.artifact : ''),
      }],
    },
    async execute(args, exec) {
      const mode = args.mode ?? 'live'
      if (mode === 'live' && !exec.agent) {
        throw new Error('orchestrator_run live mode requires a calling agent; use mode "demo" without one.')
      }
      const created = await service.createRun({
        request: args.request,
        mode,
        ...(args.playbookId ? { playbookId: args.playbookId } : {}),
      }, { ...(mode === 'live' && exec.agent ? { parent: exec.agent } : {}) })
      const run = await service.waitForRun(created.run.id, exec.signal)
      const doneCount = run.tasks.filter(task => task.status === 'done').length
      return {
        runId: run.id,
        status: run.status,
        playbookId: run.playbookId,
        summary: summaryText(run),
        taskCount: run.tasks.length,
        doneCount,
        reviewCount: reviewCount(run),
        ...(run.artifact?.content ? { artifact: clip(run.artifact.content, 12_000) } : {}),
      }
    },
    presentCall: args => ({ card: 'generic', title: 'Run orchestrator: ' + clip(args.request, 80), kind: 'execute', rawInput: args }),
  }))

  ctx.tools.register(defineTool({
    name: 'orchestrator_status',
    description: 'Inspect the active or a specific orchestrator run: status, tasks, review rounds and blocking reasons. Read-only; does not start or resume work.',
    parameters: {
      runId: { type: 'string', description: 'Run id from orchestrator_run. Omit to inspect the most recent/active run.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          runId: { type: 'string', required: true },
          status: { type: 'string', required: true, enum: RUN_STATUSES },
          playbookId: { type: 'string', required: true },
          summary: { type: 'string', required: true },
          doneCount: { type: 'integer', required: true },
          taskCount: { type: 'integer', required: true },
          tasks: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                id: { type: 'string', required: true },
                key: { type: 'string', required: true },
                title: { type: 'string', required: true },
                status: { type: 'string', required: true, enum: TASK_STATUSES },
                roleId: { type: 'string', required: true },
                blockedReason: { type: 'string' },
              },
            },
          },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: 'Orchestrator run ' + value.runId + ': ' + value.status + ' (' + value.playbookId + '), ' + value.doneCount + '/' + value.taskCount + ' done.\n' + value.summary + '\n\nTasks:\n' + value.tasks.map(task => '- ' + task.key + ' [' + task.status + '] ' + task.title + ' — ' + task.roleId + (task.blockedReason ? ' · blocked: ' + clip(task.blockedReason, 180) : '')).join('\n'),
      }],
    },
    execute(args) {
      const run = args.runId ? service.getRun(args.runId) : service.getActiveRun()
      if (!run) throw new Error(args.runId ? 'Unknown orchestrator run: ' + args.runId : 'No orchestrator run exists yet.')
      const tasks = run.tasks.slice(0, 60).map(task => ({
        id: task.id,
        key: task.key,
        title: task.title,
        status: task.status,
        roleId: task.roleId,
        ...(task.blockedReason ? { blockedReason: clip(task.blockedReason, 400) } : {}),
      }))
      return Promise.resolve({
        runId: run.id,
        status: run.status,
        playbookId: run.playbookId,
        summary: summaryText(run),
        doneCount: run.tasks.filter(task => task.status === 'done').length,
        taskCount: run.tasks.length,
        tasks,
      })
    },
  }))

  ctx.tools.register(defineTool({
    name: 'orchestrator_cancel',
    description: 'Cancel an active orchestrator run (or the active run when runId is omitted). Already-committed task artifacts remain in the audit; in-flight workers are aborted.',
    parameters: {
      runId: { type: 'string', description: 'Run id to cancel. Omit to cancel the active run.' },
      reason: { type: 'string', description: 'Short reason recorded in the audit.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          runId: { type: 'string', required: true },
          status: { type: 'string', required: true, enum: RUN_STATUSES },
        },
      },
      render: (_args, value) => [{ type: 'text', text: 'Orchestrator run ' + value.runId + ' is now ' + value.status + '.' }],
    },
    async execute(args) {
      const run = args.runId ? service.getRun(args.runId) : service.getActiveRun()
      if (!run) throw new Error(args.runId ? 'Unknown orchestrator run: ' + args.runId : 'No orchestrator run exists yet.')
      const result = await service.runAction(run.id, { runId: run.id, action: 'cancel', ...(args.reason ? { reason: args.reason } : {}) })
      return { runId: result.run.id, status: result.run.status }
    },
  }))
  // Human-merged community tools (added via tool PRs) load dynamically after the built-ins.
  void loadCommunityTools(ctx, service)

}