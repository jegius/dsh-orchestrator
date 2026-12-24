/**
 * Offline artifact verification for dsh-orchestrator.
 *
 * Checks the bundle manifest, bundle patch, built host/client artifacts,
 * client closure-factory envelope, external module requests, and the built-in
 * skill library. Functional core/service tests live in test/*.test.ts.
 *
 * Standalone: run after 'pnpm build' (checks live lib/), or via scripts/verify-build.mjs (ORCHESTRATOR_LIB_DIR=temp build).
 */
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const libDir = resolve(root, process.env.ORCHESTRATOR_LIB_DIR ?? 'lib')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const checks = []

async function check(name, fn) {
  await Promise.resolve().then(fn)
  checks.push(name)
  console.log('  ok  ' + name)
}

console.log('manifest')
await check('package identity and exports are present', () => {
  assert.equal(pkg.name, 'dsh-orchestrator')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.main, 'lib/index.js')
  assert.ok(existsSync(resolve(libDir, 'index.js')), 'lib/index.js is missing; run pnpm build first')
  assert.ok(existsSync(resolve(libDir, 'types/index.d.ts')), 'lib/types/index.d.ts is missing')
})
await check('dsh.bundle.patch points to the bundle patch with the package row', () => {
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
  const patch = readFileSync(resolve(root, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /- insert:/)
  assert.ok(patch.includes('name: ' + pkg.name), 'patch row name must equal package name')
  assert.ok(patch.includes('id: orchestrator'))
})
await check('dsh.client declares web platform and slot-owning package edges', () => {
  assert.equal(pkg.dsh?.client?.platform, 'web')
  for (const edge of ['@deepseek-ai/dsh-client-ui-layout', '@deepseek-ai/dsh-client-ui-renderer', '@deepseek-ai/dsh-client-ui-sidebar']) {
    assert.ok(pkg.dsh.client.inject.includes(edge), 'missing client inject edge: ' + edge)
  }
})
await check('engines.dsh accepts the installed 0.2.2-rc.3 runtime and excludes 0.3.x', () => {
  assert.match(pkg.engines?.dsh ?? '', /0\.2\.2-rc\.3/)
  assert.match(pkg.engines?.dsh ?? '', /<0\.3\.0/)
})
await check('client export resolves to a built bundle', () => {
  const entry = pkg.exports['./client']
  const rel = typeof entry === 'string' ? entry : entry?.default
  assert.equal(rel, './lib/client.js')
  assert.ok(existsSync(resolve(libDir, 'client.js')))
  assert.ok(statSync(resolve(libDir, 'client.js')).size > 1000, 'client bundle is suspiciously small')
})
await check('built-in skill library contains the 15 required skills', () => {
  const skillsDir = resolve(root, 'skills')
  const dirs = readdirSync(skillsDir).filter(name => existsSync(resolve(skillsDir, name, 'SKILL.md')))
  const required = ['planning', 'requirements', 'architecture', 'research', 'source-verification', 'frontend', 'backend', 'testing', 'review-core', 'review-code', 'review-research', 'review-architecture', 'review-tests', 'review-final', 'delivery']
  for (const id of required) assert.ok(dirs.includes(id), 'missing built-in skill: ' + id)
  assert.ok(dirs.length >= 15)
})

console.log('client bundle envelope')
await check('registers window.__ModuleLoader__.load({ id, factory }) under the package name', () => {
  const code = readFileSync(resolve(libDir, 'client.js'), 'utf8')
  let registration
  const window = { __ModuleLoader__: { load(value) { registration = value } } }
  new Function('window', code)(window)
  assert.ok(registration, 'no registration captured')
  assert.equal(registration.id, pkg.name)
  assert.equal(typeof registration.factory, 'function')
  assert.equal(registration.chunk, undefined)
})
await check('factory exports apply/inject and only requires platform-baseline modules', () => {
  const code = readFileSync(resolve(libDir, 'client.js'), 'utf8')
  let registration
  const window = { __ModuleLoader__: { load(value) { registration = value } } }
  new Function('window', code)(window)
  const nodeRequire = createRequire(import.meta.url)
  const requested = new Set()
  const fakeRequire = (specifier) => {
    requested.add(specifier)
    if (specifier === 'react' || specifier === 'react/jsx-runtime') return nodeRequire(specifier)
    throw new Error('unexpected runtime require: ' + specifier)
  }
  fakeRequire.asset = reference => reference
  const exports = registration.factory(fakeRequire)
  assert.equal(typeof exports.apply, 'function')
  assert.ok(Array.isArray(exports.inject))
  assert.ok(exports.inject.includes('slots'), 'client plugin must inject slots')
  assert.ok(exports.inject.every((name) => name === 'slots' || name === 'layout'), 'unexpected injected client service: ' + exports.inject.join(','))
  for (const specifier of requested) {
    assert.ok(['react', 'react/jsx-runtime'].includes(specifier), 'unexpected external: ' + specifier)
  }
  assert.equal(exports.name, undefined, 'client bundle should not export a plugin name; the boot row provides it')
})
await check('bundle does not reference host or node built-ins', () => {
  const code = readFileSync(resolve(libDir, 'client.js'), 'utf8')
  assert.doesNotMatch(code, /node:fs|node:crypto|node:child_process/)
  assert.doesNotMatch(code, /@deepseek-ai\/dsh-client-connection/)
})

console.log('host bundle')
await check('host entry exports the OrchestratorService default and version', async () => {
  const mod = await import(pathToFileURL(resolve(libDir, 'index.js')).href)
  assert.equal(typeof mod.default, 'function')
  assert.equal(mod.ORCHESTRATOR_VERSION, pkg.version)
})

console.log('\n' + checks.length + ' artifact checks passed.')