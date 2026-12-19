/**
 * Host entry for the dsh-orchestrator bundle.
 *
 * The default export is the Cordis service plugin; DSH mounts it from the
 * bundle patch under the row id "orchestrator". The canvas client is built
 * separately from src/client/index.tsx into lib/client.js and served by DSH
 * client-modules through the package's dsh.client declaration.
 */
export { OrchestratorService, OrchestratorService as default, ORCHESTRATOR_VERSION } from './host/service.ts'
export type { Config, OrchestratorConfig } from './host/service.ts'
export * from './core/types.ts'
export * from './core/protocol.ts'
