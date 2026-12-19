#!/usr/bin/env node
/**
 * Micro-benchmarks for pure-core hot paths (docs/PERFORMANCE.md).
 * Usage: node --import tsx scripts/bench.mjs
 * No network/LLM; deterministic fixtures from built-in playbooks/roles/skills.
 */
import { performance } from 'node:perf_hooks'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BUILTIN_PLAYBOOKS,
  BUILTIN_ROLES,
  DEFAULT_SETTINGS,
  createRun as createCoreRun,
  expandPlaybook,
  heuristicRoute,
  selectSkillsForTask,
  renderSkillBlock,
} from '../src/core/index.ts'
import { loadBuiltinSkills } from '../src/host/skills.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SKILLS = await loadBuiltinSkills(resolve(ROOT, 'skills'))
const CATALOG = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: SKILLS }
const REQUESTS = [
  'Add CSV export to the orders report with date-range filters and a UI button',
  'Fix timezone drift in the monthly billing report',
  'Review this function for bugs and edge cases: function add(a, b) { return a - b }',
  'Research and compare REST and GraphQL for a small API',
]

function measure(name, iterations, fn) {
  for (let index = 0; index < Math.min(50, iterations); index += 1) fn(index)
  const started = performance.now()
  for (let index = 0; index < iterations; index += 1) fn(index)
  const total = performance.now() - started
  return { name, iterations, totalMs: total, msPerOp: total / iterations }
}

const rows = []
rows.push(measure('heuristicRoute', 5000, index => heuristicRoute(REQUESTS[index % REQUESTS.length], CATALOG)))
const routed = REQUESTS.map(request => heuristicRoute(request, CATALOG))
rows.push(measure('expandPlaybook', 3000, index => {
  const route = routed[index % routed.length]
  const playbook = BUILTIN_PLAYBOOKS.find(item => item.id === route.playbookId) ?? BUILTIN_PLAYBOOKS[0]
  const request = REQUESTS[index % REQUESTS.length]
  return expandPlaybook(playbook, route, request)
}))
const codingRoute = heuristicRoute(REQUESTS[0], CATALOG)
const codingPlaybook = BUILTIN_PLAYBOOKS.find(item => item.id === codingRoute.playbookId) ?? BUILTIN_PLAYBOOKS[0]
const seeds = expandPlaybook(codingPlaybook, codingRoute, REQUESTS[0])
rows.push(measure('createRun', 1000, index => createCoreRun({
  id: 'run-bench-' + String(index),
  request: REQUESTS[0],
  mode: 'demo',
  demo: true,
  playbook: codingPlaybook,
  routing: codingRoute,
  tasks: seeds,
  limits: DEFAULT_SETTINGS.review,
})))
const backend = SKILLS.filter(skill => skill.roles.includes('backend-dev'))
rows.push(measure('selectSkillsForTask', 5000, () => selectSkillsForTask({ skillIds: codingRoute.skillIds, roleId: 'backend-dev' }, SKILLS, BUILTIN_ROLES)))
rows.push(measure('renderSkillBlock', 3000, () => renderSkillBlock(backend, 6000)))

const budgets = {
  heuristicRoute: 0.5,
  expandPlaybook: 1,
  createRun: 2,
  selectSkillsForTask: 0.5,
  renderSkillBlock: 1,
}
console.log('hot path                   ops      total ms   ms/op    budget   status')
let failed = false
for (const row of rows) {
  const budget = budgets[row.name]
  const status = row.msPerOp <= budget ? 'ok' : 'OVER'
  if (status === 'OVER') failed = true
  console.log(
    row.name.padEnd(26),
    String(row.iterations).padStart(6),
    row.totalMs.toFixed(1).padStart(10),
    row.msPerOp.toFixed(4).padStart(8),
    String(budget).padStart(8),
    '  ' + status,
  )
}
console.log('budgets: docs/PERFORMANCE.md (micro-bench on this machine; compare before/after in PRs)')
process.exitCode = failed ? 1 : 0
