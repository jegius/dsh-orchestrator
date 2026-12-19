/**
 * Host half of the dsh-orchestrator-hello bundle spike.
 *
 * Provides `ctx.helloBoard` (an in-memory Kanban board service) and registers
 * authenticated HTTP + SSE routes on Connection's `/api` channel when a Web
 * carrier is present. No runtime import of `@deepseek-ai/*` is needed: the
 * plugin only calls Cordis context APIs (`ctx.provide`, `ctx.inject`,
 * `ctx.effect`), which keeps peer resolution simple in an out-of-tree bundle.
 */
import type { Context } from '@deepseek-ai/cordis'
// Type-only: merges `connection` into Context and brings ConnectionFetchRoute.
import type {} from '@deepseek-ai/dsh-client-connection'
import { HelloBoard } from './board.ts'
import { registerBoardRoutes } from './routes.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** In-memory Kanban board owned by the orchestrator-hello host plugin. */
    helloBoard: HelloBoard
  }
}

export const name = 'orchestrator-hello'

/** No top-level service dependency: the board service also loads in profiles without a Web carrier. */
export const inject: string[] = []

/**
 * Mount the board service and, once Connection is available, its HTTP routes.
 * @param ctx - plugin fiber context.
 */
export function apply(ctx: Context): void {
  const board = new HelloBoard()
  // The returned disposer is owned by this fiber; the service is unregistered on unload.
  ctx.provide('helloBoard', board)
  ctx.inject(['connection'], (scope) => {
    registerBoardRoutes(scope, board)
  })
}
