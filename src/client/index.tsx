/**
 * DSH Web GUI client entry for the orchestrator canvas.
 *
 * Registers two slots and nothing else:
 *  - main (key 'orchestrator'): the board application;
 *  - sidebar.panellist (id 'orchestrator'): a crisp inline SVG glyph that
 *    opens the panel.
 *
 * Every DSH import here is type-only, so the browser bundle has zero runtime
 * dependency on DSH packages — only React (provided as a platform external)
 * and this package's own pure modules. No host or Node code is imported.
 */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

import { ORCHESTRATOR_PANEL_ID } from '../core/protocol.ts'
import { App } from './App.tsx'

/** Required services: the UI slot registry (owned by ui-renderer). */
export const inject = ['slots']

/** Minimal structural view of the browser plugin context. */
interface ClientContext {
  slots: SlotRegistry
}

/** Main-panel occupant: mounts the standalone canvas inside the DSH main column. */
function OrchestratorPanel(_props: PropsRuntime<'main'>) {
  return <App />
}

/**
 * Sidebar glyph: one coordinator node feeding three worker nodes (a bounded
 * orchestration DAG). Inherits currentColor and the sidebar's requested size.
 */
function OrchestratorSidebarIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 6.5 6.8 15.6" />
      <path d="M12 6.5v9.1" />
      <path d="M12 6.5l5.2 9.1" />
      <circle cx="12" cy="4.6" r="2" />
      <circle cx="5.5" cy="17.5" r="2" />
      <circle cx="12" cy="17.5" r="2" />
      <circle cx="18.5" cy="17.5" r="2" />
    </svg>
  )
}

/** Register the sidebar entry and main panel; disposers are owned by the slot registry. */
export function apply(ctx: ClientContext): void {
  const panelId = ORCHESTRATOR_PANEL_ID as MainPanelId
  ctx.slots.inject('main', () =>
    ctx.slots.register(
      { name: 'main', key: panelId, registrant: 'dsh-orchestrator' },
      OrchestratorPanel,
    ),
  )
  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      {
        name: 'sidebar.panellist',
        id: ORCHESTRATOR_PANEL_ID,
        order: 40,
        label: () => 'Orchestrator',
        registrant: 'dsh-orchestrator',
      },
      OrchestratorSidebarIcon,
    ),
  )
}
