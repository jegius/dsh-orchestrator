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
import type { CreateRunRequest as CreateRunInput } from '../core/protocol.ts'
import type { OrchestratorService } from './service.ts'
import { loadCommunityTools } from './community-tools.ts'
import { registerOrchestratorSessionPrompt } from './session-prompt.ts'
import { buildLookupInfoTool } from './lookup-tool.ts'

const RUN_STATUSES: RunStatus[] = ['planning', 'running', 'needs_human', 'completed', 'failed', 'cancelled']
const TASK_STATUSES: TaskStatus[] = ['backlog', 'ready', 'in_progress', 'in_review', 'changes_requested', 'blocked', 'done', 'failed', 'cancelled']

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

/** Delegation depth of the calling agent (0/undefined for the root session; >0 for subagents). */
function delegationDepthOf(agent: unknown): number {
  if (agent === null || typeof agent !== 'object') return 0
  const session = (agent as { session?: unknown }).session
  if (session === null || typeof session !== 'object') return 0
  const header = (session as { header?: unknown }).header
  if (header === null || typeof header !== 'object') return 0
  const depth = (header as { delegationDepth?: unknown }).delegationDepth
  return typeof depth === 'number' && Number.isSafeInteger(depth) && depth > 0 ? depth : 0
}

function reviewCount(run: Run): number {
  return run.tasks.reduce((total, task) => total + task.reviews.length, 0) + (run.finalReviewRecord ? 1 : 0)
}

function summaryText(run: Run): string {
  const done = run.tasks.filter(task => task.status === 'done').length
  const humanGate = run.delivery?.humanGateStatus === 'pending' || run.delivery?.humanGateStatus === 'merge_failed'
  const artifact = humanGate ? (run.statusReason ?? 'Human gate pending') : (run.artifact?.summary ?? run.statusReason ?? 'No artifact was produced.')
  return clip(artifact, 1800) + ' [' + done + '/' + run.tasks.length + ' tasks done, ' + reviewCount(run) + ' review rounds]'
}

export interface OrchestratorRunToolArgs {
  request: string
  playbookId?: string
  mode?: 'live' | 'demo'
  cwd?: string
  leadProvider?: string
  leadModel?: string
  /** Human gate for small PRs; false = opt out (auto-merge after tests/reviews), like full access. */
  humanGate?: boolean
}

function trimmed(value: string | undefined): string | undefined {
  const text = value?.trim()
  return text === undefined || text === '' ? undefined : text
}

function leadOverride(args: OrchestratorRunToolArgs): { provider: string; model: string } | undefined {
  const provider = args.leadProvider?.trim()
  const model = args.leadModel?.trim()
  if ((provider === undefined) !== (model === undefined)) throw new Error('leadProvider and leadModel must be provided together (or both omitted).')
  if (provider === undefined || model === undefined) return undefined
  if (provider === '' || model === '') throw new Error('leadProvider and leadModel must be non-empty when provided.')
  return { provider, model }
}

/** Pure mapping from model-facing tool args to createRun input (unit-testable). */
export function buildOrchestratorRunInput(args: OrchestratorRunToolArgs): CreateRunInput {
  const lead = leadOverride(args)
  const playbookId = trimmed(args.playbookId)
  const cwd = trimmed(args.cwd)
  return {
    request: args.request,
    ...(playbookId !== undefined ? { playbookId } : {}),
    ...(args.mode !== undefined ? { mode: args.mode } : {}),
    ...(cwd !== undefined ? { cwd } : {}),
    ...(lead !== undefined ? { overrides: { leadModel: lead } } : {}),
    ...(typeof args.humanGate === 'boolean' ? { humanGate: args.humanGate } : {}),
  }
}

export function registerOrchestratorTools(ctx: Context, service: OrchestratorService): void {
  ctx.tools.register(defineTool({
    name: 'orchestrator_run',
    description: 'Run the DSH Orchestrator: a self-validating multi-agent pipeline with a teamlead, expert DSH subagents, an independent reviewer gate on every task and a final gate. Prefer it in an ordinary DSH session for substantial multi-step work (coding, fullstack, design, bugfix, research, reviews) instead of doing every step inline; use plain tools for trivial lookups or small edits. Playbooks: auto (Jev/heuristic) or explicit quick_answer, research, design, bugfix, coding, fullstack, review_only, skill_review, role_design, tool_pr (tool_pr opens a human-gated PR and never merges). Blocks until the run completes or needs human attention and returns the run id, status, summary, tasks and review count. Live mode requires a calling agent and uses DSH subagents; demo is deterministic. leadProvider+leadModel pin the teamlead model for this run (any provider/model registered in the DSH catalog); cwd defaults to the current session workspace. Coder runs in a clean git repo deliver small PRs (max 5 files, max 300 changed lines per file); humanGate=false disables the human review gate and auto-merges PRs after tests/reviews.',
    parameters: {
      request: { type: 'string', required: true, description: 'The user request in full. Include relevant constraints, acceptance criteria and repository context the experts need.' },
      playbookId: { type: 'string', description: 'Optional explicit playbook: quick_answer, research, design, bugfix, coding, fullstack, review_only, skill_review, role_design, tool_pr. Omit to let Jev/heuristics route.' },
      mode: { type: 'string', enum: ['live', 'demo'], description: 'live (default): real DSH subagents and models. demo: deterministic simulation without models.' },
      cwd: { type: 'string', description: 'Optional working directory for the run; defaults to the current session workspace.' },
      leadProvider: { type: 'string', description: 'Optional teamlead model provider for this run only (a provider registered in the DSH catalogue). Requires leadModel.' },
      leadModel: { type: 'string', description: 'Optional teamlead model id for this run only (a model registered in the DSH catalogue). Requires leadProvider.' },
      humanGate: { type: 'boolean', description: 'Human review gate for small PRs (default true). false = full-access-style opt-out: PRs auto-merge into main after tests/reviews and the run completes without human approval.' },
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
      const depth = delegationDepthOf(exec.agent)
      if (depth > 0) {
        throw new Error('Nested orchestrator_run calls from subagents are not allowed (delegation depth ' + String(depth) + '). Only the root session agent may start a run.')
      }
      const mode = args.mode ?? 'live'
      if (mode === 'live' && !exec.agent) {
        throw new Error('orchestrator_run live mode requires a calling agent; use mode "demo" without one.')
      }
      const input = buildOrchestratorRunInput({ ...args, mode })
      const parent = mode === 'live' ? exec.agent : undefined
      const created = await service.createRun(input, parent !== undefined ? { parent } : {})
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
  ctx.tools.register(defineTool({
    name: 'ask_lead',
    description: 'Ask the teamlead to request missing information, access or a decision from the user who launched the pipeline. Use ONLY inside an orchestrator task and ONLY when you cannot finish without it (e.g., invalid/missing credentials such as gh auth 401, missing token/access, a required user decision or information not present in the repo). Do not use for questions you can answer from the workspace, and never ask the user to paste secrets: for credentials ask them to configure the environment (e.g., gh auth login, an env var) and reply done. After calling ask_lead, STOP immediately: do not continue, guess or produce an artifact; the teamlead will ask the user in chat and restart you with the answer.',
    parameters: {
      question: { type: 'string', required: true, description: 'One concise, specific question or action needed from the user (what exactly is missing and why it blocks the task).' },
      kind: { type: 'string', enum: ['credential', 'access', 'information', 'decision'], description: 'credential = token/login/API key; access = permissions/remote resource; information = facts/requirements/context; decision = choose an option.' },
      details: { type: 'string', description: 'Optional context: what was tried, the exact command/error, and what the user should do (e.g., gh auth login, export VAR=..., reply done).' },
      options: {
        type: 'array',
        description: 'Optional selectable answer choices for decision/information questions; rendered as a selector in chat. Put the recommended option first and set recommended: true (or append (Recommended)/(рекомендуется) to its label); the chosen label (or labels for multiSelect) is returned as the answer.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            label: { type: 'string', required: true },
            description: { type: 'string' },
            recommended: { type: 'boolean', description: 'Set true on the option you recommend (at most one; rendered with a «Рекомендуем» badge).' },
          },
        },
      },
      multiSelect: { type: 'boolean', description: 'Allow selecting several options (answer joins labels with ", "). Only used with options.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          requestId: { type: 'string', required: true },
          status: { type: 'string', required: true, enum: ['waiting'] },
          message: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: value.message }],
    },
    async execute(args, exec) {
      const agentId = exec.agent?.id
      if (agentId === undefined) throw new Error('ask_lead is only available to agents working inside an orchestrator task.')
      return service.askLead(agentId, { question: args.question, ...(args.kind !== undefined ? { kind: args.kind } : {}), ...(args.details !== undefined ? { details: args.details } : {}), ...(args.options !== undefined ? { options: args.options } : {}), ...(args.multiSelect !== undefined ? { multiSelect: args.multiSelect } : {}) })
    },
    presentCall: args => ({ card: 'generic', title: 'Ask the teamlead: ' + clip(args.question, 80), kind: 'other', rawInput: args }),
  }))
  // lookup_info: global (root + child sessions); no run state, no orchestrator task required (ADR R17).
  ctx.tools.register(buildLookupInfoTool())
  // Make ordinary DSH sessions aware of the orchestrator tools/policy (disposed on unload/HMR).
  ctx.effect(() => {
    const dispose = registerOrchestratorSessionPrompt(ctx)
    return () => { dispose?.() }
  })
  // Human-merged community tools (added via tool PRs) load dynamically after the built-ins.
  void loadCommunityTools(ctx, service)

}