/** Read-only GitHub CLI (gh) inspection policy for the design-stage role guard (pure, conservative). */
const SAFE_PATHS: ReadonlySet<string> = new Set([
  'issue list', 'issue view', 'issue status',
  'pr list', 'pr view', 'pr status', 'pr checks', 'pr diff',
  'repo list', 'repo view',
  'label list', 'milestone list', 'search issues', 'search prs', 'search repos', 'search code', 'search commits',
  'release list', 'release view', 'run list', 'run view', 'run watch', 'workflow list', 'workflow view',
  'project list', 'project view', 'project field-list', 'project item-list',
  'variable list', 'secret list', 'cache list', 'extension list', 'alias list', 'config list', 'config get',
  'gist list', 'gist view', 'ssh-key list', 'gpg-key list', 'codespace list', 'org list',
  'auth status', 'status', 'help',
])
const PATH_VALUE_OPTIONS: ReadonlySet<string> = new Set(['-R', '--repo', '--hostname'])
const BACKLOG_ISSUE_ACTIONS: ReadonlySet<string> = new Set(['create', 'edit', 'comment', 'close', 'reopen'])
const API_WRITE_OPTIONS: ReadonlySet<string> = new Set(['-f', '--raw-field', '-F', '--field', '--input'])

function optionName(arg: string): string {
  const eq = arg.indexOf('=')
  return eq === -1 ? arg : arg.slice(0, eq)
}

function isHelpFlag(arg: string): boolean {
  return arg === '--help' || arg === '-h'
}

/** Collect the leading positional path ("issue list", "repo view", "status") while skipping global options. */
function ghPath(args: readonly string[]): string[] {
  const path: string[] = []
  let index = 0
  while (index < args.length && path.length < 2) {
    const arg = args[index] ?? ''
    if (PATH_VALUE_OPTIONS.has(arg)) { index += 2; continue }
    if (arg.startsWith('-')) { index += 1; continue }
    path.push(arg)
    index += 1
  }
  return path
}

function apiReadOnly(args: readonly string[]): boolean {
  if (args.some(arg => isHelpFlag(arg))) return true
  if (args.some(arg => { const name = optionName(arg); return API_WRITE_OPTIONS.has(name) })) return false
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? ''
    const name = optionName(arg)
    if (name !== '-X' && name !== '--method') continue
    const value = arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : (args[index + 1] ?? '')
    if (value.toUpperCase() !== 'GET') return false
  }
  return !args.some(arg => arg === 'graphql' || arg.startsWith('graphql?'))
}

function pathViolation(path: readonly string[], args: readonly string[], allowIssueWrites: boolean): string | undefined {
  if (path[0] === 'api') return apiReadOnly(args) ? undefined : 'gh api may only perform read-only GET requests'
  const key = path.join(' ')
  if (SAFE_PATHS.has(key)) return undefined
  if (allowIssueWrites && path[0] === 'issue' && path[1] !== undefined && BACKLOG_ISSUE_ACTIONS.has(path[1])) return undefined
  return key === '' ? 'unrecognized gh command' : 'gh write/mutating command'
}

export interface GhPolicyOptions {
  /** Planning/lead-review backlog work may create/edit/comment/close/reopen GitHub issues (still no PR/repo/api writes). */
  allowIssueWrites?: boolean
}

/** Return a violation reason when a gh invocation is not allowed; undefined when allowed (read-only by default, optional backlog issue writes). */
export function ghReadOnlyViolation(args: readonly string[], options: GhPolicyOptions = {}): string | undefined {
  const help = args.some(arg => isHelpFlag(arg) || arg === '--version' || arg === 'version')
  if (help) return undefined
  const allowIssueWrites = options.allowIssueWrites === true
  const path = ghPath(args)
  if (path[0] === 'api') return pathViolation(path, args.slice(args.indexOf('api') + 1), false)
  return pathViolation(path, args, allowIssueWrites)
}
