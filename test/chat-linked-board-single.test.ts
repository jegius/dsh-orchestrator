/** Chat <-> board header: the linked-board bar renders exactly once (1:1 chat↔board link). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { OrchestratorState } from '../src/core/types.ts'
import type { OrchestratorClient } from '../src/client/api.ts'
import { ChatPanel } from '../src/client/ChatPanel.tsx'
import { ChatTab } from '../src/client/ChatTab.tsx'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'

const STAMP = '2026-12-22T00:00:00.000Z'
const t = createTranslator('ru')
const base = buildInitialState(1797790000000)
const client = {} as OrchestratorClient
const noop = (): void => undefined

function linkedState(): OrchestratorState {
  const run = base.runs[0]
  if (run === undefined) throw new Error('missing preview run')
  return {
    ...base,
    activeChatSessionId: 'chat-linked',
    chatSessions: [{ id: 'chat-linked', title: 'Связанный чат', createdAt: STAMP, updatedAt: STAMP, turnCount: 0, runId: run.id }],
    chat: [],
  }
}

function tabHtml(): string {
  return renderToStaticMarkup(createElement(ChatTab, {
    state: linkedState(), client, t, lang: 'ru', onSnapshot: noop,
    notify: noop, onOpenRun: noop, onOpenArtifact: noop, onOpenBoard: noop, onChatRunLinked: noop,
  }))
}

function panelHtml(): string {
  return renderToStaticMarkup(createElement(ChatPanel, {
    state: linkedState(), client, t, lang: 'ru', onSnapshot: noop, notify: noop,
    onOpenRun: noop, onOpenArtifact: noop, onChatRunLinked: noop,
  }))
}

await test('chat tab: the linked-board header renders exactly once for the active chat (1:1 chat↔board link)', () => {
  const html = tabHtml()
  assert.equal((html.match(/class="orch-chat-board-bar"/g) ?? []).length, 1, 'one linked-board bar, not two')
  assert.equal((html.match(/Связанная доска/g) ?? []).length, 1, 'linked-board label appears once')
  assert.match(html, /Открыть доску/)
  assert.match(html, /Чат с тимлидом/)
})

await test('chat panel: the linked-board bar is owned by the tab wrapper, not duplicated inside the panel', () => {
  const html = panelHtml()
  assert.equal((html.match(/class="orch-chat-board-bar"/g) ?? []).length, 0)
  assert.doesNotMatch(html, /Связанная доска/)
})
