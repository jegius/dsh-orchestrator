/** Prompt builders for experts, reviewers and the final delivery gate. Pure string assembly. */
import type { Artifact, Review, RoleConfig, Run, SkillRecord, Task } from './types.ts'
import { renderSkillBlock } from './skills.ts'
import { competencePromptBlock, finalGateBoundaryLines, reviewerBoundaryBlock, wholeAppFinalBlock, wholeAppReviewBlock } from './competencies.ts'
import { allowedScopesLabel, effectiveAllowedScopes } from './write-guard.ts'
import { prAuthorBlock, prReadinessBlock, prReviewBlock } from './delivery.ts'
import { finalEvidenceBlock, leadReviewEvidenceBlock } from './review-evidence.ts'
import { taskContextBlock } from './task-context.ts'
import { REVIEW_OUTPUT_SCHEMA } from './review-schema.ts'

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

function bullets(items: readonly string[]): string {
  return items.length === 0 ? '(none)' : items.map(item => '- ' + item).join('\n')
}

function artifactBlock(artifact: Artifact): string {
  const lines: string[] = []
  lines.push('Summary: ' + clip(artifact.summary, 2000))
  if (artifact.files && artifact.files.length > 0) lines.push('Files: ' + artifact.files.join(', '))
  if (artifact.links && artifact.links.length > 0) lines.push('Links: ' + artifact.links.join(', '))
  if (artifact.evidence && artifact.evidence.length > 0) {
    lines.push('Evidence:')
    for (const item of artifact.evidence) {
      lines.push('- [' + item.kind + '] ' + item.label + ': ' + clip(item.value, 1800) + (item.passed === undefined ? '' : ' (passed=' + item.passed + ')'))
    }
  }
  if (artifact.content) {
    lines.push('Content:')
    lines.push(clip(artifact.content, 12000))
  }
  return lines.join('\n')
}

function priorReviewsBlock(reviews: readonly Review[]): string {
  if (reviews.length === 0) return '(none)'
  const recent = reviews.slice(-3)
  return recent.map(review => {
    const findings = review.findings.length === 0
      ? 'no findings'
      : review.findings.map(finding => '[' + finding.severity + '/' + finding.category + '] ' + finding.title + ' — ' + clip(finding.evidence, 300) + (finding.requiredFix ? ' → fix: ' + clip(finding.requiredFix, 300) : '')).join('; ')
    return 'Round ' + review.round + ': ' + review.verdict + ' — ' + clip(review.summary, 400) + '\n  Findings: ' + findings
  }).join('\n')
}

function verificationRequirements(task: Task): string {
  const lines: string[] = []
  if (task.verification?.requireSources) lines.push('- Sources: every external factual claim must have a source URL/quote; a passed source/citation check is required.')
  if (task.verification?.requireDiff || task.producesCode) lines.push('- Code: inspect the actual files/diff; a passed check with test/typecheck/diff/file evidence is required.')
  for (const command of task.verification?.commands ?? []) {
    lines.push('- Verification command ' + command.name + ' (required=' + command.required + '): ' + command.command + '. The engine runs it and attaches a check named verify:' + command.name + '.')
  }
  if (lines.length === 0) lines.push('- At least one real verification check with evidence is required for a pass.')
  return lines.join('\n')
}

function hasQaTask(run: Run): boolean {
  return run.tasks.some(candidate => candidate.roleId === 'tester')
}

function allowedForTrace(run: Run, task: Task): string[] | undefined {
  return effectiveAllowedScopes({ roleId: task.roleId, stage: task.stage, taskScopes: task.writeScopes, hasQa: hasQaTask(run) })
}

/** Upstream artifacts handed over by previous stages (direct dependencies first), bounded to keep prompts usable. */
function handoffBlock(run: Run, task: Task): string[] {
  const direct = new Set(task.dependsOn)
  const upstream = run.tasks
    .filter(candidate => candidate.id !== task.id && candidate.status === 'done' && candidate.artifact !== undefined)
    .sort((a, b) => Number(direct.has(b.id)) - Number(direct.has(a.id)))
  if (upstream.length === 0) return ['(none) — you are the first stage; produce an artifact the next role can use without guessing.']
  const lines: string[] = []
  let budget = 14_000
  for (const dep of upstream.slice(0, 4)) {
    const artifact = dep.artifact
    if (artifact === undefined || budget <= 0) continue
    const body = clip(artifactBlock(artifact), Math.min(6_000, budget))
    budget -= body.length
    lines.push('### ' + dep.key + ' — ' + dep.title + ' (' + dep.roleId + ' · ' + dep.stage + ')')
    lines.push(body)
    lines.push('')
  }
  return lines
}

function userCommentsBlock(comments: readonly string[] | undefined): string[] {
  if (comments === undefined || comments.length === 0) return []
  return [
    '',
    '# User comments during the run',
    'The user sent these comments to the teamlead while the run was running; treat them as additional user instructions and address them in your work/review:',
    ...comments.map((comment, index) => String(index + 1) + '. ' + clip(comment, 2000)),
  ]
}

/** Build the prompt for an expert attempt, including revision context when retrying. */
export function buildExpertPrompt(input: {
  run: Run
  task: Task
  role: RoleConfig
  skills: readonly SkillRecord[]
  revisionFeedback?: string
  comments?: readonly string[]
}): string {
  const { run, task, role, skills } = input
  const lines: string[] = []
  lines.push('# Role: ' + role.title + ' (' + role.id + ')')
  lines.push(role.systemPrompt)
  lines.push('')
  lines.push(...competencePromptBlock(role.id, task.stage, allowedForTrace(run, task), run.delivery?.git))
  lines.push('')
  lines.push('# Run context', 'User request:')
  lines.push(clip(run.request, 6000))
  lines.push('')
  lines.push('Working directory: ' + (run.cwd ?? '(not set)'))
  lines.push('Playbook: ' + run.playbookId + ' · mode: ' + run.mode + ' · run: ' + run.id)
  lines.push(...userCommentsBlock(input.comments))
  lines.push('')
  lines.push('# Task: ' + task.key + ' — ' + task.title, 'Stage: ' + task.stage + ' · attempt: ' + task.attempts + ' · role: ' + task.roleId)
  lines.push('')
  lines.push(task.description)
  lines.push('')
  lines.push('# Handoff from previous stages (read; do not redo their work)', ...handoffBlock(run, task))
  lines.push('', ...taskContextBlock(run, task))
  const prBlock = prAuthorBlock(run, task)
  if (prBlock.length > 0) { lines.push(''); lines.push(...prBlock) }
  const evidenceBlock = leadReviewEvidenceBlock(run, task)
  if (evidenceBlock.length > 0) { lines.push(''); lines.push(...evidenceBlock) }
  lines.push('')
  lines.push('# Acceptance criteria (your artifact will be reviewed against each)')
  lines.push(bullets(task.acceptanceCriteria))
  const allowedScopes = allowedForTrace(run, task)
  lines.push('')
  lines.push('# Write scope (hard guard)')
  lines.push('Task write scopes: ' + (task.writeScopes.length > 0 ? task.writeScopes.join(', ') : '(role default)'))
  lines.push('Effective allowed writes: ' + allowedScopesLabel(allowedScopes))
  lines.push('Do not edit files outside the task write scope. Writes outside the effective scope abort the child and block the task as a role boundary violation (write/edit tool calls are stopped immediately; bash writes are caught by a workspace diff). Use /tmp for scratch; if a required change lies outside scope, state it in your artifact instead of silently widening the change.')
  const skillBlock = renderSkillBlock(skills)
  if (skillBlock) {
    lines.push('')
    lines.push('# Skills')
    lines.push(skillBlock)
  }
  if (input.revisionFeedback) {
    lines.push('')
    lines.push('# Revision required')
    if (task.artifact) {
      lines.push('Your previous attempt (for reference; fix it, do not start over blindly):')
      lines.push(clip(artifactBlock(task.artifact), 7000))
      lines.push('')
    }
    lines.push(input.revisionFeedback)
  } else if (task.reviews.length > 0) {
    lines.push('')
    lines.push('# Prior review context')
    lines.push(priorReviewsBlock(task.reviews))
  }
  lines.push('')
  lines.push('# Output requirements')
  lines.push('- Produce a complete, self-contained artifact for THIS task (answer, design, code changes, research synthesis, test evidence).')
  lines.push('- Actually perform the work in the working directory using your tools where relevant; do not claim checks or files that do not exist.')
  lines.push('- Verify your own work before answering: run or inspect relevant checks, re-read changed files and compare against every acceptance criterion.')
  lines.push('- Do not edit files outside the task write scope. Do not take destructive actions (deleting data, force-pushing, changing unrelated config). Do NOT rebuild the live plugin bundle in the linked repo: never run pnpm build / pnpm clean / scripts/build-client.mjs / raw tsc -p tsconfig.build.json emit while the plugin is loaded — writing lib/ triggers DSH HMR, closes the plugin UI and opens chat. Run pnpm verify (HMR-safe temp build), pnpm typecheck/lint/arch/test; for a real build use an isolated detached worktree/copy.')
  lines.push('- End with a concise "Result" section: what changed, files/links, commands run with outcomes, and anything skipped or uncertain.')
  lines.push('- Do only your role and stage (see Competence boundary): never take over another role\'s work. If something is outside your competence, state the handoff/blocker instead of doing it.')
  lines.push('- Teamlead plan/lead-review: follow the follow-up tasks contract when the task asks for it; every added task must stay inside the assignee\'s competence.')
  lines.push('- Your artifact must be complete enough for the next link of the chain: what you did, files/evidence, and what remains for the next role.')
  lines.push('- If you are blocked by missing credentials/access/information or a decision only the user can provide (e.g., gh auth invalid/MISSING token, no permission to a remote resource, ambiguous requirement), call ask_lead with a concise question, kind and details: do not guess, fabricate, or work around missing access. For credentials prefer asking the user to configure the environment (gh auth login, env var) and reply done; if they choose to provide a value/instruction in chat, use it only for the current action and never write secrets into artifacts, files or the final answer. When the user must choose between concrete options (kind=decision), pass options: [{label, description?, recommended?}] (and multiSelect: true for several) so the chat shows a selector; the chosen label(s) come back as the answer. When you recommend one option, put it first and set recommended: true on it (or append «(рекомендуется)» to its label); mark at most one option recommended. After ask_lead STOP immediately; the teamlead asks the user in chat and restarts you with the answer.', '- A fresh independent reviewer will inspect the artifact and evidence. Unsupported claims will be rejected.')
  return lines.join('\n')
}

/** Build the prompt for an independent task reviewer. */
export function buildReviewerPrompt(input: {
  run: Run
  task: Task
  artifact: Artifact
  role: RoleConfig
  skills: readonly SkillRecord[]
  priorReviews?: readonly Review[]
  round?: number
  comments?: readonly string[]
}): string {
  const { run, task, artifact, role, skills } = input
  const round = input.round ?? task.reviews.length + 1
  const lines: string[] = []
  lines.push('# Role: ' + role.title + ' (' + role.id + ') — independent reviewer')
  lines.push(role.systemPrompt)
  lines.push('')
  lines.push('You did not write this artifact. You do not trust its summary. Verify the claim that the task is complete; try to falsify it. Do not edit the artifact or implement fixes — return a verdict and actionable findings only.')
  lines.push('')
  lines.push('# Run context')
  lines.push('User request:')
  lines.push(clip(run.request, 5000))
  lines.push('Playbook: ' + run.playbookId + ' · working directory: ' + (run.cwd ?? '(not set)'))
  lines.push(...userCommentsBlock(input.comments))
  lines.push('')
  lines.push(...reviewerBoundaryBlock(task.roleId, task.stage, allowedForTrace(run, task), run.delivery?.git))
  lines.push('')
  lines.push(...wholeAppReviewBlock(run.delivery?.git))
  const prBlock = prReviewBlock(run, task)
  if (prBlock.length > 0) { lines.push(''); lines.push(...prBlock) }
  lines.push('')
  lines.push('# Task under review: ' + task.key + ' — ' + task.title)
  lines.push('Stage: ' + task.stage + ' · author role: ' + task.roleId + ' · attempt: ' + task.attempts + ' · review round: ' + round)
  lines.push('')
  lines.push(task.description)
  lines.push('')
  lines.push('# Acceptance criteria — trace evidence for EVERY criterion')
  lines.push(bullets(task.acceptanceCriteria))
  const skillBlock = renderSkillBlock(skills)
  if (skillBlock) {
    lines.push('')
    lines.push('# Review skills')
    lines.push(skillBlock)
  }
  lines.push('')
  lines.push('# Artifact under review')
  lines.push(artifactBlock(artifact))
  lines.push('')
  lines.push('# Required verification')
  lines.push(verificationRequirements(task))
  lines.push('')
  lines.push('# Prior review rounds')
  lines.push(priorReviewsBlock(input.priorReviews ?? task.reviews))
  lines.push('')
  lines.push('# Gate rules (the host engine applies these; your verdict must be consistent with them)')
  lines.push('- Return ONLY one JSON object matching the schema below. No markdown fences, no prose outside JSON.')
  lines.push('- Pass is valid only when: verdict is "pass"; there are no blocker or major findings; EVERY passed check has non-empty evidence; every required check has status "passed" with non-empty evidence; EVERY criterion is "met" or "n/a" with non-empty evidence; and every prior blocker finding is addressed or explicitly referenced.')
  lines.push('- A failed check, a required check that is skipped/unverified, an unverified factual claim, a missing acceptance criterion or a test that cannot fail blocks a pass.')
  lines.push('- Criteria traceability: copy EVERY acceptance criterion above VERBATIM (same text and language as listed) into your criteria list and mark it met/n/a with evidence; paraphrased, translated or omitted criteria fail the host gate even when the artifact is good.')
  lines.push('- Any check with status "failed" blocks a pass. Mark required=true for checks that the gate depends on.')
  lines.push('- Use "revise" for fixable defects/gaps (the same expert gets another attempt within budget). Use "reject" when the approach is wrong or cannot be fixed within the task scope; explain why.')
  lines.push('- Every finding needs severity (blocker|major|minor|nit), category, title and concrete evidence (file:line, command output, quote or URL). blocker/major findings require requiredFix.')
  lines.push('- A passed check without evidence, or a met/n/a criterion without evidence, is treated as unverified and blocks a pass.')
  lines.push('- Do not fabricate verification. If you could not verify something, mark it unverified and do not pass if it matters. Do not rebuild live lib/ in the linked repo (pnpm build/clean/build-client/tsc emit): it triggers DSH HMR and closes the plugin UI; use pnpm verify (HMR-safe temp build) or an isolated worktree.')
  lines.push('- The verdict is checked by the engine: a "pass" with blocking findings or missing required evidence will not be accepted.')
  lines.push('')
  lines.push('# Required output JSON Schema')
  lines.push(JSON.stringify(REVIEW_OUTPUT_SCHEMA, null, 2))
  return lines.join('\n')
}

/** Build the prompt for the final delivery gate over a complete run. */
export function buildFinalReviewPrompt(input: { run: Run; role: RoleConfig; skills: readonly SkillRecord[]; comments?: readonly string[] }): string {
  const { run, role, skills } = input
  const lines: string[] = []
  lines.push('# Role: ' + role.title + ' (' + role.id + ') — final delivery gate')
  lines.push(role.systemPrompt)
  lines.push('')
  lines.push('You own the final gate for this run. Verify the COMPLETE application delivery against the original request, every task acceptance criterion, the recorded reviews AND the whole-application context (integration, regressions, consistency, solution quality in the app). Do not trust summaries alone; inspect artifacts, workspace/app code and app-level evidence where available. You may not edit the artifact; return a verdict only.')
  lines.push('')
  lines.push('# Original request')
  lines.push(clip(run.request, 6000))
  lines.push('')
  lines.push('Playbook: ' + run.playbookId + ' · run: ' + run.id + ' · working directory: ' + (run.cwd ?? '(not set)'))
  lines.push(...userCommentsBlock(input.comments))
  lines.push(...finalGateBoundaryLines())
  lines.push(...wholeAppFinalBlock(run.delivery?.git))
  lines.push(...prReadinessBlock(run))
  lines.push(...finalEvidenceBlock(run))
  lines.push('')
  lines.push('# Tasks and reviews')
  for (const task of run.tasks) {
    lines.push('## ' + task.key + ' — ' + task.title + ' [' + task.status + '] · owner ' + task.roleId + ' · attempts ' + task.attempts + ' · review round ' + task.reviewRound)
    lines.push('Acceptance criteria:')
    lines.push(bullets(task.acceptanceCriteria))
    if (task.reviews.length > 0) {
      lines.push('Review history:')
      lines.push(priorReviewsBlock(task.reviews))
    } else {
      lines.push('Review history: (none)')
    }
    if (task.artifact) {
      lines.push('Artifact:')
      lines.push(clip(artifactBlock(task.artifact), 5000))
    }
    lines.push('')
  }
  const skillBlock = renderSkillBlock(skills)
  if (skillBlock) {
    lines.push('# Final gate skills')
    lines.push(skillBlock)
    lines.push('')
  }
  lines.push('# Final gate requirements')
  lines.push('- Every task must be done and have a passing independent review with no unresolved blocker/major findings.')
  lines.push('- Every acceptance criterion of every task must be traced to evidence in your criteria list.')
  lines.push('- All required checks must have passed with evidence; include at least one passed check with evidence.')
  lines.push('- If any code/diff task exists, include a passed check with diff/file/test/typecheck evidence. If any source-backed task exists, include a passed source/citation check.')
  lines.push('- Task-level criteria coverage: list EVERY acceptance criterion of EVERY task in your criteria array, copying the criterion text VERBATIM after the task key (for example "impl-backend: <exact criterion text>"), and mark it met/n/a with evidence; paraphrased or omitted criteria fail the final gate.')
  lines.push('- Use verdict "revise" if the result is fixable but not ready; use "reject" if the result is fundamentally wrong. In M0/M1 a non-pass final verdict escalates to a human rather than auto-reopening tasks.')
  lines.push('- Return ONLY one JSON object matching the schema below. No markdown fences, no prose outside JSON.')
  lines.push('')
  lines.push('# Required output JSON Schema')
  lines.push(JSON.stringify(REVIEW_OUTPUT_SCHEMA, null, 2))
  return lines.join('\n')
}
