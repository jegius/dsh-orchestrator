/**
 * Rich in-memory fixture for the standalone preview.
 *
 * The primary run is a fullstack CSV-export feature mid-flight: four done
 * tasks, one in progress, one under review (round 2), one back for changes,
 * one blocked after exhausting its revision budget, and three still queued.
 * Every review carries findings with evidence and required fixes, checks,
 * criteria traces, confidence, and round history.
 *
 * Pure data + pure builders: the transport/mutation logic lives in
 * preview/mock-client.ts. Seed data is split by domain under ./data/; this
 * barrel preserves the public export surface.
 */
export { PREVIEW_DEFAULT_REQUEST, REVIEWER_MODEL, hashOf, iso, slugify } from './data/shared.ts'

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export { PLAYBOOKS, getPlaybook, summarizePlaybooks } from './data/playbooks.ts'
export { buildInitialJev, buildSettings, simulateJevTest } from './data/settings.ts'
export { buildInitialState } from './data/state.ts'
export { buildBugfixRun } from './data/bugfix-run.ts'
export { buildMainRun } from './data/main-run.ts'
export { choosePlaybook, createSimulatedRun, type SimulatedRunInput } from './data/simulated-run.ts'
export { simulatedFinalArtifact, simulatedFinalReview } from './data/simulated-artifacts.ts'
export { stepSimulatedRun } from './data/simulated-step.ts'
