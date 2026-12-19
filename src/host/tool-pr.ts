/**
 * Teamlead tool PR application: validates a completed tool_pr run and opens a
 * human-gated pull request against the plugin repository. It NEVER merges:
 * a human reviews the PR, CI verifies it and a human merges it; only after the
 * next build/release does the community tool get loaded.
 */
import type { Run } from '../core/types.ts'
import {
  TOOL_PR_PLAYBOOK_ID,
  toolPrDraftFromRun,
  validateToolPrDraft,
  type ToolPrDraft,
} from '../core/tool-pr.ts'
import { openPullRequest, repoPrConfigFromEnv, type RepoPrConfig } from './repo-pr.ts'

export interface ToolPrService {
  getRun(runId: string): Run | undefined
  saveRun(run: Run): Promise<void>
}

export interface ToolPrOutcome {
  status: 'created' | 'skipped' | 'already' | 'noop' | 'failed'
  url?: string
  reason?: string
}

export interface OpenToolPrOptions {
  config?: RepoPrConfig | undefined
  fetchImpl?: typeof fetch
  env?: Record<string, string | undefined>
}

interface RunEventRecord {
  type: string
  message: string
  summary: string
}

function branchFor(draft: ToolPrDraft, run: Run): string {
  const suffix = run.id.replace(/[^a-z0-9]/gi, '').slice(-8).toLowerCase() || 'run'
  return 'orchestrator/tool-' + draft.id + '-' + suffix
}

/** PR body with the mandatory human-review checklist; the host never merges. */
export function toolPrBody(draft: ToolPrDraft, run: Run): string {
  const files = draft.files.map(file => '- `' + file.path + '`').join('\n')
  return [
    '## Teamlead tool proposal: ' + draft.name,
    '',
    draft.description,
    '',
    '### Rationale',
    draft.rationale,
    '',
    '### Risk (teamlead estimate)',
    draft.risk,
    '',
    '### Files',
    files,
    '',
    '### Human gate (mandatory)',
    '- [ ] Human reviewed the code, tests and docs in this PR.',
    '- [ ] Human confirmed the tool is read-only/bounded and contains no secrets, network, process, filesystem or dynamic-execution access.',
    '- [ ] CI (`pnpm verify`) is green on this PR.',
    '- [ ] A human merges this PR and ships a release; the tool is loaded only after merge + rebuild.',
    '',
    'The orchestrator only opened this PR; it cannot merge it. Run: `' + run.id + '`.',
  ].join('\n')
}

function appendSummary(run: Run, note: string): void {
  run.artifact = run.artifact === undefined
    ? { summary: note, content: note }
    : { ...run.artifact, summary: run.artifact.summary + '\n\n' + note }
}

async function record(service: ToolPrService, run: Run, event: RunEventRecord): Promise<void> {
  const now = new Date().toISOString()
  run.eventSeq += 1
  run.events.push({ seq: run.eventSeq, runId: run.id, at: now, type: event.type, message: event.message })
  run.events = run.events.slice(-120)
  run.updatedAt = now
  appendSummary(run, event.summary)
  await service.saveRun(run)
}

function eligibility(run: Run | undefined): ToolPrOutcome | undefined {
  if (run === undefined) return { status: 'noop', reason: 'Unknown run.' }
  if (run.playbookId !== TOOL_PR_PLAYBOOK_ID) return { status: 'noop', reason: 'Run is not a tool_pr run.' }
  if (run.status !== 'completed' || run.finalReviewRecord?.verdict !== 'pass') return { status: 'noop', reason: 'Tool PR needs a completed run with a passed final gate.' }
  if (run.events.some(event => event.type === 'tool_pr.created')) return { status: 'already', reason: 'A tool PR was already created for this run.' }
  return undefined
}

type Preparation = { ok: true; draft: ToolPrDraft; config: RepoPrConfig } | { ok: false; outcome: ToolPrOutcome }

async function prepare(service: ToolPrService, run: Run, options: OpenToolPrOptions): Promise<Preparation> {
  const { draft } = toolPrDraftFromRun(run)
  if (draft === undefined) {
    await record(service, run, { type: 'tool_pr.invalid', message: 'Tool PR was not opened: the teamlead draft could not be parsed.', summary: 'Tool PR: draft is not parseable; no PR created.' })
    return { ok: false, outcome: { status: 'failed', reason: 'Tool draft could not be parsed.' } }
  }
  const errors = validateToolPrDraft(draft)
  if (errors.length > 0) {
    const reason = errors.join('; ')
    await record(service, run, { type: 'tool_pr.invalid', message: 'Tool PR was not opened: ' + reason, summary: 'Tool PR blocked by safety validation: ' + reason })
    return { ok: false, outcome: { status: 'failed', reason } }
  }
  const config = options.config ?? repoPrConfigFromEnv(options.env ?? process.env)
  if (config === undefined) {
    const reason = 'Repository PR target is not configured (set ORCHESTRATOR_REPO and GITHUB_TOKEN/GITVERSE_TOKEN).'
    await record(service, run, { type: 'tool_pr.skipped', message: 'Tool PR skipped: ' + reason, summary: 'Tool PR not opened: ' + reason })
    return { ok: false, outcome: { status: 'skipped', reason } }
  }
  return { ok: true, draft, config }
}

async function createPr(input: { service: ToolPrService; run: Run; draft: ToolPrDraft; config: RepoPrConfig; fetchImpl: typeof fetch | undefined }): Promise<ToolPrOutcome> {
  const { service, run, draft, config, fetchImpl } = input
  try {
    const opened = await openPullRequest(config, {
      title: 'feat(tool): ' + draft.name + ' (' + draft.id + ')',
      body: toolPrBody(draft, run),
      branch: branchFor(draft, run),
      files: draft.files,
    }, fetchImpl)
    const label = 'PR' + (opened.number !== undefined ? ' #' + String(opened.number) : '') + ': ' + opened.url
    await record(service, run, { type: 'tool_pr.created', message: label + ' — human review and merge required (the orchestrator never merges).', summary: 'Tool PR (human gate): ' + opened.url })
    return { status: 'created', url: opened.url }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await record(service, run, { type: 'tool_pr.failed', message: 'Tool PR creation failed: ' + message, summary: 'Tool PR creation failed: ' + message })
    return { status: 'failed', reason: message }
  }
}

/**
 * Open (or retry) the tool PR for a completed, verified tool_pr run.
 * Idempotent once a PR exists; skips when the repository is not configured.
 */
export async function openToolPrForRun(service: ToolPrService, runId: string, options: OpenToolPrOptions = {}): Promise<ToolPrOutcome> {
  const run = service.getRun(runId)
  const blocked = eligibility(run)
  if (blocked !== undefined || run === undefined) return blocked ?? { status: 'noop', reason: 'Unknown run.' }
  const ready = await prepare(service, run, options)
  if (!ready.ok) return ready.outcome
  return createPr({ service, run, draft: ready.draft, config: ready.config, fetchImpl: options.fetchImpl })
}
