/** Rich renderer for trace entries: markdown reasoning/docs, IDEA code, and macOS terminal for bash. */
import type { ReactElement } from 'react'
import type { AgentTraceEntry } from '../core/agent-trace.ts'
import type { AgentTraceCopy } from './agent-trace-strings.ts'
import { codeLanguageForResult, extractReadResult, extractToolCommand, looksLikeCode, looksLikeTerminalOutput, parseToolArgs } from './trace-content.ts'
import { TraceCodeBlock } from './TraceCodeBlock.tsx'
import { TraceMarkdown } from './TraceMarkdown.tsx'
import { TraceTerminalCommand, TraceTerminalOutput } from './TraceTerminal.tsx'
import { isJson, prettyJson } from './trace-highlight.ts'
import { looksLikeMarkdown } from './trace-markdown.ts'
import { LookupTraceCard } from './LookupTraceCard.tsx'

function DocumentView({ text, path, copy }: { text: string; path?: string; copy: AgentTraceCopy }): ReactElement {
  return (
    <div className="orch-trace-doc">
      {path !== undefined ? <div className="orch-trace-doc-path"><span className="orch-trace-doc-label">{copy.document}</span><code>{path}</code></div> : null}
      <TraceMarkdown text={text} copy={copy} ariaLabel={copy.document} />
    </div>
  )
}

function ToolCallBody({ entry, copy }: { entry: AgentTraceEntry; copy: AgentTraceCopy }): ReactElement {
  const args = parseToolArgs(entry.arguments)
  const toolName = entry.toolName ?? ''
  const command = extractToolCommand(toolName, args)
  if (toolName === 'bash' && command !== undefined) {
    return <TraceTerminalCommand command={command.command} {...(command.description !== undefined ? { description: command.description } : {})} copy={copy} />
  }
  const language = args.parsed !== undefined ? 'json' : 'text'
  return (
    <details className="orch-trace-details">
      <summary>{copy.toolArgs}</summary>
      <TraceCodeBlock text={args.pretty} language={language} copy={copy} badge={toolName !== '' ? toolName : undefined} />
    </details>
  )
}

function ReadToolResult({ text, copy }: { text: string; copy: AgentTraceCopy }): ReactElement {
  const read = extractReadResult(text)
  if (read.language === 'md') return <DocumentView text={read.content} {...(read.path !== undefined ? { path: read.path } : {})} copy={copy} />
  return (
    <details className="orch-trace-details">
      <summary>{copy.toolOutput}</summary>
      <TraceCodeBlock text={read.content} language={read.language ?? codeLanguageForResult(read.content, 'read')} copy={copy} badge={read.path} />
    </details>
  )
}

function GenericResult({ text, toolName, copy }: { text: string; toolName: string; copy: AgentTraceCopy }): ReactElement {
  if (looksLikeMarkdown(text) && /(?:^|\n)\s{0,3}(?:#{1,6}\s|\u0060{3,}|~{3,}|>\s)/.test(text)) {
    return <TraceMarkdown text={text} copy={copy} />
  }
  if (toolName === 'run_code') {
    return (
      <details className="orch-trace-details">
        <summary>{copy.toolOutput}</summary>
        <TraceCodeBlock text={text} language={codeLanguageForResult(text, toolName)} copy={copy} badge={toolName} />
      </details>
    )
  }
  if (isJson(text)) {
    return (
      <details className="orch-trace-details">
        <summary>{copy.toolOutput}</summary>
        <TraceCodeBlock text={prettyJson(text) ?? text} language="json" copy={copy} badge={toolName !== '' ? toolName : undefined} />
      </details>
    )
  }
  if (looksLikeCode(text)) {
    return (
      <details className="orch-trace-details">
        <summary>{copy.toolOutput}</summary>
        <TraceCodeBlock text={text} language={codeLanguageForResult(text, toolName)} copy={copy} badge={toolName !== '' ? toolName : undefined} />
      </details>
    )
  }
  return (
    <details className="orch-trace-details">
      <summary>{copy.toolOutput}</summary>
      <pre className="orch-trace-output" data-terminal={looksLikeTerminalOutput(text) ? 'true' : undefined}>{text}</pre>
    </details>
  )
}

function LookupResultFallback({ entry, copy }: { entry: AgentTraceEntry; copy: AgentTraceCopy }): ReactElement {
  // Not the lookup contract (legacy/corrupt records): honest generic fallback instead of a fake card.
  const text = entry.text ?? ''
  if (text === '') return <div className="orch-hint">{copy.toolOutputEmpty}</div>
  return <TraceCodeBlock text={text} language="text" copy={copy} />
}

function ToolResultBody({ entry, copy }: { entry: AgentTraceEntry; copy: AgentTraceCopy }): ReactElement {
  const text = entry.text ?? ''
  const toolName = entry.toolName ?? ''
  if (toolName === 'lookup_info') {
    // lookup_info renders a rich card; LookupTraceCard returns a fallback element for anything that is not the contract JSON.
    return <LookupTraceCard entry={entry} copy={copy} fallback={<LookupResultFallback entry={entry} copy={copy} />} />
  }
  if (text === '') return <div className="orch-hint">{copy.toolOutputEmpty}</div>
  if (toolName === 'bash') return <TraceTerminalOutput output={text} error={entry.ok === false} copy={copy} toolName="bash" />
  if (toolName === 'read') return <ReadToolResult text={text} copy={copy} />
  return <GenericResult text={text} toolName={toolName} copy={copy} />
}

export function TraceEntryBody({ entry, copy }: { entry: AgentTraceEntry; copy: AgentTraceCopy }): ReactElement {
  if (entry.kind === 'reasoning' || entry.kind === 'message') {
    const text = entry.text ?? ''
    if (looksLikeMarkdown(text)) return <TraceMarkdown text={text} copy={copy} />
    return <div className="orch-trace-text">{text}</div>
  }
  if (entry.kind === 'tool_call') return <ToolCallBody entry={entry} copy={copy} />
  return <ToolResultBody entry={entry} copy={copy} />
}
