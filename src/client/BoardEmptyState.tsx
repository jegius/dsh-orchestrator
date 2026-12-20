/** Presentational onboarding empty state shown when there is no selected run. */
import type { ReactElement } from 'react'
import { BrandMark, Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface EmptyStateProps {
  t: Translate
  starting: boolean
  error?: string | undefined
  onStartDemo: () => void
  onNewRun: () => void
  onOpenChat?: () => void
}

function DraftBoard({ t, onOpenChat }: { t: Translate; onOpenChat: (() => void) | undefined }): ReactElement {
  return (
    <div className="orch-board-draft" role="status">
      <Icon name="message" size={24} />
      <div className="orch-board-draft-title">{t('board.draftTitle')}</div>
      <div className="orch-board-draft-body">{t('board.draftBody')}</div>
      {onOpenChat !== undefined ? (
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={onOpenChat}>
          <Icon name="message" size={12} />{t('board.draftOpenChat')}
        </button>
      ) : null}
    </div>
  )
}

export function EmptyState({ t, starting, error, onStartDemo, onNewRun, onOpenChat, draft }: EmptyStateProps & { draft?: boolean }): ReactElement {
  if (draft === true) return <DraftBoard t={t} onOpenChat={onOpenChat} />
  return (
    <div className="orch-empty">
      <div className="orch-empty-card">
        <div className="orch-empty-head">
          <BrandMark size={52} />
          <div>
            <div className="orch-empty-kicker">{t('app.eyebrow')}</div>
            <h1 className="orch-empty-title">{t('empty.title')}</h1>
          </div>
        </div>
        <p className="orch-empty-copy">{t('empty.copy')}</p>
        <div className="orch-empty-actions">
          <button type="button" className="orch-btn orch-btn-primary" onClick={onStartDemo} disabled={starting}>
            <Icon name={starting ? 'rotate' : 'play'} size={14} className={starting ? 'orch-spin' : undefined} />
            {starting ? t('empty.starting') : t('empty.demo')}
          </button>
          <button type="button" className="orch-btn orch-btn-secondary" onClick={onNewRun}>
            <Icon name="plus" size={14} />
            {t('empty.new')}
          </button>
        </div>
        {error !== undefined && error !== '' ? (
          <div className="orch-note orch-empty-error" data-tone="danger" role="alert">
            <Icon name="alert" size={13} />
            <span>{error}</span>
          </div>
        ) : (
          <div className="orch-empty-hint">
            <Icon name="info" size={12} />
            {t('empty.demoHint')}
          </div>
        )}
        <div className="orch-empty-points">
          <div className="orch-empty-point">
            <span className="orch-empty-point-icon"><Icon name="gitBranch" size={14} /></span>
            <div>
              <div className="orch-empty-point-title">{t('empty.point1.title')}</div>
              <div className="orch-empty-point-body">{t('empty.point1.body')}</div>
            </div>
          </div>
          <div className="orch-empty-point">
            <span className="orch-empty-point-icon"><Icon name="shield" size={14} /></span>
            <div>
              <div className="orch-empty-point-title">{t('empty.point2.title')}</div>
              <div className="orch-empty-point-body">{t('empty.point2.body')}</div>
            </div>
          </div>
          <div className="orch-empty-point">
            <span className="orch-empty-point-icon"><Icon name="zap" size={14} /></span>
            <div>
              <div className="orch-empty-point-title">{t('empty.point3.title')}</div>
              <div className="orch-empty-point-body">{t('empty.point3.body')}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
