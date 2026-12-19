#!/usr/bin/env node
/**
 * Strict lint with a burn-down baseline.
 *
 * The full strict rule set lives in eslint.config.mjs. This runner compares
 * current findings with docs/architecture/lint-baseline.json:
 *  - new findings (new file, new rule, or count growth) fail the build;
 *  - legacy findings are counted and visible, never silently disabled;
 *  - baseline entries disappear when the debt is fixed (--update).
 *
 * Inline lint/TS suppressions are forbidden by the lint and architecture checks.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASELINE = join(ROOT, 'docs/architecture/lint-baseline.json')
const TARGETS = ['src', 'preview', 'test', 'scripts', 'eslint.config.mjs']
const ESLINT = join(ROOT, 'node_modules/eslint/bin/eslint.js')

function runEslint() {
  const result = spawnSync(process.execPath, [ESLINT, ...TARGETS, '--format', 'json'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.stderr.trim() !== '') console.error(result.stderr.trim())
  if (result.stdout.trim() === '') {
    console.error('eslint produced no JSON output (exit ' + String(result.status) + ')')
    process.exit(2)
  }
  return JSON.parse(result.stdout)
}

function collect(results) {
  const counts = new Map()
  const messages = []
  for (const result of results) {
    const rel = relative(ROOT, result.filePath).split('\\').join('/')
    for (const message of result.messages) {
      if (message.severity !== 2) continue
      const key = rel + '|' + String(message.ruleId)
      counts.set(key, (counts.get(key) ?? 0) + 1)
      messages.push({ key, rel, line: message.line, rule: String(message.ruleId), text: message.message })
    }
  }
  return { counts, messages }
}

function readBaseline() {
  if (!existsSync(BASELINE)) return {}
  return JSON.parse(readFileSync(BASELINE, 'utf8'))
}

function main() {
  const update = process.argv.includes('--update')
  const results = runEslint()
  const { counts, messages } = collect(results)
  const baseline = readBaseline()
  const sorted = Object.fromEntries([...counts.entries()].sort(([a], [b]) => a.localeCompare(b)))
  const total = messages.length
  if (update) {
    mkdirSync(dirname(BASELINE), { recursive: true })
    writeFileSync(BASELINE, JSON.stringify(sorted, null, 2) + '\n')
    console.log('lint baseline updated: ' + total + ' legacy finding(s) in ' + counts.size + ' file/rule buckets')
    return 0
  }
  const fresh = []
  let suppressed = 0
  for (const [key, count] of counts) {
    const allowed = baseline[key] ?? 0
    if (count > allowed) {
      for (const message of messages.filter(item => item.key === key).slice(allowed)) fresh.push(message)
      suppressed += allowed
    } else suppressed += count
  }
  const fixed = Object.keys(baseline).filter(key => !counts.has(key))
  console.log('lint: ' + total + ' finding(s); legacy suppressed by baseline: ' + suppressed + '; new: ' + fresh.length)
  if (fixed.length > 0) console.log('resolved baseline buckets (run lint:baseline to burn down): ' + fixed.length)
  if (fresh.length === 0) {
    console.log('lint: PASS (no new violations; strict rules are enforced on all new/changed code)')
    return 0
  }
  console.error('lint: FAIL (' + fresh.length + ' new violation(s))')
  for (const item of fresh.slice(0, 80)) console.error('  ' + item.rel + ':' + String(item.line) + '  ' + item.rule + '  ' + item.text)
  if (fresh.length > 80) console.error('  ... and ' + (fresh.length - 80) + ' more')
  return 1
}

process.exitCode = main()
