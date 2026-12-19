/**
 * Engineering-rules tests (TDD guard for AGENTS.md / docs/DEVELOPMENT_RULES.md).
 * Verifies the ratchets and architecture invariants independently of the scripts.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CODE_ROOTS = ['src', 'preview', 'test', 'scripts']
const CODE_EXT = ['.ts', '.tsx', '.mjs', '.js', '.cjs']
const SKIP_DIRS = new Set(['node_modules', 'lib', 'dist', 'coverage', '.git'])
const SELF = 'test/rules.test.ts'
const CHECKER = 'scripts/check-architecture.mjs'
const LIMIT = 300
// Built from parts so this test can scan itself without matching its own pattern.
const SUPPRESSION = new RegExp(['eslint', 'disable'].join('-') + '|@ts-' + '(?:ignore|nocheck|expect-error)')
const TS_ANY = /@ts-(?:ignore|nocheck|expect-error)/

function walk(relDir: string, out: string[]): string[] {
  const stack = [path.resolve(ROOT, relDir)]
  while (stack.length > 0) {
    const dir = stack.pop()
    if (dir === undefined) break
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.isFile() && CODE_EXT.some(ext => entry.name.endsWith(ext))) out.push(full)
    }
  }
  return out
}

function allCodeFiles(): string[] {
  return CODE_ROOTS.flatMap(root => (existsSync(path.resolve(ROOT, root)) ? walk(root, []) : []))
}

function rel(abs: string): string {
  return path.relative(ROOT, abs).split('\\').join('/')
}

function countLines(text: string): number {
  if (text.length === 0) return 0
  const normalized = text.replace(/\r\n/g, '\n')
  return normalized.split('\n').length - (normalized.endsWith('\n') ? 1 : 0)
}

function readBaseline(name: string): Record<string, number> {
  return JSON.parse(readFileSync(path.resolve(ROOT, 'docs/architecture', name), 'utf8')) as Record<string, number>
}

await test('architecture ratchet passes and files outside baseline are <= 300 lines', () => {
  const result = spawnSync(process.execPath, [path.resolve(ROOT, CHECKER)], { cwd: ROOT, encoding: 'utf8' })
  assert.equal(result.status, 0, 'architecture checker must pass: ' + result.stderr)
  assert.match(result.stdout, /architecture: PASS/)
  const baseline = readBaseline('file-size-baseline.json')
  for (const abs of allCodeFiles()) {
    const relPath = rel(abs)
    if (SELF === relPath) continue
    const lines = countLines(readFileSync(abs, 'utf8'))
    if (relPath in baseline) {
      const allowed = baseline[relPath] ?? LIMIT
      assert.ok(lines <= allowed, `${relPath} grew above baseline (${String(lines)} > ${String(allowed)})`)
      assert.ok(allowed >= LIMIT, `${relPath} should not be in baseline while <= ${String(LIMIT)} lines`)
    } else {
      assert.ok(lines <= LIMIT, `${relPath} is not in the legacy baseline but has ${String(lines)} lines (> ${String(LIMIT)})`)
    }
  }
  assert.ok(!(SELF in baseline), 'new rule tests must be clean (not in baseline)')
})

await test('no inline lint/TS suppressions or any-casts in code', () => {
  for (const abs of allCodeFiles()) {
    const path = rel(abs)
    if (path === CHECKER || path === SELF) continue
    const text = readFileSync(abs, 'utf8')
    assert.equal(SUPPRESSION.test(text), false, 'inline suppression found in ' + path)
    assert.equal(TS_ANY.test(text), false, 'inline TS suppression found in ' + path)
    assert.equal(/as\s+any\b/.test(text), false, 'as any found in ' + path)
  }
})

await test('core stays pure: no host/client/node/react/DSH imports', () => {
  const forbidden = /from\s+['"](?:node:|react|react-dom|@deepseek-ai\/|\.\.\/(?:host|client)\/|\.\.\/\.\.\/(?:host|client)\/)/
  for (const abs of allCodeFiles().filter(file => rel(file).startsWith('src/core/'))) {
    const text = readFileSync(abs, 'utf8')
    assert.equal(forbidden.test(text), false, 'core purity violated in ' + rel(abs))
  }
})

await test('new/changed tooling and rule tests have zero strict-lint findings', () => {
  const baseline = readBaseline('lint-baseline.json')
  const newFiles = ['scripts/bench.mjs', 'scripts/check-architecture.mjs', 'scripts/lint.mjs', 'test/rules.test.ts']
  for (const file of newFiles) {
    const keys = Object.keys(baseline).filter(key => key.startsWith(file + '|'))
    assert.deepEqual(keys, [], 'new file must not appear in lint baseline: ' + file)
  }
})

await test('developer skills embed the project rules (frontend, backend, review, architecture, testing)', () => {
  const required = [/300 lines/i, /TDD|Red -> Green/i, /lint:strict|pnpm lint/i, /performance/i, /architecture/i]
  for (const skill of ['frontend', 'backend', 'review-code', 'architecture', 'testing']) {
    const text = readFileSync(path.resolve(ROOT, 'skills', skill, 'SKILL.md'), 'utf8')
    for (const pattern of required) {
      assert.match(text, pattern, 'skill ' + skill + ' must embed rules (' + String(pattern) + ')')
    }
  }
})
