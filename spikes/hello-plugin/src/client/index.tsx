/**
 * Browser half of the dsh-orchestrator-hello bundle spike.
 *
 * Registers:
 *  - `main` keyed entry (`key = orchestrator-board`): the Kanban page;
 *  - `sidebar.panellist` list entry (same id): the sidebar row and icon.
 *
 * The sidebar owns the row button, label/tooltip and selected state; it calls
 * `ctx.layout.selectPanel(id)` itself when the row is clicked. Our injected
 * callbacks also expose `ctx.layout.selectPanel` for in-panel navigation.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
// Type-only: load the slot declarations and Context merges this plugin uses.
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { PANEL_ID, PANEL_LABEL } from '../shared.ts'
import { BoardIcon } from './BoardIcon.tsx'
import { BoardPanel, type BoardPanelInjected } from './BoardPanel.tsx'

/** Branded id shared by the sidebar row and the keyed main panel. */
const BOARD_PANEL_ID = PANEL_ID as MainPanelId

/**
 * `slots` is provided by ui-renderer; `layout` by ui-layout (which provides
 * `ctx.layout.selectPanel` and declares the `main` slot). Both services must be
 * ready before apply runs. The sidebar slot declaration may arrive later;
 * `ctx.slots.inject` waits for it.
 */
export const inject = ['slots', 'layout']

/** Register the board's main panel and sidebar entry. */
export function apply(ctx: ClientContext): void {
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: BOARD_PANEL_ID,
    inject: (): BoardPanelInjected => ({
      openBoard: () => { ctx.layout.selectPanel(BOARD_PANEL_ID) },
      showConversation: () => { ctx.layout.selectPanel(null) },
    }),
  }, BoardPanel))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: BOARD_PANEL_ID,
    order: 60,
    label: PANEL_LABEL,
  }, BoardIcon))
}
