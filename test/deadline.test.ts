/** Activity-aware deadline: idle abort at base, rolling extension on touch, absolute hard cap, parent abort. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withActivityDeadline } from '../src/host/deadline.ts'

const sleep = (ms: number): Promise<void> => new Promise(resolve => { setTimeout(resolve, ms) })

function rejectedOnAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) { reject(signal.reason instanceof Error ? signal.reason : new Error('aborted')); return }
    signal.addEventListener('abort', () => { reject(signal.reason instanceof Error ? signal.reason : new Error('aborted')) }, { once: true })
  })
}

await test('withActivityDeadline: aborts after the base inactivity budget when no touches arrive', async () => {
  const started = Date.now()
  await assert.rejects(withActivityDeadline(new AbortController().signal, { ms: 40, label: 'task x', hardMs: 200 }, signal => rejectedOnAbort(signal)), /timeout after \d+ms during task x/)
  assert.ok(Date.now() - started < 300)
})

await test('withActivityDeadline: activity extends past the base budget but never past the hard cap', async () => {
  const started = Date.now()
  const result = await withActivityDeadline(new AbortController().signal, { ms: 45, label: 'task active', hardMs: 300 }, async (_signal, touch) => {
    const timer = setInterval(touch, 15)
    try { await sleep(130); return 'done' } finally { clearInterval(timer) }
  })
  assert.equal(result, 'done')
  assert.ok(Date.now() - started > 100, 'task outlived the base budget thanks to activity')
  const hardStart = Date.now()
  await assert.rejects(withActivityDeadline(new AbortController().signal, { ms: 40, label: 'task hard', hardMs: 120 }, async (signal, touch) => {
    const timer = setInterval(touch, 15)
    try { await rejectedOnAbort(signal) } finally { clearInterval(timer) }
  }), /timeout after \d+ms during task hard/)
  assert.ok(Date.now() - hardStart < 400, 'hard cap stops a permanently active task')
})

await test('withActivityDeadline: a parent abort wins immediately; already-aborted parent rejects before starting', async () => {
  const parent = new AbortController()
  const pending = withActivityDeadline(parent.signal, { ms: 500, label: 'task parent', hardMs: 1000 }, signal => rejectedOnAbort(signal))
  parent.abort(new Error('run cancelled'))
  await assert.rejects(pending, /run cancelled/)
  await assert.rejects(withActivityDeadline(parent.signal, { ms: 100, label: 'task x', hardMs: 100 }, async signal => rejectedOnAbort(signal)), /run cancelled/)
})
