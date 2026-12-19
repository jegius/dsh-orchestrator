/** Abort-aware delay for the preview mock client (kept out of mock-client.ts for size). */
export async function waitForSignal(signal: AbortSignal | undefined, delayMs: number): Promise<void> {
  if (delayMs <= 0) return
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted === true) {
      const error = new Error('The operation was aborted.')
      error.name = 'AbortError'
      reject(error)
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, delayMs)
    const onAbort = (): void => {
      clearTimeout(timer)
      const error = new Error('The operation was aborted.')
      error.name = 'AbortError'
      reject(error)
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}
