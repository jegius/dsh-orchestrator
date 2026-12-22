/** Compact, plain-language final-gate brief for the board plaque (always <= 500 characters); full details go to the modal. */
import type { Review, Run } from '../core/types.ts'
import type { Translate } from './strings.ts'
import { finalGateLiveView, finalGatePhase } from './final-gate-live.ts'
import type { FinalGateModel } from './board-model.ts'

export const FINAL_GATE_BRIEF_MAX = 500

const MAX_PROBLEMS = 3

/** Strip markdown/technical noise so the plaque reads as plain text. */
export function sanitizeBriefText(value: string): string {
  return value
    .replace(/\`\`\`[\s\S]*?\`\`\`/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\`([^\`]*)\`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Truncate to <= max Unicode code points at a word boundary, adding an ellipsis. */
export function clipBriefText(value: string, max: number = FINAL_GATE_BRIEF_MAX): string {
  const chars = Array.from(value, char => char)
  if (chars.length <= max) return value
  const slice = chars.slice(0, Math.max(1, max - 1)).join('')
  const cut = slice.lastIndexOf(' ')
  const body = cut > Math.floor(slice.length * 0.55) ? slice.slice(0, cut) : slice
  return body.replace(/[\s,;:.-]+$/u, '') + '…'
}

function firstNonEmpty(...parts: (string | undefined)[]): string {
  return parts.find(part => part !== undefined && part !== '') ?? ''
}

function plainProblems(review: Review | undefined): string {
  const findings = (review?.findings ?? []).filter(finding => finding.severity === 'blocker' || finding.severity === 'major')
  return findings.slice(0, MAX_PROBLEMS).map(finding => sanitizeBriefText(finding.title)).filter(title => title !== '').join('; ')
}

function cleanReason(reason: string): string {
  return reason
    .replace(/^Final gate did not pass:\s*/i, '')
    .replace(/^Final reviewer failed to produce a valid verdict:\s*/i, '')
    .replace(/^Blocked tasks:\s*/i, '')
    .trim()
}

function timeoutBrief(run: Run, t: Translate): string | undefined {
  const reason = run.statusReason ?? ''
  if (/timeout after \d+ms|timed out|таймаут/i.test(reason)) return t('run.finalGateBriefTimeout')
  if (/interrupted by a host restart or unload|прерван перезапуском/i.test(reason)) return t('run.finalGateBriefInterrupted')
  if (/No enabled reviewer|Нет доступного.*ревьюер/i.test(reason)) return t('run.finalGateBriefNoReviewer')
  return undefined
}

function humanGateBrief(gate: FinalGateModel, t: Translate): string | undefined {
  if (gate.humanGateStatus === 'merge_failed' && gate.mergeError !== undefined && gate.mergeError !== '') {
    return t('run.finalGateBriefMergeFailed', { error: clipBriefText(sanitizeBriefText(gate.mergeError), 160) })
  }
  if (!gate.humanGate) return undefined
  return t('run.finalGateBriefHumanGate', { prs: gate.prs.length, base: gate.baseBranch })
}

function silentBrief(live: ReturnType<typeof finalGateLiveView>, t: Translate): string | undefined {
  if (live.silenceMs === undefined || live.silenceMs < 20_000) return undefined
  return t('run.finalGateBriefSilent', { seconds: Math.round(live.silenceMs / 1000), step: live.step ?? '—', tool: live.tool ?? '—' })
}

function activeBrief(run: Run, t: Translate, nowMs?: number): string | undefined {
  const phase = finalGatePhase(run)
  if (phase === 'idle') return undefined
  if (phase === 'preparing') return t('run.finalGateBriefPreparing')
  const live = finalGateLiveView(run, nowMs)
  const silent = silentBrief(live, t)
  if (silent !== undefined) return silent
  if (live.entries === 0 && live.step === undefined) return t('run.finalGateBriefPreparing')
  return t('run.finalGateBriefRunning', { step: live.step ?? '—', tool: live.tool ?? '—', entries: live.entries })
}

function completedBrief(run: Run, gate: FinalGateModel, t: Translate): string {
  if (run.status !== 'completed') return ''
  if (gate.manualReason !== undefined) return t('run.finalGateBriefManual', { reason: clipBriefText(sanitizeBriefText(gate.manualReason), 380) })
  if (gate.humanReviewNote !== undefined) return t('run.finalGateBriefApproved', { note: clipBriefText(sanitizeBriefText(gate.humanReviewNote), 380) })
  const summary = sanitizeBriefText(gate.review?.summary ?? '')
  return summary !== '' ? summary : t('run.finalGateBriefPassed')
}

function needsHumanBrief(run: Run, gate: FinalGateModel, t: Translate): string {
  const special = timeoutBrief(run, t)
  if (special !== undefined) return special
  const problems = plainProblems(gate.review)
  if (problems !== '') return t('run.finalGateBriefChanges', { problems })
  const reason = cleanReason(run.statusReason ?? '')
  if (reason !== '' && !/^PASS\b/i.test(reason)) return t('run.finalGateBriefFailed', { detail: clipBriefText(sanitizeBriefText(reason), 360) })
  const summary = sanitizeBriefText(gate.review?.summary ?? '')
  if (summary !== '' && !/^PASS\b/i.test(summary)) return summary
  return t('run.finalGateBriefGeneric')
}

/** Compact plaque description: plain language, always <= 500 characters; full verdict/findings stay in the modal. */
export function finalGateBrief(run: Run, gate: FinalGateModel, t: Translate, nowMs?: number): string {
  const draft = firstNonEmpty(activeBrief(run, t, nowMs), completedBrief(run, gate, t), humanGateBrief(gate, t), needsHumanBrief(run, gate, t))
  const text = sanitizeBriefText(draft)
  return clipBriefText(text !== '' ? text : t('run.finalGateBriefGeneric'), FINAL_GATE_BRIEF_MAX)
}
