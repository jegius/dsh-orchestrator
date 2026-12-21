/** Preview mock: materialize an in-memory artifact directory (README + task files + sources). */
import { buildArtifactTree, type ArtifactTreeNode, type ArtifactTreeView } from '../src/core/artifact-tree.ts'
import type { Run, Task } from '../src/core/types.ts'

export interface MockArtifactBundle extends ArtifactTreeView {
  contents: Record<string, string>
}

function pad(index: number): string {
  return String(index + 1).padStart(2, '0')
}

function artifactBlocks(task: Task): string[] {
  const artifact = task.artifact
  if (artifact === undefined) return []
  const blocks: string[] = []
  if (artifact.summary.trim() !== '') blocks.push('## Summary', '', artifact.summary.trim(), '')
  const content = (artifact.content ?? '').trim()
  if (content !== '' && content !== artifact.summary.trim()) blocks.push('## Artifact', '', content, '')
  const links = artifact.links ?? []
  if (links.length > 0) blocks.push('## Sources', '', ...links.map(link => '- ' + link), '')
  return blocks
}

function reviewBlocks(task: Task): string[] {
  const reviews = task.reviews ?? []
  if (reviews.length === 0) return []
  return ['## Reviews', '', ...reviews.map(review => '- round ' + String(review.round) + ': ' + review.verdict + ' — ' + review.summary), '']
}

function taskDoc(task: Task, index: number): string {
  const header = ['# ' + String(index + 1) + '. ' + task.title, '', '- key: \`' + task.key + '\`', '- role: \`' + task.roleId + '\`', '- status: ' + task.status, '']
  return [...header, ...artifactBlocks(task), ...reviewBlocks(task)].join('\n').trimEnd() + '\n'
}

function sourcesDoc(run: Run): string | undefined {
  const lines: string[] = ['# Sources', '']
  for (const task of run.tasks) {
    for (const link of task.artifact?.links ?? []) lines.push('- ' + link)
  }
  return lines.length > 2 ? lines.join('\n') + '\n' : undefined
}

const SAMPLE_SOURCES: Record<string, string> = {
  'server/leetcode-2060/solution.js': [
    '/** LeetCode 2060 — possiblyEquals: lagging-side surplus DP (winner: minimal time, best-known space). */',
    'function possiblyEquals(s1, s2) {',
    '  const digits = (s) => s.match(/[0-9]+|[a-z]/g) ?? []',
    '  const build = (tokens) => {',
    '    const levels = new Map()',
    '    const walk = (i, steps) => {',
    '      if (i === tokens.length) { levels.set(steps, true); return }',
    '      const token = tokens[i]',
    '      if (/^[0-9]+$/.test(token)) {',
    '        let value = 0',
    '        for (let k = 0; k < token.length; k += 1) {',
    '          value = value * 10 + Number(token[k])',
    '          walk(i + 1, steps + value)',
    '        }',
    '        return',
    '      }',
    '      walk(i + 1, steps + 1)',
    '    }',
    '    walk(0, 0)',
    '    return levels',
    '  }',
    '  const left = build(digits(s1))',
    '  const right = build(digits(s2))',
    '  for (const steps of left.keys()) if (right.has(steps)) return true',
    '  return false',
    '}',
    '',
    'module.exports = { possiblyEquals }',
  ].join('\n') + '\n',
  'server/leetcode-2060/HANDOFF.md': '# Handoff — LeetCode 2060\n\n- `solution.js` exports `possiblyEquals(s1, s2)` (CommonJS).\n- Complexity: O(n·m·(B1+B2+1)) time, auxiliary O((J+1)(min(n,m)+1)(B1+B2+1)) bytes — best known.\n- Verified by 80 tests, oracle self-check and extended differential probe.\n',
  'apps/api/src/billing/report.ts': [
    "import type { Order } from '../orders.ts'",
    '',
    "/** Bucket orders by UTC year-month so midnight/DST boundaries never shift the month. */",
    'export function monthlyTotals(orders: readonly Order[]): Record<string, number> {',
    '  const totals: Record<string, number> = {}',
    '  for (const order of orders) {',
    '    const month = order.createdAt.slice(0, 7) // UTC YYYY-MM',
    '    totals[month] = (totals[month] ?? 0) + order.amount',
    '  }',
    '  return totals',
    '}',
  ].join('\n') + '\n',
  'apps/api/test/billing.report.test.ts': [
    "import assert from 'node:assert/strict'",
    "import { monthlyTotals } from '../src/billing/report.ts'",
    '',
    "it('keeps orders just after midnight UTC in the correct month', () => {",
    "  assert.deepEqual(monthlyTotals([{ createdAt: '2026-03-01T00:12:00Z', amount: 470 }]), { '2026-03': 470 })",
    '})',
  ].join('\n') + '\n',
  'apps/api/test/billing.report.regression.test.ts': [
    "import assert from 'node:assert/strict'",
    "import { monthlyTotals } from '../src/billing/report.ts'",
    '',
    "it('reproduces the original timezone drift (order #4821 stays in March)', () => {",
    "  assert.equal(monthlyTotals([{ createdAt: '2026-03-01T00:12:00Z', amount: 470 }])['2026-03'], 470)",
    '})',
  ].join('\n') + '\n',
  'docs/bugs/tz-drift.md': '# Timezone drift — March 2026 ledger\n\nOrder #4821 (2026-03-01T00:12:00Z) is grouped into February by local getMonth().\n',
}

function genericSource(file: string): string {
  if (file.toLowerCase().endsWith('.md')) return '# ' + file + '\n\nPreview mock document for `' + file + '`.\n'
  if (file.endsWith('package.json')) return '{\n  "name": "acme-billing",\n  "private": true,\n  "scripts": { "test": "node --test" }\n}\n'
  return '// Preview mock source: ' + file + '\nexport const file = ' + JSON.stringify(file) + '\n'
}

function sourceFiles(run: Run): string[] {
  const found = new Set<string>()
  const add = (files: readonly string[] | undefined): void => { for (const file of files ?? []) if (file.includes('.') && !file.endsWith('/')) found.add(file.replace(/^\.?\/+/, '')) }
  add(run.artifact?.files)
  for (const task of run.tasks) add(task.artifact?.files)
  for (const pr of run.delivery?.prs ?? []) add(pr.files.map(file => file.path))
  return [...found].sort((a, b) => a.localeCompare(b))
}

/** Build the mock artifact directory bundle shown by the preview viewer. */
export function mockArtifactBundle(run: Run): MockArtifactBundle | undefined {
  const artifact = run.artifact
  if (artifact === undefined) return undefined
  const contents: Record<string, string> = {}
  const main = (artifact.content ?? '').trim() || artifact.summary || ''
  contents['README.md'] = main.endsWith('\n') ? main : main + '\n'
  run.tasks.forEach((task, index) => {
    if (task.artifact === undefined) return
    contents['tasks/' + pad(index) + '-' + task.key + '.md'] = taskDoc(task, index)
  })
  for (const file of sourceFiles(run)) contents['files/' + file] = SAMPLE_SOURCES[file] ?? genericSource(file)
  const sources = sourcesDoc(run)
  if (sources !== undefined) contents['sources.md'] = sources
  const root = 'preview://' + run.id
  const view = buildArtifactTree({ root, rootName: run.id, mainFile: 'README.md', files: Object.keys(contents).map(path => ({ path, size: new TextEncoder().encode(contents[path] ?? '').length })) })
  return { ...view, contents }
}

/** Render one mock artifact file (defaults to README.md). */
export function mockArtifactFile(run: Run, file?: string): { bundle: MockArtifactBundle; file: string; content: string; title: string; kind: 'readme' | 'file' } | undefined {
  const bundle = mockArtifactBundle(run)
  if (bundle === undefined) return undefined
  const wanted = (file ?? bundle.mainFile).replace(/^\/+/, '')
  const content = bundle.contents[wanted]
  if (content === undefined) return undefined
  const name = wanted.includes('/') ? wanted.slice(wanted.lastIndexOf('/') + 1) : wanted
  return { bundle, file: wanted, content, title: name, kind: name.toLowerCase().startsWith('readme') ? 'readme' : 'file' }
}

/** All file paths under a mock directory path. */
export function mockTreeFiles(nodes: readonly ArtifactTreeNode[], path: string): string[] {
  const found: string[] = []
  const visit = (node: ArtifactTreeNode): void => {
    if (node.kind === 'file') {
      if (node.path === path || node.path.startsWith(path + '/')) found.push(node.path)
      return
    }
    for (const child of node.children ?? []) visit(child)
  }
  for (const node of nodes) visit(node)
  return found
}
