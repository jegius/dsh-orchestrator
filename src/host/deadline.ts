/** Deadline wrappers: abort a task/review operation after ms, combined with the run signal; activity-aware variant extends while the agent is active. */
export async function withDeadline<T>(parent: AbortSignal, ms: number, label: string, operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
  if (parent.aborted) throw new Error(parent.reason instanceof Error ? parent.reason.message : 'aborted')
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort(new Error('timeout after ' + String(ms) + 'ms during ' + label)); }, Math.max(1, ms))
  const signal = AbortSignal.any([parent, controller.signal])
  try {
    return await operation(signal)
  } finally {
    clearTimeout(timer)
  }
}

export interface ActivityDeadlineOptions {
  /** Base/inactivity budget in ms. */
  ms: number
  /** Label used in the timeout error. */
  label: string
  /** Absolute wall-clock cap from start (must be >= ms); keeps a runaway active agent bounded. */
  hardMs: number
}

/**
 * Activity-aware deadline: aborts after `ms` of inactivity, extends the rolling deadline by `ms` on every
 * `touch()` call (progress/usage events), and never exceeds `hardMs` from start. Prevents killing a long but
 * productive task at the base timeout while still bounding idle/stuck operations (the stall watchdog adds a tighter idle guard).
 */
export async function withActivityDeadline<T>(parent: AbortSignal, options: ActivityDeadlineOptions, operation: (signal: AbortSignal, touch: () => void) => Promise<T>): Promise<T> {
  if (parent.aborted) throw new Error(parent.reason instanceof Error ? parent.reason.message : 'aborted')
  const started = Date.now()
  const baseMs = Math.max(1, options.ms)
  const label = options.label
  const hardDeadline = started + Math.max(baseMs, options.hardMs)
  let deadline = started + baseMs
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const arm = (): void => {
    if (timer !== undefined) clearTimeout(timer)
    const remaining = Math.max(1, Math.min(deadline, hardDeadline) - Date.now())
    timer = setTimeout(() => { controller.abort(new Error('timeout after ' + String(Date.now() - started) + 'ms during ' + label)) }, remaining)
  }
  const touch = (): void => {
    if (controller.signal.aborted) return
    const next = Math.min(Date.now() + baseMs, hardDeadline)
    if (next <= deadline) return
    deadline = next
    arm()
  }
  arm()
  const signal = AbortSignal.any([parent, controller.signal])
  try {
    return await operation(signal, touch)
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
