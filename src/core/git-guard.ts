/** Host-owned shared git state: block agent-run mutating git commands (stash/checkout/reset/clean/commit/push/...). */
import { commandSegments, maskProcessSubstitutions, maskSubstitutions, stripHeredocBodies, stripShellComments } from './execution-shell.ts'
import { toolCallParts } from './execution-vars.ts'
import { gitReadOnlyViolation, parseGitInvocation } from './git-readonly.ts'

const SHELLS: ReadonlySet<string> = new Set(['bash', 'sh', 'zsh'])

function shellCommand(args: readonly string[]): string | undefined {
  const index = args.findIndex(arg => arg === '-c' || arg === '-lc' || arg === '-ec')
  return index === -1 ? undefined : args[index + 1]
}

const UNSAFE_FETCH = /^(?:--?(?:upload-pack|exec|recurse-submodules|config|server-option)|-u)/

/** git fetch only updates remote-tracking refs (safe for shared WIP; used to inspect upstream branches). */
function safeFetch(args: readonly string[]): boolean {
  const invocation = parseGitInvocation(args)
  return invocation.problem === undefined && invocation.sub === 'fetch' && !invocation.rest.some(arg => UNSAFE_FETCH.test(arg))
}

function inspectSegment(segment: string): string | undefined {
  const { base, args } = toolCallParts(segment, new Map<string, string>())
  if (base === 'git') return safeFetch(args) ? undefined : gitReadOnlyViolation(args)
  if (!SHELLS.has(base)) return undefined
  const nested = shellCommand(args)
  return nested === undefined ? undefined : gitMutationViolation(nested)
}

/** Return a violation reason when the shell command would mutate shared git state (branches, WIP, history, refs). */
export function gitMutationViolation(command: string): string | undefined {
  const inspectable = stripShellComments(stripHeredocBodies(command)).trim()
  if (inspectable === '') return undefined
  const masked = maskSubstitutions(maskProcessSubstitutions(inspectable))
  for (const segment of commandSegments(masked)) {
    const violation = inspectSegment(segment)
    if (violation !== undefined) return violation
  }
  return undefined
}

/** Extract the bash command from DSH tool_call arguments and return a git-mutation violation when present. */
export function gitMutationFromToolArgs(rawArgs: string | undefined): string | undefined {
  if (rawArgs === undefined || rawArgs.trim() === '') return undefined
  try {
    const parsed = JSON.parse(rawArgs) as Record<string, unknown>
    const command = parsed['command']
    return typeof command === 'string' ? gitMutationViolation(command) : undefined
  } catch {
    return undefined
  }
}
