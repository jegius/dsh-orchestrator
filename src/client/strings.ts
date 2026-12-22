/**
 * Bilingual copy (RU/EN) for the orchestrator canvas.
 *
 * Language is resolved from `?lang=ru|en` first, then navigator.languages.
 * Russian is the default for ru-* locales; English for everything else.
 * Keys are typed from the English dictionary, so a missing Russian string is
 * a compile error.
 *
 * Dictionaries are split into feature modules under ./strings/; spread order
 * below preserves the original key order.
 */
import { SHELL_EN, SHELL_RU } from './strings/shell.ts'
import { RUN_HEADER_EN, RUN_HEADER_RU } from './strings/run-header.ts'
import { CHAT_EN, CHAT_RU } from './strings/chat.ts'
import { RUN_LIFECYCLE_EN, RUN_LIFECYCLE_RU } from './strings/run-lifecycle.ts'
import { PIPELINE_EN, PIPELINE_RU } from './strings/pipeline.ts'
import { BOARD_EN, BOARD_RU } from './strings/board.ts'
import { DETAIL_EN, DETAIL_RU } from './strings/detail.ts'
import { NEW_RUN_EN, NEW_RUN_RU } from './strings/new-run.ts'
import { TEAM_EN, TEAM_RU } from './strings/team.ts'
import { SKILLS_EN, SKILLS_RU } from './strings/skills.ts'
import { SETTINGS_EN, SETTINGS_RU } from './strings/settings.ts'
import { COMMON_EN, COMMON_RU } from './strings/common.ts'
import { FINAL_GATE_LIVE_EN, FINAL_GATE_LIVE_RU } from './strings/final-gate-live.ts'

export type Lang = 'ru' | 'en'

export const EN = {
  ...SHELL_EN,
  ...RUN_HEADER_EN,
  ...CHAT_EN,
  ...RUN_LIFECYCLE_EN,
  ...PIPELINE_EN,
  ...BOARD_EN,
  ...DETAIL_EN,
  ...NEW_RUN_EN,
  ...TEAM_EN,
  ...SKILLS_EN,
  ...SETTINGS_EN,
  ...COMMON_EN,
  ...FINAL_GATE_LIVE_EN,
} as const

export type StringKey = keyof typeof EN

export const RU: Record<StringKey, string> = {
  ...SHELL_RU,
  ...RUN_HEADER_RU,
  ...CHAT_RU,
  ...RUN_LIFECYCLE_RU,
  ...PIPELINE_RU,
  ...BOARD_RU,
  ...DETAIL_RU,
  ...NEW_RUN_RU,
  ...TEAM_RU,
  ...SKILLS_RU,
  ...SETTINGS_RU,
  ...COMMON_RU,
  ...FINAL_GATE_LIVE_RU,
}

export const DICTIONARIES: Record<Lang, Record<StringKey, string>> = { en: EN, ru: RU }

export type Translate = (key: StringKey, params?: Record<string, string | number>) => string

/** Resolve the UI language from `?lang=ru|en` and the browser locale. */
export function detectLang(search?: string, navigatorLanguage?: string): Lang {
  const query = search ?? (typeof window !== 'undefined' ? window.location.search : '')
  try {
    const raw = new URLSearchParams(query).get('lang')?.trim().toLowerCase() ?? ''
    if (raw === 'ru' || raw.startsWith('ru-') || raw === 'russian') return 'ru'
    if (raw === 'en' || raw.startsWith('en-') || raw === 'english') return 'en'
  } catch {
    // ignore malformed query strings
  }
  const nav = navigatorLanguage ?? (typeof navigator !== 'undefined' ? (navigator.languages?.[0] ?? navigator.language ?? '') : '')
  return nav.toLowerCase().startsWith('ru') ? 'ru' : 'en'
}

export function createTranslator(lang: Lang): Translate {
  const dict = DICTIONARIES[lang]
  return (key, params) => {
    const template = dict[key] ?? EN[key] ?? key
    if (!params) return template
    return template.replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = params[name]
      return value === undefined ? match : String(value)
    })
  }
}

/** Stage labels use known keys with a readable fallback for custom playbooks. */
export function stageLabel(t: Translate, stage: string): string {
  const key = `stage.${stage}` as StringKey
  if (key in EN) return t(key)
  const pretty = stage.replace(/[-_]+/g, ' ').trim()
  return pretty.length > 0 ? pretty.charAt(0).toUpperCase() + pretty.slice(1) : stage
}

export function roleKindLabel(t: Translate, kind: 'lead' | 'expert' | 'reviewer'): string {
  return t(`team.kind.${kind}` as StringKey)
}
