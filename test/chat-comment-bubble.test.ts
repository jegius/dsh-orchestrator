/** Chat comment/answer bubble layout: right-aligned full-width row, wrapping metadata and wrapping receipt note (no clipped text). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ChatTurn } from '../src/core/types.ts'
import { ChatThread } from '../src/client/chat/ChatThread.tsx'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'
import { CHAT_CSS } from '../src/client/styles/chat.ts'
import { CHAT_INPUT_CSS } from '../src/client/styles/chat-input.ts'
import { OVERRIDES_CSS } from '../src/client/styles/overrides.ts'

await test('comment bubble keeps the user row full width, right-aligns it and wraps metadata instead of clipping', () => {
  assert.match(CHAT_CSS, /\.orch-chat-msg-user \{ justify-content: flex-end; \}/)
  assert.match(CHAT_CSS, /\.orch-chat-user-meta \{[^}]*flex-wrap: wrap;/)
  assert.match(CHAT_INPUT_CSS, /\.orch-chat-user-meta > span \{ white-space: nowrap; \}/)
  assert.match(CHAT_CSS, /\.orch-chat-bubble-user \{[^}]*min-width: 0;/)
  assert.match(OVERRIDES_CSS, /\.orch-chat-comment \{ flex-direction: column; align-items: stretch; gap: 4px; \}/)
  assert.match(OVERRIDES_CSS, /\.orch-chat-comment \.orch-chat-msg \{ width: 100%; \}/)
  assert.doesNotMatch(OVERRIDES_CSS, /\.orch-chat-comment \{ flex-direction: column; align-items: flex-start;/)
})

await test('comment receipt note is right-aligned under the bubble, capped and able to wrap long text', () => {
  const note = /\.orch-chat-comment-note \{([^}]*)\}/.exec(OVERRIDES_CSS)?.[1] ?? ''
  assert.match(note, /align-self: flex-end;/)
  assert.match(note, /align-items: flex-start;/)
  assert.match(note, /max-width: min\(660px, 86%\);/)
  assert.match(note, /text-align: right;/)
  assert.match(note, /flex-wrap: wrap;/)
  assert.match(OVERRIDES_CSS, /\.orch-chat-comment-note span \{ min-width: 0; overflow-wrap: anywhere; \}/)
  assert.match(OVERRIDES_CSS, /\.orch-chat-comment-note \.orch-icon \{ color: var\(--orch-accent-strong\); flex: none;/)
})

await test('answer-question and comment bubble styles coexist: pending question cards are warning-toned, not overriding the comment row', () => {
  assert.match(CHAT_INPUT_CSS, /\.orch-chat-request \.orch-chat-bubble-request \{/)
  assert.doesNotMatch(CHAT_INPUT_CSS, /\.orch-chat-comment\b/)
})

const t = createTranslator('ru')

function renderCommentBubble(comment: ChatTurn, mode: 'live' | 'demo' = 'live'): string {
  const state = buildInitialState(1797790000000)
  const base = state.runs[0]
  assert.ok(base)
  const run = { ...base, id: 'run-labels', mode, status: 'running' as const }
  const request: ChatTurn = { id: 'chat-req', roleId: 'teamlead', text: run.request, runId: run.id, mode, createdAt: '2026-12-23T01:00:00.000Z', kind: 'request' }
  return renderToStaticMarkup(createElement(ChatThread, {
    state, run, request, comments: [comment], requests: [], draft: false, leadTitle: 'Тимлид', existingRun: undefined,
    t, lang: 'ru', onSuggestion: () => undefined, onOpenRun: () => undefined, onOpenArtifact: () => undefined,
  }))
}

await test('comment/user bubbles render metadata as label pills: Комментарий/Вы and Живой/Демо with live dot, time stays plain', () => {
  const liveComment: ChatTurn = { id: 'chat-comment', roleId: 'teamlead', text: 'да нужно', runId: 'run-labels', mode: 'live', createdAt: '2026-12-23T01:00:00.000Z', kind: 'comment' }
  const html = renderCommentBubble(liveComment, 'live')
  assert.match(html, /orch-chat-user-tag" data-tone="violet">.*?Комментарий<\/span>/)
  assert.match(html, /orch-chat-user-tag" data-tone="violet">.*?orch-icon/)
  assert.match(html, /orch-chat-user-mode" data-tone="success"><span class="orch-chat-live-dot" data-mode="live"/)
  assert.match(html, /orch-chat-live-dot" data-mode="live"[^>]*><\/span>Живой<\/span>/)
  assert.match(html, /orch-chat-user-time/)
  assert.match(html, /orch-chat-user-tag" data-tone="neutral">Вы<\/span>/)
  assert.match(CHAT_INPUT_CSS, /\.orch-chat-user-meta \.orch-pill \{[^}]*background: rgba\(255, 255, 255, 0\.16\);/)
  assert.match(CHAT_INPUT_CSS, /\.orch-chat-user-meta \.orch-chat-live-dot \{[^}]*border-radius: 50%;[^}]*background: #86efac;/)
  assert.match(CHAT_INPUT_CSS, /\.orch-chat-user-meta \.orch-chat-user-time \{[^}]*color: inherit;/)
  const demoHtml = renderCommentBubble({ ...liveComment, id: 'chat-comment-demo', mode: 'demo' }, 'demo')
  assert.match(demoHtml, /orch-chat-user-mode" data-tone="neutral"><span class="orch-chat-live-dot" data-mode="demo"/)
  assert.match(demoHtml, /data-mode="demo"[^>]*><\/span>Демо<\/span>/)
})
