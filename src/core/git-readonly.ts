/** Read-only git subcommand policy for the design-stage role guard (pure, conservative). */
export interface GitInvocation {
  sub: string
  rest: string[]
  problem?: string
}

const READ_ONLY_SUBCOMMANDS: ReadonlySet<string> = new Set([
  'status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'ls-tree', 'ls-remote', 'grep', 'blame', 'describe',
  'cat-file', 'show-ref', 'rev-list', 'shortlog', 'whatchanged', 'merge-base', 'for-each-ref', 'diff-tree', 'diff-index',
  'diff-files', 'count-objects', 'name-rev', 'show-branch', 'check-ignore', 'check-attr', 'check-ref-format',
  'verify-commit', 'verify-tag', 'range-diff', 'fsck', 'help', 'version',
])
const MUTATING_SUBCOMMANDS: ReadonlySet<string> = new Set([
  'add', 'commit', 'push', 'pull', 'fetch', 'checkout', 'switch', 'restore', 'reset', 'clean', 'merge', 'rebase',
  'cherry-pick', 'revert', 'apply', 'am', 'rm', 'mv', 'init', 'clone', 'bisect', 'gc', 'prune', 'repack', 'update-index',
  'update-ref', 'replace', 'filter-branch', 'filter-repo', 'format-patch', 'archive', 'bundle', 'commit-tree', 'write-tree',
  'read-tree', 'checkout-index', 'pack-refs', 'rerere', 'maintenance', 'mergetool', 'difftool', 'send-email', 'credential',
])
const GLOBAL_VALUE_OPTIONS: ReadonlySet<string> = new Set(['-C', '--git-dir', '--work-tree', '--namespace', '--super-prefix'])
const GLOBAL_EQUALS_OPTIONS: readonly string[] = ['--git-dir', '--work-tree', '--namespace', '--super-prefix']
const GLOBAL_SAFE_FLAGS: ReadonlySet<string> = new Set([
  '-p', '--paginate', '--no-pager', '--bare', '--no-replace-objects', '--literal-pathspecs', '--glob-pathspecs',
  '--noglob-pathspecs', '--icase-pathspecs', '--no-optional-locks',
])
const GLOBAL_HELP_FLAGS: ReadonlySet<string> = new Set(['--version', '-v', '--help', '-h', '--html-path', '--man-path', '--info-path'])
const BLOCKED_GLOBAL_OPTIONS: readonly string[] = ['-c', '--config-env', '--exec-path']
const UNSAFE_READ_OPTIONS: ReadonlySet<string> = new Set(['--ext-diff', '--textconv', '--filters'])

function blockedGlobalOption(arg: string): string | undefined {
  for (const prefix of BLOCKED_GLOBAL_OPTIONS) {
    if (arg === prefix || arg.startsWith(prefix + '=')) return prefix
    if (prefix === '-c' && arg.startsWith('-c') && arg.length > 2) return prefix
  }
  return undefined
}

function isGlobalEqualsFlag(arg: string): boolean {
  return GLOBAL_EQUALS_OPTIONS.some(prefix => arg.startsWith(prefix + '='))
}

interface GlobalStep {
  kind: 'value' | 'skip' | 'help' | 'blocked' | 'other'
  problem?: string
}

function consumeGlobalOption(arg: string): GlobalStep {
  const blocked = blockedGlobalOption(arg)
  if (blocked !== undefined) return { kind: 'blocked', problem: 'git option ' + blocked + ' is not allowed' }
  if (GLOBAL_VALUE_OPTIONS.has(arg)) return { kind: 'value' }
  if (isGlobalEqualsFlag(arg) || (arg.startsWith('-C') && arg.length > 2)) return { kind: 'skip' }
  if (GLOBAL_HELP_FLAGS.has(arg)) return { kind: 'help' }
  if (GLOBAL_SAFE_FLAGS.has(arg)) return { kind: 'skip' }
  if (arg.startsWith('-')) return { kind: 'blocked', problem: 'git option ' + arg + ' is not allowed' }
  return { kind: 'other' }
}

/** Split git global options from the subcommand and its arguments. */
export function parseGitInvocation(args: readonly string[]): GitInvocation {
  let index = 0
  while (index < args.length) {
    const step = consumeGlobalOption(args[index] ?? '')
    if (step.kind === 'blocked') return { sub: '', rest: [], ...(step.problem !== undefined ? { problem: step.problem } : {}) }
    if (step.kind === 'help') return { sub: 'help', rest: [] }
    if (step.kind === 'other') break
    index += step.kind === 'value' ? 2 : 1
  }
  return { sub: args[index] ?? '', rest: args.slice(index + 1) }
}

function optionName(arg: string): string {
  const eq = arg.indexOf('=')
  return eq === -1 ? arg : arg.slice(0, eq)
}

interface OptionSpec {
  readFlags: ReadonlySet<string>
  valueFlags: ReadonlySet<string>
}

interface OptionScan {
  flags: Set<string>
  positionals: string[]
  unknown: string | undefined
}

function scanOptions(args: readonly string[], spec: OptionSpec): OptionScan {
  const flags = new Set<string>()
  const positionals: string[] = []
  let skip = false
  for (const arg of args) {
    if (skip) { skip = false; continue }
    if (arg === '--') continue
    const name = optionName(arg)
    if (spec.valueFlags.has(name)) { flags.add(name); skip = !arg.includes('='); continue }
    if (spec.readFlags.has(name)) { flags.add(name); continue }
    if (arg.startsWith('-')) return { flags, positionals, unknown: name }
    positionals.push(arg)
  }
  return { flags, positionals, unknown: undefined }
}

function firstPositional(args: readonly string[]): string | undefined {
  return args.find(arg => !arg.startsWith('-'))
}

const WRITE = 'git write/mutating command'

const BRANCH_SPEC: OptionSpec = {
  readFlags: new Set(['-a', '--all', '-r', '--remotes', '-v', '-vv', '--verbose', '-l', '--list', '--show-current', '-i', '--ignore-case', '-q', '--quiet', '--color', '--no-color', '--column', '--no-column', '--omit-empty', '--no-abbrev']),
  valueFlags: new Set(['--contains', '--no-contains', '--merged', '--no-merged', '--points-at', '--format', '--sort']),
}

function branchViolation(rest: readonly string[]): string | undefined {
  const scan = scanOptions(rest, BRANCH_SPEC)
  if (scan.unknown !== undefined) return WRITE
  const listMode = scan.flags.has('-l') || scan.flags.has('--list')
  return scan.positionals.length === 0 || listMode ? undefined : WRITE
}

const TAG_SPEC: OptionSpec = {
  readFlags: new Set(['-l', '--list', '-n', '--omit-empty', '-i', '--ignore-case', '-q', '--quiet', '--color', '--no-color', '--column', '--no-column', '--no-abbrev']),
  valueFlags: new Set(['--contains', '--no-contains', '--merged', '--no-merged', '--points-at', '--format', '--sort']),
}

function tagViolation(rest: readonly string[]): string | undefined {
  const normalized = rest.map(arg => /^-n\d+$/.test(arg) ? '-n' : arg)
  const scan = scanOptions(normalized, TAG_SPEC)
  if (scan.unknown !== undefined) return WRITE
  const listMode = scan.flags.has('-l') || scan.flags.has('--list')
  return scan.positionals.length === 0 || listMode ? undefined : WRITE
}

function remoteViolation(rest: readonly string[]): string | undefined {
  const scan = scanOptions(rest, { readFlags: new Set(['-v', '--verbose']), valueFlags: new Set() })
  if (scan.unknown !== undefined) return WRITE
  const first = scan.positionals[0]
  return first === undefined || first === 'show' || first === 'get-url' ? undefined : WRITE
}

const CONFIG_READ_FLAGS = new Set(['--get', '--get-all', '--get-regexp', '--get-urlmatch', '--list', '-l', '--show-origin', '--show-scope', '--name-only', '--null', '-z', '--global', '--system', '--local', '--worktree', '--file', '-f', '--blob', '--type', '--default', '--bool', '--int', '--bool-or-int', '--path', '--expiry-date', '--includes', '--no-includes', '--fixed-value'])
const CONFIG_VALUE_FLAGS = new Set(['--file', '-f', '--blob', '--type', '--default'])
const CONFIG_WRITE_FLAGS = new Set(['--add', '--replace-all', '--unset', '--unset-all', '--rename-section', '--remove-section', '-e', '--edit', '--comment', '--set'])

function configViolation(rest: readonly string[]): string | undefined {
  if (rest.some(arg => CONFIG_WRITE_FLAGS.has(optionName(arg)))) return WRITE
  const scan = scanOptions(rest, { readFlags: CONFIG_READ_FLAGS, valueFlags: CONFIG_VALUE_FLAGS })
  if (scan.unknown !== undefined) return WRITE
  return scan.positionals.length <= 1 ? undefined : WRITE
}

function firstSubcommand(rest: readonly string[], allowed: ReadonlySet<string>): string | undefined {
  const first = firstPositional(rest)
  return first === undefined || allowed.has(first) ? undefined : WRITE
}

function stashViolation(rest: readonly string[]): string | undefined {
  const first = firstPositional(rest)
  return first === undefined || first === 'list' || first === 'show' ? (first === undefined ? WRITE : undefined) : WRITE
}

function worktreeViolation(rest: readonly string[]): string | undefined {
  return firstSubcommand(rest, new Set(['list']))
}

const REFLOG_VALUE_FLAGS: ReadonlySet<string> = new Set(['-n', '--max-count', '--date', '--format', '--pretty', '--since', '--until', '--author', '--grep', '--skip'])

function reflogViolation(rest: readonly string[]): string | undefined {
  let skip = false
  let first: string | undefined
  for (const arg of rest) {
    if (skip) { skip = false; continue }
    if (arg === '--') continue
    if (REFLOG_VALUE_FLAGS.has(arg)) { skip = true; continue }
    if (arg.startsWith('-')) continue
    first = arg
    break
  }
  return first === undefined || ['show', 'list', 'exists'].includes(first) ? undefined : WRITE
}

function symbolicRefViolation(rest: readonly string[]): string | undefined {
  const scan = scanOptions(rest, { readFlags: new Set(), valueFlags: new Set(['-m']) })
  if (scan.unknown !== undefined) return WRITE
  return scan.positionals.length <= 1 ? undefined : WRITE
}

const CONDITIONAL: Record<string, (rest: readonly string[]) => string | undefined> = {
  branch: branchViolation,
  tag: tagViolation,
  remote: remoteViolation,
  config: configViolation,
  stash: stashViolation,
  worktree: worktreeViolation,
  reflog: reflogViolation,
  'symbolic-ref': symbolicRefViolation,
  notes: rest => firstSubcommand(rest, new Set(['list', 'show', 'get-ref'])),
  submodule: rest => firstSubcommand(rest, new Set(['status', 'summary'])),
  'sparse-checkout': rest => firstSubcommand(rest, new Set(['list', 'check-rules'])),
}

function unsafeReadOption(rest: readonly string[]): string | undefined {
  for (const arg of rest) {
    const name = optionName(arg)
    if (name === '--output' || UNSAFE_READ_OPTIONS.has(name)) return name
  }
  return undefined
}

/** Return a violation reason when a git invocation is not a known read-only inspection; undefined when allowed. */
export function gitReadOnlyViolation(args: readonly string[]): string | undefined {
  const invocation = parseGitInvocation(args)
  if (invocation.problem !== undefined) return invocation.problem
  const unsafe = unsafeReadOption(invocation.rest)
  if (unsafe !== undefined) return 'git option ' + unsafe + ' is not allowed'
  if (invocation.sub === '' || invocation.sub === 'help' || invocation.sub === 'version') {
    return invocation.sub === '' ? 'unrecognized git command' : undefined
  }
  if (READ_ONLY_SUBCOMMANDS.has(invocation.sub)) return undefined
  const conditional = CONDITIONAL[invocation.sub]
  if (conditional !== undefined) return conditional(invocation.rest)
  if (MUTATING_SUBCOMMANDS.has(invocation.sub)) return WRITE
  return 'unrecognized git command'
}
