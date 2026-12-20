/** Pure helpers for the artifact workspace: tree fallback, tabs, drag payloads, file URLs and drop plans. */
import { buildArtifactTree, collectNodeFiles, type ArtifactTreeNode } from '../core/artifact-tree.ts'
import type { ArtifactCommentInput, ArtifactReadResponse } from '../core/protocol.ts'
import type { IconName } from './icons.tsx'
import type { ArtifactViewerCopy } from './artifact-viewer-strings.ts'
import type { Translate } from './strings.ts'

export const ARTIFACT_DRAG_MIME = 'application/x-orch-artifact'
export const MAX_ARTIFACT_COMMENTS = 12

export type ArtifactNotify = (kind: 'success' | 'error' | 'info', message: string) => void
export type ArtifactDragKind = 'file' | 'dir'

export interface ArtifactDragPayload {
  path: string
  kind: ArtifactDragKind
}

export interface ArtifactWorkspace {
  root: string
  rootName: string
  mainFile: string
  files: string[]
  tree: ArtifactTreeNode[]
}

export interface ArtifactFallback {
  runId: string
  cwd?: string
}

export interface ArtifactAnchor {
  quote?: string
  line?: number
  file?: string
}

export interface PendingArtifactComment extends ArtifactCommentInput {
  key: string
}

export interface ArtifactTabCloseState {
  tabs: string[]
  active: string | null
  mainFile: string
}

export interface ArtifactTabCloseResult {
  tabs: string[]
  active: string
  reload: boolean
}

export interface ArtifactDropOutcome {
  files: string[]
  message?: string
  expandPath?: string
}

function baseName(path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '')
  const index = normalized.lastIndexOf('/')
  return index === -1 ? normalized : normalized.slice(index + 1)
}

/** Display name for a tab. */
export function tabLabel(path: string): string {
  return baseName(path)
}

/** Icon by artifact file type (README, code, shell, image, other). */
export function fileIconName(path: string): IconName {
  const name = baseName(path).toLowerCase()
  if (name.startsWith('readme')) return 'book'
  if (/\.(ts|tsx|js|jsx|mjs|cjs|json|css|scss|html|vue|svelte|yml|yaml|toml)$/.test(name)) return 'code'
  if (/\.(sh|bash|zsh|ps1)$/.test(name)) return 'terminal'
  if (/\.(png|jpe?g|gif|webp|svg|ico)$/.test(name)) return 'eye'
  return 'file'
}

/** All directory paths in a tree (used to expand folders by default). */
export function dirPaths(nodes: readonly ArtifactTreeNode[]): string[] {
  const found: string[] = []
  const visit = (node: ArtifactTreeNode): void => {
    if (node.kind !== 'dir') return
    found.push(node.path)
    for (const child of node.children ?? []) visit(child)
  }
  for (const node of nodes) visit(node)
  return found
}

function firstString(...values: readonly (string | undefined)[]): string | undefined {
  for (const value of values) {
    if (value !== undefined) return value
  }
  return undefined
}

function nonEmpty(value: string | undefined, fallback: string): string {
  return value === undefined || value === '' ? fallback : value
}

function resolveFiles(read: ArtifactReadResponse, previous: ArtifactWorkspace | null): string[] {
  return read.files.length > 0 ? read.files : previous?.files ?? []
}

/** Resolve the workspace view, falling back to buildArtifactTree when the response has no tree. */
export function resolveWorkspace(read: ArtifactReadResponse, fallback: ArtifactFallback, previous: ArtifactWorkspace | null): ArtifactWorkspace {
  const root = nonEmpty(firstString(read.root, previous?.root), '')
  const rootName = nonEmpty(firstString(read.rootName, previous?.rootName), fallback.runId)
  const mainFile = nonEmpty(firstString(read.mainFile, previous?.mainFile), 'README.md')
  const files = resolveFiles(read, previous)
  const fallbackRoot = nonEmpty(root, fallback.cwd ?? fallback.runId)
  const tree = read.tree ?? previous?.tree ?? buildArtifactTree({ root: fallbackRoot, rootName, mainFile, files: files.map(path => ({ path })) }).tree
  return { root, rootName, mainFile, files, tree }
}

export function contentLines(content: string): string[] {
  return content.replace(/\r\n/g, '\n').split('\n')
}

/** All artifact-relative files a dragged node stands for (root folder = whole bundle). */
export function filesForDrop(workspace: ArtifactWorkspace, payload: ArtifactDragPayload): string[] {
  if (payload.kind === 'file') return workspace.files.includes(payload.path) ? [payload.path] : []
  if (payload.path === '') return [...workspace.files].sort((a, b) => a.localeCompare(b))
  const collected = collectNodeFiles(workspace.tree, payload.path)
  if (collected.length > 0) return collected
  const prefix = payload.path + '/'
  return workspace.files.filter(path => path.startsWith(prefix)).sort((a, b) => a.localeCompare(b))
}

/** Files to open plus the user-facing notice for a drop from the tree. */
export function planArtifactDrop(workspace: ArtifactWorkspace, payload: ArtifactDragPayload, copy: ArtifactViewerCopy): ArtifactDropOutcome {
  const files = filesForDrop(workspace, payload)
  const folder = payload.path === '' ? workspace.rootName : payload.path
  if (files.length === 0) {
    const message = payload.kind === 'file' ? copy.dropUnknown : copy.dropEmpty.replace('{folder}', folder)
    return { files, message }
  }
  if (payload.kind === 'dir') {
    return {
      files,
      message: copy.dropOpened.replace('{count}', String(files.length)).replace('{folder}', folder),
      ...(payload.path !== '' ? { expandPath: payload.path } : {}),
    }
  }
  return { files }
}

function encodePath(value: string): string {
  return value.split('/').map((part, index) => (index === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part))).join('/')
}

/** file:// URL for a bundle node when the bundle root is an absolute path; undefined for preview:// etc. */
export function artifactFileUrl(root: string, path: string): string | undefined {
  const normalizedRoot = root.replace(/\\/g, '/').replace(/\/+$/, '')
  const relative = path.replace(/\\/g, '/').replace(/^\/+/, '')
  const suffix = relative === '' ? '' : '/' + encodePath(relative)
  if (normalizedRoot.startsWith('/')) return 'file://' + encodePath(normalizedRoot) + suffix
  if (/^[A-Za-z]:\//.test(normalizedRoot)) return 'file:///' + encodePath(normalizedRoot) + suffix
  return undefined
}

/** Fill dataTransfer for an internal drag plus external-editor drag-out (text/uri-list). */
export function setArtifactDragData(transfer: DataTransfer, root: string, payload: ArtifactDragPayload): void {
  transfer.setData(ARTIFACT_DRAG_MIME, JSON.stringify(payload))
  transfer.setData('text/plain', payload.path === '' ? (root !== '' ? root : '.') : payload.path)
  const url = artifactFileUrl(root, payload.path)
  if (url !== undefined) transfer.setData('text/uri-list', url)
  transfer.effectAllowed = 'copy'
}

export function hasArtifactDrag(transfer: DataTransfer | null): boolean {
  return transfer?.types.includes(ARTIFACT_DRAG_MIME) === true
}

export function parseArtifactDragPayload(raw: string): ArtifactDragPayload | null {
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return null
    const record = value as Record<string, unknown>
    const path = record['path']
    const kind = record['kind']
    if (typeof path !== 'string' || (kind !== 'file' && kind !== 'dir')) return null
    return { path, kind }
  } catch {
    return null
  }
}

export function readArtifactDrag(transfer: DataTransfer | null): ArtifactDragPayload | null {
  if (transfer?.types.includes(ARTIFACT_DRAG_MIME) !== true) return null
  return parseArtifactDragPayload(transfer.getData(ARTIFACT_DRAG_MIME))
}

/** Close-tab policy: close active -> neighbour; closing the last file reopens main; keep at least one tab. */
export function closeArtifactTab(state: ArtifactTabCloseState, closing: string): ArtifactTabCloseResult {
  const fallbackActive = state.active ?? state.mainFile
  if (!state.tabs.includes(closing)) return { tabs: state.tabs, active: fallbackActive, reload: false }
  if (state.tabs.length === 1) {
    if (closing === state.mainFile) return { tabs: state.tabs, active: state.mainFile, reload: false }
    return { tabs: [state.mainFile], active: state.mainFile, reload: true }
  }
  const index = state.tabs.indexOf(closing)
  const tabs = state.tabs.filter(tab => tab !== closing)
  if (closing !== state.active) return { tabs, active: fallbackActive, reload: false }
  const nextIndex = Math.min(index, tabs.length - 1)
  const active = tabs[nextIndex] ?? state.mainFile
  return { tabs, active, reload: true }
}

export function formatFileSize(size: number, copy: ArtifactViewerCopy): string {
  if (size < 1024) return String(size) + ' ' + copy.sizeB
  if (size < 1024 * 1024) return (size / 1024).toFixed(1).replace(/\.0$/, '') + ' ' + copy.sizeKB
  return (size / (1024 * 1024)).toFixed(1).replace(/\.0$/, '') + ' ' + copy.sizeMB
}

/** Attach the active file to an anchor (line, selection or general comment). */
export function anchorWithFile(anchor: ArtifactAnchor, file: string | null | undefined): ArtifactAnchor {
  const target = anchor.file ?? file ?? undefined
  return { ...anchor, ...(target !== undefined ? { file: target } : {}) }
}

/** Strip UI-only keys from pending comments before sending the revision request. */
export function revisionComments(comments: readonly PendingArtifactComment[]): ArtifactCommentInput[] {
  return comments.map(comment => ({
    text: comment.text,
    ...(comment.quote !== undefined ? { quote: comment.quote } : {}),
    ...(comment.line !== undefined ? { line: comment.line } : {}),
    ...(comment.file !== undefined ? { file: comment.file } : {}),
  }))
}

/** Human label for a comment anchor (line / selected text / general). */
export function anchorLabel(anchor: ArtifactAnchor, t: Translate): string {
  if (anchor.line !== undefined) return t('artifact.anchorLine', { line: anchor.line })
  if (anchor.quote !== undefined) return t('artifact.anchorQuote')
  return t('artifact.anchorGeneral')
}

function lineOfNode(node: Node | null, reader: HTMLElement): HTMLElement | null {
  if (node === null) return null
  const element = node instanceof Element ? node : node.parentElement
  const line = element?.closest<HTMLElement>('.orch-art-line') ?? null
  return line !== null && reader.contains(line) ? line : null
}

/** Selection anchor (quote + optional line) from the reader DOM; null when nothing usable is selected. */
export function selectionAnchor(reader: HTMLElement): ArtifactAnchor | null {
  const selection = window.getSelection()
  if (selection === null || selection.isCollapsed) return null
  const quote = selection.toString().trim()
  if (quote === '') return null
  const lineEl = lineOfNode(selection.anchorNode, reader)
  if (lineEl === null) return null
  const line = Number(lineEl.dataset['line'] ?? '')
  return { quote: quote.slice(0, 1000), ...(Number.isFinite(line) && line > 0 ? { line } : {}) }
}

/** Prefix for a revision comment in history: file[:line] and/or quoted text. */
export function revisionCommentPrefix(comment: ArtifactCommentInput): string {
  const line = comment.line !== undefined ? (comment.file !== undefined ? ':' + String(comment.line) : 'L' + String(comment.line)) : ''
  const where = comment.file !== undefined ? comment.file + line : line
  const quote = comment.quote !== undefined ? '“' + comment.quote.slice(0, 80) + '”' : ''
  const head = [where, quote].filter(part => part !== '').join(' — ')
  return head === '' ? '' : head + ' — '
}
