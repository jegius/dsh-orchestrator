/** Options for the preview mock client (split from mock-client.ts for size). */
export interface MockOrchestratorClientOptions {
  /** Start with no runs to inspect the empty state and its demo CTA. */
  empty?: boolean
  /** Simulated network latency in milliseconds (default 70). */
  delayMs?: number
}
