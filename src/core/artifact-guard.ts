/** Pre-submit artifact completeness guard: reject monologue/progress-note artifacts before review (no revision budget burn). */
const DESIGN_STAGES: ReadonlySet<string> = new Set(['planning', 'analysis', 'architecture', 'rootcause', 'documentation', 'lead_review'])
const MIN_DESIGN_CHARS = 300
const MIN_OTHER_CHARS = 60
const SHRINK_RATIO = 0.25
const SHRINK_FLOOR = 1000

export interface ArtifactLike {
  content?: string | undefined
}

/** Return why an agent's returned artifact is not a deliverable (undefined when it looks substantive). */
export function artifactCompletenessProblem(input: { stage: string; previous: ArtifactLike | undefined; next: ArtifactLike }): string | undefined {
  const content = (input.next.content ?? '').trim()
  if (content.length === 0) return 'artifact content is empty'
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
    'Do not stop after a progress note, plan description or first-step summary: continue working with tools (read/edit/write/bash as allowed at stage ' + input.stage + ') and return the COMPLETE deliverable as the final artifact content (for plan: the plan document itself, with the follow-up JSON block if required).',
    'This is incomplete-artifact retry ' + String(input.rejects) + '/' + String(input.maxRejects) + '; it does not consume the review/revision budget.',
  ].join('\n')
}
