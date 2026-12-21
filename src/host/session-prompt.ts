/**
 * DSH session integration: contributes a global system-prompt policy so every
 * ordinary DSH session (not only the orchestrator canvas/chat) knows to delegate
 * substantial work to the orchestrator tools and how to do it safely.
 */
export const ORCHESTRATOR_SESSION_SECTION_NAME = 'orchestrator:session-policy'
export const ORCHESTRATOR_SESSION_SECTION_ORDER = 2850

export const ORCHESTRATOR_SESSION_GUIDANCE = [
  '## DSH Orchestrator delegation',
  'This deployment includes the DSH Orchestrator plugin. For substantial multi-step work (coding, fullstack, design, bugfix, research, reviews, or authoring a skill/role/tool), prefer the `orchestrator_run` tool over doing every step yourself: it starts a teamlead-led pipeline with expert DSH subagents, mandatory independent review, evidence checks and a final gate, and blocks until the run completes or needs human attention. Use plain tools for trivial lookups, small edits or quick questions.',
  '- `orchestrator_run({request, playbookId?, mode?, cwd?, leadProvider?, leadModel?, humanGate?})`: `mode` `live` (default) uses real DSH subagents; `demo` is a deterministic simulation. Passing `leadProvider` + `leadModel` pins the teamlead model for this run only (for a local neural run use a catalog provider such as `qwen-tailscale` or `qwen-station`); omit both to use the Team Lead role model. `cwd` defaults to the current session workspace. Coder runs in a clean git repo on main/master deliver small PRs (max 5 files, max 300 changed lines per file), reviewed/tested and prepared for merge; humanGate defaults to true (human review + approve/merge), humanGate:false is a full-access-style opt-out that auto-merges PRs after tests/reviews and completes without human approval.',
  '- Explicit playbooks: `skill_review` (teamlead evaluates a skill), `role_design` (teamlead adds a team member with skills/models/competencies), `tool_pr` (teamlead drafts a DSH tool; the host opens a human-gated pull request and NEVER merges it — a human reviews and merges). Other playbooks: quick_answer, research, design, bugfix, coding, fullstack, review_only.',
  '- After the run returns, integrate its artifact, verdict and findings into your answer, cite the run id and do not claim more than the run verified. Use `orchestrator_status` to inspect tasks/reviews and `orchestrator_cancel` to cancel. If the status is `needs_human`, report the blocking reason and do not claim completion.',
  '- Only the root session agent may call `orchestrator_run`; subagents and child agents must not start nested orchestrator runs — the host also rejects calls from any agent whose session header has `delegationDepth > 0`. Never claim that a tool PR is merged: only a human merges it. The orchestrator canvas (sidebar) shows the board, team, skills and the teamlead chat.',
].join('\n')

export interface SessionPromptSection {
  name: string
  order: number
  text: string
  interpolate?: boolean
}

export interface SessionPromptRegistry {
  section(section: SessionPromptSection): () => void
}

/**
 * Register the orchestrator policy as a host-global prompt section. Returns a
 * disposer, or undefined when the deployment has no systemPrompt service.
 */
export function registerOrchestratorSessionPrompt(ctx: unknown): (() => void) | undefined {
  // Use the optional service lookup: Cordis throws on direct access to a service that
  // was not declared in `static inject`, and the prompt registry is optional outside agent profiles.
  const getter = (ctx as { get?: (name: string) => unknown } | null)?.get
  if (typeof getter !== 'function') return undefined
  const registry = getter.call(ctx, 'systemPrompt') as Partial<SessionPromptRegistry> | null | undefined
  if (registry === undefined || registry === null || typeof registry.section !== 'function') return undefined
  return registry.section({
    name: ORCHESTRATOR_SESSION_SECTION_NAME,
    order: ORCHESTRATOR_SESSION_SECTION_ORDER,
    text: ORCHESTRATOR_SESSION_GUIDANCE,
    interpolate: false,
  })
}
