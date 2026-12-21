/** Materializes the final artifact as a directory bundle (README + task docs + sources + related files). */
import type { Dirent } from 'node:fs'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { buildArtifactTree, type ArtifactTreeView } from '../core/artifact-tree.ts'
import type { EvidenceItem, Run, Task } from '../core/types.ts'
import { isPathInside } from './service-helpers.ts'
import { prDocPath, renderPrMarkdown } from '../core/delivery.ts'

export interface ArtifactBundle extends ArtifactTreeView {
  root: string
  rootName: string
  mainFile: string
  files: string[]
}

export interface BundleFileRead {
  rel: string
  abs: string
  title: string
  kind: 'readme' | 'file'
  content: string
  truncated: boolean
}

export type BundleFileResult = { ok: true; file: BundleFileRead } | { ok: false; reason: 'not_found' | 'outside' | 'binary' | 'invalid' }

const MAX_FILE_BYTES = 300_000
const MAX_COPIED_FILES = 60

function pad(index: number): string {
  return String(index + 1).padStart(2, '0')
}

function safeKey(key: string): string {
  const cleaned = key.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return cleaned === '' ? 'task' : cleaned.slice(0, 60)
}

function newline(text: string): string {
  return text.endsWith('\n') ? text : text + '\n'
}

function readmeBody(run: Run): string {
  const artifact = run.artifact
  const content = (artifact?.content ?? '').trim()
  const body = content === '' ? (artifact?.summary ?? '') : content
  return newline(body)
}

function evidenceLines(items: readonly EvidenceItem[]): string[] {
  return items.map(item => '- **' + item.kind + '** ' + item.label + ': ' + item.value + (item.passed === false ? ' (failed)' : ''))
}

function reviewLines(task: Task): string[] {
  const lines: string[] = []
  for (const review of task.reviews) {
    lines.push('### Review round ' + String(review.round) + ' — ' + review.verdict + ' (' + review.reviewerRoleId + ')', '', review.summary.trim(), '')
    for (const finding of review.findings) {
      lines.push('- [' + finding.severity + '/' + finding.category + '] ' + finding.title + ' — ' + finding.evidence)
      if (finding.requiredFix !== undefined && finding.requiredFix.trim() !== '') lines.push('  - required fix: ' + finding.requiredFix.trim())
    }
    if (review.findings.length > 0) lines.push('')
  }
  return lines
}

function listSection(title: string, items: readonly string[], render: (item: string) => string): string[] {
  if (items.length === 0) return []
  return ['## ' + title, '', ...items.map(render), '']
}

function artifactSections(artifact: Task['artifact']): string[] {
  if (artifact === undefined) return []
  const sections: string[] = []
  if (artifact.summary.trim() !== '') sections.push('## Summary', '', artifact.summary.trim(), '')
  const content = (artifact.content ?? '').trim()
  if (content !== '' && content !== artifact.summary.trim()) sections.push('## Artifact', '', content, '')
  sections.push(...listSection('Files', artifact.files ?? [], file => '- \`' + file + '\`'))
  sections.push(...listSection('Links', artifact.links ?? [], link => '- ' + link))
  sections.push(...listSection('Evidence', (artifact.evidence ?? []).map(item => evidenceLines([item])[0] ?? ''), line => line))
  return sections
}

function taskMarkdown(task: Task, index: number): string {
  const lines = ['# ' + String(index + 1) + '. ' + task.title, '', '- key: \`' + task.key + '\`', '- role: \`' + task.roleId + '\`', '- stage: ' + task.stage, '- status: ' + task.status, '']
  lines.push(...artifactSections(task.artifact))
  const reviews = reviewLines(task)
  if (reviews.length > 0) lines.push('## Reviews', '', ...reviews)
  return newline(lines.join('\n').trimEnd())
}

function collectedUrls(run: Run): string[] {
  const links = [...(run.artifact?.links ?? []), ...run.tasks.flatMap(task => task.artifact?.links ?? [])]
  const evidenceUrls = run.tasks.flatMap(task => (task.artifact?.evidence ?? []).filter(item => item.kind === 'url').map(item => item.value))
  return [...links, ...evidenceUrls].map(url => url.trim()).filter(url => url !== '')
}

function sourcesMarkdown(run: Run): string | undefined {
  const urls = [...new Set(collectedUrls(run))].sort((a, b) => a.localeCompare(b))
  if (urls.length === 0) return undefined
  return ['# Sources', '', ...urls.map(url => '- ' + url), ''].join('\n')
}

/** Copy explicitly listed artifact files from the run workspace into files/<path>. */
async function copyWorkspaceFiles(run: Run, root: string): Promise<void> {
  const cwd = run.cwd
  if (cwd === undefined) return
  const listed = [...new Set(run.tasks.flatMap(task => task.artifact?.files ?? []))].slice(0, MAX_COPIED_FILES)
  await Promise.all(listed.map(async file => {
    const abs = path.resolve(cwd, file)
    if (!isPathInside(cwd, abs)) return
    try {
      const info = await stat(abs)
      if (!info.isFile() || info.size > MAX_FILE_BYTES) return
      const raw = await readFile(abs, 'utf8')
      if (raw.includes('\u0000')) return
      const target = path.join(root, 'files', path.relative(cwd, abs).split(path.sep).join('/'))
      if (!isPathInside(root, target)) return
      await mkdir(path.join(target, '..'), { recursive: true })
      await writeFile(target, raw, 'utf8')
    } catch {
      // Missing/unreadable listed file: skip it; the task document still records the reference.
    }
  }))
}

async function walkEntry(root: string, prefix: string, entry: Dirent, depth: number): Promise<{ path: string; size: number }[]> {
  if (entry.name === '.DS_Store') return []
  const rel = prefix === '' ? entry.name : prefix + '/' + entry.name
  if (entry.isDirectory()) return listFiles(root, rel, depth + 1)
  if (!entry.isFile()) return []
  try {
    const info = await stat(path.join(root, rel))
    return [{ path: rel, size: info.size }]
  } catch {
    return [{ path: rel, size: 0 }]
  }
}

async function listFiles(root: string, prefix = '', depth = 0): Promise<{ path: string; size: number }[]> {
  if (depth > 8) return []
  try {
    const entries = await readdir(path.join(root, prefix), { withFileTypes: true })
    const nested = await Promise.all(entries.sort((a, b) => a.name.localeCompare(b.name)).map(entry => walkEntry(root, prefix, entry, depth)))
    return nested.flat()
  } catch {
    return []
  }
}

/** Build/refresh the artifact directory: README.md, tasks/*.md, sources.md, files/*, preserving deliverables/. */
export async function ensureArtifactBundle(rootDir: string, run: Run): Promise<ArtifactBundle> {
  if (run.artifact === undefined) throw new Error('Run has no final artifact yet.')
  const root = path.join(rootDir, 'artifacts', run.id)
  await mkdir(root, { recursive: true })
  const tasksDir = path.join(root, 'tasks')
  await rm(tasksDir, { recursive: true, force: true })
  await mkdir(tasksDir, { recursive: true })
  await writeFile(path.join(root, 'README.md'), readmeBody(run), 'utf8')
  const writes: Promise<void>[] = []
  run.tasks.forEach((task, index) => {
    if (task.artifact === undefined) return
    writes.push(writeFile(path.join(tasksDir, pad(index) + '-' + safeKey(task.key) + '.md'), taskMarkdown(task, index), 'utf8'))
  })
  await Promise.all(writes)
  const prsDir = path.join(root, 'pull-requests')
  await rm(prsDir, { recursive: true, force: true })
  await Promise.all((run.delivery?.prs ?? []).map(async pr => {
    const file = path.join(root, prDocPath(pr))
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, renderPrMarkdown(pr, run), 'utf8')
  }))
  const sources = sourcesMarkdown(run)
  if (sources === undefined) await rm(path.join(root, 'sources.md'), { force: true })
  else await writeFile(path.join(root, 'sources.md'), sources, 'utf8')
  await rm(path.join(root, 'files'), { recursive: true, force: true })
  await copyWorkspaceFiles(run, root)
  const files = await listFiles(root)
  return buildArtifactTree({ root, rootName: run.id, mainFile: 'README.md', files })
}

/** Read one bundle file (defaults to README.md) without allowing traversal outside the bundle root. */
export async function readBundleFile(bundle: ArtifactBundle, requested?: string): Promise<BundleFileResult> {
  const rawPath = (requested ?? bundle.mainFile).trim().replace(/\\/g, '/').replace(/^\.?\/+/, '')
  if (rawPath === '' || rawPath.includes('..')) return { ok: false, reason: 'invalid' }
  const abs = path.resolve(bundle.root, rawPath)
  if (!isPathInside(bundle.root, abs)) return { ok: false, reason: 'outside' }
  try {
    const info = await stat(abs)
    if (!info.isFile()) return { ok: false, reason: 'not_found' }
    const raw = await readFile(abs, 'utf8')
    if (raw.includes('\u0000')) return { ok: false, reason: 'binary' }
    const rel = path.relative(bundle.root, abs).split(path.sep).join('/')
    const title = path.basename(abs)
    const truncated = raw.length > MAX_FILE_BYTES
    return { ok: true, file: { rel, abs, title, kind: /^readme/i.test(title) ? 'readme' : 'file', content: truncated ? raw.slice(0, MAX_FILE_BYTES) : raw, truncated } }
  } catch {
    return { ok: false, reason: 'not_found' }
  }
}
