/** Host gh token propagation to child shells: external env wins, injected token refreshes, no token = no change. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ensureGhTokenEnv, type GhTokenState } from '../src/host/gh-auth-env.ts'

await test('ensureGhTokenEnv injects the host gh token, refreshes it after re-login and never overrides explicit env tokens', () => {
  const env: NodeJS.ProcessEnv = {}
  const state: GhTokenState = {}
  ensureGhTokenEnv(() => 'tok-1', env, state)
  assert.equal(env['GH_TOKEN'], 'tok-1')
  assert.equal(state.injected, 'tok-1')
  ensureGhTokenEnv(() => 'tok-2', env, state)
  assert.equal(env['GH_TOKEN'], 'tok-2', 'token injected earlier is refreshed')
  assert.equal(state.injected, 'tok-2')
  ensureGhTokenEnv(() => 'tok-3', { GH_TOKEN: 'external', GITHUB_TOKEN: 'gh-ext' }, {})
  assert.equal(env['GH_TOKEN'], 'tok-2', 'explicit GH_TOKEN is preserved')
  const ext: NodeJS.ProcessEnv = { GH_TOKEN: 'external' }
  ensureGhTokenEnv(() => 'tok-3', ext, {})
  assert.equal(ext['GH_TOKEN'], 'external')
  const github: NodeJS.ProcessEnv = { GITHUB_TOKEN: 'gh-ext' }
  ensureGhTokenEnv(() => 'tok-3', github, {})
  assert.equal(github['GH_TOKEN'], undefined, 'GITHUB_TOKEN alone is enough; no GH_TOKEN override')
})

await test('ensureGhTokenEnv leaves env untouched when gh is not logged in', () => {
  const env: NodeJS.ProcessEnv = {}
  ensureGhTokenEnv(() => undefined, env, {})
  assert.equal(env['GH_TOKEN'], undefined)
})
