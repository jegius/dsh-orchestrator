/** State hooks for the artifact workspace: read/tabs (bundle loading, open tabs, drop-to-open) and editor launch. */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ArtifactOpenResponse, ArtifactReadResponse } from '../core/protocol.ts'
import type { ArtifactRevision, EditorChoice, OrchestratorState, Run, RunId } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import type { ArtifactComposerProps } from './ArtifactEditor.tsx'
import { useArtifactComments, useArtifactRevision, type ArtifactCommentsState, type ArtifactRevisionState } from './artifact-viewer-comments.ts'
import { artifactViewerCopy, type ArtifactViewerCopy } from './artifact-viewer-strings.ts'
import {
  closeArtifactTab,
  dirPaths,
  planArtifactDrop,
  resolveWorkspace,
  type ArtifactDragPayload,
  type ArtifactFallback,
  type ArtifactNotify,
  type ArtifactWorkspace,
} from './artifact-viewer-model.ts'
import { describeError } from './model.ts'
import type { Lang, Translate } from './strings.ts'

interface ReadParams {
  client: OrchestratorClient
  runId: string
  cwd: string | undefined
  t: Translate
}

export interface ArtifactReadState {
  read: ArtifactReadResponse | null
  workspace: ArtifactWorkspace | null
  loading: boolean
  loadError: string | null
  loadFile: (file: string) => void
  retryInitial: () => void
}

/** Initial bundle read + per-file reads with a sequence guard against out-of-order responses. */
export function useArtifactRead(params: ReadParams): ArtifactReadState {
  const { client, runId, cwd, t } = params
  const [read, setRead] = useState<ArtifactReadResponse | null>(null)
  const [workspace, setWorkspace] = useState<ArtifactWorkspace | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryToken, setRetryToken] = useState(0)
  const seqRef = useRef(0)
  const fallback = useMemo<ArtifactFallback>(() => ({ runId, ...(cwd !== undefined ? { cwd } : {}) }), [runId, cwd])

  useEffect(() => {
    let alive = true
    const controller = new AbortController()
    seqRef.current += 1
    const seq = seqRef.current
    const onLoaded = (next: ArtifactReadResponse): void => {
      if (!alive || seq !== seqRef.current) return
      setRead(next)
      setWorkspace(resolveWorkspace(next, fallback, null))
      setLoading(false)
    }
    void client.readArtifact({ runId }, controller.signal).then(onLoaded).catch((error: unknown) => {
      if (!alive || seq !== seqRef.current) return
      setLoadError(describeError(t, error))
      setLoading(false)
    })
    return () => { alive = false; controller.abort() }
  }, [client, fallback, retryToken, runId, t])

  const loadFile = (file: string): void => {
    seqRef.current += 1
    const seq = seqRef.current
    setLoading(true)
    setLoadError(null)
    void client.readArtifact({ runId, file }).then(next => {
      if (seq !== seqRef.current) return
      setRead(next)
      setWorkspace(prev => resolveWorkspace(next, fallback, prev))
      setLoading(false)
    }).catch((error: unknown) => {
      if (seq !== seqRef.current) return
      setLoadError(describeError(t, error))
      setLoading(false)
    })
  }

  const retryInitial = (): void => {
    setLoading(true)
    setLoadError(null)
    setRetryToken(token => token + 1)
  }

  return { read, workspace, loading, loadError, loadFile, retryInitial }
}

interface TabsParams {
  workspace: ArtifactWorkspace | null
  read: ArtifactReadResponse | null
  loadError: string | null
  loadFile: (file: string) => void
  retryInitial: () => void
  copy: ArtifactViewerCopy
  notify: ArtifactNotify
}

export interface ArtifactTabsState {
  tabs: string[]
  activeFile: string | null
  expanded: ReadonlySet<string>
  openFiles: (files: readonly string[]) => void
  closeTab: (file: string) => void
  toggleFolder: (path: string) => void
  dropPayload: (payload: ArtifactDragPayload) => void
  retry: () => void
}

/** Open tabs, active file, folder expansion and drop-to-open behaviour. */
export function useArtifactTabs(params: TabsParams): ArtifactTabsState {
  const { workspace, read, loadError, loadFile, retryInitial, copy, notify } = params
  const [explicitActive, setExplicitActive] = useState<string | null>(null)
  const [tabState, setTabState] = useState<string[]>([])
  const [expandedState, setExpandedState] = useState<ReadonlySet<string> | null>(null)
  const activeFile = explicitActive ?? read?.file ?? workspace?.mainFile ?? null
  const tabs = tabState.length > 0 ? tabState : (activeFile !== null ? [activeFile] : [])
  const defaultExpanded = useMemo<ReadonlySet<string>>(() => new Set<string>(['', ...dirPaths(workspace?.tree ?? [])]), [workspace])
  const expanded = expandedState ?? defaultExpanded

  const openFiles = (files: readonly string[]): void => {
    const first = files[0]
    if (first === undefined) return
    const base = tabState.length > 0 ? tabState : (activeFile !== null ? [activeFile] : [])
    const next = [...base]
    for (const file of files) if (!next.includes(file)) next.push(file)
    setTabState(next)
    if (first !== activeFile || loadError !== null || read === null) loadFile(first)
    setExplicitActive(first)
  }

  const closeTab = (file: string): void => {
    const result = closeArtifactTab({ tabs, active: activeFile, mainFile: workspace?.mainFile ?? 'README.md' }, file)
    if (!result.reload && result.tabs === tabs) return
    setTabState(result.tabs)
    if (!result.reload) return
    setExplicitActive(result.active)
    loadFile(result.active)
  }

  const toggleFolder = (path: string): void => {
    setExpandedState(prev => {
      const next = new Set(prev ?? defaultExpanded)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const dropPayload = (payload: ArtifactDragPayload): void => {
    if (workspace === null) return
    const outcome = planArtifactDrop(workspace, payload, copy)
    if (outcome.message !== undefined) notify('info', outcome.message)
    if (outcome.files.length === 0) return
    if (outcome.expandPath !== undefined) {
      const path = outcome.expandPath
      setExpandedState(prev => new Set(prev ?? defaultExpanded).add(path))
    }
    openFiles(outcome.files)
  }

  const retry = (): void => {
    if (explicitActive !== null) { loadFile(explicitActive); return }
    retryInitial()
  }

  return { tabs, activeFile, expanded, openFiles, closeTab, toggleFolder, dropPayload, retry }
}

export type ArtifactOpenTarget = 'folder' | 'file'

interface OpenParams {
  client: OrchestratorClient
  runId: string
  defaultEditor: EditorChoice
  activeFile: string | null
  t: Translate
  notify: ArtifactNotify
}

export interface ArtifactOpenState {
  openEditor: EditorChoice
  chooseEditor: (editor: EditorChoice) => void
  opening: ArtifactOpenTarget | null
  openResult: ArtifactOpenResponse | null
  openError: string | null
  openTarget: (target: ArtifactOpenTarget) => Promise<void>
}

/** Open the artifact directory (default) or the active file in the chosen external editor. */
export function useArtifactOpen(params: OpenParams): ArtifactOpenState {
  const { client, runId, defaultEditor, activeFile, t, notify } = params
  const [openEditor, setOpenEditor] = useState<EditorChoice>(defaultEditor)
  const [opening, setOpening] = useState<ArtifactOpenTarget | null>(null)
  const [openResult, setOpenResult] = useState<ArtifactOpenResponse | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)

  const chooseEditor = (editor: EditorChoice): void => { setOpenEditor(editor) }

  const openTarget = async (target: ArtifactOpenTarget): Promise<void> => {
    if (opening !== null) return
    const file = target === 'file' ? activeFile ?? undefined : undefined
    if (target === 'file' && file === undefined) return
    setOpening(target)
    setOpenError(null)
    setOpenResult(null)
    try {
      const result = await client.openArtifact({ runId, editor: openEditor, ...(file !== undefined ? { file } : {}) })
      setOpenResult(result)
      notify('info', t('artifact.openSuccess', { editor: result.app, path: result.path }))
    } catch (error: unknown) {
      const text = t('artifact.openError', { message: describeError(t, error) })
      setOpenError(text)
      notify('error', text)
    } finally {
      setOpening(null)
    }
  }

  return { openEditor, chooseEditor, opening, openResult, openError, openTarget }
}

interface ViewParams {
  state: OrchestratorState
  run: Run
  client: OrchestratorClient
  t: Translate
  lang: Lang
  notify: ArtifactNotify
  onSnapshot: (state: OrchestratorState) => void
  onClose: () => void
  onOpenRun: (runId: RunId) => void
  onRevisionStarted: (runId: RunId) => void
}

export interface ArtifactViewState {
  copy: ArtifactViewerCopy
  read: ArtifactReadState
  tabs: ArtifactTabsState
  composer: ArtifactComposerProps
  revision: ArtifactRevisionState
  open: ArtifactOpenState
  editable: boolean
  revisions: ArtifactRevision[]
  selectFile: (file: string) => void
  closeTab: (file: string) => void
  dropArtifact: (payload: ArtifactDragPayload) => void
  openRevisionRun: (revisionRunId: RunId) => void
}

/** Compose the artifact workspace: bundle/tabs, comments, revision request and external open. */
export function useArtifactView(params: ViewParams): ArtifactViewState {
  const { state, run, client, t, lang, notify, onSnapshot, onClose, onOpenRun, onRevisionStarted } = params
  const copy = artifactViewerCopy(lang)
  const editable = run.status === 'completed' || run.status === 'needs_human'
  const read = useArtifactRead({ client, runId: run.id, cwd: run.cwd, t })
  const tabs = useArtifactTabs({ workspace: read.workspace, read: read.read, loadError: read.loadError, loadFile: read.loadFile, retryInitial: read.retryInitial, copy, notify })
  const comments: ArtifactCommentsState = useArtifactComments({ activeFile: tabs.activeFile, t, editable })
  const revision = useArtifactRevision({ client, state, run, editable, comments: comments.comments, t, onSnapshot, onClose, onRevisionStarted, notify })
  const open = useArtifactOpen({ client, runId: run.id, defaultEditor: state.settings.editor.default, activeFile: tabs.activeFile, t, notify })
  const composer: ArtifactComposerProps = {
    selection: comments.selection,
    anchor: comments.anchor,
    commentText: comments.commentText,
    commentError: comments.commentError,
    comments: comments.comments,
    textareaRef: comments.textareaRef,
    onSelect: comments.select,
    onBeginComment: comments.beginComment,
    onCancelAnchor: comments.cancelAnchor,
    onCommentTextChange: comments.changeCommentText,
    onAddComment: comments.addComment,
    onRemoveComment: comments.removeComment,
  }
  const selectFile = (file: string): void => { comments.clearDraft(); tabs.openFiles([file]) }
  const closeTab = (file: string): void => { comments.clearDraft(); tabs.closeTab(file) }
  const dropArtifact = (payload: ArtifactDragPayload): void => { comments.clearDraft(); tabs.dropPayload(payload) }
  const openRevisionRun = (revisionRunId: RunId): void => { onClose(); onOpenRun(revisionRunId) }
  const revisions = read.read?.revisions ?? run.artifactRevisions ?? []
  return { copy, read, tabs, composer, revision, open, editable, revisions, selectFile, closeTab, dropArtifact, openRevisionRun }
}
