/** Result/progress views for the teamlead add-member flow (kept separate for size/complexity budgets). */
import type { ReactElement } from 'react'
import type { RoleDraft } from '../core/index.ts'
import type { OrchestratorState, RoleConfig, Run } from '../core/types.ts'
import { Icon } from './icons.tsx'
import type { MemberCopy } from './member-strings.ts'

function skillNames(state: OrchestratorState, ids: readonly string[]): string {
  return ids.map(id => state.skills.find(skill => skill.id === id)?.name ?? id).join(' · ')
}

export function DesignProgress({ run, copy }: { run: Run; copy: MemberCopy }): ReactElement {
  const done = run.tasks.filter(task => task.status === 'done').length
  return (
    <div className="orch-member-progress" role="status" aria-live="polite">
      <span><Icon name="rotate" size={13} className="orch-spin" /> {copy.designing}</span>
      <span>{copy.designProgress.replace('{done}', String(done)).replace('{total}', String(run.tasks.length))}</span>
      <div className="orch-member-progress-tasks">
        {run.tasks.map(task => <span className="orch-skill-review-task" key={task.id} data-status={task.status}>{task.key} · {task.status}</span>)}
      </div>
    </div>
  )
}

function DraftSummary({ state, draft, copy }: { state: OrchestratorState; draft: RoleDraft; copy: MemberCopy }): ReactElement {
  return (
    <>
      <div className="orch-member-result-meta"><strong>{copy.designRoleTitle}:</strong> {draft.title} <code>{draft.kind}</code></div>
      <div className="orch-member-result-meta"><strong>{copy.designModelLabel}:</strong> <code>{draft.model.provider}/{draft.model.model}</code>{draft.fallbackModel !== undefined ? <span> · fallback <code>{draft.fallbackModel.provider}/{draft.fallbackModel.model}</code></span> : null}</div>
      <div className="orch-member-result-meta"><strong>{copy.designSkillsLabel}:</strong> {skillNames(state, draft.skillIds)}</div>
      {draft.competencies.length > 0 ? (
        <div className="orch-member-comp">
          {draft.competencies.map(item => <span className="orch-tag" key={item}>{item}</span>)}
        </div>
      ) : null}
    </>
  )
}

function roleAsDraft(role: RoleConfig): RoleDraft {
  const model = role.model.kind === 'dsh' ? { provider: role.model.provider, model: role.model.model } : { provider: role.model.kind, model: role.model.model }
  const fallback = role.fallbackModel === undefined ? undefined : role.fallbackModel.kind === 'dsh' ? { provider: role.fallbackModel.provider, model: role.fallbackModel.model } : { provider: role.fallbackModel.kind, model: role.fallbackModel.model }
  return { title: role.title, description: role.description, systemPrompt: role.systemPrompt, kind: role.kind, canReview: role.canReview, competencies: role.competencies ?? [], skillIds: role.skillIds, reviewSkillIds: role.reviewSkillIds ?? [], model, ...(fallback !== undefined ? { fallbackModel: fallback } : {}), accent: role.accent ?? 'violet' }
}

function AppliedResult({ state, role, copy, onClose }: { state: OrchestratorState; role: RoleConfig; copy: MemberCopy; onClose: () => void }): ReactElement {
  return (
    <div className="orch-member-result" role="status">
      <span className="orch-member-result-title"><Icon name="check" size={14} /> {copy.designApplied.replace('{title}', role.title)}</span>
      <DraftSummary state={state} draft={roleAsDraft(role)} copy={copy} />
      <span className="orch-hint">{copy.designAppliedNote}</span>
      <div className="orch-member-actions">
        <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" onClick={onClose}><Icon name="check" size={12} />{copy.designDone}</button>
      </div>
    </div>
  )
}

function EmptyResult({ raw, copy, onRetry }: { raw: string; copy: MemberCopy; onRetry: () => void }): ReactElement {
  return (
    <div className="orch-member-result" data-tone="warn" role="status">
      <span className="orch-member-result-title"><Icon name="alert" size={14} /> {copy.designEmpty}</span>
      {raw !== '' ? <pre className="orch-member-raw">{raw.slice(0, 1600)}</pre> : null}
      <div className="orch-member-actions"><button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={onRetry}><Icon name="rotate" size={12} />{copy.designRetry}</button></div>
    </div>
  )
}

interface DraftOnlyProps {
  state: OrchestratorState
  draft: RoleDraft
  applying: boolean
  applyError: string | null
  copy: MemberCopy
  onApply: () => void
  onRetry: () => void
}

function DraftOnlyResult({ state, draft, applying, applyError, copy, onApply, onRetry }: DraftOnlyProps): ReactElement {
  return (
    <div className="orch-member-result" data-tone="warn" role="status">
      <span className="orch-member-result-title"><Icon name="alert" size={14} /> {copy.designDraftOnly}</span>
      <span className="orch-hint">{copy.designDraftOnlyNote}</span>
      <DraftSummary state={state} draft={draft} copy={copy} />
      {applyError !== null ? <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{applyError}</span></div> : null}
      <div className="orch-member-actions">
        <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" onClick={onApply} disabled={applying}>
          <Icon name={applying ? 'rotate' : 'plus'} size={12} className={applying ? 'orch-spin' : undefined} />
          {applying ? copy.designApplying : copy.designApplyManual}
        </button>
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={onRetry} disabled={applying}><Icon name="rotate" size={12} />{copy.designRetry}</button>
      </div>
    </div>
  )
}

function FailureResult({ run, copy, onRetry }: { run: Run; copy: MemberCopy; onRetry: () => void }): ReactElement {
  const reason = run.statusReason ?? run.error ?? run.status
  const text = run.status === 'needs_human' ? copy.designNeedsHuman.replace('{reason}', reason) : copy.designFailed.replace('{reason}', reason)
  return (
    <div className="orch-member-result" data-tone="warn" role="status">
      <span className="orch-member-result-title"><Icon name="alert" size={14} /> {text}</span>
      <div className="orch-member-actions"><button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={onRetry}><Icon name="rotate" size={12} />{copy.designRetry}</button></div>
    </div>
  )
}

export interface DesignResultProps {
  state: OrchestratorState
  run: Run
  draft: RoleDraft | undefined
  raw: string
  role: RoleConfig | undefined
  applying: boolean
  applyError: string | null
  copy: MemberCopy
  onApply: () => void
  onRetry: () => void
  onClose: () => void
}

export function DesignResult({ state, run, draft, raw, role, applying, applyError, copy, onApply, onRetry, onClose }: DesignResultProps): ReactElement {
  if (role !== undefined) return <AppliedResult state={state} role={role} copy={copy} onClose={onClose} />
  if (run.status !== 'completed') return <FailureResult run={run} copy={copy} onRetry={onRetry} />
  if (draft === undefined) return <EmptyResult raw={raw} copy={copy} onRetry={onRetry} />
  return <DraftOnlyResult state={state} draft={draft} applying={applying} applyError={applyError} copy={copy} onApply={onApply} onRetry={onRetry} />
}
