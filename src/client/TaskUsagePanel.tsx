/** Task detail panel: live per-task model tokens (incl. reasoning) and activity with loop-guard context. */
import type { ReactElement } from 'react'
import { DEFAULT_LOOP_LIMITS } from '../core/loop-guard.ts'
import { hasModelUsage, type ModelUsage } from '../core/model-usage.ts'
import type { Run, Task } from '../core/types.ts'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'
import { taskUsageCopy } from './task-usage-strings.ts'
import { TASK_USAGE_CSS } from './task-usage-styles.ts'

export interface TaskUsagePanelProps {
  task: Task
  run: Run
  t: Translate
  lang: Lang
}

function numberText(value: number, lang: Lang): string {
  return value.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US')
}

function isActiveTask(task: Task): boolean {
  return task.status === 'in_progress' || task.status === 'in_review'
}

function shouldShow(hasUsage: boolean, active: boolean, loopReason: string | undefined): boolean {
  return hasUsage || active || loopReason !== undefined
}

function loopReasonOf(task: Task): string | undefined {
  const raw = task.blockedReason ?? task.error ?? ''
  const marker = 'Loop guard: '
  const index = raw.indexOf(marker)
  return index === -1 ? undefined : raw.slice(index + marker.length)
}

function Cell({ label, value, sub, cellKey }: { label: string; value: string; sub?: string; cellKey?: string }): ReactElement {
  return (
    <div className="orch-usage-cell" data-key={cellKey}>
      <span className="orch-usage-label">{label}</span>
      <span className="orch-usage-value">{value}</span>
      {sub !== undefined ? <span className="orch-usage-sub">{sub}</span> : null}
    </div>
  )
}

function CacheCell({ usage, lang, copy }: { usage: ModelUsage; lang: Lang; copy: ReturnType<typeof taskUsageCopy> }): ReactElement | null {
  if (usage.cacheReadTokens === undefined && usage.cacheWriteTokens === undefined) return null
  const read = usage.cacheReadTokens ?? 0
  const write = usage.cacheWriteTokens ?? 0
  return (
    <Cell
      label={copy.cache}
      value={numberText(read + write, lang)}
      sub={copy.cacheRead + ' ' + numberText(read, lang) + (write > 0 ? ' · ' + copy.cacheWrite + ' ' + numberText(write, lang) : '')}
    />
  )
}

function UsageCells({ usage, lang, copy }: { usage: ModelUsage; lang: Lang; copy: ReturnType<typeof taskUsageCopy> }): ReactElement {
  const reasoning = usage.reasoningTokens
  const partial = reasoning !== undefined && usage.reasoningRequests !== undefined && usage.reasoningRequests < usage.requests
    ? copy.reasoningPartial.replace('{reported}', String(usage.reasoningRequests)).replace('{requests}', String(usage.requests))
    : undefined
  return (
    <div className="orch-usage-grid">
      <Cell label={copy.input} value={numberText(usage.inputTokens, lang)} />
      <Cell label={copy.output} value={numberText(usage.outputTokens, lang)} />
      <Cell
        label={copy.reasoning}
        cellKey="reasoning"
        value={reasoning === undefined ? copy.none : numberText(reasoning, lang)}
        {...(reasoning === undefined ? { sub: copy.reasoningMissing } : partial !== undefined ? { sub: partial } : {})}
      />
      <CacheCell usage={usage} lang={lang} copy={copy} />
      <Cell label={copy.total} value={numberText(usage.totalTokens, lang)} sub={copy.totalHint} cellKey="total" />
      <Cell label={copy.requests} value={numberText(usage.requests, lang)} />
      <Cell label={copy.steps} value={numberText(usage.steps, lang)} sub={'/ ' + String(DEFAULT_LOOP_LIMITS.maxSteps)} />
      <Cell label={copy.toolCalls} value={numberText(usage.toolCalls, lang)} sub={'/ ' + String(DEFAULT_LOOP_LIMITS.maxToolCalls)} />
    </div>
  )
}

function runTotalText(run: Run, usage: ModelUsage | undefined, lang: Lang, copy: ReturnType<typeof taskUsageCopy>): string | undefined {
  const total = run.usage
  if (total === undefined || !hasModelUsage(total)) return undefined
  if (usage?.totalTokens === total.totalTokens && usage?.requests === total.requests) return undefined
  return copy.runTotal
    .replace('{total}', numberText(total.totalTokens, lang))
    .replace('{requests}', numberText(total.requests, lang))
    .replace('{steps}', numberText(total.steps, lang))
}

function UsageBody({ usage, lang, copy }: { usage: ModelUsage; lang: Lang; copy: ReturnType<typeof taskUsageCopy> }): ReactElement {
  return (
    <>
      <UsageCells usage={usage} lang={lang} copy={copy} />
      {usage.models.length > 0 ? (
        <div className="orch-usage-models">
          <span>{copy.models}:</span>
          {usage.models.map(model => <span className="orch-tag" key={model}><Icon name="cpu" size={9} /> {model}</span>)}
        </div>
      ) : null}
    </>
  )
}

function usageLimits(run: Run, copy: ReturnType<typeof taskUsageCopy>): string {
  const seconds = Math.max(1, Math.round(run.limits.taskTimeoutMs / 1000))
  return copy.limits.replace('{steps}', String(DEFAULT_LOOP_LIMITS.maxSteps)).replace('{tools}', String(DEFAULT_LOOP_LIMITS.maxToolCalls)).replace('{seconds}', String(seconds))
}

interface UsageStatusProps {
  copy: ReturnType<typeof taskUsageCopy>
  run: Run
  lang: Lang
  usage: ModelUsage | undefined
  hasUsage: boolean
  active: boolean
  loopReason: string | undefined
}

function UsageStatus({ copy, run, lang, usage, hasUsage, active, loopReason }: UsageStatusProps): ReactElement {
  const runTotal = runTotalText(run, hasUsage ? usage : undefined, lang, copy)
  return (
    <>
      {loopReason !== undefined ? (
        <div className="orch-note" data-tone="warn" role="status">
          <Icon name="shield" size={13} />
          <span><strong>{copy.loopTitle}:</strong> {loopReason}</span>
        </div>
      ) : null}
      {!hasUsage && active ? (
        <div className="orch-usage-wait" role="status" aria-live="polite">
          <Icon name="rotate" size={13} className="orch-spin" />
          <span>{copy.waiting}</span>
        </div>
      ) : null}
      {active ? <div className="orch-usage-hint">{copy.liveHint}</div> : null}
      <div className="orch-usage-hint">{usageLimits(run, copy)}</div>
      {runTotal !== undefined ? <div className="orch-usage-run">{runTotal}</div> : null}
    </>
  )
}

export function TaskUsagePanel({ task, run, lang }: TaskUsagePanelProps): ReactElement | null {
  const copy = taskUsageCopy(lang)
  const usage = task.usage
  const active = isActiveTask(task)
  const loopReason = loopReasonOf(task)
  const hasUsage = hasModelUsage(usage)
  if (!shouldShow(hasUsage, active, loopReason)) return null
  return (
    <section className="orch-section orch-usage" aria-label={copy.title}>
      <style>{TASK_USAGE_CSS}</style>
      <div className="orch-section-title">
        <Icon name="activity" size={11} />
        {copy.title}
        {active ? (
          <span className="orch-pill orch-pill-xs" data-tone="accent">
            <Icon name="rotate" size={9} className="orch-spin" />
            {copy.live}
          </span>
        ) : null}
      </div>
      {hasUsage ? <UsageBody usage={usage} lang={lang} copy={copy} /> : null}
      <UsageStatus copy={copy} run={run} lang={lang} usage={usage} hasUsage={hasUsage} active={active} loopReason={loopReason} />
    </section>
  )
}
