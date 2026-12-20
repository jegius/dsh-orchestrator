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
