/** Copy-to-clipboard button for trace code/terminal blocks (client-only, SSR safe). */
import { useState, type ReactElement } from 'react'
import type { AgentTraceCopy } from './agent-trace-strings.ts'

export function TraceCopyButton({ text, copy }: { text: string; copy: AgentTraceCopy }): ReactElement {
  const [copied, setCopied] = useState(false)
  const onCopy = (): void => {
    if (typeof navigator === 'undefined' || navigator.clipboard === undefined) return
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      window.setTimeout(() => { setCopied(false) }, 1400)
    }).catch(() => undefined)
  }
  const label = copied ? copy.copied : copy.copyCode
  return (
    <button type="button" className="orch-trace-copy" onClick={onCopy} aria-label={label} title={label} data-copied={copied ? 'true' : undefined}>
      <span aria-hidden="true">{copied ? '✓' : '⧉'}</span>
      <span>{label}</span>
    </button>
  )
}
