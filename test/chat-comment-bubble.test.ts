/** Chat comment/answer bubble layout: right-aligned full-width row, wrapping metadata and wrapping receipt note (no clipped text). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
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
