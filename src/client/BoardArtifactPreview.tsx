/** Code/project preview for a board artifact entry: standalone code output, or project file hierarchy + rendered code. */
import { useEffect, useMemo, useState, type ReactElement } from 'react'
import { buildArtifactTree, type ArtifactTreeNode } from '../core/artifact-tree.ts'
import type { Run, Task } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { ArtifactFileView } from './ArtifactFileView.tsx'
import { ArtifactProjectTree } from './ArtifactProjectTree.tsx'
import type { BoardArtifactEntry } from './board-artifacts-model.ts'
import { classifyArtifact, isCodeFile, isDocTask, isManifestPath, sourcePathOf, taskBundleFiles, type ArtifactViewMode } from './artifact-kinds.ts'
import { Icon } from './icons.tsx'
import { describeError } from './model.ts'
import type { Lang, Translate } from './strings.ts'

export interface BoardArtifactPreviewProps {
  entry: BoardArtifactEntry
  run: Run
  client: OrchestratorClient
  t: Translate
  lang: Lang
}

interface PreviewPlan {
  mode: ArtifactViewMode
  /** Project-relative source paths (without the bundle files/ prefix). */
  files: string[]
  main: string | undefined
  title: string
}

interface PreviewFile {
  file: string
  content: string
  truncated: boolean
}

interface LoadedFile {
  requested: string
  file: PreviewFile | null
  error: string | null
}

interface PreviewState {
  plan: PreviewPlan
  tree: ReturnType<typeof buildArtifactTree> | undefined
  selected: string | null
  expanded: ReadonlySet<string>
  file: PreviewFile | null
  error: string | null
  loading: boolean
  select: (path: string) => void
  toggle: (path: string) => void
}

const EMPTY_PLAN: PreviewPlan = { mode: 'docs', files: [], main: undefined, title: '' }

function subsetFor(entry: BoardArtifactEntry, bundleFiles: readonly string[], task: Task | undefined): readonly string[] {
  if (entry.kind === 'final') return bundleFiles
  return task === undefined ? [] : taskBundleFiles(bundleFiles, task)
}

function isDocEntry(entry: BoardArtifactEntry, task: Task | undefined): boolean {
  return entry.kind === 'task' && task !== undefined && isDocTask(task)
}

function projectCodeFiles(kind: ReturnType<typeof classifyArtifact>): string[] {
  return kind.projectFiles.map(sourcePathOf).filter(file => isCodeFile(file) || isManifestPath(file))
}

function buildPlan(entry: BoardArtifactEntry, run: Run, bundleFiles: readonly string[], task: Task | undefined): PreviewPlan {
  if (bundleFiles.length === 0) return EMPTY_PLAN
  const kind = classifyArtifact(subsetFor(entry, bundleFiles, task), run)
  if (kind.mode === 'docs' || isDocEntry(entry, task)) return EMPTY_PLAN
  const files = projectCodeFiles(kind)
  if (files.length === 0) return EMPTY_PLAN
  return { mode: kind.mode, files, main: kind.mainCodeFile, title: task?.key ?? run.id }
}

function useBundleFiles(run: Run, client: OrchestratorClient): string[] | null {
  const [bundleFiles, setBundleFiles] = useState<string[] | null>(null)
  const hasArtifact = run.artifact !== undefined
  useEffect(() => {
    if (!hasArtifact) return
    let alive = true
    client.readArtifact({ runId: run.id }).then(result => { if (alive) setBundleFiles(result.files ?? []) }).catch(() => { if (alive) setBundleFiles([]) })
    return () => { alive = false }
  }, [client, run.id, hasArtifact])
  return bundleFiles
}

function useProjectTree(plan: PreviewPlan): { tree: ReturnType<typeof buildArtifactTree> | undefined; expanded: ReadonlySet<string>; toggle: (path: string) => void } {
  const [override, setOverride] = useState<ReadonlySet<string> | null>(null)
  const tree = useMemo(() => (plan.mode === 'project' ? buildArtifactTree({ root: 'project', rootName: plan.title, mainFile: plan.main ?? 'README.md', files: plan.files.map(path => ({ path })) }) : undefined), [plan])
  const fallback = useMemo(() => {
    const all = new Set<string>([''])
    const visit = (nodes: readonly ArtifactTreeNode[]): void => {
      for (const node of nodes) {
        if (node.kind !== 'dir') continue
        all.add(node.path)
        visit(node.children ?? [])
      }
    }
    visit(tree?.tree ?? [])
    return all
  }, [tree])
  const expanded = override ?? fallback
  const toggle = (path: string): void => {
    setOverride(previous => {
      const next = new Set(previous ?? fallback)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }
  return { tree, expanded, toggle }
}

function usePreviewFile(input: { show: boolean; selected: string | null; run: Run; client: OrchestratorClient; t: Translate }): { file: PreviewFile | null; error: string | null; loading: boolean } {
  const { show, selected, run, client, t } = input
  const [loaded, setLoaded] = useState<LoadedFile | null>(null)
  useEffect(() => {
    if (!show || selected === null || selected === '') return
    let alive = true
    client.readArtifact({ runId: run.id, file: 'files/' + selected }).then(result => {
      if (alive) setLoaded({ requested: selected, file: { file: selected, content: result.content, truncated: result.truncated }, error: null })
    }).catch((error: unknown) => {
      if (alive) setLoaded({ requested: selected, file: null, error: describeError(t, error) })
    })
    return () => { alive = false }
  }, [show, selected, client, run.id, t])
  const waiting = show && (selected === null || selected === '' || loaded?.requested !== selected)
  if (waiting) return { file: null, error: null, loading: true }
  return { file: loaded?.file ?? null, error: loaded?.error ?? null, loading: false }
}

function usePreview(entry: BoardArtifactEntry, run: Run, client: OrchestratorClient, t: Translate): PreviewState {
  const bundleFiles = useBundleFiles(run, client)
  const [choice, setChoice] = useState<string | null>(null)
  const task = entry.taskId === undefined ? undefined : run.tasks.find(item => item.id === entry.taskId)
  const plan = useMemo(() => buildPlan(entry, run, bundleFiles ?? [], task), [entry, run, bundleFiles, task])
  const show = plan.mode !== 'docs' && plan.files.length > 0
  const selected = choice !== null && plan.files.includes(choice) ? choice : (plan.main ?? plan.files[0] ?? null)
  const { tree, expanded, toggle } = useProjectTree(plan)
  const loaded = usePreviewFile({ show, selected, run, client, t })
  return { plan: show ? plan : EMPTY_PLAN, tree, selected, expanded, ...loaded, select: setChoice, toggle }
}

function modeLabelKey(mode: ArtifactViewMode): 'board.artifacts.mode.code' | 'board.artifacts.mode.project' | 'board.artifacts.mode.docs' {
  return mode === 'project' ? 'board.artifacts.mode.project' : mode === 'code' ? 'board.artifacts.mode.code' : 'board.artifacts.mode.docs'
}

function PreviewFileView({ file, loading, error, t, lang }: { file: PreviewFile | null; loading: boolean; error: string | null; t: Translate; lang: Lang }): ReactElement {
  if (loading) return <div className="orch-board-artifact-state" role="status"><Icon name="rotate" size={14} className="orch-spin" />{t('board.artifacts.loadingFile')}</div>
  if (error !== null) return <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{t('board.artifacts.fileError', { message: error })}</span></div>
  if (file === null) return <div className="orch-board-artifact-state" role="status">{t('board.artifacts.selectHint')}</div>
  return <ArtifactFileView file={file.file} content={file.content} lang={lang} t={t} truncated={file.truncated} />
}

export function BoardArtifactPreview({ entry, run, client, t, lang }: BoardArtifactPreviewProps): ReactElement | null {
  const state = usePreview(entry, run, client, t)
  const { plan, tree } = state
  if (plan.mode === 'docs') return null
  const viewer = <PreviewFileView file={state.file} loading={state.loading} error={state.error} t={t} lang={lang} />
  return (
    <div className="orch-board-artifact-preview" data-preview-mode={plan.mode}>
      <div className="orch-board-artifact-preview-head">
        <span className="orch-pill orch-pill-xs" data-tone="accent" aria-label={t('board.artifacts.modeAria')}>
          <Icon name={plan.mode === 'project' ? 'layers' : 'code'} size={10} />
          {t(modeLabelKey(plan.mode))}
        </span>
        <span className="orch-hint">{t(plan.mode === 'project' ? 'board.artifacts.projectHint' : 'board.artifacts.codeHint')}</span>
      </div>
      {plan.mode === 'project' && tree !== undefined ? (
        <div className="orch-board-artifact-project">
          <div className="orch-board-artifact-tree" aria-label={t('board.artifacts.treeAria')}>
            <ArtifactProjectTree
              nodes={tree.tree}
              expanded={state.expanded}
              activeFile={state.selected}
              ariaLabel={t('board.artifacts.treeAria')}
              onToggle={state.toggle}
              onOpenFile={state.select}
            />
          </div>
          <div className="orch-board-artifact-viewer">{viewer}</div>
        </div>
      ) : (
        <div className="orch-board-artifact-viewer">{viewer}</div>
      )}
    </div>
  )
}
