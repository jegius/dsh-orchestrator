/** Atomic state writes: temp paths must be unique per write so concurrent persists never race on rename. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { atomicWrite, readJsonFile } from '../src/host/store-fs.ts'

await test('atomicWrite: concurrent writes to the same file never collide on the temp path', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-orch-atomic-'))
  try {
    const file = path.join(dir, 'active-run.json')
    await Promise.all(Array.from({ length: 80 }, (_, index) => atomicWrite(file, JSON.stringify({ runId: 'run-' + String(index) }))))
    const saved = await readJsonFile<{ runId?: string }>(file, {})
    assert.match(saved.runId ?? '', /^run-\d+$/, 'the final file is valid JSON from one of the concurrent writers')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
