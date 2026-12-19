/**
 * Final artifact viewer: README/text reader, editor launcher (VS Code / IDEA),
 * pinpoint comments and "send to teamlead for revision".
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useDialogFocus } from './dialog.ts'
import type { ArtifactCommentInput, ArtifactOpenResponse, ArtifactReadResponse } from '../core/protocol.ts'
import type { EditorChoice, OrchestratorState, Run, RunId } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import { describeError, formatClock } from './model.ts'
import type { Lang, Translate } from './strings.ts'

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
}

interface PendingComment extends ArtifactCommentInput {
  key: string
}

interface Anchor {
  quote?: string
  line?: number
  file?: string
}

const EDITOR_LABEL: Record<EditorChoice, 'settings.editor.vscode' | 'settings.editor.idea'> = {
  vscode: 'settings.editor.vscode',
  idea: 'settings.editor.idea',
}

const REVISION_TONE: Record<string, 'neutral' | 'info' | 'success' | 'warn' | 'danger'> = {
  queued: 'neutral',
  running: 'info',
  completed: 'success',
  needs_human: 'warn',
  failed: 'danger',
  cancelled: 'neutral',
}

export function ArtifactViewer({ state, run, client, t, lang, onClose, onSnapshot, onOpenRun, onRevisionStarted, notify }: ArtifactViewerProps) {
  const [read, setRead] = useState<ArtifactReadResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selection, setSelection] = useState<Anchor | null>(null)
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const [commentText, setCommentText] = useState('')
  const [commentError, setCommentError] = useState<string | null>(null)
  const [comments, setComments] = useState<PendingComment[]>([])
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [opening, setOpening] = useState<EditorChoice | null>(null)
  const [openResult, setOpenResult] = useState<ArtifactOpenResponse | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  const readerRef = useRef<HTMLDivElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const sendingRef = useRef(false)
  useDialogFocus(modalRef)
  const defaultEditor = state.settings.editor.default
  const editable = run.status === 'completed' || run.status === 'needs_human'

  const loadRead = useCallback(async (file?: string) => {
    setLoading(true)
    setLoadError(null)
    try {
      const next = await client.readArtifact({ runId: run.id, ...(file !== undefined ? { file } : {}) })
      setRead(next)
      setSelection(null)
      setAnchor(null)
    } catch (error: unknown) {
      setLoadError(describeError(t, error))
    } finally {
      setLoading(false)
    }
  }, [client, run.id, t])

  useEffect(() => {
    setComments([])
    setAnchor(null)
    setSelection(null)
    setOpenResult(null)
    setOpenError(null)
    setSendError(null)
    void loadRead()
  }, [loadRead])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !sendingRef.current) {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown); }
  }, [onClose])

  const lines = useMemo(() => (read?.content ?? '').replace(/\r\n/g, '\n').split('\n'), [read])

  const captureSelection = () => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || readerRef.current === null) {
      setSelection(null)
      return
    }
    const quote = sel.toString().trim()
    if (quote === '') {
      setSelection(null)
      return
    }
    const node = sel.anchorNode
    const element = node instanceof Element ? node : node?.parentElement ?? null
    const lineEl = element?.closest('.orch-art-line') as HTMLElement | null
    if (lineEl === null || !readerRef.current.contains(lineEl)) {
      setSelection(null)
      return
    }
    const line = Number(lineEl.dataset['line'] ?? '')
    setSelection({
      quote: quote.slice(0, 1000),
      ...(Number.isFinite(line) && line > 0 ? { line } : {}),
      ...(read?.file !== undefined ? { file: read.file } : {}),
    })
  }

  const beginComment = (nextAnchor: Anchor) => {
    setAnchor(nextAnchor)
    setCommentError(null)
    setSelection(null)
    window.setTimeout(() => textareaRef.current?.focus(), 0)
  }

  const addComment = () => {
    const text = commentText.trim()
    if (anchor === null) {
      setCommentError(t('artifact.selectHint'))
      return
    }
    if (text === '') {
      setCommentError(t('artifact.commentRequired'))
      return
    }
    if (comments.length >= 12) {
      setCommentError(t('artifact.commentsLimit'))
      return
    }
    setComments(prev => [...prev, {
      key: 'c-' + Date.now() + '-' + prev.length,
      text,
      ...(anchor.quote !== undefined ? { quote: anchor.quote } : {}),
      ...(anchor.line !== undefined ? { line: anchor.line } : {}),
      ...(anchor.file !== undefined ? { file: anchor.file } : {}),
    }])
    setCommentText('')
    setAnchor(null)
    setCommentError(null)
    window.getSelection()?.removeAllRanges()
  }

  const removeComment = (key: string) => {
    setComments(prev => prev.filter(comment => comment.key !== key))
  }

  const openIn = async (editor: EditorChoice) => {
    if (opening !== null) return
    setOpening(editor)
    setOpenError(null)
    setOpenResult(null)
    try {
      const file = read !== null && read.kind !== 'artifact-text' && read.file !== undefined ? read.file : undefined
      const result = await client.openArtifact({ runId: run.id, editor, ...(file !== undefined ? { file } : {}) })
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

  const sendRevision = async () => {
    if (sendingRef.current || !editable) return
    if (comments.length === 0) {
      setSendError(t('artifact.commentsEmpty'))
      return
    }
    sendingRef.current = true
    setSending(true)
    setSendError(null)
    try {
      const result = await client.requestArtifactRevision({
        runId: run.id,
        comments: comments.map(comment => ({
          text: comment.text,
          ...(comment.quote !== undefined ? { quote: comment.quote } : {}),
          ...(comment.line !== undefined ? { line: comment.line } : {}),
          ...(comment.file !== undefined ? { file: comment.file } : {}),
        })),
        ...(note.trim() !== '' ? { note: note.trim() } : {}),
      })
      const roleTitle = state.roles.find(role => role.id === result.revision.plannedRoleId)?.title ?? result.revision.plannedRoleId
      onSnapshot(result.state)
      notify('success', t('artifact.revisionSent', { role: roleTitle, count: comments.length, runId: result.run.id }))
      onClose()
      onRevisionStarted(result.run.id)
    } catch (error: unknown) {
      const text = t('artifact.revisionError', { message: describeError(t, error) })
      setSendError(text)
      notify('error', text)
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  const anchorLabel = (value: Anchor): string => {
    if (value.line !== undefined) return t('artifact.anchorLine', { line: value.line })
    if (value.quote !== undefined) return t('artifact.anchorQuote')
    return t('artifact.anchorGeneral')
  }

  const revisions = read?.revisions ?? run.artifactRevisions ?? []
  const files = read?.files ?? run.artifact?.files ?? []

  return (
    <div
      className="orch-modal-backdrop"
      onMouseDown={event => { if (event.target === event.currentTarget && !sendingRef.current) onClose() }}
    >
      <div className="orch-modal orch-artifact-modal" role="dialog" aria-modal="true" aria-label={t('artifact.title')} ref={modalRef}>
        <div className="orch-modal-head">
          <span className="orch-settings-icon"><Icon name="file" size={15} /></span>
          <div className="orch-modal-head-text">
            <h2 className="orch-modal-title">{t('artifact.title')}</h2>
            <p className="orch-modal-sub">
              {t('artifact.subtitle', { runId: run.id, playbook: state.playbooks.find(playbook => playbook.id === run.playbookId)?.title ?? run.playbookId })}
            </p>
          </div>
          <button type="button" className="orch-icon-btn" onClick={onClose} aria-label={t('artifact.close')} title={t('artifact.close')} data-autofocus>
            <Icon name="x" size={14} />
          </button>
        </div>

        <div className="orch-artifact-body">
          <div className="orch-artifact-main">
            <div className="orch-artifact-toolbar">
              <span className="orch-chip"><Icon name="book" size={11} />{read?.kind === 'artifact-text' ? 'README.md' : (read?.title ?? 'README.md')}</span>
              {read?.file !== undefined ? <span className="orch-artifact-filepath">{read.file}</span> : null}
              {read?.truncated === true ? <span className="orch-pill orch-pill-xs" data-tone="warn">{t('artifact.truncated')}</span> : null}
              <span className="orch-role-head-spacer" />
              {selection !== null ? (
                <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { beginComment(selection); }}>
                  <Icon name="message" size={12} />
                  {t('artifact.commentSelection')}
                </button>
              ) : (
                <span className="orch-hint">{t('artifact.selectHint')}</span>
              )}
              <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={() => { beginComment({}); }}>
                <Icon name="plus" size={12} />
                {t('artifact.generalComment')}
              </button>
            </div>

            {anchor !== null ? (
              <div className="orch-artifact-anchor">
                <Icon name="message" size={12} />
                <div className="orch-artifact-anchor-text">
                  <strong>{anchorLabel(anchor)}</strong>
                  {anchor.quote !== undefined ? <span className="orch-artifact-quote">“{anchor.quote}”</span> : null}
                  {anchor.file !== undefined ? <span className="orch-artifact-anchor-file">{anchor.file}</span> : null}
                </div>
                <button type="button" className="orch-icon-btn orch-btn-sm" onClick={() => { setAnchor(null); }} aria-label={t('artifact.anchorRemove')} title={t('artifact.anchorRemove')}>
                  <Icon name="x" size={11} />
                </button>
              </div>
            ) : null}

            {loading ? (
              <div className="orch-artifact-state"><Icon name="rotate" size={16} className="orch-spin" /> {t('artifact.loading')}</div>
            ) : loadError !== null ? (
              <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={14} /><span>{loadError}</span></div>
            ) : read !== null ? (
              <div
                className="orch-art-reader"
                ref={readerRef}
                tabIndex={0}
                role="region"
                aria-label={t('artifact.readerAria')}
                onMouseUp={captureSelection}
                onKeyUp={captureSelection}
              >
                {lines.map((line, index) => {
                  const lineNumber = index + 1
                  return (
                    <div className="orch-art-line" key={lineNumber} data-line={lineNumber}>
                      <button
                        type="button"
                        className="orch-art-ln"
                        aria-label={t('artifact.lineCommentAria', { line: lineNumber })}
                        title={t('artifact.lineCommentAria', { line: lineNumber })}
                        onClick={() => { beginComment({ line: lineNumber, ...(read.file !== undefined ? { file: read.file } : {}) }); }}
                      >
                        {lineNumber}
                      </button>
                      <span className="orch-art-text">{line === '' ? '\u00A0' : line}</span>
                    </div>
                  )
                })}
              </div>
            ) : null}

            <div className="orch-artifact-compose">
              <textarea
                ref={textareaRef}
                className="orch-textarea orch-artifact-comment-input"
                value={commentText}
                onChange={event => { setCommentText(event.target.value); if (commentError !== null) setCommentError(null) }}
                onKeyDown={event => {
                  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                    event.preventDefault()
                    addComment()
                  }
                }}
                placeholder={t('artifact.commentPlaceholder')}
                rows={2}
                aria-label={t('artifact.commentAria')}
                disabled={!editable}
              />
              <div className="orch-artifact-compose-row">
                <span className="orch-hint">{anchor === null ? t('artifact.selectHint') : t('artifact.commentHint')}</span>
                <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={addComment} disabled={!editable}>
                  <Icon name="plus" size={12} />
                  {t('artifact.addComment')}
                </button>
              </div>
              {commentError !== null ? <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{commentError}</span></div> : null}
            </div>

            {comments.length > 0 ? (
              <div className="orch-artifact-pending">
                <div className="orch-artifact-section-title">
                  <Icon name="message" size={12} />
                  {t('artifact.pendingComments', { n: comments.length })}
                </div>
                {comments.map(comment => (
                  <div className="orch-artifact-pending-item" key={comment.key}>
                    <div className="orch-artifact-pending-head">
                      <span className="orch-pill orch-pill-xs" data-tone="violet">
                        {comment.line !== undefined
                          ? t('artifact.anchorLine', { line: comment.line })
                          : comment.quote !== undefined ? t('artifact.anchorQuote') : t('artifact.anchorGeneral')}
                      </span>
                      {comment.file !== undefined ? <span className="orch-artifact-anchor-file">{comment.file}</span> : null}
                      <span className="orch-role-head-spacer" />
                      <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={() => { removeComment(comment.key); }} disabled={sending}>
                        <Icon name="x" size={11} />
                        {t('artifact.removeComment')}
                      </button>
                    </div>
                    {comment.quote !== undefined ? <div className="orch-artifact-quote">“{comment.quote}”</div> : null}
                    <div className="orch-artifact-pending-text">{comment.text}</div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <aside className="orch-artifact-side">
            <div className="orch-artifact-section">
              <div className="orch-artifact-section-title"><Icon name="file" size={12} />{t('artifact.summary')}</div>
              <div className="orch-artifact-summary">{run.artifact?.summary ?? '—'}</div>
              {files.length > 0 ? (
                <div className="orch-artifact-files">
                  {files.map(file => (
                    <button
                      key={file}
                      type="button"
                      className="orch-artifact-file"
                      aria-current={read?.file === file ? 'true' : undefined}
                      onClick={() => void loadRead(file)}
                    >
                      <Icon name="file" size={11} />
                      {file}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="orch-artifact-section">
              <div className="orch-artifact-section-title"><Icon name="terminal" size={12} />{t('artifact.openSection')}</div>
              <div className="orch-artifact-open-row">
                {(['vscode', 'idea'] as EditorChoice[]).map(editor => (
                  <button
                    key={editor}
                    type="button"
                    className={'orch-btn orch-btn-sm ' + (defaultEditor === editor ? 'orch-btn-primary' : 'orch-btn-secondary')}
                    onClick={() => void openIn(editor)}
                    disabled={opening !== null || loading || read === null}
                  >
                    <Icon name={opening === editor ? 'rotate' : 'edit'} size={12} className={opening === editor ? 'orch-spin' : undefined} />
                    {t(editor === 'vscode' ? 'artifact.openVscode' : 'artifact.openIdea')}
                  </button>
                ))}
              </div>
              <div className="orch-hint">{t('artifact.openDefaultHint', { editor: t(EDITOR_LABEL[defaultEditor]) })}</div>
              {openResult !== null ? (
                <div className="orch-note" data-tone="info" role="status">
                  <Icon name="check" size={13} />
                  <span>
                    {openResult.opened ? t('artifact.openedIn', { app: openResult.app }) : t('artifact.openPrepared', { app: openResult.app })} <code>{openResult.path}</code>
                  </span>
                </div>
              ) : null}
              {openError !== null ? (
                <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{openError}</span></div>
              ) : null}
            </div>

            <div className="orch-artifact-section">
              <div className="orch-artifact-section-title"><Icon name="layers" size={12} />{t('artifact.revisionsTitle')}</div>
              {revisions.length === 0 ? (
                <div className="orch-hint">{t('artifact.noRevisions')}</div>
              ) : (
                <div className="orch-artifact-revisions">
                  {revisions.map(revision => {
                    const revisionRun = state.runs.find(item => item.id === revision.revisionRunId)
                    const status = revisionRun?.status ?? revision.status
                    return (
                      <div className="orch-artifact-revision" key={revision.id}>
                        <div className="orch-artifact-revision-head">
                          <span className="orch-pill orch-pill-xs" data-tone={REVISION_TONE[status] ?? 'neutral'}>{t(('artifact.revStatus.' + status) as 'artifact.revStatus.completed')}</span>
                          <span className="orch-artifact-revision-id">{revision.id}</span>
                          <span className="orch-role-head-spacer" />
                          {revisionRun !== undefined ? (
                            <button
                              type="button"
                              className="orch-btn orch-btn-ghost orch-btn-sm"
                              onClick={() => { onClose(); onOpenRun(revision.revisionRunId) }}
                            >
                              {t('artifact.openRun')}
                              <Icon name="arrowRight" size={11} />
                            </button>
                          ) : null}
                        </div>
                        <div className="orch-artifact-revision-meta">
                          {t('artifact.plannedRole', { role: state.roles.find(role => role.id === revision.plannedRoleId)?.title ?? revision.plannedRoleId })}
                          {revision.plannedSkillIds.length > 0 ? ' · ' + revision.plannedSkillIds.join(', ') : ''}
                          {revision.planSource === 'teamlead-llm' ? ' · ' + t('artifact.planLlm') : ' · ' + t('artifact.planHeuristic')}
                        </div>
                        {revision.planRationale !== '' ? <div className="orch-artifact-revision-why">{revision.planRationale}</div> : null}
                        <div className="orch-hint">{t('artifact.revisionComments', { n: revision.comments.length })} · {formatClock(revision.createdAt, lang)}</div>
                        {revision.comments.map(comment => (
                          <div className="orch-artifact-revision-comment" key={comment.id}>
                            <span>{comment.line !== undefined ? 'L' + comment.line + ' ' : ''}{comment.quote !== undefined ? '“' + comment.quote.slice(0, 80) + '” — ' : ''}{comment.text}</span>
                          </div>
                        ))}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="orch-artifact-section orch-artifact-send">
              <div className="orch-artifact-section-title"><Icon name="message" size={12} />{t('artifact.sendTitle')}</div>
              <textarea
                className="orch-textarea"
                value={note}
                onChange={event => { setNote(event.target.value); }}
                placeholder={t('artifact.notePlaceholder')}
                rows={2}
                aria-label={t('artifact.noteAria')}
                disabled={!editable || sending}
              />
              <div className="orch-hint">
                {editable
                  ? t('artifact.sendHint')
                  : t('artifact.sendUnavailable', { status: run.status })}
              </div>
              {sendError !== null ? <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{sendError}</span></div> : null}
              <button
                type="button"
                className="orch-btn orch-btn-primary"
                onClick={() => void sendRevision()}
                disabled={!editable || sending || comments.length === 0}
              >
                <Icon name={sending ? 'rotate' : 'arrowRight'} size={13} className={sending ? 'orch-spin' : undefined} />
                {sending ? t('artifact.sending') : t('artifact.send', { n: comments.length })}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
