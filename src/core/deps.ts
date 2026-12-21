/** Dependency readiness for the pipelined scheduler (extracted to keep core/run.ts within its size ratchet). */
import type { Run, Task } from './types.ts'

/** Verification, integration and regression tasks pipeline behind artifacts instead of waiting for reviews. */
function startsOnArtifact(task: Task): boolean {
  return task.stage === 'testing' || task.stage === 'integration' || task.stage === 'regression' || task.key === 'tests' || task.key === 'integration' || task.key === 'regression'
}

/**
 * Planning/architecture/implementation tasks wait for reviewed (done)
 * dependencies. Verification/integration/regression may start as soon as every
 * dependency has submitted its artifact (in_review), so QA/integration run in
 * parallel with the review of the implementation.
 */
export function depsSatisfied(run: Run, task: Task): boolean {
  const allowReview = startsOnArtifact(task)
  return task.dependsOn.every(depId => {
    const dep = run.tasks.find(candidate => candidate.id === depId)
    if (dep === undefined) return false
    if (dep.status === 'done') return true
    // Verification/QA may pipeline behind an in-review CODE artifact, but must wait for analysis/design/service
    // artifacts (which can still be revised by their reviewer) before starting against them.
    return allowReview && dep.status === 'in_review' && dep.artifact !== undefined && (dep.stage === 'implementation' || dep.stage === 'fix')
  })
}
