#!/usr/bin/env node
/**
 * Architecture & file-size ratchet.
 *
 * Enforces the baseline architecture documented in docs/ARCHITECTURE.md:
 *  - every code file <= 300 lines; legacy oversized files live in a baseline
 *    and may only shrink (no growth, no new oversized files);
 *  - dependency direction: core <- host -> (node/DSH), core <- client -> (react/browser),
 *    preview -> client/core, no host/client/node leakage;
 *  - no inline lint/TS suppressions;
 *  - required architecture/rules/IDE config files exist.
 *
 * Usage: node scripts/check-architecture.mjs [--update]
 */
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASELINE = join(ROOT, 'docs/architecture/file-size-baseline.json')
const ROOTS = ['src', 'preview', 'test', 'scripts']
const CODE_EXT = new Set(['.ts', '.tsx', '.mjs', '.js', '.cjs'])
const SKIP = new Set(['node_modules', 'lib', 'dist', 'coverage', '.git'])
const LIMIT = 300
const SELF = 'scripts/check-architecture.mjs'
const FORBIDDEN = /(?:eslint-disable|@ts-ignore|@ts-nocheck|@ts-expect-error)/
const REQUIRED = [
  'AGENTS.md',
  'docs/ARCHITECTURE.md',
  'docs/DEVELOPMENT_RULES.md',
  'docs/TDD.md',
  'docs/PERFORMANCE.md',
  'tsconfig.json',
  'tsconfig.build.json',
  'tsconfig.client.json',
  'eslint.config.mjs',
  'docs/architecture/file-size-baseline.json',
  'docs/architecture/lint-baseline.json',
]

const toPosix = value => value.split(sep).join('/')
const relOf = abs => toPosix(relative(ROOT, abs))

async function walk(relDir, out) {
  const stack = [resolve(ROOT, relDir)]
  while (stack.length > 0) {
    const dir = stack.pop()
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (SKIP.has(entry.name)) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.isFile() && CODE_EXT.has(entry.name.slice(entry.name.lastIndexOf('.')))) out.push(full)
    }
  }
  return out
}

function countLines(text) {
  if (text.length === 0) return 0
  const normalized = text.replace(/\r\n/g, '\n')
  return normalized.split('\n').length - (normalized.endsWith('\n') ? 1 : 0)
}

function layerOf(rel) {
  if (rel.startsWith('src/core/')) return 'core'
  if (rel.startsWith('src/host/')) return 'host'
  if (rel.startsWith('src/client/')) return 'client'
  if (rel === 'preview/screenshot.mjs') return 'scripts'
  if (rel.startsWith('preview/')) return 'preview'
  if (rel.startsWith('test/')) return 'test'
  if (rel.startsWith('scripts/')) return 'scripts'
  return 'other'
}

function importsOf(text) {
  const found = []
  const pattern = /(?:^|\n)\s*(import|export)\s+(type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/g
  for (const match of text.matchAll(pattern)) found.push({ kind: match[1], typeOnly: Boolean(match[2]), spec: match[3] })
  for (const match of text.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) found.push({ kind: 'dynamic', typeOnly: false, spec: match[1] })
  return found
}

function importedLayer(fromRel, spec) {
  if (spec.startsWith('.') || spec.startsWith('/')) {
    const target = spec.startsWith('/') ? relOf(spec) : relOf(resolve(ROOT, dirname(fromRel), spec))
    return layerOf(target)
  }
  return 'bare:' + spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/')
}

function dependencyViolations(files) {
  const violations = []
  for (const item of files) {
    const rel = relOf(item.file)
    const layer = layerOf(rel)
    if (layer === 'test' || layer === 'scripts' || layer === 'other') continue
    const text = item.text
    for (const imp of importsOf(text)) {
      const target = importedLayer(rel, imp.spec)
      const bare = target.startsWith('bare:')
      const pkg = bare ? target.slice(5) : ''
      const fail = message => violations.push({ file: rel, message: message + ' (' + imp.spec + ')' })
      if (layer === 'core') {
        if (bare) fail('core must stay pure: external package imports are forbidden')
        else if (target !== 'core') fail('core may only import core modules')
      } else if (layer === 'host') {
        if (!bare && target === 'client') fail('host must not import client')
        if (bare && (pkg === 'react' || pkg === 'react-dom' || (pkg.startsWith('@deepseek-ai/dsh-client-') && imp.typeOnly !== true))) fail('host must not runtime-import browser/React packages')
      } else if (layer === 'client') {
        if (!bare && target === 'host') fail('client must not import host')
        if (bare && pkg.startsWith('node:')) fail('client must not import node builtins')
        if (bare && pkg.startsWith('@deepseek-ai/') && imp.typeOnly !== true) fail('client may only type-import DSH slot types (runtime bundle must stay DSH-free)')
      } else if (layer === 'preview') {
        if (!bare && target === 'host') fail('preview must not import host')
        if (bare && pkg.startsWith('node:')) fail('preview must not import node builtins')
      }
    }
  }
  return violations
}

async function main() {
  const update = process.argv.includes('--update')
  const files = []
  for (const root of ROOTS) {
    if (existsSync(resolve(ROOT, root))) await walk(root, files)
  }
  const loaded = await Promise.all(files.map(async file => ({ file, text: await readFile(file, 'utf8') })))
  const sizes = loaded.map(item => ({ rel: relOf(item.file), lines: countLines(item.text) }))
  const badGrammar = []
  for (const item of loaded) {
    const rel = relOf(item.file)
    if (rel === SELF || rel === 'eslint.config.mjs') continue
    if (FORBIDDEN.test(item.text)) badGrammar.push({ file: rel, message: 'inline lint/TS suppression found' })
  }
  const baseline = existsSync(BASELINE) ? JSON.parse(await readFile(BASELINE, 'utf8')) : {}
  const nextBaseline = {}
  const sizeViolations = []
  let debtCount = 0
  const debtFiles = []
  for (const item of sizes.sort((a, b) => b.lines - a.lines)) {
    if (item.lines <= LIMIT) continue
    debtCount += 1
    debtFiles.push(item)
    const allowed = baseline[item.rel]
    if (update) {
      nextBaseline[item.rel] = item.lines
    } else if (typeof allowed !== 'number') {
      sizeViolations.push({ file: item.rel, message: 'file exceeds ' + LIMIT + ' lines (' + item.lines + ') and is not in the legacy baseline; decompose it' })
    } else {
      nextBaseline[item.rel] = allowed
      if (item.lines > allowed) sizeViolations.push({ file: item.rel, message: 'legacy oversized file grew: ' + item.lines + ' > baseline ' + allowed + '; decompose instead of growing' })
    }
  }
  const stale = Object.keys(baseline).filter(file => !(file in nextBaseline))
  if (update) {
    await mkdir(dirname(BASELINE), { recursive: true })
    const sorted = Object.fromEntries(Object.entries(nextBaseline).sort(([a], [b]) => a.localeCompare(b)))
    await writeFile(BASELINE, JSON.stringify(sorted, null, 2) + '\n')
    console.log('file-size baseline updated: ' + Object.keys(sorted).length + ' legacy file(s) > ' + LIMIT + ' lines')
    return 0
  }
  const missing = REQUIRED.filter(file => !existsSync(resolve(ROOT, file)))
  const deps = dependencyViolations(loaded)
  const violations = [...sizeViolations, ...badGrammar, ...deps, ...missing.map(file => ({ file, message: 'required file is missing' }))]
  console.log('architecture check: ' + files.length + ' code files; legacy oversized: ' + debtCount + '; baseline entries: ' + Object.keys(nextBaseline).length)
  console.log('largest: ' + debtFiles.slice(0, 6).map(item => item.rel + ' ' + item.lines).join(', '))
  if (stale.length > 0) console.log('decomposed (baseline entries can be removed with --update): ' + stale.join(', '))
  if (violations.length === 0) {
    console.log('architecture: PASS (no new oversized files, no growth, layer rules and suppressions clean)')
    return 0
  }
  console.error('architecture: FAIL (' + violations.length + ' violation(s))')
  for (const item of violations.slice(0, 60)) console.error('  ' + item.file + ': ' + item.message)
  if (violations.length > 60) console.error('  ... and ' + (violations.length - 60) + ' more')
  return 1
}

process.exitCode = await main()
