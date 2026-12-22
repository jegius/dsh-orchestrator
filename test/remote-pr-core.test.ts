/** Pure helpers for remote PR review: remote URL parsing, compare URL, review and /approve comment summarization. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareUrl, parseRemoteRepo, reviewStateFor, summarizeReviews } from '../src/core/remote-pr.ts'
import { RUSSIAN_LANGUAGE } from '../src/core/human-gate-text.ts'
import { remotePrCopy } from '../src/core/pr-remote-text.ts'

await test('remote PR pure helpers: parse GitHub/GitVerse remotes, compare URL, review approval summarization', () => {
  assert.equal(parseRemoteRepo('https://github.com/acme/app.git')?.fullName, 'acme/app')
  assert.equal(parseRemoteRepo('git@github.com:acme/app.git')?.provider, 'github')
  assert.equal(parseRemoteRepo('ssh://git@gitverse.ru/acme/app')?.provider, 'gitverse')
  assert.equal(parseRemoteRepo('https://gitlab.com/acme/app.git'), undefined)
  assert.equal(parseRemoteRepo(undefined), undefined)
  const repo = parseRemoteRepo('https://github.com/acme/app.git')
  assert.ok(repo !== undefined)
  assert.equal(compareUrl(repo, 'main', 'orchestrator/run/task-p1'), 'https://github.com/acme/app/compare/main...orchestrator/run/task-p1?expand=1')
  assert.deepEqual(summarizeReviews([{ reviewer: 'alice', state: 'APPROVED', submittedAt: '2026-12-22T10:00:00Z' }]), { state: 'approved', approvers: ['alice'], changesRequestedBy: [] })
  assert.equal(summarizeReviews([{ reviewer: 'alice', state: 'APPROVED' }, { reviewer: 'bob', state: 'CHANGES_REQUESTED' }]).state, 'changes_requested')
  assert.equal(summarizeReviews([{ reviewer: 'alice', state: 'APPROVED' }, { reviewer: 'alice', state: 'CHANGES_REQUESTED', submittedAt: '2026-12-22T11:00:00Z' }]).state, 'changes_requested')
  assert.equal(summarizeReviews([{ reviewer: 'alice', state: 'APPROVED' }, { reviewer: 'alice', state: 'COMMENTED', submittedAt: '2026-12-22T11:00:00Z' }]).state, 'approved')
  assert.equal(summarizeReviews([{ reviewer: 'alice', state: 'COMMENTED' }]).state, 'pending')
  assert.equal(reviewStateFor('open', [], [{ author: 'owner', body: '/approve', association: 'OWNER' }]).state, 'approved')
  assert.equal(reviewStateFor('open', [], [{ author: 'stranger', body: '/approve', association: 'NONE' }]).state, 'pending')
  assert.equal(reviewStateFor('open', [{ reviewer: 'bob', state: 'CHANGES_REQUESTED' }], [{ author: 'owner', body: '/approve', association: 'OWNER' }]).state, 'changes_requested')
  assert.deepEqual(reviewStateFor('open', [], [{ author: 'owner', body: ' /approve ', association: 'COLLABORATOR' }]).approvers, ['owner'])
})

await test('remote copy: Russian approval notes and events are localized; English fallback is default', () => {
  const ru = remotePrCopy(RUSSIAN_LANGUAGE)
  assert.match(ru.approvalNote('GitHub', '#7', '@alice'), /Одобрено через ревью PR на GitHub \(#7\): @alice/)
  assert.match(ru.approved('GitHub', '@alice'), /Одобрено на GitHub: @alice/)
  assert.match(ru.events.approval('PR-01', 'Одобрено на GitHub'), /проверка апрува/)
  const en = remotePrCopy({ code: 'en', name: 'English', nativeName: 'English' })
  assert.match(en.approvalNote('GitHub', '#7', '@alice'), /Approved via GitHub PR review \(#7\) by @alice/)
  assert.match(en.events.remoteClosed('PR-01', '#7'), /closed after local merge/)
})
