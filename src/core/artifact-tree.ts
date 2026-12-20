/** Artifact directory tree: shared by the backend bundle materializer and the preview mock. */
export interface ArtifactTreeNode {
  name: string
  path: string
  kind: 'file' | 'dir'
  size?: number
  children?: ArtifactTreeNode[]
}

export interface ArtifactTreeView {
  root: string
  rootName: string
  mainFile: string
  files: string[]
  tree: ArtifactTreeNode[]
}

export interface ArtifactTreeInput {
  root: string
  rootName?: string
  mainFile?: string
  files: readonly { path: string; size?: number }[]
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.?\/+/, '').replace(/\/+$/, '')
}

function baseName(path: string): string {
  const normalized = normalizePath(path)
  const index = normalized.lastIndexOf('/')
  return index === -1 ? normalized : normalized.slice(index + 1)
}

interface MutableDir {
  dirs: Map<string, MutableDir>
  files: { name: string; path: string; size?: number }[]
}

function emptyDir(): MutableDir {
  return { dirs: new Map(), files: [] }
}

function insertFile(root: MutableDir, path: string, size?: number): void {
  const parts = normalizePath(path).split('/').filter(part => part !== '')
  if (parts.length === 0) return
  let current = root
  for (const part of parts.slice(0, -1)) {
    const next = current.dirs.get(part) ?? emptyDir()
    current.dirs.set(part, next)
    current = next
  }
  const name = parts[parts.length - 1] ?? ''
  if (name !== '') current.files.push({ name, path: normalizePath(path), ...(size !== undefined ? { size } : {}) })
}

function toNodes(dir: MutableDir, prefix: string): ArtifactTreeNode[] {
  const dirs: ArtifactTreeNode[] = [...dir.dirs.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, child]) => {
      const path = prefix === '' ? name : prefix + '/' + name
      return { name, path, kind: 'dir', children: toNodes(child, path) }
    })
  const files: ArtifactTreeNode[] = dir.files
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(file => ({ name: file.name, path: file.path, kind: 'file', ...(file.size !== undefined ? { size: file.size } : {}) }))
  return [...dirs, ...files]
}

/** Build a deterministic directories-first file tree from flat artifact-relative paths. */
export function buildArtifactTree(input: ArtifactTreeInput): ArtifactTreeView {
  const rootDir = emptyDir()
  for (const file of input.files) insertFile(rootDir, file.path, file.size)
  const files = input.files.map(file => normalizePath(file.path)).filter(path => path !== '').sort((a, b) => a.localeCompare(b))
  const mainFile = normalizePath(input.mainFile ?? 'README.md')
  return {
    root: input.root,
    rootName: input.rootName ?? (baseName(input.root) || 'artifact'),
    mainFile,
    files,
    tree: toNodes(rootDir, ''),
  }
}

/** All file paths inside a directory node (or the node itself when it is a file). */
export function collectNodeFiles(nodes: readonly ArtifactTreeNode[], path: string): string[] {
  const wanted = normalizePath(path)
  const found: string[] = []
  const visit = (node: ArtifactTreeNode): void => {
    const matches = node.path === wanted || node.path.startsWith(wanted + '/')
    if (node.kind === 'file') {
      if (matches) found.push(node.path)
      return
    }
    for (const child of node.children ?? []) visit(child)
  }
  for (const node of nodes) visit(node)
  return found.sort((a, b) => a.localeCompare(b))
}
