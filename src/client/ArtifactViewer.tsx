/**
 * Final artifact viewer: an editor-like workspace with a draggable file tree
 * sidebar, tabbed file preview, file-aware pinpoint comments, external editor
 * launch (directory or active file) and "send to teamlead for revision".
 */
import { useEffect, useMemo, useRef, type ReactElement } from 'react'
import type { ArtifactRevision, EditorChoice, OrchestratorState, Run, RunId } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { ArtifactEditor } from './ArtifactEditor.tsx'
import { classifyArtifact, defaultFileFor } from './artifact-kinds.ts'
import { ArtifactTree } from './ArtifactTree.tsx'
import { useDialogFocus } from './dialog.ts'
import { Icon, type IconName } from './icons.tsx'
import { formatClock } from './model.ts'
import type { Lang, Translate } from './strings.ts'
import {
  useArtifactView,
  type ArtifactOpenState,
  type ArtifactOpenTarget,
  type ArtifactViewState,
} from './artifact-viewer-hooks.ts'
import type { ArtifactRevisionState } from './artifact-viewer-comments.ts'
import { revisionCommentPrefix } from './artifact-viewer-model.ts'
import { ARTIFACT_VIEWER_CSS } from './artifact-viewer-styles.ts'
import type { ArtifactViewerCopy } from './artifact-viewer-strings.ts'

export interface ArtifactViewerProps {
  state: OrchestratorState
  run: Run
  client: OrchestratorClient
  t: Translate
  lang: Lang
  onClose: () => void
  onSnapshot: (state: OrchestratorState) => void
  onOpenRun: (runId: RunId) => void
  /** Called after a revision run is created; keeps the current tab (chat stays chat). */
  onRevisionStarted: (runId: RunId) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  initialFile?: string | undefined
}

type RevisionTone = 'neutral' | 'info' | 'success' | 'warn' | 'danger'

const EDITOR_LABEL: Record<EditorChoice, 'settings.editor.vscode' | 'settings.editor.idea'> = {
  vscode: 'settings.editor.vscode',
  idea: 'settings.editor.idea',
}

const REVISION_TONE: Record<string, RevisionTone> = {
  queued: 'neutral',
  running: 'info',
  completed: 'success',
  needs_human: 'warn',
  failed: 'danger',
  cancelled: 'neutral',
}

function actionIcon(target: ArtifactOpenTarget, opening: ArtifactOpenTarget | null, idle: IconName): IconName {
  return opening === target ? 'rotate' : idle
}

function actionClass(target: ArtifactOpenTarget, opening: ArtifactOpenTarget | null): string | undefined {
  return opening === target ? 'orch-spin' : undefined
}

function OpenSection({ t, copy, defaultEditor, open, activeFile, ready }: { t: Translate; copy: ArtifactViewerCopy; defaultEditor: EditorChoice; open: ArtifactOpenState; activeFile: string | null; ready: boolean }): ReactElement {
  const { openEditor, chooseEditor, opening, openResult, openError, openTarget } = open
  const busy = opening !== null || !ready
  return (
    <div className="orch-artifact-section">
      <div className="orch-artifact-section-title"><Icon name="terminal" size={12} />{t('artifact.openSection')}</div>
      <div className="orch-seg orch-artifact-editor-choice" role="group" aria-label={copy.editorChoiceAria}>
        {(['vscode', 'idea'] as EditorChoice[]).map(editor => (
          <button key={editor} type="button" className="orch-seg-btn" aria-pressed={openEditor === editor} onClick={() => { chooseEditor(editor) }} disabled={opening !== null}>
            {editor === 'vscode' ? copy.editorVscode : copy.editorIdea}
          </button>
        ))}
      </div>
      <div className="orch-artifact-open-row">
        <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" onClick={() => { void openTarget('folder') }} disabled={busy}>
          <Icon name={actionIcon('folder', opening, 'file')} size={12} className={actionClass('folder', opening)} />
          {copy.openFolder}
        </button>
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { void openTarget('file') }} disabled={busy || activeFile === null}>
          <Icon name={actionIcon('file', opening, 'edit')} size={12} className={actionClass('file', opening)} />
          {copy.openFile}
        </button>
      </div>
      <div className="orch-hint">{t('artifact.openDefaultHint', { editor: t(EDITOR_LABEL[defaultEditor]) })}</div>
      <div className="orch-hint">{copy.openHint}</div>
      {openResult !== null ? (
        <div className="orch-note" data-tone="info" role="status">
          <Icon name="check" size={13} />
          <span>
            {openResult.opened ? t('artifact.openedIn', { app: openResult.app }) : t('artifact.openPrepared', { app: openResult.app })}
            {' '}<code>{openResult.path}</code>
          </span>
        </div>
      ) : null}
      {openError !== null ? <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{openError}</span></div> : null}
    </div>
  )
}

interface RevisionView {
  status: string
  tone: RevisionTone
  hasRun: boolean
  meta: string
}

function revisionView(revision: ArtifactRevision, state: OrchestratorState, t: Translate): RevisionView {
  const revisionRun = state.runs.find(item => item.id === revision.revisionRunId)
  const status = revisionRun?.status ?? revision.status
  const role = state.roles.find(item => item.id === revision.plannedRoleId)?.title ?? revision.plannedRoleId
  const skills = revision.plannedSkillIds.length > 0 ? ' · ' + revision.plannedSkillIds.join(', ') : ''
  const plan = revision.planSource === 'teamlead-llm' ? t('artifact.planLlm') : t('artifact.planHeuristic')
  return { status, tone: REVISION_TONE[status] ?? 'neutral', hasRun: revisionRun !== undefined, meta: t('artifact.plannedRole', { role }) + skills + ' · ' + plan }
}

function RevisionItem({ revision, state, t, lang, onOpenRun }: { revision: ArtifactRevision; state: OrchestratorState; t: Translate; lang: Lang; onOpenRun: (runId: RunId) => void }): ReactElement {
  const view = revisionView(revision, state, t)
  return (
    <div className="orch-artifact-revision">
      <div className="orch-artifact-revision-head">
        <span className="orch-pill orch-pill-xs" data-tone={view.tone}>{t(('artifact.revStatus.' + view.status) as 'artifact.revStatus.completed')}</span>
        <span className="orch-artifact-revision-id">{revision.id}</span>
        <span className="orch-role-head-spacer" />
        {view.hasRun ? (
          <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={() => { onOpenRun(revision.revisionRunId) }}>
            {t('artifact.openRun')}
            <Icon name="arrowRight" size={11} />
          </button>
        ) : null}
      </div>
      <div className="orch-artifact-revision-meta">{view.meta}</div>
      {revision.planRationale !== '' ? <div className="orch-artifact-revision-why">{revision.planRationale}</div> : null}
      <div className="orch-hint">{t('artifact.revisionComments', { n: revision.comments.length })} · {formatClock(revision.createdAt, lang)}</div>
      {revision.comments.map(comment => (
        <div className="orch-artifact-revision-comment" key={comment.id}>
          <span>{revisionCommentPrefix(comment)}{comment.text}</span>
        </div>
      ))}
    </div>
  )
}

function RevisionHistory({ t, lang, state, revisions, onOpenRun }: { t: Translate; lang: Lang; state: OrchestratorState; revisions: readonly ArtifactRevision[]; onOpenRun: (runId: RunId) => void }): ReactElement {
  return (
    <div className="orch-artifact-section">
      <div className="orch-artifact-section-title"><Icon name="layers" size={12} />{t('artifact.revisionsTitle')}</div>
      {revisions.length === 0 ? (
        <div className="orch-hint">{t('artifact.noRevisions')}</div>
      ) : (
        <div className="orch-artifact-revisions">
          {revisions.map(revision => (
            <RevisionItem key={revision.id} revision={revision} state={state} t={t} lang={lang} onOpenRun={onOpenRun} />
          ))}
        </div>
      )}
    </div>
  )
}

function SendSection({ t, editable, runStatus, revision, commentsCount }: { t: Translate; editable: boolean; runStatus: Run['status']; revision: ArtifactRevisionState; commentsCount: number }): ReactElement {
  return (
    <div className="orch-artifact-section orch-artifact-send">
      <div className="orch-artifact-section-title"><Icon name="message" size={12} />{t('artifact.sendTitle')}</div>
      <textarea
        className="orch-textarea"
        value={revision.note}
        onChange={event => { revision.setNote(event.target.value) }}
        placeholder={t('artifact.notePlaceholder')}
        rows={2}
        aria-label={t('artifact.noteAria')}
        disabled={!editable || revision.sending}
      />
      <div className="orch-hint">{editable ? t('artifact.sendHint') : t('artifact.sendUnavailable', { status: runStatus })}</div>
      {revision.sendError !== null ? <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{revision.sendError}</span></div> : null}
      <button type="button" className="orch-btn orch-btn-primary" onClick={() => { void revision.sendRevision() }} disabled={!editable || revision.sending || commentsCount === 0}>
        <Icon name={revision.sending ? 'rotate' : 'arrowRight'} size={13} className={revision.sending ? 'orch-spin' : undefined} />
        {revision.sending ? t('artifact.sending') : t('artifact.send', { n: commentsCount })}
      </button>
    </div>
  )
}

function ArtifactSidebar({ t, lang, state, run, view }: { t: Translate; lang: Lang; state: OrchestratorState; run: Run; view: ArtifactViewState }): ReactElement {
  const { copy, read, tabs, revision, open, editable, revisions, composer } = view
  const workspace = read.workspace
  const root = workspace === null ? '' : workspace.root
  const rootName = workspace === null ? run.id : workspace.rootName
  const tree = workspace === null ? [] : workspace.tree
  const filesCount = workspace === null ? 0 : workspace.files.length
  return (
    <aside className="orch-artifact-sidebar" aria-label={copy.sidebarAria}>
      <div className="orch-artifact-section orch-artifact-tree-section">
        <div className="orch-artifact-section-title"><Icon name="file" size={12} />{copy.filesTitle}</div>
        <ArtifactTree
          copy={copy}
          root={root}
          rootName={rootName}
          tree={tree}
          filesCount={filesCount}
          activeFile={tabs.activeFile}
          expanded={tabs.expanded}
          loading={read.loading}
          onToggle={tabs.toggleFolder}
          onOpenFile={view.selectFile}
        />
      </div>
      <div className="orch-artifact-section">
        <div className="orch-artifact-section-title"><Icon name="file" size={12} />{t('artifact.summary')}</div>
        <div className="orch-artifact-summary">{run.artifact?.summary ?? '—'}</div>
      </div>
      <OpenSection t={t} copy={copy} defaultEditor={state.settings.editor.default} open={open} activeFile={tabs.activeFile} ready={read.read !== null} />
      <RevisionHistory t={t} lang={lang} state={state} revisions={revisions} onOpenRun={view.openRevisionRun} />
      <SendSection t={t} editable={editable} runStatus={run.status} revision={revision} commentsCount={composer.comments.length} />
    </aside>
  )
}

/** Keyed by run id so all workspace state resets cleanly when the viewer switches runs. */
export function ArtifactViewer(props: ArtifactViewerProps): ReactElement {
  return <ArtifactViewerDialog key={props.run.id} {...props} />
}

function ArtifactViewerDialog({ state, run, client, t, lang, onClose, onSnapshot, onOpenRun, onRevisionStarted, notify, initialFile }: ArtifactViewerProps): ReactElement {
  const modalRef = useRef<HTMLDivElement>(null)
  useDialogFocus(modalRef)
  const view = useArtifactView({ state, run, client, t, lang, notify, onSnapshot, onClose, onOpenRun, onRevisionStarted })
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || view.revision.sending) return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [onClose, view.revision.sending])
  const { copy, read, tabs, composer, revision, editable } = view
  const files = useMemo(() => read.workspace?.files ?? [], [read.workspace])
  const kind = classifyArtifact(files, run)
  const autoOpened = useRef(false); const requestedOpened = useRef(false)
  useEffect(() => {
    if (requestedOpened.current || initialFile === undefined || files.length === 0 || !files.includes(initialFile)) return
    requestedOpened.current = true; if (initialFile !== tabs.activeFile) tabs.openFiles([initialFile])
  }, [files, initialFile, tabs])
  useEffect(() => {
    if (autoOpened.current || initialFile !== undefined || files.length === 0) return
    autoOpened.current = true; if (kind.mode === 'docs') return
    const wanted = defaultFileFor(kind.mode, files, kind)
    if (wanted !== undefined && wanted !== tabs.activeFile) tabs.openFiles([wanted])
  }, [files, kind, initialFile, tabs])
  const playbookTitle = state.playbooks.find(playbook => playbook.id === run.playbookId)?.title ?? run.playbookId
  return (
    <div
      className="orch-modal-backdrop"
      role="presentation"
      onMouseDown={event => { if (event.target === event.currentTarget && !revision.sending) onClose() }}
    >
      <style>{ARTIFACT_VIEWER_CSS}</style>
      <div className="orch-modal orch-artifact-modal" role="dialog" aria-modal="true" aria-label={t('artifact.title')} ref={modalRef}>
        <div className="orch-modal-head">
          <span className="orch-settings-icon"><Icon name="file" size={15} /></span>
          <div className="orch-modal-head-text">
            <h2 className="orch-modal-title">{t('artifact.title')}</h2>
            <p className="orch-modal-sub">{t('artifact.subtitle', { runId: run.id, playbook: playbookTitle })} · <span data-artifact-mode={kind.mode}>{t(kind.mode === 'code' ? 'artifact.mode.code' : kind.mode === 'project' ? 'artifact.mode.project' : 'artifact.mode.docs')}</span></p>
          </div>
          <button type="button" className="orch-icon-btn" onClick={onClose} aria-label={t('artifact.close')} title={t('artifact.close')} data-autofocus>
            <Icon name="x" size={14} />
          </button>
        </div>
        <div className="orch-artifact-workspace">
          <ArtifactSidebar t={t} lang={lang} state={state} run={run} view={view} />
          <ArtifactEditor
            t={t}
            lang={lang}
            mode={kind.mode}
            copy={copy}
            workspace={read.workspace}
            read={read.read}
            activeFile={tabs.activeFile}
            tabs={tabs.tabs}
            loading={read.loading}
            loadError={read.loadError}
            editable={editable}
            sending={revision.sending}
            composer={composer}
            onOpenFile={view.selectFile}
            onCloseTab={view.closeTab}
            onDropArtifact={view.dropArtifact}
            onRetry={tabs.retry}
          />
        </div>
      </div>
    </div>
  )
}
