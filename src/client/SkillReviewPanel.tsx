/**
 * Teamlead skill review panel: starts a skill_review run, shows pipeline
 * progress and the teamlead verdict/recommendations, and lets the owner agree
 * (promote out of quarantine or delete) or leave the skill in quarantine.
 */
import { useState, type ReactElement } from 'react'
import type { OrchestratorState, Run, SkillRecord } from '../core/types.ts'
import type { SkillReviewAction, SkillVerdictReport } from '../core/skill-review.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import { isActiveRunStatus } from './model.ts'
import { ReviewHeader, ReviewOutcome, reviewView } from './SkillReviewReport.tsx'
import { detectReviewLang, reviewCopy, type SkillReviewCopy, type SkillReviewLang } from './skill-review-strings.ts'
import { SKILL_REVIEW_CSS } from './skill-review-styles.ts'
import type { Translate } from './strings.ts'

export interface SkillReviewPanelProps {
  state: OrchestratorState
  client: OrchestratorClient
  skill: SkillRecord
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  onDeleted: () => void
}

interface ActionsProps {
  copy: SkillReviewCopy
  quarantined: boolean
  report: SkillVerdictReport | undefined
  showApprove: boolean
  agreeDelete: boolean
  showGenericDelete: boolean
  deciding: boolean
  confirmDelete: boolean
  onApprove: () => void
  onAskDelete: () => void
  onConfirmDelete: () => void
  onCancelDelete: () => void
}

function Actions(props: ActionsProps): ReactElement {
  const { copy, report, deciding, confirmDelete } = props
  const note = props.quarantined ? copy.quarantineNote : copy.alreadyTrusted
  return (
    <>
      <div className="orch-skill-review-actions">
        {props.showApprove ? (
          <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" onClick={props.onApprove} disabled={deciding}>
            <Icon name="check" size={12} />
            {report?.verdict === 'revise' ? copy.agreeRevise : copy.agreeApprove}
          </button>
        ) : null}
        {props.agreeDelete ? (
          <button type="button" className="orch-btn orch-btn-danger orch-btn-sm" onClick={props.onAskDelete} disabled={deciding}>
            <Icon name="x" size={12} />
            {copy.agreeDelete}
          </button>
        ) : null}
        {props.showGenericDelete ? (
          <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={props.onAskDelete} disabled={deciding}>
            <Icon name="x" size={12} />
            {copy.delete}
          </button>
        ) : null}
        <span className="orch-skill-review-note">{note}</span>
      </div>
      {confirmDelete ? (
        <div className="orch-skill-review-confirm" role="alertdialog" aria-label={copy.confirmDelete}>
          <Icon name="alert" size={13} />
          <span>{copy.confirmDeleteHint}</span>
          <span className="orch-role-head-spacer" />
          <button type="button" className="orch-btn orch-btn-danger orch-btn-sm" onClick={props.onConfirmDelete} disabled={deciding}>
            {deciding ? copy.analyzing : copy.confirmDelete}
          </button>
          <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={props.onCancelDelete} disabled={deciding}>
            {copy.cancel}
          </button>
        </div>
      ) : null}
    </>
  )
}

interface HookParams {
  client: OrchestratorClient
  skill: SkillRecord
  latest: Run | undefined
  lang: SkillReviewLang
  copy: SkillReviewCopy
  onSnapshot: (state: OrchestratorState) => void
  notify: SkillReviewPanelProps['notify']
  onDeleted: () => void
}

interface HookState {
  starting: boolean
  deciding: boolean
  confirmDelete: boolean
  error: string | null
  setConfirmDelete: (value: boolean) => void
  startReview: () => Promise<void>
  decide: (action: SkillReviewAction) => Promise<void>
}

function useReviewActions(params: HookParams): HookState {
  const { client, skill, latest, lang, copy, onSnapshot, notify, onDeleted } = params
  const [starting, setStarting] = useState(false)
  const [deciding, setDeciding] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const message = (err: unknown): string => (err instanceof Error ? err.message : String(err))
  const startReview = async (): Promise<void> => {
    if (starting || (latest !== undefined && isActiveRunStatus(latest.status))) return
    setStarting(true)
    setError(null)
    setConfirmDelete(false)
    try {
      const result = await client.startSkillReview({ skillId: skill.id, lang })
      onSnapshot(result.state)
      notify('info', copy.started)
    } catch (err: unknown) {
      setError(copy.startFailed.replace('{message}', message(err)))
    } finally {
      setStarting(false)
    }
  }
  const decide = async (action: SkillReviewAction): Promise<void> => {
    if (deciding) return
    setDeciding(true)
    setError(null)
    setConfirmDelete(false)
    try {
      const result = await client.decideSkillReview({ skillId: skill.id, ...(latest !== undefined ? { runId: latest.id } : {}), action })
      onSnapshot(result.state)
      notify('success', action === 'delete' ? copy.deleted : copy.approved)
      if (action === 'delete') onDeleted()
    } catch (err: unknown) {
      setError((action === 'delete' ? copy.deleteFailed : copy.approveFailed).replace('{message}', message(err)))
    } finally {
      setDeciding(false)
    }
  }
  return { starting, deciding, confirmDelete, error, setConfirmDelete, startReview, decide }
}

export function SkillReviewPanel({ state, client, skill, t, onSnapshot, notify, onDeleted }: SkillReviewPanelProps): ReactElement {
  const lang = detectReviewLang(t)
  const copy = reviewCopy(lang)
  const view = reviewView(state, skill)
  const hook = useReviewActions({ client, skill, latest: view.latest, lang, copy, onSnapshot, notify, onDeleted })
  return (
    <section className="orch-skill-review" aria-label={copy.title}>
      <style>{SKILL_REVIEW_CSS}</style>
      <ReviewHeader copy={copy} view={view} starting={hook.starting} deciding={hook.deciding} onStart={() => { void hook.startReview() }} />
      {hook.error !== null ? <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{hook.error}</span></div> : null}
      <ReviewOutcome view={view} copy={copy} lang={lang} />
      {!view.running ? (
        <Actions
          copy={copy}
          quarantined={view.quarantined}
          report={view.report}
          showApprove={view.canApprove}
          agreeDelete={view.agreeDelete}
          showGenericDelete={!view.agreeDelete}
          deciding={hook.deciding}
          confirmDelete={hook.confirmDelete}
          onApprove={() => { void hook.decide('approve') }}
          onAskDelete={() => { hook.setConfirmDelete(true) }}
          onConfirmDelete={() => { void hook.decide('delete') }}
          onCancelDelete={() => { hook.setConfirmDelete(false) }}
        />
      ) : null}
    </section>
  )
}
