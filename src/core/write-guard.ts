/**
 * Pure role write-scope policy: which repository paths an archetype may modify at a given stage.
 *
 * Effective scope = task write scopes narrowed by the role's competence domains (or the role domains when the
 * task declares none). Non-code stages (planning/analysis/architecture/root-cause/lead-review) only allow docs/notes/root docs;
 * explicit root release/doc/config scopes (README/LICENSE/package.json/.github/.gitignore/scripts/spikes) are allowed when scoped;
 * developers never get test scopes when the run has a QA task (QA owns tests).
 */
import { competenceFor, NON_CODE_STAGES } from './competencies.ts'

export interface WriteGuardInput {
  roleId: string
  stage: string
  taskScopes: readonly string[]
  /** True when the run has a QA/tester task: developers then must not edit tests. */
  hasQa: boolean
}

function escapeRegex(ch: string): string {
  return /[\\^$.*+?()[\]{}|]/.test(ch) ? '\\' + ch : ch
}

/** Convert a simple scope glob (**, *, ?) to a RegExp; directory scopes ending in / are plain prefixes. */
export function globToRegExp(scope: string): RegExp {
  let out = '^'
  for (let index = 0; index < scope.length; index += 1) {
    const ch = scope[index] ?? ''
    if (ch === '*') {
      const next = scope[index + 1]
      if (next === '*') {
        if (scope[index + 2] === '/') { out += '(?:.*/)?'; index += 2 } else { out += '.*'; index += 1 }
      } else out += '[^/]*'
    } else if (ch === '?') out += '[^/]'
    else out += escapeRegex(ch)
  }
  return new RegExp(out + '$')
}

export function matchesScope(file: string, scope: string): boolean {
  const path = file.replace(/^\.\//, '').replace(/\\/g, '/')
  if (scope.endsWith('/')) return path.startsWith(scope)
  if (scope.includes('*')) return globToRegExp(scope).test(path)
  return path === scope || path.startsWith(scope + '/')
}

/**
 * Normalize a scope list: agents occasionally write "test/, test-results/" or "docs/design/, docs/adr/" as one
 * comma/space-separated value; split it into individual relative scopes before validation and matching.
 */
export function splitScopeInput(scopes: readonly string[]): string[] {
  const out: string[] = []
  for (const raw of scopes) {
    for (const part of raw.split(/[,;\s]+/)) {
      const clean = part.trim().replace(/\\/g, '/')
      if (clean !== '' && !out.includes(clean)) out.push(clean)
    }
  }
  return out
}

/** Narrow task scopes by role domains; a scope broader than a domain grants that domain. */
function resolveScopes(taskScopes: readonly string[], domains: readonly string[]): string[] {
  const scopes = splitScopeInput(taskScopes)
  if (scopes.length === 0) return [...domains]
  const out: string[] = []
  for (const scope of scopes) {
    for (const domain of domains) {
      if (scope === domain || scope.startsWith(domain)) out.push(scope)
      else if (domain.startsWith(scope)) out.push(domain)
      else if (scope.includes('*') && matchesScope(domain + 'placeholder', scope)) out.push(scope)
    }
  }
  return out
}

/** Repository root files the run may write ONLY when the task explicitly scopes them (host-level permission). */
export const ROOT_DOC_SCOPES: readonly string[] = ['README.md', 'LICENSE', 'ROADMAP.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'SECURITY.md', '.github/']
export const ROOT_CODE_SCOPES: readonly string[] = ['package.json', 'package-lock.json', 'pnpm-lock.yaml', '.gitignore', 'scripts/', 'spikes/']

function rootScopeMatch(scope: string, roots: readonly string[]): string | undefined {
  const clean = scope.trim().replace(/^\.\//, '')
  for (const root of roots) {
    if (root.endsWith('/')) {
      if (clean === root || clean.startsWith(root) || root.startsWith(clean)) return clean
    } else if (clean === root) return clean
  }
  return undefined
}

/** Explicitly requested root allowlist scopes; code/config root files require a code stage, root docs are allowed at any stage. */
function requestedRootScopes(taskScopes: readonly string[], codeStage: boolean): string[] {
  const roots = codeStage ? [...ROOT_DOC_SCOPES, ...ROOT_CODE_SCOPES] : ROOT_DOC_SCOPES
  return splitScopeInput(taskScopes).filter(scope => rootScopeMatch(scope, roots) !== undefined)
}

function isDocScope(scope: string): boolean {
  return scope.startsWith('docs/') || scope.startsWith('notes/') || rootScopeMatch(scope, ROOT_DOC_SCOPES) !== undefined
}

function uniqueScopes(scopes: readonly string[]): string[] {
  return [...new Set(scopes)]
}

/**
 * Allowed write scopes for a task: task scopes ∩ role domains, narrowed by stage and QA ownership.
 * Returns undefined for unknown custom roles (no hard guard; prompt-level contract only).
 */
export function effectiveAllowedScopes(input: WriteGuardInput): string[] | undefined {
  const comp = competenceFor(input.roleId)
  if (comp === undefined) return undefined
  if (comp.readOnly === true) return []
  const nonCodeStage = NON_CODE_STAGES.has(input.stage)
  let allowed = uniqueScopes([...resolveScopes(input.taskScopes, comp.domains), ...requestedRootScopes(input.taskScopes, !nonCodeStage)])
  if (nonCodeStage) allowed = allowed.filter(isDocScope)
  const codeStage = input.stage === 'implementation' || input.stage === 'fix' || input.stage === 'answer'
  if (codeStage && !input.hasQa && comp.testDomains !== undefined) {
    allowed = [...allowed, ...resolveScopes(input.taskScopes, comp.testDomains)]
  }
  return uniqueScopes(allowed)
}

export function isWriteAllowed(file: string, allowedScopes: readonly string[]): boolean {
  return allowedScopes.some(scope => matchesScope(file, scope))
}

export function allowedScopesLabel(allowedScopes: readonly string[] | undefined): string {
  if (allowedScopes === undefined) return 'role has no enforced scope'
  return allowedScopes.length === 0 ? 'none (read-only)' : allowedScopes.join(', ')
}

export function boundaryViolationMessage(input: { roleId: string; stage: string; file: string; allowedScopes: readonly string[] | undefined }): string {
  return 'role boundary violation: ' + input.roleId + ' at stage ' + input.stage + ' modified "' + input.file + '", outside its allowed scope (' + allowedScopesLabel(input.allowedScopes) + ')'
}
