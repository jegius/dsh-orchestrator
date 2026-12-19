/**
 * Presentational parts of the teamlead skill review: view derivation, header,
 * pipeline progress and the verdict/recommendations report.
 */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run, SkillRecord } from '../core/types.ts'
import {
  SKILL_REVIEW_PLAYBOOK_ID,
  skillIdFromReviewRequest,
  skillReviewPrimaryAction,
  skillReviewReportFromRun,
  type SkillVerdict,
  type SkillVerdictReport,
} from '../core/skill-review.ts'
import { Icon } from './icons.tsx'
import { clip, formatClock, isActiveRunStatus } from './model.ts'
import type { SkillReviewCopy, SkillReviewLang } from './skill-review-strings.ts'

const VERDICT_KEY: Record<SkillVerdict, 'verdictApprove' | 'verdictRevise' | 'verdictReject'> = {
  approve: 'verdictApprove',
  revise: 'verdictRevise',
  reject: 'verdictReject',
}

export interface ReviewView {
  latest: Run | undefined
  running: boolean
  report: SkillVerdictReport | undefined
  raw: string
  quarantined: boolean
  canApprove: boolean
  agreeDelete: boolean
}

function latestReviewRun(state: OrchestratorState, skillId: string): Run | undefined {
  const runs = state.runs.filter(run => run.playbookId === SKILL_REVIEW_PLAYBOOK_ID && skillIdFromReviewRequest(run.request) === skillId)
  return runs.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
}

function taskLabel(key: string, copy: SkillReviewCopy): string {
  if (key === 'analyze') return copy.taskAnalyze
  if (key === 'verify') return copy.taskVerify
  return key
}

function canApproveReview(view: ReviewView): boolean {
  const passed = view.latest?.status === 'completed' && view.latest.finalReviewRecord?.verdict === 'pass'
  return view.quarantined && passed && view.report !== undefined && skillReviewPrimaryAction(view.report.verdict) === 'approve'
}

export function reviewView(state: OrchestratorState, skill: SkillRecord): ReviewView {
  const latest = latestReviewRun(state, skill.id)
  const analysis = latest === undefined ? undefined : skillReviewReportFromRun(latest)
  const running = latest !== undefined && isActiveRunStatus(latest.status)
  const report = analysis?.report
  const base: ReviewView = { latest, running, report, raw: analysis?.raw ?? '', quarantined: skill.trust === 'quarantined', canApprove: false, agreeDelete: false }
  return { ...base, canApprove: canApproveReview(base), agreeDelete: latest?.status === 'completed' && skillReviewPrimaryAction(report?.verdict) === 'delete' }
}

function Progress({ run, copy }: { run: Run; copy: SkillReviewCopy }): ReactElement {
  const done = run.tasks.filter(task => task.status === 'done').length
  return (
    <div className="orch-skill-review-progress" role="status" aria-live="polite">
      <div className="orch-skill-review-progress-head">
        <span><Icon name="rotate" size={13} className="orch-spin" /> {copy.analyzing}</span>
        <span>{copy.progress.replace('{done}', String(done)).replace('{total}', String(run.tasks.length))}</span>
      </div>
      <div className="orch-skill-review-tasks">
        {run.tasks.map(task => (
          <span className="orch-skill-review-task" key={task.id} data-status={task.status}>{taskLabel(task.key, copy)} · {task.status}</span>
        ))}
        <span className="orch-skill-review-task" data-status={run.finalReviewRecord?.verdict === 'pass' ? 'done' : 'backlog'}>{copy.taskGate}</span>
      </div>
    </div>
  )
}

function ReportList({ items, kind, empty, copy }: { items: readonly string[]; kind: 'recommendations' | 'risks'; empty: string; copy: SkillReviewCopy }): ReactElement {
  return (
    <div className="orch-skill-review-block">
      <span className="orch-skill-review-label">{kind === 'risks' ? copy.risks : copy.recommendations}</span>
      {items.length === 0 ? <span className="orch-skill-review-note">{empty}</span> : (
        <ul className="orch-skill-review-list" data-kind={kind}>
          {items.map(item => <li key={item}>{item}</li>)}
        </ul>
      )}
    </div>
  )
}

function VerdictReport({ report, raw, run, copy, lang }: { report: SkillVerdictReport | undefined; raw: string; run: Run; copy: SkillReviewCopy; lang: SkillReviewLang }): ReactElement {
  if (report === undefined) {
    return (
      <div className="orch-skill-review-block">
        <div className="orch-note" data-tone="warn" role="status"><Icon name="alert" size={13} /><span>{copy.noReport}</span></div>
        {raw !== '' ? (
          <div className="orch-skill-review-block">
            <span className="orch-skill-review-label">{copy.rawAnswer}</span>
            <pre className="orch-skill-review-raw">{clip(raw, 1800)}</pre>
          </div>
        ) : null}
      </div>
    )
  }
  const gatePassed = run.finalReviewRecord?.verdict === 'pass'
  return (
    <>
      <div className="orch-skill-review-verdict" data-verdict={report.verdict}>
        <Icon name={report.verdict === 'reject' ? 'x' : report.verdict === 'revise' ? 'alert' : 'check'} size={14} />
        {copy[VERDICT_KEY[report.verdict]]}
        <span className="orch-role-head-spacer" />
        <span className="orch-skill-review-meta">{copy.finalGate}: {gatePassed ? copy.passed : copy.failed} · {formatClock(run.finishedAt ?? run.updatedAt, lang, true)}</span>
      </div>
      <div className="orch-skill-review-block"><span className="orch-skill-review-label">{copy.summary}</span><span className="orch-skill-review-text">{report.summary}</span></div>
      <div className="orch-skill-review-block"><span className="orch-skill-review-label">{copy.answer}</span><span className="orch-skill-review-text">{report.answer}</span></div>
      <ReportList items={report.recommendations} kind="recommendations" empty={copy.noRecommendations} copy={copy} />
      <ReportList items={report.risks} kind="risks" empty={copy.noRisks} copy={copy} />
    </>
  )
}

export function ReviewHeader({ copy, view, starting, deciding, onStart }: { copy: SkillReviewCopy; view: ReviewView; starting: boolean; deciding: boolean; onStart: () => void }): ReactElement {
  const label = starting ? copy.analyzing : view.latest !== undefined ? copy.rerun : copy.analyze
  return (
    <div className="orch-skill-review-head">
      <span className="orch-skill-review-head-icon" aria-hidden="true"><Icon name="users" size={15} /></span>
      <div className="orch-skill-review-head-text">
        <h3 className="orch-skill-review-title">
          {copy.title}
          {view.running ? <span className="orch-pill orch-pill-xs" data-tone="info"><span className="orch-pill-dot" aria-hidden="true" />{copy.analyzing}</span> : null}
        </h3>
        <p className="orch-skill-review-sub">{copy.subtitle}</p>
      </div>
      {view.running ? null : (
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={onStart} disabled={starting || deciding}>
          <Icon name={starting ? 'rotate' : 'sparkles'} size={12} className={starting ? 'orch-spin' : undefined} />
          {label}
        </button>
      )}
    </div>
  )
}

export function ReviewOutcome({ view, copy, lang }: { view: ReviewView; copy: SkillReviewCopy; lang: SkillReviewLang }): ReactElement {
  const { latest, report, raw, running } = view
  return (
    <>
      {running && latest !== undefined ? <Progress run={latest} copy={copy} /> : null}
      {latest?.status === 'needs_human' ? (
        <div className="orch-note" data-tone="warn" role="status"><Icon name="alert" size={13} /><span>{copy.needsHuman.replace('{reason}', clip(latest.statusReason ?? '', 220))}</span></div>
      ) : null}
      {latest?.status === 'completed' ? <VerdictReport report={report} raw={raw} run={latest} copy={copy} lang={lang} /> : null}
      {latest === undefined ? null : (
        <div className="orch-skill-review-meta">
          <span>{copy.runLabel.replace('{runId}', latest.id)}</span>
          <span>· {latest.tasks.map(task => taskLabel(task.key, copy) + ': ' + task.status).join(' · ')}</span>
        </div>
      )}
    </>
  )
}
