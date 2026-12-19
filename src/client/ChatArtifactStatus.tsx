/** Chat artifact actions: open-process, human-gated final-artifact button and generation indicator. */
import type { ReactElement } from 'react'
import type { Run, RunMode } from '../core/types.ts'
import { artifactAvailability } from './chat-artifact.ts'
import { chatArtifactCopy } from './chat-artifact-strings.ts'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'

export interface ChatActionsProps {
  t: Translate
  lang: Lang
  mode: RunMode
  viewRunId: string
  artifactRun: Run | undefined
  running: boolean
  isRevisionView: boolean
  revisionsCount: number
  onOpenRun: (runId: string) => void
  onOpenArtifact: (runId: string) => void
}

export function ChatActions({ t, lang, mode, viewRunId, artifactRun, running, isRevisionView, revisionsCount, onOpenRun, onOpenArtifact }: ChatActionsProps): ReactElement {
  const copy = chatArtifactCopy(lang)
  const availability = artifactAvailability(artifactRun !== undefined, running)
  const artifactDisabled = availability !== 'ready'
  const artifactLabel = availability === 'ready'
    ? (isRevisionView ? t('chat.openArtifactRevision', { n: revisionsCount }) : t('chat.openArtifact'))
    : availability === 'generating' ? copy.artifactGenerating : copy.artifactUnavailable
  return (
    <div className="orch-chat-actions">
      <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { onOpenRun(viewRunId) }}>
        <Icon name="board" size={12} />
        {t('chat.openProcess')}
      </button>
      <button
        type="button"
        className="orch-btn orch-btn-secondary orch-btn-sm orch-chat-artifact-btn"
        onClick={() => { if (artifactRun !== undefined) onOpenArtifact(artifactRun.id) }}
        disabled={artifactDisabled}
        aria-disabled={artifactDisabled ? 'true' : undefined}
        title={artifactDisabled ? copy.artifactPendingTitle : undefined}
      >
        <Icon name={availability === 'generating' ? 'rotate' : 'file'} size={12} className={availability === 'generating' ? 'orch-spin' : undefined} />
        {artifactLabel}
      </button>
      <span className="orch-chat-mode-pill" data-mode={mode}>
        <Icon name={mode === 'demo' ? 'play' : 'zap'} size={10} />
        {mode === 'demo' ? t('chat.mode.demo') : t('chat.mode.live')}
      </span>
    </div>
  )
}

export interface ChatGeneratingProps {
  lang: Lang
  hasArtifact: boolean
  running: boolean
  revision: boolean
}

/** Visible "generation in progress" line with a loader while the artifact is not ready yet. */
export function ChatGenerating({ lang, hasArtifact, running, revision }: ChatGeneratingProps): ReactElement | null {
  if (artifactAvailability(hasArtifact, running) !== 'generating') return null
  const copy = chatArtifactCopy(lang)
  return (
    <div className="orch-chat-generating" role="status" aria-live="polite">
      <Icon name="rotate" size={14} className="orch-spin" />
      <span>{revision ? copy.generatingRevision : copy.generating}</span>
    </div>
  )
}
