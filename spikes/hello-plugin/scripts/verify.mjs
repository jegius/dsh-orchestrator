/**
 * Offline verification for the hello-plugin artifact:
 *  1. package.json manifest + bundle patch + exports + engines.dsh;
 *  2. built client.js closure-factory envelope and external module requests;
 *  3. host service mutations and exact Fetch route handlers (JSON + SSE);
 *  4. SSE close semantics (abort -> stream closes, subscriber removed).
 *
 * Run after `pnpm build`:  node scripts/verify.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HelloBoard, BoardError } from '../lib/board.js'
import {
  createBoardRoutes,
  handleBoardEvents,
  handleGetBoard,
} from '../lib/routes.js'
import {
  BOARD_CARDS_PATH,
  BOARD_EVENTS_PATH,
  BOARD_MOVE_PATH,
  BOARD_PATH,
  COLUMN_ORDER,
} from '../lib/shared.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const checks = []
function check(name, fn) {
  return Promise.resolve().then(fn).then(() => { checks.push(name); console.log('  ok  ' + name) })
}

console.log('manifest')
await check('package name is dsh-orchestrator-hello', () => {
  assert.equal(pkg.name, 'dsh-orchestrator-hello')
})
await check('dsh.bundle.patch exists and is a YAML insert', () => {
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
  const patch = readFileSync(resolve(root, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /- insert:/)
  assert.match(patch, new RegExp('name: ' + pkg.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
})
await check('dsh.client declares web platform and package edges', () => {
  assert.equal(pkg.dsh?.client?.platform, 'web')
  assert.ok(Array.isArray(pkg.dsh.client.inject) && pkg.dsh.client.inject.length > 0)
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-layout'))
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar'))
})
await check('exports["./client"] resolves to a built bundle', () => {
  const client = pkg.exports['./client']
  const rel = typeof client === 'string' ? client : client?.default
  assert.equal(typeof rel, 'string')
  const file = resolve(root, rel)
  assert.ok(existsSync(file), file)
  assert.ok(statSync(file).size > 0)
})
await check('exports["."] resolves to the built host entry', () => {
  const entry = pkg.exports['.']
  const rel = entry?.default ?? entry
  assert.ok(existsSync(resolve(root, rel)))
  assert.equal(pkg.main, 'lib/index.js')
})
await check('engines.dsh accepts 0.2.2-rc.3 and rejects 0.3.0 prereleases', async () => {
  const semver = createRequire(import.meta.url)('semver')
  assert.ok(semver.satisfies('0.2.2-rc.3', pkg.engines.dsh, { includePrerelease: true }))
  assert.ok(semver.satisfies('0.2.2-rc.4', pkg.engines.dsh, { includePrerelease: true }))
  assert.ok(semver.satisfies('0.2.3-alpha.1', pkg.engines.dsh, { includePrerelease: true }))
  assert.ok(!semver.satisfies('0.3.0-rc.4', pkg.engines.dsh, { includePrerelease: true }))
})
await check('peerDependencies cover runtime-shared packages', () => {
  for (const name of ['@deepseek-ai/cordis', '@deepseek-ai/dsh-client-ui-layout', '@deepseek-ai/dsh-client-ui-sidebar', 'react']) {
    assert.ok(name in pkg.peerDependencies, name)
  }
})

console.log('client bundle envelope')
await check('registers window.__ModuleLoader__.load({ id, factory })', () => {
  const code = readFileSync(resolve(root, 'lib/client.js'), 'utf8')
  let registration
  const window = { __ModuleLoader__: { load(value) { registration = value } } }
  // eslint-disable-next-line no-new-func
  new Function('window', code)(window)
  assert.ok(registration, 'no registration captured')
  assert.equal(registration.id, pkg.name)
  assert.equal(typeof registration.factory, 'function')
  assert.equal(registration.chunk, undefined)
})
await check('factory exports apply/inject and only requires platform seeds', () => {
  const code = readFileSync(resolve(root, 'lib/client.js'), 'utf8')
  let registration
  const window = { __ModuleLoader__: { load(value) { registration = value } } }
  new Function('window', code)(window)
  const nodeRequire = createRequire(import.meta.url)
  const requested = []
  const fakeRequire = (specifier) => {
    requested.push(specifier)
    if (specifier === 'react' || specifier === 'react/jsx-runtime') return nodeRequire(specifier)
    throw new Error('unexpected require: ' + specifier)
  }
  fakeRequire.asset = reference => reference
  const exports = registration.factory(fakeRequire)
  assert.equal(typeof exports.apply, 'function')
  assert.ok(Array.isArray(exports.inject))
  assert.deepEqual(exports.inject, ['slots', 'layout'])
  assert.deepEqual([...new Set(requested)].sort(), ['react', 'react/jsx-runtime'])
  assert.equal(exports.name, undefined, 'client plugin name should be omitted; entry name comes from the graph row')
})
await check('bundle does not reference host/node modules', () => {
  const code = readFileSync(resolve(root, 'lib/client.js'), 'utf8')
  assert.doesNotMatch(code, /node:fs|node:crypto|from "node:/)
  assert.doesNotMatch(code, /@deepseek-ai\/dsh-client-connection/)
})

console.log('host wiring')
await check('host entry is a function plugin with name/inject/apply and no runtime @deepseek-ai imports', async () => {
  const plugin = await import('../lib/index.js')
  assert.equal(plugin.name, 'orchestrator-hello')
  assert.deepEqual(plugin.inject, [])
  assert.equal(typeof plugin.apply, 'function')
  for (const file of ['index.js', 'board.js', 'routes.js', 'shared.js']) {
    const source = readFileSync(resolve(root, 'lib', file), 'utf8')
    assert.doesNotMatch(source, /from ['"]@deepseek-ai\//, file + ' must not runtime-import @deepseek-ai packages')
  }
})
await check('apply() provides helloBoard and registers four routes once connection exists', async () => {
  const plugin = await import('../lib/index.js')
  const provided = new Map()
  const registered = []
  const injected = []
  const disposeCalls = []
  const scope = {
    connection: { fetch: { register(route) { registered.push(route); return async () => { disposeCalls.push(route.path) } } } },
    effect(fn, label) { const disposer = fn(); return disposer },
  }
  const fakeCtx = {
    provide(name, value) { provided.set(name, value); return () => {} },
    inject(deps, callback) { injected.push([...deps]); callback(scope) },
  }
  plugin.apply(fakeCtx)
  assert.ok(provided.has('helloBoard'), 'ctx.provide("helloBoard", ...) was not called')
  const board = provided.get('helloBoard')
  assert.equal(typeof board.snapshot, 'function')
  assert.equal(typeof board.addCard, 'function')
  assert.equal(board.snapshot().columns.length, 3)
  assert.deepEqual(injected, [['connection']])
  assert.deepEqual(registered.map(route => route.path).sort(), [BOARD_CARDS_PATH, BOARD_EVENTS_PATH, BOARD_MOVE_PATH, BOARD_PATH].sort())
  assert.ok(registered.every(route => typeof route.fetch === 'function'))
  // The routes close over the same service instance exposed on ctx.
  const response = await registered.find(route => route.path === BOARD_CARDS_PATH).fetch(
    new Request('http://dsh.internal' + BOARD_CARDS_PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'via service' }) }),
  )
  assert.equal(response.status, 201)
  assert.ok(board.snapshot().columns[0].cards.some(card => card.title === 'via service'))
})

console.log('board service')
await check('initial snapshot has three ordered columns and seeded cards', () => {
  const board = new HelloBoard()
  const snapshot = board.snapshot()
  assert.equal(snapshot.title, 'Orchestrator board')
  assert.deepEqual(snapshot.columns.map(column => column.id), [...COLUMN_ORDER])
  assert.equal(snapshot.revision, 0)
  assert.equal(snapshot.columns.reduce((total, column) => total + column.cards.length, 0), 2)
})
await check('addCard appends to backlog, bumps revision, notifies subscribers', () => {
  const board = new HelloBoard()
  const seen = []
  const unsubscribe = board.subscribe(snapshot => seen.push(snapshot.revision))
  assert.equal(board.listenerCount, 1)
  const card = board.addCard('  Ship the spike  ')
  assert.equal(card.title, 'Ship the spike')
  assert.equal(card.column, 'backlog')
  assert.equal(board.snapshot().revision, 1)
  assert.equal(board.snapshot().columns[0].cards.at(-1).id, card.id)
  assert.deepEqual(seen, [1])
  unsubscribe()
  assert.equal(board.listenerCount, 0)
})
await check('moveCard moves between columns and rejects bad input', () => {
  const board = new HelloBoard()
  const card = board.addCard('Move me')
  assert.equal(board.moveCard(card.id, 'doing').column, 'doing')
  assert.ok(board.snapshot().columns[1].cards.some(candidate => candidate.id === card.id))
  assert.throws(() => board.addCard('   '), (error) => error instanceof BoardError && error.code === 'invalid-title')
  assert.throws(() => board.moveCard('missing', 'done'), (error) => error instanceof BoardError && error.code === 'unknown-card')
  assert.throws(() => board.moveCard(card.id, 'nope'), (error) => error instanceof BoardError && error.code === 'invalid-column')
})
await check('subscriber exceptions do not break other subscribers or the mutation', () => {
  const board = new HelloBoard()
  const seen = []
  board.subscribe(() => { throw new Error('boom') })
  board.subscribe(snapshot => seen.push(snapshot.revision))
  const originalWarn = console.warn
  console.warn = () => {}
  try { board.addCard('Still works') } finally { console.warn = originalWarn }
  assert.deepEqual(seen, [1])
})

console.log('exact Fetch routes')
const board = new HelloBoard()
const routes = createBoardRoutes(board)
const routeByPath = new Map(routes.map(route => [route.path, route]))

await check('route table uses the full /api/... path and endpoint-safe segments', () => {
  assert.deepEqual([...routeByPath.keys()].sort(), [BOARD_CARDS_PATH, BOARD_EVENTS_PATH, BOARD_MOVE_PATH, BOARD_PATH].sort())
  for (const path of routeByPath.keys()) {
    assert.ok(path.startsWith('/api/'), path)
    for (const segment of path.slice('/api/'.length).split('/')) {
      assert.match(segment, /^[A-Za-z0-9_$.-]+$/, 'endpoint segment: ' + segment)
    }
  }
  assert.deepEqual(routeByPath.get(BOARD_PATH).methods, ['GET'])
  assert.deepEqual(routeByPath.get(BOARD_EVENTS_PATH).methods, ['GET'])
  assert.deepEqual(routeByPath.get(BOARD_CARDS_PATH).methods, ['POST'])
  assert.deepEqual(routeByPath.get(BOARD_MOVE_PATH).methods, ['POST'])
  assert.equal(routeByPath.get(BOARD_EVENTS_PATH).requestBody, 'buffered')
})
await check('GET board returns the snapshot as JSON', async () => {
  const response = await routeByPath.get(BOARD_PATH).fetch(new Request('http://dsh.internal' + BOARD_PATH))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const body = await response.json()
  assert.deepEqual(body.columns.map(column => column.id), [...COLUMN_ORDER])
})
await check('POST cards validates JSON + title and returns 201 snapshot', async () => {
  const post = (body) => routeByPath.get(BOARD_CARDS_PATH).fetch(new Request('http://dsh.internal' + BOARD_CARDS_PATH, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body),
  }))
  assert.equal((await post('{bad')).status, 400)
  assert.equal((await post({ title: '   ' })).status, 400)
  assert.equal((await post({ title: 42 })).status, 400)
  const accepted = await post({ title: 'Route-tested card' })
  assert.equal(accepted.status, 201)
  const body = await accepted.json()
  assert.equal(body.card.title, 'Route-tested card')
  assert.equal(body.snapshot.revision, 1)
})
await check('POST move validates id/column and returns 404 for unknown card', async () => {
  const post = (body) => routeByPath.get(BOARD_MOVE_PATH).fetch(new Request('http://dsh.internal' + BOARD_MOVE_PATH, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }))
  const current = await (await routeByPath.get(BOARD_PATH).fetch(new Request('http://dsh.internal' + BOARD_PATH))).json()
  const card = current.columns[0].cards[0]
  assert.ok(card)
  assert.equal((await post({ id: card.id, column: 'nope' })).status, 400)
  assert.equal((await post({ id: 'missing', column: 'done' })).status, 404)
  const moved = await post({ id: card.id, column: 'doing' })
  assert.equal(moved.status, 200)
  const body = await moved.json()
  assert.equal(body.card.column, 'doing')
})

console.log('SSE')
function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timed out: ' + label)), ms)),
  ])
}
async function readNextEvent(reader, decoder, state) {
  for (;;) {
    const boundary = state.buffer.indexOf('\n\n')
    if (boundary !== -1) {
      const block = state.buffer.slice(0, boundary)
      state.buffer = state.buffer.slice(boundary + 2)
      const lines = block.split('\n')
      const eventLine = lines.find(line => line.startsWith('event:'))
      const dataLine = lines.find(line => line.startsWith('data:'))
      if (eventLine !== undefined && dataLine !== undefined) {
        return { event: eventLine.slice(6).trim(), data: JSON.parse(dataLine.slice(5).trim()) }
      }
      continue
    }
    const { value, done } = await withTimeout(reader.read(), 2000, 'SSE read')
    if (done) return undefined
    state.buffer += decoder.decode(value, { stream: true })
  }
}

await check('SSE sends snapshot on connect, pushes mutations, cleans up on abort', async () => {
  const sseBoard = new HelloBoard()
  const abort = new AbortController()
  const request = new Request('http://dsh.internal' + BOARD_EVENTS_PATH, {
    signal: abort.signal,
    headers: { accept: 'text/event-stream' },
  })
  const response = handleBoardEvents(sseBoard, request)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8')
  assert.equal(response.headers.get('cache-control'), 'no-cache, no-transform')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const state = { buffer: '' }
  try {
    const initial = await readNextEvent(reader, decoder, state)
    assert.equal(initial.event, 'snapshot')
    assert.equal(initial.data.revision, 0)
    assert.equal(sseBoard.listenerCount, 1)
    sseBoard.addCard('SSE push')
    const pushed = await readNextEvent(reader, decoder, state)
    assert.equal(pushed.event, 'snapshot')
    assert.equal(pushed.data.revision, 1)
    assert.ok(pushed.data.columns[0].cards.some(card => card.title === 'SSE push'))
    abort.abort()
    const end = await withTimeout(reader.read(), 2000, 'SSE close')
    assert.equal(end.done, true)
    assert.equal(sseBoard.listenerCount, 0, 'abort must unsubscribe')
  } finally {
    try { await reader.cancel() } catch {}
  }
})
await check('SSE closes immediately for an already-aborted signal', async () => {
  const sseBoard = new HelloBoard()
  const response = handleBoardEvents(sseBoard, new Request('http://dsh.internal' + BOARD_EVENTS_PATH, { signal: AbortSignal.abort() }))
  const reader = response.body.getReader()
  const end = await withTimeout(reader.read(), 2000, 'pre-aborted close')
  assert.equal(end.done, true)
  assert.equal(sseBoard.listenerCount, 0)
})

console.log('')
console.log('PASS ' + checks.length + ' checks')
