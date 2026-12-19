/** "Via teamlead" add-member flow: describe a role, run role_design, show the applied archetype. */
import { useState, type ReactElement } from 'react'
import { roleDraftFromRun, type RoleCreateRequest, type RoleDraft } from '../core/role-design.ts'
import type { OrchestratorState, RoleConfig, Run } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import { isActiveRunStatus } from './model.ts'
import { DesignProgress, DesignResult } from './MemberDesignResult.tsx'
import { detectMemberLang, memberCopy, type MemberCopy } from './member-strings.ts'
import type { Translate } from './strings.ts'

export interface DesignPanelProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  onClose: () => void
}

interface FlowParams extends DesignPanelProps {
  copy: MemberCopy
}

interface FlowState {
  description: string
  setDescription: (value: string) => void
  submitting: boolean
  error: string | null
  run: Run | undefined
  draft: RoleDraft | undefined
  raw: string
  role: RoleConfig | undefined
  running: boolean
  applying: boolean
  applyError: string | null
  submit: () => Promise<void>
  applyDraft: () => Promise<void>
}

function draftToCreate(draft: RoleDraft): RoleCreateRequest {
  return {
    title: draft.title,
    description: draft.description,
    systemPrompt: draft.systemPrompt,
    kind: draft.kind,
    canReview: draft.canReview,
    competencies: draft.competencies,
    skillIds: draft.skillIds,
    reviewSkillIds: draft.reviewSkillIds,
    model: draft.model,
    ...(draft.fallbackModel !== undefined ? { fallbackModel: draft.fallbackModel } : {}),
    accent: draft.accent,
  }
}

function resolveRole(state: OrchestratorState, run: Run | undefined, local: RoleConfig | undefined): RoleConfig | undefined {
  if (run === undefined) return local
  return state.roles.find(item => item.originRunId === run.id) ?? local
}

function useDesignFlow({ state, client, t, onSnapshot, copy }: FlowParams): FlowState {
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [runId, setRunId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [localRole, setLocalRole] = useState<RoleConfig | undefined>(undefined)
  const run = runId === null ? undefined : state.runs.find(item => item.id === runId)
  const analysis = run === undefined ? undefined : roleDraftFromRun(run)
  const draft = analysis?.draft
  const role = resolveRole(state, run, localRole)
  const running = run !== undefined && isActiveRunStatus(run.status)

  const submit = async (): Promise<void> => {
    if (submitting || running) return
    if (description.trim().length < 10) { setError(copy.designTooShort); return }
    setSubmitting(true)
    setError(null)
    setApplyError(null)
    setLocalRole(undefined)
    try {
      const result = await client.designRole({ description: description.trim(), lang: detectMemberLang(t) })
      setRunId(result.run.id)
      onSnapshot(result.state)
    } catch (err: unknown) {
      setError(copy.designError.replace('{message}', err instanceof Error ? err.message : String(err)))
    } finally {
      setSubmitting(false)
    }
  }

  const applyDraft = async (): Promise<void> => {
    if (draft === undefined || applying) return
    setApplying(true)
    setApplyError(null)
    try {
      const result = await client.createRole(draftToCreate(draft))
      onSnapshot(result.state)
      setLocalRole(result.role)
    } catch (err: unknown) {
      setApplyError(copy.createError.replace('{message}', err instanceof Error ? err.message : String(err)))
    } finally {
      setApplying(false)
    }
  }

  return { description, setDescription, submitting, error, run, draft, raw: analysis?.raw ?? '', role, running, applying, applyError, submit, applyDraft }
}

function RunOutcome({ flow, state, copy, onClose }: { flow: FlowState; state: OrchestratorState; copy: MemberCopy; onClose: () => void }): ReactElement | null {
  if (flow.run === undefined) return null
  if (flow.running) return <DesignProgress run={flow.run} copy={copy} />
  return (
    <DesignResult
      state={state}
      run={flow.run}
      draft={flow.draft}
      raw={flow.raw}
      role={flow.role}
      applying={flow.applying}
      applyError={flow.applyError}
      copy={copy}
      onApply={() => { void flow.applyDraft() }}
      onRetry={() => { void flow.submit() }}
      onClose={onClose}
    />
  )
}

export function MemberDesignPanel(props: DesignPanelProps): ReactElement {
  const copy = memberCopy(detectMemberLang(props.t))
  const flow = useDesignFlow({ ...props, copy })
  const busy = flow.submitting || flow.running
  return (
    <div className="orch-member-design">
      <div className="orch-field">
        <span className="orch-label">{copy.designTitle}</span>
        <span className="orch-hint">{copy.designHint}</span>
        <textarea className="orch-textarea" rows={4} value={flow.description} placeholder={copy.designPlaceholder} onChange={event => { flow.setDescription(event.target.value) }} aria-label={copy.designTitle} />
      </div>
      <div className="orch-member-actions">
        <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" onClick={() => { void flow.submit() }} disabled={busy}>
          <Icon name={busy ? 'rotate' : 'sparkles'} size={12} className={busy ? 'orch-spin' : undefined} />
          {busy ? copy.designing : copy.designSubmit}
        </button>
      </div>
      {flow.error !== null ? <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{flow.error}</span></div> : null}
      <RunOutcome flow={flow} state={props.state} copy={copy} onClose={props.onClose} />
      {flow.run !== undefined ? <div className="orch-member-result-meta">{copy.designRunLabel.replace('{runId}', flow.run.id)}</div> : null}
    </div>
  )
}
