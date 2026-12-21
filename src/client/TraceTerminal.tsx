/** macOS-style terminal window for bash commands and their output. */
import type { ReactElement, ReactNode } from 'react'
import type { AgentTraceCopy } from './agent-trace-strings.ts'
import { TraceCopyButton } from './TraceCopyButton.tsx'
import { highlightCode, keyedTokens } from './trace-highlight.ts'

interface TerminalFrameProps {
  title: string
  copyText: string
  copy: AgentTraceCopy
  error?: boolean
  children: ReactNode
}

function TerminalFrame({ title, copyText, copy, error = false, children }: TerminalFrameProps): ReactElement {
  return (
    <div className="orch-terminal" data-error={error ? 'true' : undefined} role="group" aria-label={title}>
      <div className="orch-terminal-bar">
        <span className="orch-terminal-dots" aria-hidden="true">
          <span className="orch-terminal-dot" data-dot="red" />
          <span className="orch-terminal-dot" data-dot="yellow" />
          <span className="orch-terminal-dot" data-dot="green" />
        </span>
        <span className="orch-terminal-title">{title}</span>
        <TraceCopyButton text={copyText} copy={copy} />
      </div>
      <div className="orch-terminal-body">{children}</div>
    </div>
  )
}

function commandTitle(copy: AgentTraceCopy, description: string | undefined): string {
  return description !== undefined && description !== '' ? copy.terminalTitle + ' — ' + description : copy.terminalTitle
}

export function TraceTerminalCommand({ command, description, copy }: { command: string; description?: string; copy: AgentTraceCopy }): ReactElement {
  const tokens = highlightCode(command, 'bash')
  const rendered = keyedTokens(tokens).map(token => <span key={token.key} className={'orch-tok-' + token.kind}>{token.text}</span>)
  return (
    <TerminalFrame title={commandTitle(copy, description)} copyText={command} copy={copy}>
      <div className="orch-terminal-line">
        <span className="orch-terminal-prompt" aria-hidden="true">$</span>
        <code className="orch-terminal-cmd">{rendered}</code>
      </div>
    </TerminalFrame>
  )
}

export function TraceTerminalOutput({ output, error = false, copy, toolName }: { output: string; error?: boolean; copy: AgentTraceCopy; toolName?: string }): ReactElement {
  const title = copy.terminalOutput + (toolName !== undefined && toolName !== '' ? ' · ' + toolName : '')
  return (
    <TerminalFrame title={title} copyText={output} copy={copy} error={error}>
      <pre className="orch-terminal-output" data-error={error ? 'true' : undefined}>{output}</pre>
    </TerminalFrame>
  )
}
