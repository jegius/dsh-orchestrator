/** Rich agent-trace rendering: IDEA syntax highlighting, markdown viewer, macOS terminal, read docs/code, safe escaping. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { AgentTraceEntry } from '../src/core/agent-trace.ts'
import { agentTraceCopy } from '../src/client/agent-trace-strings.ts'
import { TraceEntryBody } from '../src/client/TraceEntryBody.tsx'
import { extractReadResult, extractToolCommand, parseToolArgs } from '../src/client/trace-content.ts'
import { detectLanguage, highlightCode, keyedTokens, languageFromPath, prettyJson } from '../src/client/trace-highlight.ts'
import { looksLikeMarkdown, parseMarkdown } from '../src/client/trace-markdown.ts'

const copy = agentTraceCopy('ru')
const TICK = String.fromCodePoint(96)
const FENCE = TICK.repeat(3)

function entry(overrides: Partial<AgentTraceEntry> & Pick<AgentTraceEntry, 'kind'>): AgentTraceEntry {
  return { id: 'trace-1', at: '2026-12-21T18:00:00.000Z', stage: 'author', roleId: 'backend-dev', ...overrides }
}

function render(item: AgentTraceEntry): string {
  return renderToStaticMarkup(createElement(TraceEntryBody, { entry: item, copy }))
}

await test('highlighters: IDEA token kinds for TS/JSON/bash and language detection', () => {
  const ts = highlightCode('const total: number = 42 // note\nreturn total', 'ts')
  assert.ok(ts.some(token => token.kind === 'kw' && token.text === 'const'))
  assert.ok(ts.some(token => token.kind === 'type' && token.text === 'number'))
  assert.ok(ts.some(token => token.kind === 'num' && token.text === '42'))
  assert.ok(ts.some(token => token.kind === 'com' && token.text.includes('note')))
  const json = highlightCode('{"command":"rg -n getMonth"}', 'json')
  assert.ok(json.some(token => token.kind === 'key' && token.text === '"command"'))
  assert.ok(json.some(token => token.kind === 'str' && token.text.includes('getMonth')))
  const bash = highlightCode('rg -n "getMonth" src/report.ts && echo done', 'bash')
  assert.ok(bash.some(token => token.kind === 'kw' && token.text === 'rg'))
  assert.ok(bash.some(token => token.kind === 'str' && token.text.includes('getMonth')))
  assert.equal(languageFromPath('apps/api/src/billing/report.ts'), 'ts')
  assert.equal(languageFromPath('docs/design/report.md'), 'md')
  assert.equal(detectLanguage('const month = getMonth()'), 'ts')
  assert.equal(detectLanguage('{"ok":true}'), 'json')
  assert.equal(prettyJson('{"a":1}'), '{\n  "a": 1\n}')
  const keyed = keyedTokens([{ kind: 'punc', text: ';' }, { kind: 'punc', text: ';' }])
  assert.notEqual(keyed[0]?.key, keyed[1]?.key)
})

await test('markdown parser: headings, lists, fenced code, tables, quotes and safe links', () => {
  const source = '# Title\n\n- one\n- two\n\n' + FENCE + 'ts\nconst value = 1\n' + FENCE + '\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n> quote'
  const blocks = parseMarkdown(source)
  assert.deepEqual(blocks.map(block => block.kind), ['heading', 'list', 'code', 'table', 'quote'])
  assert.equal(looksLikeMarkdown('## Heading'), true)
  assert.equal(looksLikeMarkdown('just a plain sentence'), false)
  const text = '## Heading\n\n- **Bold** item with ' + TICK + 'inline' + TICK + '\n\n' + FENCE + 'ts\nconst total: number = 42 // note\n' + FENCE + '\n\n[link](https://example.com) [bad](javascript:alert(1)) <https://auto.example>'
  const html = render(entry({ kind: 'reasoning', text }))
  assert.match(html, /orch-md-heading orch-md-h2/)
  assert.match(html, /orch-md-list/)
  assert.match(html, /<strong><span>Bold<\/span><\/strong>/)
  assert.match(html, /orch-md-inline-code[^>]*>inline</)
  assert.match(html, /orch-code-block/)
  assert.match(html, /data-lang="ts"/)
  assert.match(html, /orch-tok-kw[^>]*>const</)
  assert.match(html, /orch-tok-num[^>]*>42</)
  assert.match(html, /orch-tok-com[^>]*>\/\/ note</)
  assert.match(html, /href="https:\/\/example\.com"/)
  assert.match(html, /rel="noopener noreferrer"/)
  assert.match(html, /href="https:\/\/auto\.example"/)
  assert.doesNotMatch(html, /href="javascript:/)
  assert.match(html, /orch-trace-copy/)
})

await test('bash tool calls render as a macOS terminal window with traffic lights, prompt, title and command', () => {
  const html = render(entry({ kind: 'tool_call', toolName: 'bash', arguments: '{"command":"rg -n \\"getMonth\\" apps/api/src/billing/report.ts","description":"Найти построение месячного ключа"}' }))
  assert.match(html, /class="orch-terminal"/)
  assert.match(html, /orch-terminal-bar/)
  assert.match(html, /orch-terminal-dot" data-dot="red"/)
  assert.match(html, /orch-terminal-dot" data-dot="yellow"/)
  assert.match(html, /orch-terminal-dot" data-dot="green"/)
  assert.match(html, /Терминал — bash — Найти построение месячного ключа/)
  assert.match(html, /orch-terminal-prompt[^>]*>\$</)
  assert.match(html, /orch-terminal-cmd/)
  assert.match(html, /orch-tok-kw">rg</)
  assert.match(html, /getMonth/)
  assert.match(html, /orch-tok-kw/)
  assert.doesNotMatch(html, /<details/)
})

await test('bash tool results render as terminal output (error state) with copy action', () => {
  const html = render(entry({ kind: 'tool_result', toolName: 'bash', ok: false, text: 'boom: command failed\nsecond line' }))
  assert.match(html, /class="orch-terminal" data-error="true"/)
  assert.match(html, /orch-terminal-title[^>]*>Вывод терминала · bash</)
  assert.match(html, /orch-terminal-output" data-error="true"/)
  assert.match(html, /boom: command failed/)
  assert.match(html, /orch-trace-copy/)
  assert.doesNotMatch(html, /<details/)
})

await test('read tool results: markdown documents use the markdown viewer; code files use IDEA highlighting without line-number noise', () => {
  const mdText = '<path>/Users/alfa/IdeaProjects/reading-tracker/docs/design/report-bucketing.md</path> <type>file</type> <content> 1: # Billing month bucketing\n 2: \n 3: ## Decision\n 4: \n 5: Bucket by **UTC year-month**.\n 6: \n 7: - Fix: ' + TICK + 'toISOString().slice(0, 7)' + TICK + '\n </content>'
  const mdHtml = render(entry({ kind: 'tool_result', toolName: 'read', ok: true, text: mdText }))
  assert.match(mdHtml, /orch-trace-doc/)
  assert.match(mdHtml, /report-bucketing\.md/)
  assert.match(mdHtml, /orch-md-heading orch-md-h1/)
  assert.match(mdHtml, /orch-md-heading orch-md-h2/)
  assert.match(mdHtml, /orch-md-list/)
  assert.match(mdHtml, /toISOString\(\)\.slice\(0, 7\)/)
  assert.doesNotMatch(mdHtml, /&lt;path&gt;|&lt;content&gt;|1: #/)
  const codeText = '<path>/repo/src/report.ts</path> <type>file</type> <content> 1: const month = getMonth()\n 2: return month\n </content>'
  const codeHtml = render(entry({ kind: 'tool_result', toolName: 'read', ok: true, text: codeText }))
  assert.match(codeHtml, /<details/)
  assert.match(codeHtml, /orch-code-idea" data-lang="ts"/)
  assert.match(codeHtml, /orch-tok-kw[^>]*>const</)
  assert.match(codeHtml, /orch-tok-fn[^>]*>getMonth</)
  assert.doesNotMatch(codeHtml, /1: const/)
  const parsed = extractReadResult(codeText)
  assert.equal(parsed.path, '/repo/src/report.ts')
  assert.equal(parsed.language, 'ts')
  assert.equal(parsed.content, 'const month = getMonth()\nreturn month')
})

await test('run_code / JSON tool args keep collapsible details with IDEA-highlighted JSON and outputs', () => {
  const callHtml = render(entry({ kind: 'tool_call', toolName: 'run_code', arguments: '{"command":"rg -n getMonth apps/api/src/billing/report.ts"}' }))
  assert.match(callHtml, /<details class="orch-trace-details">/)
  assert.match(callHtml, /<summary>Аргументы<\/summary>/)
  assert.match(callHtml, /orch-code-idea" data-lang="json"/)
  assert.match(callHtml, /orch-tok-key[^>]*>&quot;command&quot;</)
  assert.match(callHtml, /rg -n getMonth apps\/api\/src\/billing\/report\.ts/)
  const resultHtml = render(entry({ kind: 'tool_result', toolName: 'run_code', ok: true, text: 'apps/api/src/billing/report.ts:54: const month = new Date(order.createdAt).getMonth()' }))
  assert.match(resultHtml, /<summary>Результат<\/summary>/)
  assert.match(resultHtml, /orch-code-idea/)
  assert.match(resultHtml, /orch-tok-fn">getMonth</)
  assert.match(resultHtml, /orch-tok-num">54</)
  const args = parseToolArgs('{"command":"echo hi","description":"greet"}')
  assert.equal(args.parsed?.['command'], 'echo hi')
  const command = extractToolCommand('bash', args)
  assert.equal(command?.command, 'echo hi')
  assert.equal(command?.description, 'greet')
})

await test('safety: raw HTML in markdown/reasoning is escaped; no script/img injection from trace text', () => {
  const text = '# <script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n- safe ' + TICK + 'code' + TICK
  const html = render(entry({ kind: 'reasoning', text }))
  assert.doesNotMatch(html, /<script>/)
  assert.doesNotMatch(html, /<img /)
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
})
