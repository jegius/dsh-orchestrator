/** Artifact editor pane: open-file tabs, breadcrumb, drop target, line-numbered reader, comments. */
import { useMemo, useState, type DragEvent, type ReactElement, type RefObject, type SyntheticEvent } from 'react'
import type { ArtifactReadResponse } from '../core/protocol.ts'
import { ArtifactFileView } from './ArtifactFileView.tsx'
import { isHighlightedArtifactFile, isMarkdownFile, type ArtifactViewMode } from './artifact-kinds.ts'
import { Icon } from './icons.tsx'
import {
  anchorLabel,
  contentLines,
  fileIconName,
  hasArtifactDrag,
  readArtifactDrag,
  selectionAnchor,
  tabLabel,
  type ArtifactAnchor,
  type ArtifactDragPayload,
  type ArtifactWorkspace,
  type PendingArtifactComment,
} from './artifact-viewer-model.ts'
import type { ArtifactViewerCopy } from './artifact-viewer-strings.ts'
import type { Lang, Translate } from './strings.ts'

export interface ArtifactComposerProps {
  selection: ArtifactAnchor | null
  anchor: ArtifactAnchor | null
  commentText: string
  commentError: string | null
  comments: readonly PendingArtifactComment[]
  textareaRef: RefObject<HTMLTextAreaElement>
  onSelect: (anchor: ArtifactAnchor | null) => void
  onBeginComment: (anchor: ArtifactAnchor) => void
  onCancelAnchor: () => void
  onCommentTextChange: (value: string) => void
  onAddComment: () => void
  onRemoveComment: (key: string) => void
}

export interface ArtifactEditorProps {
  t: Translate
  copy: ArtifactViewerCopy
  workspace: ArtifactWorkspace | null
  read: ArtifactReadResponse | null
  activeFile: string | null
  tabs: readonly string[]
  loading: boolean
  loadError: string | null
  editable: boolean
  sending: boolean
  composer: ArtifactComposerProps
  lang: Lang
  mode: ArtifactViewMode
  onOpenFile: (file: string) => void
  onCloseTab: (file: string) => void
  onDropArtifact: (payload: ArtifactDragPayload) => void
  onRetry: () => void
}

function TabStrip({ copy, tabs, activeFile, mainFile, onOpenFile, onCloseTab }: { copy: ArtifactViewerCopy; tabs: readonly string[]; activeFile: string | null; mainFile: string; onOpenFile: (file: string) => void; onCloseTab: (file: string) => void }): ReactElement {
  return (
    <div className="orch-artifact-tabs" role="tablist" aria-label={copy.tabsAria}>
      {tabs.map(file => {
        const active = file === activeFile
        const closable = tabs.length > 1 || file !== mainFile
        const closeTitle = closable ? copy.closeTab.replace('{file}', file) : copy.lastTab
        return (
          <div className="orch-artifact-tab" data-file={file} data-active={active ? 'true' : undefined} key={file}>
            <button type="button" role="tab" aria-selected={active} className="orch-artifact-tab-btn" title={file} onClick={() => { onOpenFile(file) }}>
              <Icon name={fileIconName(file)} size={11} />
              <span className="orch-artifact-tab-name">{tabLabel(file)}</span>
            </button>
            <button type="button" className="orch-artifact-tab-close" aria-label={closeTitle} title={closeTitle} disabled={!closable} onClick={() => { onCloseTab(file) }}>
              <Icon name="x" size={10} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

function Crumbs({ t, copy, rootName, activeFile, truncated, selection, mode, onBeginComment }: { t: Translate; copy: ArtifactViewerCopy; rootName: string; activeFile: string | null; truncated: boolean; selection: ArtifactAnchor | null; mode: ArtifactViewMode; onBeginComment: (anchor: ArtifactAnchor) => void }): ReactElement {
  return (
    <nav className="orch-artifact-crumbs" aria-label={copy.breadcrumbAria}>
      <div className="orch-artifact-crumbs-path">
        <span className="orch-artifact-crumb orch-artifact-crumb-root" title={rootName}><Icon name="layers" size={11} />{rootName}</span>
        <span className="orch-artifact-crumb-sep" aria-hidden="true">/</span>
        <span className="orch-artifact-crumb orch-artifact-crumb-file" title={activeFile ?? ''}>{activeFile ?? '—'}</span>
        <span className="orch-pill orch-pill-xs orch-artifact-mode-pill" data-tone="accent" data-artifact-mode={mode} aria-label={t('artifact.modeAria')}>{t(mode === 'code' ? 'artifact.mode.code' : mode === 'project' ? 'artifact.mode.project' : 'artifact.mode.docs')}</span>
        {truncated ? <span className="orch-pill orch-pill-xs" data-tone="warn">{t('artifact.truncated')}</span> : null}
      </div>
      <div className="orch-artifact-crumb-actions">
        {selection !== null ? (
          <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { onBeginComment(selection) }}>
            <Icon name="message" size={12} />{t('artifact.commentSelection')}
          </button>
        ) : null}
        <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={() => { onBeginComment({}) }}>
          <Icon name="plus" size={12} />{t('artifact.generalComment')}
        </button>
      </div>
    </nav>
  )
}

function Reader({ t, content, onSelect, onBeginComment }: { t: Translate; content: string; onSelect: (anchor: ArtifactAnchor | null) => void; onBeginComment: (anchor: ArtifactAnchor) => void }): ReactElement {
  const lines = useMemo(() => contentLines(content), [content])
  const capture = (event: SyntheticEvent<HTMLDivElement>): void => { onSelect(selectionAnchor(event.currentTarget)) }
  return (
    <div className="orch-art-reader" role="region" aria-label={t('artifact.readerAria')} onMouseUp={capture} onKeyUp={capture}>
      {lines.map((line, index) => {
        const lineNumber = index + 1
        return (
          <div className="orch-art-line" key={lineNumber} data-line={lineNumber}>
            <button
              type="button"
              className="orch-art-ln"
              aria-label={t('artifact.lineCommentAria', { line: lineNumber })}
              title={t('artifact.lineCommentAria', { line: lineNumber })}
              onClick={() => { onBeginComment({ line: lineNumber }) }}
            >
              {lineNumber}
            </button>
            <span className="orch-art-text">{line === '' ? '\u00A0' : line}</span>
          </div>
        )
      })}
    </div>
  )
}

function Composer({ t, editable, composer, hint }: { t: Translate; editable: boolean; composer: ArtifactComposerProps; hint?: string }): ReactElement {
  const { anchor, commentText, commentError, textareaRef, onCancelAnchor, onCommentTextChange, onAddComment } = composer
  return (
    <div className="orch-artifact-compose">
      {anchor !== null ? (
        <div className="orch-artifact-anchor">
          <Icon name="message" size={12} />
          <div className="orch-artifact-anchor-text">
            <strong>{anchorLabel(anchor, t)}</strong>
            {anchor.quote !== undefined ? <span className="orch-artifact-quote">“{anchor.quote}”</span> : null}
            {anchor.file !== undefined ? <span className="orch-artifact-anchor-file">{anchor.file}</span> : null}
          </div>
          <button type="button" className="orch-icon-btn orch-btn-sm" onClick={onCancelAnchor} aria-label={t('artifact.anchorRemove')} title={t('artifact.anchorRemove')}>
            <Icon name="x" size={11} />
          </button>
        </div>
      ) : null}
      <textarea
        ref={textareaRef}
        className="orch-textarea orch-artifact-comment-input"
        value={commentText}
        onChange={event => { onCommentTextChange(event.target.value) }}
        onKeyDown={event => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            event.preventDefault()
            onAddComment()
          }
        }}
        placeholder={t('artifact.commentPlaceholder')}
        rows={2}
        aria-label={t('artifact.commentAria')}
        disabled={!editable}
      />
      <div className="orch-artifact-compose-row">
        <span className="orch-hint">{anchor === null ? (hint ?? t('artifact.selectHint')) : t('artifact.commentHint')}</span>
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={onAddComment} disabled={!editable}>
          <Icon name="plus" size={12} />{t('artifact.addComment')}
        </button>
      </div>
      {commentError !== null ? <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{commentError}</span></div> : null}
    </div>
  )
}

function PendingComments({ t, composer, busy }: { t: Translate; composer: ArtifactComposerProps; busy: boolean }): ReactElement | null {
  const { comments, onRemoveComment } = composer
  if (comments.length === 0) return null
  return (
    <div className="orch-artifact-pending">
      <div className="orch-artifact-section-title">
        <Icon name="message" size={12} />
        {t('artifact.pendingComments', { n: comments.length })}
      </div>
      {comments.map(comment => (
        <div className="orch-artifact-pending-item" key={comment.key} data-file={comment.file ?? ''}>
          <div className="orch-artifact-pending-head">
            <span className="orch-pill orch-pill-xs" data-tone="violet">{anchorLabel(comment, t)}</span>
            {comment.file !== undefined ? <span className="orch-artifact-anchor-file">{comment.file}</span> : null}
            <span className="orch-role-head-spacer" />
            <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={() => { onRemoveComment(comment.key) }} disabled={busy}>
              <Icon name="x" size={11} />{t('artifact.removeComment')}
            </button>
          </div>
          {comment.quote !== undefined ? <div className="orch-artifact-quote">“{comment.quote}”</div> : null}
          <div className="orch-artifact-pending-text">{comment.text}</div>
        </div>
      ))}
    </div>
  )
}

function renderedView(read: ArtifactReadResponse | null): boolean {
  const file = read?.file ?? ''
  return file !== '' && (isMarkdownFile(file) || isHighlightedArtifactFile(file))
}

function RenderedFile({ t, lang, read, copy }: { t: Translate; lang: Lang; read: ArtifactReadResponse; copy: ArtifactViewerCopy }): ReactElement | null {
  const file = read.file ?? ''
  if (file === '' || (!isMarkdownFile(file) && !isHighlightedArtifactFile(file))) return null
  return (
    <div className="orch-artifact-rendered-body">
      <ArtifactFileView file={file} content={read.content} lang={lang} t={t} truncated={read.truncated} />
      {read.truncated ? <div className="orch-hint">{t('artifact.truncated')} — {copy.openFile}</div> : null}
    </div>
  )
}

function Content({ t, copy, lang, read, loading, loadError, composer, onRetry }: { t: Translate; copy: ArtifactViewerCopy; lang: Lang; read: ArtifactReadResponse | null; loading: boolean; loadError: string | null; composer: ArtifactComposerProps; onRetry: () => void }): ReactElement {
  if (loading) {
    return <div className="orch-artifact-state" role="status"><Icon name="rotate" size={16} className="orch-spin" />{t('artifact.loading')}</div>
  }
  if (loadError !== null) {
    return (
      <div className="orch-note" data-tone="danger" role="alert">
        <Icon name="alert" size={14} />
        <span>{loadError}</span>
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={onRetry}>
          <Icon name="rotate" size={12} />{copy.retry}
        </button>
      </div>
    )
  }
  if (read === null) return <div className="orch-artifact-state" role="status">{copy.treeEmpty}</div>
  if (renderedView(read)) return <RenderedFile t={t} lang={lang} read={read} copy={copy} />
  return <Reader t={t} content={read.content} onSelect={composer.onSelect} onBeginComment={composer.onBeginComment} />
}

/** Right pane: tabs + breadcrumb + reader + comment composer/pending; the whole pane accepts tree drops. */
export function ArtifactEditor(props: ArtifactEditorProps): ReactElement {
  const { t, copy, lang, mode, workspace, read, activeFile, tabs, loading, loadError, editable, sending, composer, onOpenFile, onCloseTab, onDropArtifact, onRetry } = props
  const [dropActive, setDropActive] = useState(false)
  const mainFile = workspace?.mainFile ?? 'README.md'
  const renderedFile = renderedView(read)
  const handleDragOver = (event: DragEvent<HTMLElement>): void => {
    if (!hasArtifactDrag(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDropActive(true)
  }
  const handleDragLeave = (event: DragEvent<HTMLElement>): void => {
    const next = event.relatedTarget
    if (next instanceof Node && event.currentTarget.contains(next)) return
    setDropActive(false)
  }
  const handleDrop = (event: DragEvent<HTMLElement>): void => {
    if (!hasArtifactDrag(event.dataTransfer)) return
    event.preventDefault()
    setDropActive(false)
    const payload = readArtifactDrag(event.dataTransfer)
    if (payload !== null) onDropArtifact(payload)
  }
  return (
    <section
      className={dropActive ? 'orch-artifact-editor orch-artifact-drop-active' : 'orch-artifact-editor'}
      aria-label={copy.editorAria}
      data-artifact-mode={mode}
      data-drop-active={dropActive ? 'true' : undefined}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <TabStrip copy={copy} tabs={tabs} activeFile={activeFile} mainFile={mainFile} onOpenFile={onOpenFile} onCloseTab={onCloseTab} />
      <Crumbs
        t={t}
        copy={copy}
        rootName={workspace?.rootName ?? ''}
        activeFile={activeFile}
        truncated={read?.truncated === true}
        selection={composer.selection}
        mode={mode}
        onBeginComment={composer.onBeginComment}
      />
      <div className="orch-artifact-editor-body">
        <Content t={t} copy={copy} lang={lang} read={read} loading={loading} loadError={loadError} composer={composer} onRetry={onRetry} />
        <Composer t={t} editable={editable} composer={composer} {...(renderedFile ? { hint: copy.renderedHint } : {})} />
        <PendingComments t={t} composer={composer} busy={sending} />
      </div>
      {dropActive ? (
        <div className="orch-artifact-drop-hint" role="status">
          <div className="orch-artifact-drop-hint-inner">
            <Icon name="download" size={20} />
            <span className="orch-artifact-drop-hint-title">{copy.dropHint}</span>
            <span className="orch-artifact-drop-hint-sub">{copy.dropHintSub}</span>
          </div>
        </div>
      ) : null}
    </section>
  )
}
