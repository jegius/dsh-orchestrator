/**
 * Aggregate the final artifact of a run. A single-task run (quick_answer,
 * review_only, artifact revision) keeps the full authored content; multi-task
 * runs concatenate every task's full content under task headings. The summary
 * stays concise for chat/result snippets — content is never reduced to the
 * first heading/summary line.
 */
import { systemLanguage, type SystemLanguage } from './human-gate-text.ts'
import { splitScopeInput } from './write-guard.ts'
import type { Artifact, Run, Task } from './types.ts'

function buildSummary(input: { singleArtifact: Artifact | undefined; finalSummary: string; content: string; doneCount: number; total: number; language: SystemLanguage }): string {
  const { singleArtifact, finalSummary, content, doneCount, total, language } = input
  if (singleArtifact !== undefined) {
    if (singleArtifact.summary.trim() !== '') return singleArtifact.summary
    return finalSummary.trim() !== '' ? finalSummary : (content.split('\n')[0] ?? '')
  }
  return finalSummary + ' (' + String(doneCount) + '/' + String(total) + (language.code === 'ru' ? ' задач выполнено)' : ' tasks done)')
}

function mainArtifact(run: Run, withArtifact: readonly Task[], artifacts: readonly Artifact[]): Artifact | undefined {
  if (run.playbookId === 'research') {
    const synthesis = withArtifact.find(task => task.stage === 'synthesis' || task.key === 'synthesis')
    if (synthesis?.artifact !== undefined) return synthesis.artifact
  }
  return withArtifact.length === 1 ? artifacts[0] : undefined
}

export function buildRunArtifact(run: Run, finalSummary: string, language: SystemLanguage = systemLanguage()): Artifact {
  const withArtifact = run.tasks.filter(task => task.artifact !== undefined)
  const artifacts = withArtifact.flatMap(task => task.artifact === undefined ? [] : [task.artifact])
  const files = [...new Set(artifacts.flatMap(artifact => artifact.files ?? []))]
  const links = [...new Set(artifacts.flatMap(artifact => artifact.links ?? []))]
  const evidence = artifacts.flatMap(artifact => artifact.evidence ?? [])
  const doneCount = run.tasks.filter(task => task.status === 'done').length
  // Research articles are delivered as the synthesis task's full article; the evidence/research task stays in the artifact directory (tasks/).
  const singleArtifact = mainArtifact(run, withArtifact, artifacts)
  const content: string = singleArtifact !== undefined
    ? (singleArtifact.content ?? singleArtifact.summary)
    : withArtifact.map(task => '# ' + task.title + '\n\n' + (task.artifact?.content ?? task.artifact?.summary ?? '')).join('\n\n')
  const summary = buildSummary({ singleArtifact, finalSummary, content, doneCount, total: run.tasks.length, language })
  return {
    summary,
    content,
    ...(files.length > 0 ? { files } : {}),
    ...(links.length > 0 ? { links } : {}),
    ...(evidence.length > 0 ? { evidence } : {}),
    ...(run.demo ? { demo: true } : {}),
  }
}

/**
 * Repair legacy completed runs whose final artifact was built from summary
 * headings only (pre-fix bug): rebuild from full task content when that yields
 * more text. Returns true when the run artifact was replaced.
 */
function normalizeTaskScopes(run: Run): boolean {
  let changed = false
  for (const task of run.tasks) {
    const next = splitScopeInput(task.writeScopes)
    if (next.length !== task.writeScopes.length || next.some((scope, index) => scope !== task.writeScopes[index])) {
      task.writeScopes = next
      changed = true
    }
  }
  return changed
}

export function repairRunArtifact(run: Run): boolean {
  const scopesChanged = normalizeTaskScopes(run)
  if (run.status !== 'completed' || run.artifact === undefined) return scopesChanged
  const hasContent = run.tasks.some(task => (task.artifact?.content ?? '').trim() !== '')
  if (!hasContent) return scopesChanged
  const finalSummary = run.artifact.summary.replace(/ \(\d+\/\d+ tasks done\)$/, '')
  const rebuilt = buildRunArtifact(run, finalSummary)
  if ((rebuilt.content?.length ?? 0) <= (run.artifact.content?.length ?? 0)) return scopesChanged
  run.artifact = rebuilt
  return true
}
