/** Chat final-artifact button state: disabled while the run is still generating the artifact. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artifactAvailability } from '../src/client/chat-artifact.ts'

await test('artifactAvailability: ready only when the artifact exists', () => {
  assert.equal(artifactAvailability(true, false), 'ready')
  assert.equal(artifactAvailability(true, true), 'ready')
})

await test('artifactAvailability: generating while the run is active, unavailable after it without an artifact', () => {
  assert.equal(artifactAvailability(false, true), 'generating')
  assert.equal(artifactAvailability(false, false), 'unavailable')
})
