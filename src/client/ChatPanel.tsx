/**
 * Teamlead chat: a normal chat surface where every user message starts an
 * orchestrated run. Lead replies (plan, progress, result) are derived from the
 * linked run, so the same process stays visible on the board and artifact viewer.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChatTurn, OrchestratorState, Run, RunMode } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import { clip, formatClock, isActiveRunStatus, playbookFor, runStats } from './model.ts'
import type { Lang, StringKey, Translate } from './strings.ts'
import { RunStatusPill } from './ui.tsx'

export interface ChatPanelProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  lang: Lang
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  onOpenRun: (runId: string) => void
  onOpenArtifact: (runId: string) => void
}

const SUGGESTIONS: StringKey[] = ['chat.suggestion.1', 'chat.suggestion.2', 'chat.suggestion.3', 'chat.suggestion.4']

export function ChatPanel({ state, client, t, lang, onSnapshot, notify, onOpenRun, onOpenArtifact }: ChatPanelProps) {
  const [input, setInput] = useState('')
  const [mode, setMode] = useState<RunMode>(state.capabilities.liveExecution ? 'live' : 'demo')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const sendingRef = useRef(false)
  const turns = useMemo(() => state.chat ?? [], [state.chat])
  const findRun = (runId: string): Run | undefined => state.runs.find(run => run.id === runId)
  const lastTurn = turns.length > 0 ? turns[turns.length - 1] : undefined
  const lastRun = lastTurn !== undefined ? findRun(lastTurn.runId) : undefined
  const lastRevision = lastRun?.artifactRevisions !== undefined && lastRun.artifactRevisions.length > 0
    ? lastRun.artifactRevisions[lastRun.artifactRevisions.length - 1]
    : undefined
  const lastRevisionRun = lastRevision !== undefined ? findRun(lastRevision.revisionRunId) : undefined
  const lastViewRun = lastRevisionRun ?? lastRun
  const busy = lastViewRun !== undefined && isActiveRunStatus(lastViewRun.status)
  const existingRun = state.runs.find(run => run.id === state.activeRunId) ?? state.runs[0]
  const leadTitle = lang === 'ru' ? 'Тимлид' : (state.roles.find(role => role.id === 'teamlead')?.title ?? 'Team Lead')
  const lastProgress = lastViewRun !== undefined ? lastViewRun.tasks.map(task => task.status).join(',') + ':' + lastViewRun.status + ':' + (lastRevision?.status ?? '') : ''
  const pinnedRef = useRef(true)
  const prevTurnsRef = useRef(turns.length)

  useEffect(() => {
    const el = scrollRef.current
    if (el === null) return
    const newTurn = turns.length !== prevTurnsRef.current
    prevTurnsRef.current = turns.length
    // Only follow new output when the user is pinned to the bottom (or just sent a message).
    if (newTurn || pinnedRef.current) el.scrollTop = el.scrollHeight
  }, [turns.length, lastProgress])

  useEffect(() => {
    if (!busy) setError(null)
  }, [busy])

  const submit = async () => {
    if (sendingRef.current) return
    if (busy) return
    const message = input.trim()
    if (message === '') {
      setError(t('chat.messageRequired'))
      inputRef.current?.focus()
      return
    }
    sendingRef.current = true
    setSending(true)
    setError(null)
    try {
      const result = await client.sendChatMessage({ message, mode })
      onSnapshot(result.state)
      setInput('')
    } catch (err: unknown) {
      const text = t('chat.sendError', { message: err instanceof Error ? err.message : String(err) })
      setError(text)
      notify('error', text)
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  const roleName = (roleId: string): string => {
    if (roleId === 'teamlead') return leadTitle
    return state.roles.find(role => role.id === roleId)?.title ?? roleId
  }

  const renderLead = (turn: ChatTurn) => {
    const run = findRun(turn.runId)
    if (run === undefined) {
      return (
        <div className="orch-chat-msg orch-chat-msg-lead" key={turn.id + '-lead'}>
          <div className="orch-chat-avatar" aria-hidden="true"><Icon name="users" size={15} /></div>
          <div className="orch-chat-bubble orch-chat-bubble-lead">
            <div className="orch-chat-bubble-head">
              <strong>{leadTitle}</strong>
              <span className="orch-pill orch-pill-xs" data-tone="violet">{t('chat.orchestrator')}</span>
            </div>
            <div className="orch-hint">{t('chat.unknownRun')}</div>
          </div>
        </div>
      )
    }
    const playbook = playbookFor(state, run)
    const roles = run.routing.roleIds.map(roleName).join(' · ')
    const revisions = run.artifactRevisions ?? []
    const latestRevision = revisions.length > 0 ? revisions[revisions.length - 1] : undefined
    const revisionRun = latestRevision !== undefined ? findRun(latestRevision.revisionRunId) : undefined
    const viewRun = revisionRun ?? run
    const isRevisionView = revisionRun !== undefined
    const artifactRun = viewRun.artifact !== undefined ? viewRun : (revisionRun === undefined ? run : undefined)
    const stats = runStats(viewRun)
    const currentTask = viewRun.tasks.find(task => task.status === 'in_progress' || task.status === 'in_review')
    const running = isActiveRunStatus(viewRun.status)
    return (
      <div className="orch-chat-msg orch-chat-msg-lead" key={turn.id + '-lead'}>
        <div className="orch-chat-avatar" aria-hidden="true"><Icon name="users" size={15} /></div>
        <div className="orch-chat-bubble orch-chat-bubble-lead" data-status={viewRun.status}>
          <div className="orch-chat-bubble-head">
            <strong>{leadTitle}</strong>
            <span className="orch-pill orch-pill-xs" data-tone="violet">{t('chat.orchestrator')}</span>
            <span className="orch-role-head-spacer" />
            <RunStatusPill run={viewRun} t={t} />
            <span className="orch-chat-time">{formatClock(turn.createdAt, lang, true)}</span>
          </div>

          <div className="orch-chat-plan">
            <div className="orch-chat-plan-line">
              <span className="orch-chat-plan-label">{t('chat.plan.route')}</span>
              <span className="orch-chat-plan-value">{playbook.title}</span>
            </div>
            <div className="orch-chat-plan-line">
              <span className="orch-chat-plan-label">{t('chat.plan.review')}</span>
              <span className="orch-chat-plan-value">{t(('depth.' + run.routing.reviewDepth) as StringKey)} · {t('chat.plan.tasks', { n: run.tasks.length })}</span>
            </div>
            <div className="orch-chat-plan-line orch-chat-plan-line-full">
              <span className="orch-chat-plan-label">{t('chat.plan.team')}</span>
              <span className="orch-chat-plan-value">{roles}</span>
            </div>
            {latestRevision !== undefined ? (
              <div className="orch-chat-plan-line orch-chat-plan-line-full">
                <span className="orch-chat-plan-label">{t('chat.plan.revision')}</span>
                <span className="orch-chat-plan-value">
                  {t('chat.revisionMeta', { n: revisions.length, role: roleName(latestRevision.plannedRoleId) })}
                  {latestRevision.plannedSkillIds.length > 0 ? ' · ' + latestRevision.plannedSkillIds.join(', ') : ''}
                </span>
              </div>
            ) : null}
          </div>

          {running ? (
            <div className="orch-chat-progress">
              <div className="orch-chat-progress-head">
                <span className="orch-chat-progress-title"><Icon name="rotate" size={13} className="orch-spin" />{isRevisionView ? t('chat.runningRevision') : t('chat.runningTitle')}</span>
                <span className="orch-chat-progress-count">{t('chat.progress', { done: stats.done, total: stats.total })}</span>
              </div>
              <div className="orch-chat-bar" aria-hidden="true">
                <span style={{ width: Math.max(4, Math.round((stats.done / Math.max(1, stats.total)) * 100)) + '%' }} />
              </div>
              {viewRun.tasks.length > 0 ? (
                <div className="orch-chat-tasks">
                  {viewRun.tasks.slice(0, 6).map(task => (
                    <span className="orch-chat-task" key={task.id} data-status={task.status} title={task.title}>
                      <span className="orch-chat-task-dot" aria-hidden="true" />
                      {clip(task.title, 34)}
                    </span>
                  ))}
                  {viewRun.tasks.length > 6 ? <span className="orch-chat-task orch-chat-task-more">+{viewRun.tasks.length - 6}</span> : null}
                </div>
              ) : null}
              {currentTask !== undefined ? <div className="orch-hint">{t('chat.current', { task: currentTask.title })}</div> : null}
            </div>
          ) : null}

          {viewRun.status === 'completed' ? (
            <div className="orch-chat-result" data-tone="success">
              <div className="orch-chat-result-head"><Icon name="check" size={13} />{isRevisionView ? t('chat.doneRevision') : t('chat.done')}</div>
              <div className="orch-chat-result-text">{viewRun.artifact?.summary ?? viewRun.statusReason ?? t('chat.done')}</div>
              {viewRun.artifact?.content !== undefined && viewRun.artifact.content.trim() !== '' ? (
                <div className="orch-chat-result-excerpt">{clip(viewRun.artifact.content.trim(), 240)}</div>
              ) : null}
            </div>
          ) : null}

          {viewRun.status === 'needs_human' ? (
            <div className="orch-chat-result" data-tone="warn">
              <div className="orch-chat-result-head"><Icon name="alert" size={13} />{t('chat.needsHuman', { reason: clip(viewRun.statusReason ?? '', 180) })}</div>
            </div>
          ) : null}

          {viewRun.status === 'failed' ? (
            <div className="orch-chat-result" data-tone="danger">
              <div className="orch-chat-result-head"><Icon name="alert" size={13} />{t('chat.failed', { reason: clip(viewRun.statusReason ?? viewRun.error ?? '', 180) })}</div>
            </div>
          ) : null}

          {viewRun.status === 'cancelled' ? (
            <div className="orch-chat-result" data-tone="neutral">
              <div className="orch-chat-result-head"><Icon name="x" size={13} />{t('chat.cancelled')}</div>
            </div>
          ) : null}

          <div className="orch-chat-actions">
            <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { onOpenRun(viewRun.id); }}>
              <Icon name="board" size={12} />
              {t('chat.openProcess')}
            </button>
            {artifactRun !== undefined ? (
              <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { onOpenArtifact(artifactRun.id); }}>
                <Icon name="file" size={12} />
                {isRevisionView ? t('chat.openArtifactRevision', { n: revisions.length }) : t('chat.openArtifact')}
              </button>
            ) : null}
            <span className="orch-chat-mode-pill" data-mode={run.mode}>
              <Icon name={run.mode === 'demo' ? 'play' : 'zap'} size={10} />
              {run.mode === 'demo' ? t('chat.mode.demo') : t('chat.mode.live')}
            </span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="orch-chat">
      <div className="orch-chat-head">
        <div className="orch-chat-head-main">
          <span className="orch-chat-head-avatar" aria-hidden="true"><Icon name="users" size={17} /></span>
          <div>
            <div className="orch-chat-head-title">
              {t('chat.title')}
              <span className="orch-pill orch-pill-xs" data-tone="violet">{t('chat.leadRole')}</span>
            </div>
            <div className="orch-chat-head-sub">{t('chat.subtitle')}</div>
          </div>
        </div>
        {turns.length > 0 ? (
          <span className="orch-chip"><Icon name="message" size={11} />{t('chat.turns', { n: turns.length })}</span>
        ) : null}
      </div>

      <div className="orch-chat-scroll" ref={scrollRef} onScroll={event => { const el = event.currentTarget; pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }}>
        {turns.length === 0 ? (
          <div className="orch-chat-empty">
            <div className="orch-chat-empty-avatar" aria-hidden="true"><Icon name="users" size={24} /></div>
            <h2 className="orch-chat-empty-title">{t('chat.emptyTitle')}</h2>
            <p className="orch-chat-empty-body">{t('chat.emptyBody')}</p>
            <div className="orch-chat-suggestions" role="group" aria-label={t('chat.suggestionsAria')}>
              {SUGGESTIONS.map(key => (
                <button
                  key={key}
                  type="button"
                  className="orch-chat-suggestion"
                  onClick={() => {
                    setInput(t(key))
                    setError(null)
                    inputRef.current?.focus()
                  }}
                >
                  <Icon name="sparkles" size={12} />
                  {t(key)}
                </button>
              ))}
            </div>
            {existingRun !== undefined ? (
              <div className="orch-chat-existing">
                <div className="orch-chat-existing-text">
                  <Icon name="layers" size={13} />
                  <span>{t('chat.existingRun', { request: clip(existingRun.request, 70) })}</span>
                </div>
                <div className="orch-chat-existing-actions">
                  <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { onOpenRun(existingRun.id); }}>
                    <Icon name="board" size={12} />
                    {t('chat.openProcess')}
                  </button>
                  {existingRun.artifact !== undefined ? (
                    <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={() => { onOpenArtifact(existingRun.id); }}>
                      <Icon name="file" size={12} />
                      {t('chat.openArtifact')}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
            <div className="orch-chat-empty-hint"><Icon name="shield" size={12} />{t('chat.emptyHint')}</div>
          </div>
        ) : (
          <div className="orch-chat-thread" role="log" aria-live="polite" aria-relevant="additions">
            {turns.map(turn => (
              <div className="orch-chat-exchange" key={turn.id}>
                <div className="orch-chat-msg orch-chat-msg-user">
                  <div className="orch-chat-bubble orch-chat-bubble-user">
                    <div className="orch-chat-user-text">{turn.text}</div>
                    <div className="orch-chat-user-meta">
                      <span>{t('chat.you')}</span>
                      <span>{turn.mode === 'demo' ? t('chat.mode.demo') : t('chat.mode.live')}</span>
                      <span>{formatClock(turn.createdAt, lang, true)}</span>
                    </div>
                  </div>
                </div>
                {renderLead(turn)}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="orch-chat-composer">
        {error !== null ? (
          <div className="orch-note" data-tone="danger" role="alert">
            <Icon name="alert" size={13} />
            <span>{error}</span>
          </div>
        ) : null}
        <div className="orch-chat-input-row">
          <textarea
            ref={inputRef}
            className="orch-textarea orch-chat-input"
            value={input}
            onChange={event => { setInput(event.target.value); if (error !== null) setError(null) }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void submit()
              }
            }}
            placeholder={busy ? t('chat.inputBusy') : t('chat.inputPlaceholder')}
            aria-label={t('chat.inputAria')}
            rows={2}
            disabled={sending}
            autoComplete="off"
          />
          <button
            type="button"
            className="orch-btn orch-btn-primary orch-chat-send"
            onClick={() => void submit()}
            disabled={sending || busy || input.trim() === ''}
            title={busy ? t('chat.inputBusy') : t('chat.send')}
          >
            <Icon name={sending ? 'rotate' : 'arrowRight'} size={15} className={sending ? 'orch-spin' : undefined} />
            <span>{sending ? t('chat.sending') : t('chat.send')}</span>
          </button>
        </div>
        <div className="orch-chat-composer-foot">
          <div className="orch-seg orch-chat-mode" role="group" aria-label={t('chat.modeAria')}>
            <button
              type="button"
              className="orch-seg-btn"
              aria-pressed={mode === 'live'}
              onClick={() => { setMode('live'); }}
              disabled={sending || busy}
              title={t('run.mode.liveHint')}
            >
              <Icon name="zap" size={11} />
              {t('chat.mode.live')}
            </button>
            <button
              type="button"
              className="orch-seg-btn"
              aria-pressed={mode === 'demo'}
              onClick={() => { setMode('demo'); }}
              disabled={sending || busy}
              title={t('run.mode.demoHint')}
            >
              <Icon name="play" size={11} />
              {t('chat.mode.demo')}
            </button>
          </div>
          <span className="orch-hint">{t('chat.enterHint')}</span>
        </div>
      </div>
    </div>
  )
}
