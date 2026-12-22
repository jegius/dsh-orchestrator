/** Simple shell variable resolution for design-guard path checks (VAR=value; $VAR/${VAR} operands). */
import { shellTokens } from './execution-shell.ts'

function stripEnvPrefixes(segment: string): string {
  let rest = segment.trim()
  while (/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/.test(rest)) rest = rest.replace(/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/, '')
  return rest
}

export function resolveVarArg(value: string, vars: ReadonlyMap<string, string>): string {
  const match = /^\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))$/.exec(value)
  if (match === null) return value
  return vars.get(match[1] ?? match[2] ?? '') ?? value
}

/** Simple VAR=value assignments in the command; used only to resolve direct $VAR path operands for scoped checks. */
export function shellVars(command: string): Map<string, string> {
  const vars = new Map<string, string>()
  const pattern = /(?:^|[;\n&|])\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=("[^"]*"|'[^']*'|[^\s;|&]+)/g
  for (const match of command.matchAll(pattern)) {
    const name = match[1]
    const raw = match[2]
    if (name === undefined || raw === undefined) continue
    const value = raw.replace(/^['"]|['"]$/g, '')
    if (value === '' || value.includes('$(') || value.includes('`') || value.startsWith('$')) continue
    vars.set(name, value)
  }
  return vars
}

export function toolCallParts(segment: string, vars: ReadonlyMap<string, string>): { rest: string; base: string; args: string[] } {
  const rest = stripEnvPrefixes(segment); const tokens = shellTokens(rest)
  const token = tokens[0] ?? ''
  return { rest, base: token.split('/').pop() ?? token, args: tokens.slice(1).map(arg => resolveVarArg(arg, vars)) }
}
