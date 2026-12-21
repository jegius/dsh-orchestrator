/**
 * Lead-review and final-gate evidence base: the teamlead must rely on three sources — the actual code/diff it
 * inspects, the tester's report/evidence, and the original user requirements — not only task summaries/artifacts.
 */
import type { EvidenceItem, Run, Task } from './types.ts'

function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

function evidenceLine(item: EvidenceItem): string {
  return 'evidence [' + item.kind + '] ' + item.label + ': ' + clip(item.value, 240) + (item.passed === false ? ' (FAILED)' : '')
}

function taskReportLines(task: Task, contentLimit: number): string[] {
  const lines: string[] = []
  if (task.artifact === undefined) {
    lines.push('- ' + task.key + ' (' + task.roleId + ' · ' + task.stage + '): NO artifact/report recorded')
    return lines
  }
  lines.push('- ' + task.key + ' (' + task.roleId + ' · ' + task.stage + ' · ' + task.status + '): ' + clip(task.artifact.summary, 320))
  if (task.artifact.files !== undefined && task.artifact.files.length > 0) lines.push('  files: ' + task.artifact.files.join(', '))
  if (task.artifact.links !== undefined && task.artifact.links.length > 0) lines.push('  links: ' + task.artifact.links.join(', '))
  for (const item of task.artifact.evidence ?? []) lines.push('  ' + evidenceLine(item))
  const content = (task.artifact.content ?? '').trim()
  if (content !== '') {
    const excerpt = clip(content, contentLimit).split('\n').map(line => '    ' + line).join('\n')
    lines.push('  report excerpt:', excerpt)
  }
  return lines
}

function codeTasks(run: Run): Task[] {
  return run.tasks.filter(task => task.roleId === 'backend-dev' || task.roleId === 'frontend-dev' || (task.producesCode === true && task.roleId !== 'tester'))
}

function testerTasks(run: Run): Task[] {
  return run.tasks.filter(task => task.roleId === 'tester' || ['testing', 'regression', 'reproduce'].includes(task.stage))
}

function codeEvidenceLines(run: Run): string[] {
  const tasks = codeTasks(run)
  if (tasks.length === 0) return ['- Actual design/analysis/research artifacts: inspect the files named by the upstream tasks in the workspace — do not rely on summaries.']
  const lines: string[] = ['- Actual code/diff: inspect the workspace files and changes directly (read/cat/git diff, and PR branches/docs when PRs exist) — do not rely on task summaries or artifacts alone. Reported implementation files:']
  for (const task of tasks) lines.push(...taskReportLines(task, 900))
  return lines
}

function qaEvidenceLines(run: Run): string[] {
  const tasks = testerTasks(run)
  if (tasks.length === 0) return ['- Tester report: no tester task in this run — state explicitly what evidence supports the original requirements and why QA was not applicable.']
  const lines: string[] = ['- Tester report/evidence: read the QA report(s) and evidence below, plus report files in the workspace (e.g. TEST-REPORT.md, test-results/, artifacts; read them with read/cat), and verify them against the code. Reported QA reports/evidence:']
  for (const task of tasks) lines.push(...taskReportLines(task, 3500))
  return lines
}

/** Prompt block for teamlead lead_review: rely on actual code, tester report and original requirements. */
export function leadReviewEvidenceBlock(run: Run, task: Task): string[] {
  if (task.roleId !== 'teamlead' || task.stage !== 'lead_review') return []
  return [
    '# Lead review evidence base (use ALL THREE sources; summaries alone are not enough)',
    '- Source 1 — original user request (above): build an explicit requirement → code → QA evidence map. Task-local acceptance criteria alone are not sufficient; a missing, contradicted or only partially implemented original requirement is a gap (follow-up task or explicit blocker handoff, do not silently pass).',
    '- Source 2 — actual code/diff you inspect:',
    ...codeEvidenceLines(run),
    '- Source 3 — tester report/evidence you read and cross-check:',
    ...qaEvidenceLines(run),
    '- Cross-check code vs tester report vs original requirements: mismatches, unverified QA claims, defects reported but not tracked, missing app-run evidence or missing code files are follow-ups or blocking handoff; never pass based only on summaries. Do not edit code/tests — write review/follow-up docs only.',
  ]
}

/** Prompt block for the final gate: explicit evidence sources and required check names. */
export function finalEvidenceBlock(run: Run): string[] {
  const hasCode = codeTasks(run).length > 0
  const hasQa = testerTasks(run).length > 0
  const lines: string[] = [
    '# Final-gate evidence base (inspect the sources; do not trust summaries)',
    '- Original request traceability: include a passed check named "original-requirements" tracing EVERY requirement of the original user request (not only task acceptance criteria) to concrete code + QA evidence; a missing/contradicted original requirement blocks a pass.',
  ]
  if (hasCode) lines.push('- Actual code inspection: include a passed check named "code-inspection" with concrete file:line/diff evidence from reading the actual implementation and test code — not only task summaries/artifacts.')
  if (hasQa) lines.push('- Tester report: include a passed check named "qa-report" summarizing the tester report/evidence you read (commands/URLs/outputs/app-run) and confirming consistency with the code and original requirements; a code-vs-report mismatch or missing app-run evidence blocks a pass.')
  lines.push(...codeEvidenceLines(run))
  lines.push(...qaEvidenceLines(run))
  return lines
}
