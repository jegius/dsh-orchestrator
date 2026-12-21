/** Pure helpers for rendering agent-trace entries: arguments, read results, body mode detection. */
import { detectLanguage, isJson, languageFromPath, normaliseLanguage, prettyJson, type TraceLanguage } from './trace-highlight.ts'

export interface ParsedToolArgs {
  raw: string
  parsed?: Record<string, unknown>
  pretty: string
}

export function parseToolArgs(raw: string | undefined): ParsedToolArgs {
  const text = (raw ?? '').trim()
  if (text === '') return { raw: '', pretty: '—' }
  try {
    const parsed: unknown = JSON.parse(text)
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { raw: text, parsed: parsed as Record<string, unknown>, pretty: prettyJson(text) ?? text }
    }
  } catch {
    // Not JSON: show as plain/code text.
  }
  return { raw: text, pretty: text }
}

export interface ReadResult {
  path?: string
  content: string
  language?: TraceLanguage
}

function readPathOf(text: string): string | undefined {
  const match = /^<path>([\s\S]*?)<\/path>/.exec(text)
  const path = match?.[1]?.trim()
  return path === '' ? undefined : path
}

function cleanReadContent(raw: string): string {
  return raw.replace(/^\n/, '').split('\n').map(line => line.replace(/^\s*\d+:\s?/, '')).join('\n').trimEnd()
}

export function extractReadResult(text: string): ReadResult {
  const path = readPathOf(text)
  const contentMatch = /<content>([\s\S]*?)<\/content>/.exec(text)
  const language = path === undefined ? undefined : languageFromPath(path)
  const base = { ...(path !== undefined ? { path } : {}), ...(language !== undefined ? { language } : {}) }
  if (contentMatch === null) return { ...base, content: text.trim() }
  return { ...base, content: cleanReadContent(contentMatch[1] ?? '') }
}

export function looksLikeCode(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed === '') return false
  if (isJson(trimmed)) return true
  return /(?:^|\n)\s*(?:import|export|const|let|var|function|interface|type|class|def|return|if|for|while)\b/.test(trimmed) || /=>|\bconsole\.|\b(?:const|let|function)\s+[A-Za-z_$]/.test(trimmed)
}

export function looksLikeTerminalOutput(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed === '') return false
  return /^(?:\$\s|#\s|\/|[A-Za-z]:\\|\w+@[\w.-]+[:~])/.test(trimmed) || /^\s*(?:PASS|FAIL|ok |not ok |\d+ passed|\d+ failed|\d+ tests?)/m.test(trimmed)
}

export interface ToolCommand {
  command: string
  description?: string
  language?: TraceLanguage
}

interface PickedCommand {
  command: string
  description?: string
  languageHint?: string
}

function pickCommand(record: Record<string, unknown>): PickedCommand | undefined {
  const command = typeof record['command'] === 'string' ? record['command'] : typeof record['code'] === 'string' ? record['code'] : ''
  if (command.trim() === '') return undefined
  const description = record['description']
  const languageHint = record['language']
  return { command, ...(typeof description === 'string' && description !== '' ? { description } : {}), ...(typeof languageHint === 'string' ? { languageHint } : {}) }
}

/** Extract a shell/code command from bash or run_code tool arguments. */
export function extractToolCommand(toolName: string, args: ParsedToolArgs): ToolCommand | undefined {
  if (args.parsed === undefined) return undefined
  const picked = pickCommand(args.parsed)
  if (picked === undefined) return undefined
  const language = normaliseLanguage(picked.languageHint) ?? (toolName === 'bash' ? 'bash' : detectLanguage(picked.command))
  return { command: picked.command, ...(picked.description !== undefined ? { description: picked.description } : {}), language }
}

export function codeLanguageForResult(text: string, toolName: string): TraceLanguage {
  if (toolName === 'bash' || toolName === 'run_code') return 'bash'
  if (looksLikeCode(text)) return detectLanguage(text)
  return 'text'
}
