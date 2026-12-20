/** Review limits & budgets card: numeric guardrails validated into typed settings. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { FieldErrors, FieldKey, SettingsDraft } from './settings-draft.ts'
import { SettingsNumberField } from './settings-fields.tsx'
import type { StringKey, Translate } from './strings.ts'

type ReviewProp = keyof SettingsDraft['review']

interface ReviewField {
  key: FieldKey
  prop: ReviewProp
  labelKey: StringKey
  min: number
  max: number
  step: number
  hintKey?: StringKey
}

const REVIEW_FIELDS: readonly ReviewField[] = [
  { key: 'review.maxRevisionsPerTask', prop: 'maxRevisionsPerTask', labelKey: 'settings.review.maxRevisionsTask', min: 0, max: 10, step: 1 },
  { key: 'review.maxRevisionsPerRun', prop: 'maxRevisionsPerRun', labelKey: 'settings.review.maxRevisionsRun', min: 0, max: 100, step: 1 },
  { key: 'review.maxTasksPerRun', prop: 'maxTasksPerRun', labelKey: 'settings.review.maxTasks', min: 1, max: 100, step: 1 },
  { key: 'review.reviewerTimeoutMs', prop: 'reviewerTimeoutMs', labelKey: 'settings.review.reviewerTimeout', min: 1000, max: 3_600_000, step: 1000 },
  { key: 'review.taskTimeoutMs', prop: 'taskTimeoutMs', labelKey: 'settings.review.taskTimeout', min: 1000, max: 7_200_000, step: 1000, hintKey: 'settings.review.maxRevisionsHint' },
]

function reviewPatch(prop: ReviewProp, value: string): Partial<SettingsDraft['review']> {
  switch (prop) {
    case 'maxRevisionsPerTask': return { maxRevisionsPerTask: value }
    case 'maxRevisionsPerRun': return { maxRevisionsPerRun: value }
    case 'maxTasksPerRun': return { maxTasksPerRun: value }
    case 'reviewerTimeoutMs': return { reviewerTimeoutMs: value }
    case 'taskTimeoutMs': return { taskTimeoutMs: value }
  }
}

export interface SettingsReviewSectionProps {
  draft: SettingsDraft['review']
  errors: FieldErrors
  t: Translate
  onEditReview: (patch: Partial<SettingsDraft['review']>, errorKey?: FieldKey) => void
}

export function SettingsReviewSection({ draft, errors, t, onEditReview }: SettingsReviewSectionProps): ReactElement {
  return (
    <section className="orch-settings-card" data-span="2" aria-labelledby="orch-settings-review">
      <div className="orch-settings-head">
        <span className="orch-settings-icon"><Icon name="shield" size={14} /></span>
        <div className="orch-settings-head-text">
          <h2 className="orch-settings-title" id="orch-settings-review">{t('settings.review.title')}</h2>
          <p className="orch-settings-desc">{t('settings.review.desc')}</p>
        </div>
      </div>
      <div className="orch-settings-body">
        <div className="orch-form-grid">
          {REVIEW_FIELDS.map(field => (
            <SettingsNumberField
              key={field.key}
              labelKey={field.labelKey}
              value={draft[field.prop]}
              min={field.min}
              max={field.max}
              step={field.step}
              error={errors[field.key]}
              {...(field.hintKey !== undefined ? { hintKey: field.hintKey } : {})}
              t={t}
              onChange={value => { onEditReview(reviewPatch(field.prop, value), field.key) }}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
