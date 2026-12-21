/** Host-side system language: env override -> macOS system language -> Intl -> English; sets ORCHESTRATOR_LANGUAGE for core defaults. */
import { execFileSync } from 'node:child_process'
import { detectSystemLanguage, type SystemLanguage } from '../core/human-gate-text.ts'

let cached: SystemLanguage | undefined

function appleLanguages(): readonly string[] {
  if (process.platform !== 'darwin') return []
  try {
    const output = execFileSync('defaults', ['read', '-g', 'AppleLanguages'], { encoding: 'utf8', timeout: 1500, stdio: ['ignore', 'pipe', 'ignore'] })
    return [...output.matchAll(/"([^"]+)"/g)].map(match => match[1] ?? '')
  } catch {
    return []
  }
}

/** Resolve the human-gate/final-gate language and expose it to core prompt/artifact defaults. */
export function systemLanguage(): SystemLanguage {
  if (cached !== undefined) return cached
  const language = detectSystemLanguage({ appleLanguages: appleLanguages() })
  process.env['ORCHESTRATOR_LANGUAGE'] ??= language.code
  cached = language
  return language
}
