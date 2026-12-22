/** Presentational pipeline strip: stage chips prepared by board-model. */
import type { ReactElement } from 'react'
import type { PipelineStageModel } from './board-model.ts'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface BoardPipelineStripProps {
  stages: readonly PipelineStageModel[]
  t: Translate
}

export function BoardPipelineStrip({ stages, t }: BoardPipelineStripProps): ReactElement {
  return (
    <div className="orch-pipeline">
      <div className="orch-pipeline-head">
        <Icon name="gitBranch" size={11} />
        {t('pipeline.label')}
      </div>
      <div className="orch-pipeline-track" role="list" aria-label={t('pipeline.aria')}>
        {stages.map(stage => (
          <div key={stage.key} style={{ display: 'contents' }} role="listitem">
            {stage.showArrow ? (
              <span className="orch-stage-arrow" aria-hidden="true">
                <Icon name="chevronRight" size={12} />
              </span>
            ) : null}
            <div
              className="orch-stage"
              data-state={stage.state}
              data-kind={stage.kind}
              role="group"
              aria-label={stage.ariaLabel}
              title={stage.title}
            >
              <span className="orch-stage-icon">
                <Icon name={stage.icon} size={11} className={stage.kind === 'final' && stage.state === 'active' ? 'orch-spin' : undefined} />
              </span>
              <span className="orch-stage-body">
                <span className="orch-stage-name">{stage.name}</span>
                <span className="orch-stage-count">{stage.count}</span>
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
