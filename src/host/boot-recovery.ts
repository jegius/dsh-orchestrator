/** Boot recovery orchestration for persisted runs: interrupted active work, stalled-only blocks, pending tasks, re-evaluated final PASS. */
import { recoverInterruptedRun } from '../core/run.ts'
import type { Run } from '../core/types.ts'
import { bootResumeRun, planBootRecovery } from './stall-recovery.ts'

export interface BootRunRecoveryDeps {
  now: () => string
  emit: (run: Run, type: string, message: string, data?: Record<string, unknown>) => void
  persist: (run: Run) => Promise<void>
  drive: (runId: string) => void
}

async function recoverRunOnBoot(run: Run, deps: BootRunRecoveryDeps): Promise<void> {
  const now = deps.now()
  const plan = planBootRecovery(run, now)
  if (plan.action === 'skip') return
  if (plan.action === 'complete') {
    deps.emit(run, 'run.completed', 'Final gate re-evaluated on boot: pass', { tasks: run.tasks.length })
    await deps.persist(run)
    return
  }
  try {
    if (plan.needsRecovery) recoverInterruptedRun(run, now)
    if (plan.resumeFinal) deps.emit(run, 'run.resumed', 'Boot recovery: re-running interrupted final gate', { finalGate: true })
    await bootResumeRun(plan.stalled, {
      emitTask: (type, message) => { deps.emit(run, type, message) },
      emitRun: (type, message, data) => { deps.emit(run, type, message, data) },
      persist: () => deps.persist(run),
      drive: () => { deps.drive(run.id) },
    }, plan.resumed)
    if (plan.resumeFinal) { await deps.persist(run); deps.drive(run.id) }
  } catch (error) {
    console.warn('[dsh-orchestrator] failed to recover run ' + run.id + ': ' + (error instanceof Error ? error.message : String(error)))
  }
}

/** Apply boot recovery to every persisted run (no-op for completed/cancelled/human-blocked runs without pending work). */
export async function recoverRunsOnBoot(runs: readonly Run[], deps: BootRunRecoveryDeps): Promise<void> {
  await Promise.all(runs.map(async run => { await recoverRunOnBoot(run, deps) }))
}
