/** Presentational activity timeline for one task. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'
import type { EventRowModel } from './task-detail-model.ts'

export interface TaskEventsSectionProps {
  events: readonly EventRowModel[]
  t: Translate
}

export function TaskEventsSection({ events, t }: TaskEventsSectionProps): ReactElement {
  const resolvedCount = events.filter(event => event.resolved === true).length
  return (
    <section className="orch-section" aria-label={t('detail.events')}>
      <div className="orch-section-title">
        <Icon name="activity" size={11} />
        {t('detail.events')}
        <span className="orch-count-pill">{events.length}</span>
      </div>
      {resolvedCount > 0 ? (
        <div className="orch-note orch-events-resolved" role="note" data-tone="neutral">
          <Icon name="info" size={12} />
          <span>{t('detail.eventsResolved', { count: resolvedCount })}</span>
        </div>
      ) : null}
      {events.length === 0 ? (
        <div className="orch-detail-empty">{t('detail.eventsEmpty')}</div>
      ) : (
        <ol className="orch-timeline">
          {events.map(event => (
            <li className="orch-event" key={event.seq} data-tone={event.tone} data-resolved={event.resolved === true ? 'true' : undefined}>
              <span className="orch-event-dot" aria-hidden="true" />
              <div className="orch-event-body">
                <div className="orch-event-message">{event.message}</div>
                <div className="orch-event-meta">
                  <span>{event.time}</span>
                  <span className="orch-event-type">{event.type}</span>
                  {event.resolved === true ? <span className="orch-pill orch-pill-xs" data-tone="neutral">{t('detail.eventResolved')}</span> : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
