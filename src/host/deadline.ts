/** Deadline wrapper: abort a task/review operation after ms, combined with the run signal. */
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
