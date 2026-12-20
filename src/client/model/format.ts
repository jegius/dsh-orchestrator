/**
 * Time/duration formatting and text clipping.
 *
 * Split from src/client/model.ts; re-exported by that barrel.
 */
import type { Lang, Translate } from '../strings.ts'
import type { Run } from '../../core/types.ts'

// ---------------------------------------------------------------------------
// Time formatting
// ---------------------------------------------------------------------------

function parseIso(value: string | undefined): number | undefined {
  if (value === undefined || value === '') return undefined
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function formatClock(iso: string | undefined, lang: Lang, seconds = false): string {
  const ms = parseIso(iso)
  if (ms === undefined) return '—'
  try {
    return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      ...(seconds ? { second: '2-digit' } : {}),
    }).format(new Date(ms))
  } catch {
    return '—'
  }
}

export function formatDateTime(iso: string | undefined, lang: Lang): string {
  const ms = parseIso(iso)
  if (ms === undefined) return '—'
  try {
    return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms))
  } catch {
    return '—'
  }
}

export function formatRelative(iso: string | undefined, nowMs: number, t: Translate): string {
  const ms = parseIso(iso)
  if (ms === undefined) return '—'
  const diff = Math.max(0, nowMs - ms)
  const seconds = Math.floor(diff / 1000)
  if (seconds < 5) return t('time.justNow')
  if (seconds < 60) return t('time.secondsAgo', { n: seconds })
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return t('time.minutesAgo', { n: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('time.hoursAgo', { n: hours })
  return t('time.daysAgo', { n: Math.floor(hours / 24) })
}

export function formatDuration(ms: number, lang: Lang): string {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  const totalSeconds = Math.floor(ms / 1000)
  if (totalSeconds < 60) return lang === 'ru' ? `${String(totalSeconds)} с` : `${String(totalSeconds)}s`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) {
    const secs = String(seconds).padStart(2, '0')
    return lang === 'ru' ? `${String(minutes)} мин ${secs} с` : `${String(minutes)}m ${secs}s`
  }
  const hours = Math.floor(minutes / 60)
  const rem = minutes % 60
  return lang === 'ru' ? `${String(hours)} ч ${String(rem)} мин` : `${String(hours)}h ${String(rem)}m`
}

export function runElapsedMs(run: Run, nowMs: number): number | undefined {
  const start = parseIso(run.startedAt ?? run.createdAt)
  if (start === undefined) return undefined
  const end = parseIso(run.finishedAt) ?? nowMs
  return Math.max(0, end - start)
}

export function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length <= max ? clean : `${clean.slice(0, Math.max(0, max - 1))}…`
}

