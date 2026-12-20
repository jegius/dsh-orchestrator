/** Artifact file tree: root folder row, collapsible folders, typed file rows, draggable nodes. */
import type { DragEvent, ReactElement } from 'react'
import type { ArtifactTreeNode } from '../core/artifact-tree.ts'
import { Icon } from './icons.tsx'
import {
  fileIconName,
  formatFileSize,
  setArtifactDragData,
  type ArtifactDragKind,
} from './artifact-viewer-model.ts'
import type { ArtifactViewerCopy } from './artifact-viewer-strings.ts'

export interface ArtifactTreeProps {
  copy: ArtifactViewerCopy
  root: string
  rootName: string
  tree: readonly ArtifactTreeNode[]
  filesCount: number
  activeFile: string | null
  expanded: ReadonlySet<string>
  loading: boolean
  onToggle: (path: string) => void
  onOpenFile: (path: string) => void
}

interface TreeContext {
  copy: ArtifactViewerCopy
  root: string
  activeFile: string | null
  expanded: ReadonlySet<string>
  onToggle: (path: string) => void
  onOpenFile: (path: string) => void
}

interface TreeNodeProps {
  node: ArtifactTreeNode
  ctx: TreeContext
}

interface TreeNodesProps {
  nodes: readonly ArtifactTreeNode[]
  ctx: TreeContext
  nested: boolean
}

const DRAG_HINT_ID = 'orch-artifact-drag-hint'

function FolderGlyph({ open }: { open: boolean }): ReactElement {
  return (
    <svg
      className="orch-artifact-tree-folder"
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {open ? (
        <>
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1H3V7z" />
          <path d="M3 10h18l-2 8a2 2 0 0 1-2 1.6H7A2 2 0 0 1 5 18L3 10z" />
        </>
      ) : (
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
      )}
    </svg>
  )
}

function startDrag(event: DragEvent<HTMLButtonElement>, root: string, path: string, kind: ArtifactDragKind): void {
  setArtifactDragData(event.dataTransfer, root, { path, kind })
}

function TreeFile({ node, ctx }: TreeNodeProps): ReactElement {
  const active = ctx.activeFile === node.path
  return (
    <li className="orch-artifact-tree-item">
      <button
        type="button"
        className="orch-artifact-tree-row"
        data-kind="file"
        data-path={node.path}
        data-active={active ? 'true' : undefined}
        aria-current={active ? 'true' : undefined}
        aria-describedby={DRAG_HINT_ID}
        draggable
        title={ctx.copy.dragHint}
        onDragStart={event => { startDrag(event, ctx.root, node.path, 'file') }}
        onClick={() => { ctx.onOpenFile(node.path) }}
      >
        <span className="orch-artifact-tree-twisty" aria-hidden="true" />
        <Icon name={fileIconName(node.path)} size={12} />
        <span className="orch-artifact-tree-name">{node.name}</span>
        {node.size !== undefined ? (
          <span
            className="orch-artifact-tree-size"
            aria-hidden="true"
            title={ctx.copy.sizeTitle.replace('{n}', String(node.size))}
          >
            {formatFileSize(node.size, ctx.copy)}
          </span>
        ) : null}
      </button>
    </li>
  )
}

function TreeFolder({ node, ctx }: TreeNodeProps): ReactElement {
  const open = ctx.expanded.has(node.path)
  const children = node.children ?? []
  return (
    <li className="orch-artifact-tree-item">
      <button
        type="button"
        className="orch-artifact-tree-row"
        data-kind="dir"
        data-path={node.path}
        aria-expanded={open}
        aria-describedby={DRAG_HINT_ID}
        draggable
        title={ctx.copy.dragHint}
        onDragStart={event => { startDrag(event, ctx.root, node.path, 'dir') }}
        onClick={() => { ctx.onToggle(node.path) }}
      >
        <span className="orch-artifact-tree-twisty" aria-hidden="true">
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={11} />
        </span>
        <FolderGlyph open={open} />
        <span className="orch-artifact-tree-name">{node.name}</span>
      </button>
      {open && children.length > 0 ? <TreeNodes nodes={children} ctx={ctx} nested /> : null}
    </li>
  )
}

function TreeNodes({ nodes, ctx, nested }: TreeNodesProps): ReactElement {
  return (
    <ul className={nested ? 'orch-artifact-tree-list orch-artifact-tree-children' : 'orch-artifact-tree-list'}>
      {nodes.map(node => (
        node.kind === 'dir'
          ? <TreeFolder key={node.path} node={node} ctx={ctx} />
          : <TreeFile key={node.path} node={node} ctx={ctx} />
      ))}
    </ul>
  )
}

/** Left-pane artifact tree: root row + nested folders/files; every node is draggable. */
export function ArtifactTree({ copy, root, rootName, tree, filesCount, activeFile, expanded, loading, onToggle, onOpenFile }: ArtifactTreeProps): ReactElement {
  const rootOpen = expanded.has('')
  const ctx: TreeContext = { copy, root, activeFile, expanded, onToggle, onOpenFile }
  const count = copy.filesCount.replace('{n}', String(filesCount))
  return (
    <nav className="orch-artifact-tree" aria-label={copy.treeAria}>
      <span id={DRAG_HINT_ID} className="orch-sr-only">{copy.dragHint}</span>
      <button
        type="button"
        className="orch-artifact-tree-row orch-artifact-tree-root"
        data-kind="dir"
        data-path=""
        aria-expanded={rootOpen}
        aria-describedby={DRAG_HINT_ID}
        draggable
        title={rootName}
        onDragStart={event => { startDrag(event, root, '', 'dir') }}
        onClick={() => { onToggle('') }}
      >
        <span className="orch-artifact-tree-twisty" aria-hidden="true">
          <Icon name={rootOpen ? 'chevronDown' : 'chevronRight'} size={11} />
        </span>
        <FolderGlyph open={rootOpen} />
        <span className="orch-artifact-tree-name">{rootName}</span>
        {filesCount > 0 ? (
          <span className="orch-artifact-tree-size" aria-hidden="true" title={count}>{count}</span>
        ) : null}
      </button>
      {loading && tree.length === 0 ? (
        <div className="orch-artifact-tree-status" role="status">
          <Icon name="rotate" size={12} className="orch-spin" />
          {copy.treeLoading}
        </div>
      ) : tree.length === 0 ? (
        <div className="orch-artifact-tree-empty">{copy.treeEmpty}</div>
      ) : rootOpen ? (
        <TreeNodes nodes={tree} ctx={ctx} nested={false} />
      ) : null}
    </nav>
  )
}
