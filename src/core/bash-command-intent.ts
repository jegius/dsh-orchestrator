/** Shell command write-intent classification for trace-window attribution in the role guard (pure). */
import { awkViolation } from './execution-find.ts'
import { ghReadOnlyViolation } from './gh-readonly.ts'

export interface IntentPart {
  broad?: boolean
  targets?: string[]
}

export const READ_ONLY_BASES: ReadonlySet<string> = new Set([
  'ls', 'cat', 'head', 'tail', 'grep', 'egrep', 'fgrep', 'rg', 'wc', 'sort', 'uniq', 'cut', 'tr', 'jq', 'diff', 'cmp',
  'stat', 'file', 'pwd', 'echo', 'printf', 'test', '[', 'true', 'false', 'date', 'tree', 'du', 'df', 'basename', 'dirname',
  'realpath', 'readlink', 'which', 'type', 'uname', 'whoami', 'hostname', 'nl', 'column', 'tac', 'rev', 'comm', 'md5',
  'shasum', 'sha256sum', 'sha1sum', 'sleep', 'seq', 'expr', 'printenv', 'id',
])
export const SHELL_STATE_BASES: ReadonlySet<string> = new Set([
  'cd', 'export', 'unset', 'local', 'declare', 'readonly', 'set', 'shopt', 'alias', 'for', 'while', 'until', 'if', 'case',
  'select', 'do', 'then', 'else', 'elif', 'fi', 'done', 'esac', 'function', 'return', 'break', 'continue', ':', 'shift',
])

const PATH_BASES: ReadonlySet<string> = new Set(['tee', 'cp', 'mv', 'rm', 'rmdir', 'mkdir', 'touch', 'truncate', 'install', 'ln', 'patch', 'dd'])
const GIT_READ_ONLY: ReadonlySet<string> = new Set([
  'status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'ls-remote', 'grep', 'blame', 'describe', 'cat-file', 'show-ref',
  'rev-list', 'branch', 'remote', 'config', 'reflog', 'tag', 'add', 'commit', 'push', 'fetch', 'init', 'shortlog', 'whatchanged',
])
const GIT_BROAD: ReadonlySet<string> = new Set(['apply', 'am', 'merge', 'rebase', 'cherry-pick', 'revert', 'pull', 'stash', 'clean', 'worktree', 'clone', 'submodule'])
const SAFE_SCRIPTS: ReadonlySet<string> = new Set(['test', 'verify', 'lint', 'arch', 'typecheck', 'build', 'preview', 'preview:build'])
const DEFAULT_READ_ONLY: ReadonlySet<string> = new Set(['make', 'cmake', 'ninja', 'cargo', 'go', 'gradle', 'mvn', 'tsc', 'eslint', 'vitest', 'jest', 'playwright', 'pytest'])
const CODE_WRITE_PATTERN = /\b(?:writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|mkdir|mkdirSync|rmSync|rmdir|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|cpSync|openSync|truncate|chmod|chown|symlink|execSync|execFile|execFileSync|spawn|spawnSync|child_process|Deno\.write|Bun\.write|exec)\b/
const PATH_VALUE_FLAGS: Record<string, readonly string[]> = {
  tee: ['-a'],
  cp: ['-t', '--target-directory'],
  mv: [],
  rm: [],
  rmdir: [],
  mkdir: ['-m', '--mode'],
  touch: ['-d', '--date', '-r', '--reference', '-t'],
  truncate: ['-s', '--size', '-r', '--reference'],
  install: ['-m', '-o', '-g', '-S', '-t'],
  ln: ['-t', '-S'],
  patch: ['-i', '-p', '-d', '-o', '-r', '-B', '-F', '-V', '-Y', '-z'],
  dd: [],
}
const SED_VALUE_FLAGS: ReadonlySet<string> = new Set(['-e', '--expression', '-f', '--file'])

const NODE_SAFE_REQUIRE = /\brequire\s*\(\s*['"](?:node:)?(?:fs|fs\/promises|path|os)['"]\s*\)/g
const NODE_INLINE_UNSAFE = /(?:^|[^\w$])(?:child_process|worker_threads|cluster|vm|net|tls|http|https|http2|dgram|dns|fetch|eval|Function|Deno|Bun|WebAssembly)(?:[^\w$]|$)|process\.(?:binding|dlopen)|\.[ \t]*(?:write|writeSync|writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|open|openSync|rm|rmSync|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|mkdir|mkdirSync|chmod|chmodSync|chown|chownSync|symlink|symlinkSync|truncate|truncateSync)[ \t]*\(/

const NODE_EVAL_FLAGS: ReadonlySet<string> = new Set(['-e', '--eval', '-p', '--print'])
const HARMLESS_NODE_FLAGS: ReadonlySet<string> = new Set(['--experimental-strip-types', '--no-warnings'])

function nodeEvalCode(args: readonly string[]): string | undefined {
  const clean = args.filter(arg => !HARMLESS_NODE_FLAGS.has(arg))
  if (clean.length === 0 || clean.length > 2) return undefined
  const first = clean[0] ?? ''
  if (NODE_EVAL_FLAGS.has(first)) return clean.length === 2 ? clean[1] : undefined
  if (clean.length !== 1) return undefined
  if (!first.startsWith('--eval=') && !first.startsWith('--print=')) return undefined
  return first.slice(first.indexOf('=') + 1)
}

function readOnlyInlineScript(code: string): boolean {
  if (code.trim() === '' || codeMayWrite(code)) return false
  if (/\b(?:import|export)\b/.test(code)) return false
  const withoutSafeRequires = code.replace(NODE_SAFE_REQUIRE, '')
  if (/\brequire\s*\(/.test(withoutSafeRequires)) return false
  const normalized = withoutSafeRequires.replace(/process\.(?:stdout|stderr)\.write\s*\(/g, 'console.log(')
  return !NODE_INLINE_UNSAFE.test(normalized)
}

/** True for read-only inline node inspection: node -e/--eval/-p/--print with no writes, project imports, child processes or network. */
export function readOnlyNodeEval(args: readonly string[]): boolean {
  const code = nodeEvalCode(args)
  return code !== undefined && readOnlyInlineScript(code)
}


/** Conservative write check for code run via node -e / python -c / run_code (filesystem/process APIs). */
export function codeMayWrite(code: string): boolean {
  return CODE_WRITE_PATTERN.test(code)
}

function positional(args: readonly string[], valueFlags: ReadonlySet<string>): string[] {
  const out: string[] = []
  let skip = false
  for (const arg of args) {
    if (skip) { skip = false; continue }
    if (arg === '--') continue
    if (arg.startsWith('-')) { if (valueFlags.has(arg)) skip = true; continue }
    out.push(arg)
  }
  return out
}

function optionValue(args: readonly string[], names: readonly string[]): string | undefined {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? ''
    if (names.includes(arg)) return args[index + 1]
    const eq = arg.indexOf('=')
    if (eq > 0 && names.includes(arg.slice(0, eq))) return arg.slice(eq + 1)
  }
  return undefined
}

function destinationTargets(base: string, args: readonly string[]): string[] {
  const dir = optionValue(args, ['-t', '--target-directory'])
  if (dir !== undefined) return [dir]
  const pos = positional(args, new Set(PATH_VALUE_FLAGS[base] ?? []))
  const last = pos[pos.length - 1]
  return last === undefined ? [] : [last]
}

function pathTargets(base: string, args: readonly string[]): string[] {
  if (base === 'dd') return args.filter(arg => arg.startsWith('of=')).map(arg => arg.slice(3))
  if (base === 'cp' || base === 'install' || base === 'ln') return destinationTargets(base, args)
  if (base === 'patch') return positional(args, new Set(PATH_VALUE_FLAGS['patch'] ?? []))
  return positional(args, new Set(PATH_VALUE_FLAGS[base] ?? []))
}

function inPlaceFiles(args: readonly string[]): string[] {
  const inPlace = args.some(arg => arg === '--in-place' || arg.startsWith('--in-place') || /^-[A-Za-z]*i/.test(arg))
  if (!inPlace) return []
  let skipNext = false
  let scriptSeen = false
  const files: string[] = []
  for (const arg of args) {
    if (skipNext) { skipNext = false; continue }
    if (arg === '--') continue
    if (arg.startsWith('-')) {
      if (SED_VALUE_FLAGS.has(arg)) { skipNext = true; if (arg === '-f' || arg === '--file') scriptSeen = true }
      continue
    }
    if (!scriptSeen) { scriptSeen = true; continue }
    files.push(arg)
  }
  return files
}

const GIT_GLOBAL_VALUE_OPTIONS: ReadonlySet<string> = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--super-prefix', '--config-env', '--exec-path'])

function gitSubcommand(args: readonly string[]): { sub: string; rest: string[] } {
  let index = 0
  while (index < args.length) {
    const arg = args[index] ?? ''
    if (GIT_GLOBAL_VALUE_OPTIONS.has(arg) && !arg.includes('=')) { index += 2; continue }
    if (arg.startsWith('-')) { index += 1; continue }
    break
  }
  return { sub: args[index] ?? '', rest: args.slice(index + 1) }
}

function envRunsCommand(args: readonly string[]): boolean {
  return args.some(arg => !arg.startsWith('-') && !/^[A-Za-z_][A-Za-z0-9_]*=/.test(arg))
}

function gitFirstPositional(rest: readonly string[]): string | undefined {
  return rest.find(arg => !arg.startsWith('-'))
}

function gitCheckoutIntent(rest: readonly string[]): IntentPart {
  const dashIndex = rest.indexOf('--')
  if (dashIndex !== -1) return { targets: rest.slice(dashIndex + 1) }
  const paths = rest.filter(arg => !arg.startsWith('-') && (arg === '.' || arg.includes('/') || /\.[A-Za-z0-9]+$/.test(arg)))
  return paths.length === 0 ? { broad: true } : { targets: paths }
}

function gitRestoreIntent(rest: readonly string[]): IntentPart {
  const paths = positional(rest, new Set(['-s', '--source']))
  return paths.length === 0 ? { broad: true } : { targets: paths }
}

function gitResetIntent(rest: readonly string[]): IntentPart {
  const dashIndex = rest.indexOf('--')
  return dashIndex === -1 ? { broad: true } : { targets: rest.slice(dashIndex + 1) }
}

function gitPathIntent(sub: string, rest: readonly string[]): IntentPart {
  if (sub === 'rm' || sub === 'mv') {
    const paths = positional(rest, new Set())
    return paths.length === 0 ? { broad: true } : { targets: paths }
  }
  if (sub === 'checkout' || sub === 'switch') return gitCheckoutIntent(rest)
  if (sub === 'restore') return gitRestoreIntent(rest)
  return sub === 'reset' ? gitResetIntent(rest) : { broad: true }
}

function gitIntent(args: readonly string[]): IntentPart {
  const { sub, rest } = gitSubcommand(args)
  if (sub === '' || GIT_READ_ONLY.has(sub)) return {}
  if (sub === 'stash') return ['list', 'show', 'exists'].includes(gitFirstPositional(rest) ?? '') ? {} : { broad: true }
  if (sub === 'worktree') return gitFirstPositional(rest) === 'list' ? {} : { broad: true }
  if (GIT_BROAD.has(sub)) return { broad: true }
  return gitPathIntent(sub, rest)
}

function evalIntent(args: readonly string[], flags: readonly string[]): IntentPart | undefined {
  const index = args.findIndex(arg => flags.includes(arg))
  if (index === -1) return undefined
  return codeMayWrite(args[index + 1] ?? '') ? { broad: true } : {}
}

function javascriptIntent(args: readonly string[]): IntentPart {
  if (args.includes('--version') || args.includes('-v') || args.includes('-V')) return {}
  if (args.includes('--test') || args.includes('--test-only')) return {}
  const evaluated = evalIntent(args, ['-e', '--eval', '-p', '--print'])
  if (evaluated !== undefined) return evaluated
  const script = args.find(arg => !arg.startsWith('-'))
  if (script === undefined) return {}
  // Test/probe scripts under test-owned or temp dirs are specific to their script path; other scripts may write broadly.
  return /^(?:\.\/)?(?:test|test-results|tmp)\//.test(script) || script.startsWith('/tmp/') ? { targets: [script] } : { broad: true }
}

function pythonIntent(args: readonly string[]): IntentPart {
  if (args.includes('--version') || args.includes('-V')) return {}
  const evaluated = evalIntent(args, ['-c'])
  if (evaluated !== undefined) return evaluated
  const moduleIndex = args.indexOf('-m')
  if (moduleIndex !== -1) return ['pytest', 'unittest', 'compileall'].includes(args[moduleIndex + 1] ?? '') ? {} : { broad: true }
  return args.some(arg => !arg.startsWith('-')) ? { broad: true } : {}
}

function shellIntent(args: readonly string[]): IntentPart {
  if (args.includes('--version')) return {}
  return args.some(arg => !arg.startsWith('-')) ? { broad: true } : {}
}

function packageRunIntent(args: readonly string[]): IntentPart {
  const sub = args.find(arg => !arg.startsWith('-'))
  if (sub === undefined || SAFE_SCRIPTS.has(sub)) return {}
  if (sub !== 'run' && sub !== 'run-script') return { broad: true }
  const script = args[args.indexOf(sub) + 1]
  return script !== undefined && SAFE_SCRIPTS.has(script) ? {} : { broad: true }
}

function packageManagerIntent(base: string, args: readonly string[]): IntentPart {
  if (args.includes('--version') || args.includes('-v')) return {}
  if (base === 'npx') return args.some(arg => !arg.startsWith('-')) ? { broad: true } : {}
  return packageRunIntent(args)
}

function sedPerlIntent(base: string, args: readonly string[], segment: string): IntentPart {
  const files = inPlaceFiles(args)
  if (files.length > 0) return { targets: files }
  return base === 'perl' && (args.includes('-e') || args.includes('-E')) && codeMayWrite(segment) ? { broad: true } : {}
}

function findIntent(args: readonly string[]): IntentPart {
  return args.some(arg => ['-delete', '-exec', '-execdir', '-ok', '-okdir'].includes(arg)) ? { broad: true } : {}
}

function scriptIntent(base: string, args: readonly string[]): IntentPart {
  if (base === 'node' || base === 'tsx' || base === 'deno' || base === 'bun') return javascriptIntent(args)
  if (base === 'python' || base === 'python3') return pythonIntent(args)
  if (base === 'bash' || base === 'sh' || base === 'zsh') return shellIntent(args)
  return packageManagerIntent(base, args)
}

const BROAD_BASES: ReadonlySet<string> = new Set(['xargs'])
const SCRIPT_BASES: ReadonlySet<string> = new Set(['node', 'tsx', 'deno', 'bun', 'python', 'python3', 'bash', 'sh', 'zsh', 'npm', 'pnpm', 'yarn', 'npx'])

type IntentHandler = (args: readonly string[], segment: string) => IntentPart

const HANDLERS: Record<string, IntentHandler> = {
  git: args => gitIntent(args),
  gh: args => ghReadOnlyViolation(args) === undefined ? {} : { broad: true },
  env: args => envRunsCommand(args) ? { broad: true } : {},
  command: args => args.length >= 2 && (args[0] === '-v' || args[0] === '-V') ? {} : { broad: true },
  sed: (args, segment) => sedPerlIntent('sed', args, segment),
  perl: (args, segment) => sedPerlIntent('perl', args, segment),
  find: args => findIntent(args),
  awk: (_args, segment) => awkViolation(segment) === undefined ? {} : { broad: true },
}

/** Classify one non-read-only command segment: direct path writes, broad script writes, or none. */
export function commandIntent(base: string, args: readonly string[], segment: string): IntentPart {
  if (PATH_BASES.has(base)) return { targets: pathTargets(base, args) }
  if (BROAD_BASES.has(base)) return { broad: true }
  if (SCRIPT_BASES.has(base)) return scriptIntent(base, args)
  const handler = HANDLERS[base]
  if (handler !== undefined) return handler(args, segment)
  return DEFAULT_READ_ONLY.has(base) ? {} : { broad: true }
}
