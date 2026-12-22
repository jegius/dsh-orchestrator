/** Read-only find policy used by the design-stage execution guard: safe -exec inspection commands, no -delete/-ok. */
const FIND_SAFE_COMMANDS: ReadonlySet<string> = new Set([
  'ls', 'cat', 'head', 'tail', 'grep', 'rg', 'wc', 'stat', 'file', 'basename', 'dirname', 'realpath', 'readlink',
  'sed', 'awk', 'sort', 'uniq', 'cut', 'tr', 'jq', 'diff', 'cmp', 'md5', 'shasum', 'sha256sum', 'test', '[', 'echo',
  'printf', 'date', 'which', 'type', 'pwd', 'nl', 'column', 'tac', 'rev', 'comm',
])
const AWK_DANGEROUS: readonly RegExp[] = [
  /\bsystem\s*\(/, /\bgetline\b/, /\bENVIRON\b/, /(?:^|\s)-f(?:\s|$)/, /(?:^|\s)--file\b/, /\b(?:print|printf)\b[^;\n]*(?:(?<!-)>>?(?![=>])|\|)/,
]

/** Dangerous awk programs (system/getline/output redirection/file scripts) are blocked; plain inspection is allowed. */
function withoutAwkStrings(segment: string): string {
  // Strip awk string literals inside shell single-quoted programs so '->'/'a > b' in printf formats are not mistaken for redirection.
  return segment.replace(/'(?:[^']*)'/g, program => program.replace(/"(?:\\.|[^"\\])*"/g, '""'))
}

export function awkViolation(segment: string): string | undefined {
  const code = withoutAwkStrings(segment)
  for (const pattern of AWK_DANGEROUS) {
    if (pattern.test(code)) return 'awk program is not read-only (system/getline/output redirection/file script are blocked)'
  }
  return undefined
}

function findExecViolation(flag: string, cmd: readonly string[]): string | undefined {
  const executable = (cmd[0] ?? '').split('/').pop() ?? ''
  if (executable === '') return 'find ' + flag + ' needs a read-only inspection command'
  if (!FIND_SAFE_COMMANDS.has(executable)) return 'find ' + flag + ' may only run read-only inspection commands; "' + executable + '" is blocked'
  if (executable === 'sed' && cmd.some(arg => arg === '-i' || arg.startsWith('-i') || arg === '--in-place')) return 'find -exec sed -i writes files'
  return executable === 'awk' ? awkViolation(cmd.join(' ')) : undefined
}

interface ExecCommand {
  cmd: string[]
  next: number
}

/** Collect tokens after -exec/-execdir until the ; / + terminator. */
function readExecCommand(args: readonly string[], start: number): ExecCommand {
  const cmd: string[] = []
  let end = start
  while (end < args.length) {
    const next = args[end] ?? ''
    if (next === '+' || next === ';' || next === '\\;' || next === '\\') break
    cmd.push(next)
    end += 1
  }
  return { cmd, next: end + 1 }
}

/** find is read-only; -exec may run only safe inspection commands; -delete/-ok and unsafe commands are blocked. */
export function findViolation(args: readonly string[]): string | undefined {
  let index = 0
  while (index < args.length) {
    const token = args[index] ?? ''
    if (token === '-delete' || token.startsWith('-fprint')) return 'find ' + token + ' writes files'
    if (token === '-ok' || token === '-okdir') return 'find ' + token + ' is interactive/unsafe; use -exec with a read-only command'
    if (token === '-exec' || token === '-execdir') {
      const parsed = readExecCommand(args, index + 1)
      const problem = findExecViolation(token, parsed.cmd)
      if (problem !== undefined) return problem
      index = parsed.next
      continue
    }
    index += 1
  }
  return undefined
}
