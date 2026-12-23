/** Pre-submit artifact completeness guard: reject monologue/progress-note artifacts before review (no revision budget burn). */
const DESIGN_STAGES: ReadonlySet<string> = new Set(['planning', 'analysis', 'architecture', 'rootcause', 'documentation', 'lead_review'])
const MIN_DESIGN_CHARS = 300
const MIN_OTHER_CHARS = 120
const PROGRESS_NOTE = /^(?:Начинаю|Сейчас|Проверю|Проверяю|Изучу|Сначала\s|I(?:'ll| will| am going to|’ll)|Let me|First,? I|Working on|Starting\s)/i
const SHRINK_RATIO = 0.25
const SHRINK_FLOOR = 1000

export interface ArtifactLike {
  content?: string | undefined
}

/** Return why an agent's returned artifact is not a deliverable (undefined when it looks substantive). */
export function artifactCompletenessProblem(input: { stage: string; previous: ArtifactLike | undefined; next: ArtifactLike }): string | undefined {
  const content = (input.next.content ?? '').trim()
  if (content.length === 0) return 'artifact content is empty'
  if (PROGRESS_NOTE.test(content)) return 'artifact content is a progress note (first-step/intention statement), not the deliverable'
  const min = DESIGN_STAGES.has(input.stage) ? MIN_DESIGN_CHARS : MIN_OTHER_CHARS
  if (content.length < min) {
    return 'artifact content is only ' + String(content.length) + ' chars (minimum ' + String(min) + ' for stage ' + input.stage + '); it looks like a progress note, not the deliverable'
  }
  const previous = (input.previous?.content ?? '').trim()
  if (previous.length >= SHRINK_FLOOR && content.length < previous.length * SHRINK_RATIO) {
    return 'artifact content shrank from ' + String(previous.length) + ' to ' + String(content.length) + ' chars (less than 25% of the previous attempt)'
  }
  return undefined
}

/** Prompt context for the retried agent after an incomplete/monologue artifact was rejected. */
export function buildArtifactRejectContext(input: { stage: string; problem: string; previousChars: number; nextChars: number; rejects: number; maxRejects: number }): string {
  return [
    '[artifact-rejected] Your last response was NOT accepted as the deliverable: ' + input.problem + '.',
    'Previous accepted artifact content: ' + String(input.previousChars) + ' chars (kept intact); your new response was ' + String(input.nextChars) + ' chars.',
    'Do not stop after a progress note, plan description or first-step summary: continue working with tools (read/edit/write/bash as allowed at stage ' + input.stage + ') and return the COMPLETE deliverable as the final artifact content (for plan: the plan document itself, with the follow-up JSON block if required). For docs/design tasks you may instead return a concise summary that references the canonical scoped file (e.g. docs/analysis/ANALYSIS-....md) after updating it; the host verifies that file is substantive.',
    'This is incomplete-artifact retry ' + String(input.rejects) + '/' + String(input.maxRejects) + '; it does not consume the review/revision budget.',
  ].join('\n')
}

function safeScope(scope: string): string | undefined {
  const base = scope.replace(/\/+$/, '')
  if (base === '' || base.startsWith('/') || base.includes('*') || base.includes('\\') || base.split('/').includes('..')) return undefined
  return base
}

function refsForScope(content: string, base: string): string[] {
  const refs: string[] = []
  let from = 0
  while (from < content.length) {
    const at = content.indexOf(base, from)
    if (at === -1) break
    let end = at + base.length
    while (end < content.length && /[A-Za-z0-9._/-]/.test(content[end] ?? '')) end += 1
    const candidate = content.slice(at, end).replace(/[.,;:)]+$/, '')
    if (candidate === base || candidate.startsWith(base + '/')) refs.push(candidate)
    from = at + base.length
  }
  return refs
}

/** Paths inside task write scopes referenced by the artifact text (e.g. links to the canonical docs file). */
export function referencedScopedFiles(content: string, writeScopes: readonly string[]): string[] {
  const out = new Set<string>()
  for (const scope of writeScopes) {
    const base = safeScope(scope)
    if (base === undefined) continue
    for (const ref of refsForScope(content, base)) out.add(ref)
  }
  return [...out]
}
