/** Compact project file tree for board artifact previews (directories + code files, no drag/root chrome). */
import type { ReactElement } from 'react'
import type { ArtifactTreeNode } from '../core/artifact-tree.ts'
import { fileIconName } from './artifact-viewer-model.ts'
import { Icon } from './icons.tsx'

export interface ArtifactProjectTreeProps {
  nodes: readonly ArtifactTreeNode[]
  expanded: ReadonlySet<string>
  activeFile: string | null
  ariaLabel: string
  onToggle: (path: string) => void
  onOpenFile: (path: string) => void
}

interface TreeListProps extends ArtifactProjectTreeProps {
  depth: number
}

function FolderGlyph({ open }: { open: boolean }): ReactElement {
  return (
    <svg className="orch-project-tree-folder" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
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

function TreeList(props: TreeListProps): ReactElement {
  const { nodes, depth, expanded, activeFile, ariaLabel, onToggle, onOpenFile } = props
  return (
    <ul className={depth === 0 ? 'orch-project-tree' : 'orch-project-tree-children'} aria-label={depth === 0 ? ariaLabel : undefined} role={depth === 0 ? 'tree' : 'group'}>
      {nodes.map(node => {
        if (node.kind === 'dir') {
          const open = expanded.has(node.path)
          return (
            <li key={node.path} role="treeitem" aria-selected={false} aria-expanded={open}>
              <button type="button" className="orch-project-tree-row" style={{ paddingLeft: String(6 + depth * 12) + 'px' }} onClick={() => { onToggle(node.path) }}>
                <Icon name={open ? 'chevronDown' : 'chevronRight'} size={10} />
                <FolderGlyph open={open} />
                <span className="orch-project-tree-name" title={node.path}>{node.name}</span>
              </button>
              {open ? <TreeList {...props} nodes={node.children ?? []} depth={depth + 1} /> : null}
            </li>
          )
        }
        const active = activeFile === node.path
        return (
          <li key={node.path} role="treeitem" aria-selected={active}>
            <button
              type="button"
              className="orch-project-tree-row"
              data-path={node.path}
              data-active={active ? 'true' : undefined}
              style={{ paddingLeft: String(6 + depth * 12) + 'px' }}
              title={node.path}
              onClick={() => { onOpenFile(node.path) }}
            >
              <Icon name={fileIconName(node.path)} size={11} />
              <span className="orch-project-tree-name">{node.name}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function ArtifactProjectTree(props: ArtifactProjectTreeProps): ReactElement {
  return <TreeList {...props} depth={0} />
}
