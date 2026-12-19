/** Sidebar row glyph. The sidebar owns the button, label, tooltip and selected state. */
import type { ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
// Type-only: loads the sidebar.panellist SlotMap row (size, active owner props).
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

export function BoardIcon({ size, active }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block' }}
    >
      <rect x="1.75" y="2.25" width="3.5" height="11.5" rx="1" stroke="currentColor" strokeWidth="1.3" opacity={active ? 1 : 0.9} />
      <rect x="6.25" y="2.25" width="3.5" height="7.5" rx="1" stroke="currentColor" strokeWidth="1.3" opacity={active ? 1 : 0.9} />
      <rect x="10.75" y="2.25" width="3.5" height="9.5" rx="1" stroke="currentColor" strokeWidth="1.3" opacity={active ? 1 : 0.9} />
    </svg>
  )
}
