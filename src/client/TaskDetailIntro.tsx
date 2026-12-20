/** Presentational inspector intro: blocked/error note, revision feedback and description. */
import type { ReactElement } from 'react'
import type { Task } from '../core/types.ts'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface TaskDetailIntroProps {
  task: Task
  t: Translate
}

export function TaskDetailIntro({ task, t }: TaskDetailIntroProps): ReactElement {
  return (
    <>
      {task.status === 'blocked' || task.status === 'failed' ? (
        <div className="orch-section">
          <div className="orch-note" data-tone="danger" role="status">
            <Icon name="block" size={13} />
            <span>
              <strong>{task.error !== undefined && task.error !== '' ? t('detail.error') : t('detail.blocked')}:</strong>{' '}
              {task.error ?? task.blockedReason ?? t('card.blockedNoReason')}
            </span>
          </div>
        </div>
      ) : null}
      {task.revisionFeedback !== undefined && task.revisionFeedback !== '' ? (
        <div className="orch-section">
          <div className="orch-note" data-tone="warn">
            <Icon name="rotate" size={13} />
            <span><strong>{t('detail.revisionFeedback')}:</strong> {task.revisionFeedback}</span>
          </div>
        </div>
      ) : null}
      {task.description !== '' ? (
        <section className="orch-section" aria-label={t('detail.description')}>
          <div className="orch-section-title"><Icon name="message" size={11} />{t('detail.description')}</div>
          <div className="orch-prose orch-pre-wrap">{task.description}</div>
        </section>
      ) : null}
    </>
  )
}
