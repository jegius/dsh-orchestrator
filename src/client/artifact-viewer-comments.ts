/** Comment draft/pending + revision request hooks for the artifact workspace. */
import { useRef, useState, type RefObject } from 'react'
import type { OrchestratorState, Run, RunId } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import {
  anchorWithFile,
  revisionComments,
  MAX_ARTIFACT_COMMENTS,
  type ArtifactAnchor,
  type ArtifactNotify,
  type PendingArtifactComment,
} from './artifact-viewer-model.ts'
import { describeError } from './model.ts'
import type { Translate } from './strings.ts'

interface CommentsParams {
  activeFile: string | null
  t: Translate
  editable: boolean
}

export interface ArtifactCommentsState {
  selection: ArtifactAnchor | null
  anchor: ArtifactAnchor | null
  commentText: string
  commentError: string | null
  comments: PendingArtifactComment[]
  textareaRef: RefObject<HTMLTextAreaElement>
  select: (anchor: ArtifactAnchor | null) => void
  beginComment: (anchor: ArtifactAnchor) => void
  cancelAnchor: () => void
  changeCommentText: (value: string) => void
  addComment: () => void
  removeComment: (key: string) => void
  clearDraft: () => void
}

/** Pending comments anchored to the active file; line, selection and general anchors all carry the file. */
export function useArtifactComments(params: CommentsParams): ArtifactCommentsState {
  const { activeFile, t, editable } = params
  const [selection, setSelection] = useState<ArtifactAnchor | null>(null)
  const [anchor, setAnchor] = useState<ArtifactAnchor | null>(null)
  const [commentText, setCommentText] = useState('')
  const [commentError, setCommentError] = useState<string | null>(null)
  const [comments, setComments] = useState<PendingArtifactComment[]>([])
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const select = (next: ArtifactAnchor | null): void => { setSelection(next) }
  const beginComment = (next: ArtifactAnchor): void => {
    setAnchor(anchorWithFile(next, activeFile))
    setCommentError(null)
    setSelection(null)
    window.setTimeout(() => textareaRef.current?.focus(), 0)
  }
  const cancelAnchor = (): void => { setAnchor(null) }
  const changeCommentText = (value: string): void => {
    setCommentText(value)
    if (commentError !== null) setCommentError(null)
  }
  const addComment = (): void => {
    if (!editable) return
    const text = commentText.trim()
    if (anchor === null) { setCommentError(t('artifact.selectHint')); return }
    if (text === '') { setCommentError(t('artifact.commentRequired')); return }
    if (comments.length >= MAX_ARTIFACT_COMMENTS) { setCommentError(t('artifact.commentsLimit')); return }
    const next: PendingArtifactComment = {
      key: 'c-' + String(Date.now()) + '-' + String(comments.length),
      text,
      ...(anchor.quote !== undefined ? { quote: anchor.quote } : {}),
      ...(anchor.line !== undefined ? { line: anchor.line } : {}),
      ...(anchor.file !== undefined ? { file: anchor.file } : {}),
    }
    setComments(prev => [...prev, next])
    setCommentText('')
    setAnchor(null)
    setCommentError(null)
    window.getSelection()?.removeAllRanges()
  }
  const removeComment = (key: string): void => { setComments(prev => prev.filter(comment => comment.key !== key)) }
  const clearDraft = (): void => {
    setSelection(null)
    setAnchor(null)
    setCommentError(null)
  }

  return { selection, anchor, commentText, commentError, comments, textareaRef, select, beginComment, cancelAnchor, changeCommentText, addComment, removeComment, clearDraft }
}

interface RevisionParams {
  client: OrchestratorClient
  state: OrchestratorState
  run: Run
  editable: boolean
  comments: readonly PendingArtifactComment[]
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  onClose: () => void
  onRevisionStarted: (runId: RunId) => void
  notify: ArtifactNotify
}

export interface ArtifactRevisionState {
  note: string
  setNote: (value: string) => void
  sending: boolean
  sendError: string | null
  sendRevision: () => Promise<void>
}

/** Note + "send to teamlead for revision" request; the existing revision contract stays unchanged. */
export function useArtifactRevision(params: RevisionParams): ArtifactRevisionState {
  const { client, state, run, editable, comments, t, onSnapshot, onClose, onRevisionStarted, notify } = params
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)

  const sendRevision = async (): Promise<void> => {
    if (sending || !editable) return
    if (comments.length === 0) { setSendError(t('artifact.commentsEmpty')); return }
    setSending(true)
    setSendError(null)
    try {
      const result = await client.requestArtifactRevision({
        runId: run.id,
        comments: revisionComments(comments),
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
      setSending(false)
    }
  }

  return { note, setNote, sending, sendError, sendRevision }
}

