/** Markdown viewer for trace reasoning and documents (safe React rendering; code fences use IDEA highlighting). */
import type { ReactElement, ReactNode } from 'react'
import type { AgentTraceCopy } from './agent-trace-strings.ts'
import { parseInlineMarkdown, parseMarkdown, type MdBlock, type MdInline } from './trace-markdown.ts'
import { TraceCodeBlock } from './TraceCodeBlock.tsx'

type KeyFor = (prefix: string) => string

function createKeyFor(): KeyFor {
  const counts = new Map<string, number>()
  return prefix => {
    const count = counts.get(prefix) ?? 0
    counts.set(prefix, count + 1)
    return prefix + '#' + String(count)
  }
}

function inlineKey(node: MdInline): string {
  if (node.kind === 'text' || node.kind === 'code') return node.kind + ':' + node.text.slice(0, 48)
  if (node.kind === 'link') return 'link:' + node.href
  if (node.kind === 'break') return 'break'
  return node.kind + ':' + String(node.children.length)
}

function inlineNode(node: MdInline, keyFor: KeyFor): ReactNode {
  const key = keyFor(inlineKey(node))
  if (node.kind === 'text') return <span key={key}>{node.text}</span>
  if (node.kind === 'break') return <br key={key} />
  if (node.kind === 'code') return <code key={key} className="orch-md-inline-code">{node.text}</code>
  if (node.kind === 'link') return <a key={key} href={node.href} target="_blank" rel="noopener noreferrer">{inlineNodes(node.children, keyFor)}</a>
  if (node.kind === 'bold') return <strong key={key}>{inlineNodes(node.children, keyFor)}</strong>
  return <em key={key}>{inlineNodes(node.children, keyFor)}</em>
}

function inlineNodes(nodes: readonly MdInline[], keyFor: KeyFor): ReactNode[] {
  return nodes.map(node => inlineNode(node, keyFor))
}

function inline(text: string, keyFor: KeyFor): ReactNode[] {
  return inlineNodes(parseInlineMarkdown(text), keyFor)
}

function blockKey(block: MdBlock): string {
  if (block.kind === 'code') return 'code:' + block.language + ':' + block.text.slice(0, 32)
  if (block.kind === 'heading' || block.kind === 'paragraph' || block.kind === 'quote') return block.kind + ':' + block.text.slice(0, 40)
  if (block.kind === 'list') return 'list:' + (block.items[0] ?? '').slice(0, 32)
  if (block.kind === 'table') return 'table:' + block.header.join('|').slice(0, 40)
  return block.kind
}

function tableBlock(block: Extract<MdBlock, { kind: 'table' }>, key: string, keyFor: KeyFor): ReactElement {
  return (
    <div className="orch-md-table-wrap" key={key}>
      <table className="orch-md-table">
        <thead><tr>{block.header.map(cell => <th key={keyFor('th:' + cell)}>{inline(cell, keyFor)}</th>)}</tr></thead>
        <tbody>
          {block.rows.map(row => <tr key={keyFor('tr:' + row.join('|'))}>{row.map(cell => <td key={keyFor('td:' + cell)}>{inline(cell, keyFor)}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  )
}

function blockNode(block: MdBlock, keyFor: KeyFor, copy: AgentTraceCopy): ReactElement {
  const key = keyFor(blockKey(block))
  if (block.kind === 'heading') return <div key={key} className={'orch-md-heading orch-md-h' + String(block.level)} role="heading" aria-level={Math.min(6, block.level + 1)}>{inline(block.text, keyFor)}</div>
  if (block.kind === 'code') return <TraceCodeBlock key={key} text={block.text} language={block.language} copy={copy} />
  if (block.kind === 'paragraph') return <p key={key} className="orch-md-p">{inline(block.text, keyFor)}</p>
  if (block.kind === 'quote') return <blockquote key={key} className="orch-md-quote">{inline(block.text, keyFor)}</blockquote>
  if (block.kind === 'hr') return <hr key={key} className="orch-md-hr" />
  if (block.kind === 'table') return tableBlock(block, key, keyFor)
  const ListTag = block.ordered ? 'ol' : 'ul'
  return (
    <ListTag key={key} className="orch-md-list">
      {block.items.map(item => <li key={keyFor('li:' + item.slice(0, 40))}>{inline(item, keyFor)}</li>)}
    </ListTag>
  )
}

export function TraceMarkdown({ text, copy, ariaLabel }: { text: string; copy: AgentTraceCopy; ariaLabel?: string }): ReactElement {
  const blocks = parseMarkdown(text)
  const keyFor = createKeyFor()
  return (
    <div className="orch-trace-md" aria-label={ariaLabel}>
      {blocks.map(block => blockNode(block, keyFor, copy))}
    </div>
  )
}
