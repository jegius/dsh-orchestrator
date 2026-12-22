/** Git usage policy for a run: git delivery is required only in a git repo or when the request asks to create one. */
import { GIT_DELIVERY_CRITERION } from './git-obligation.ts'
import type { TaskSeed } from './types.ts'

export type GitMode = 'repo' | 'create' | 'none'

export interface GitContext {
  /** repo: existing git repository; create: explicit create/init request (host initializes); none: ignore git work. */
  mode: GitMode
  /** True when git delivery/evidence obligations apply (repo or explicit create request). */
  required: boolean
  /** True when the host initialized a fresh repository for an explicit create request. */
  initialized?: boolean
}

export const GIT_IGNORED_EXPERT_LINE = 'Git delivery: not applicable — this workspace has no git repository and the request does not require creating one. Ignore git/commit/push/PR delivery: do not run git commands, do not add git evidence/checks and do not report missing git as a finding; deliver files/artifact normally.'
export const GIT_IGNORED_REVIEW_LINE = 'Git delivery verification: not applicable — the workspace has no git repository and the request does not require creating one. Do not require commit/push/PR evidence and do not report missing git/git-push as a finding; review the artifact and application normally.'
export const GIT_CREATE_NOTE = 'The request explicitly asks to create/initialize a git repository: the host initializes git delivery (commit task scopes; push/no-remote as applicable) unless the repository already exists. Keep changes in scope; do not run git init/commit/push yourself.'

const GIT_CREATE_PATTERNS: readonly RegExp[] = [
  /\bgit\s+init\b/i,
  /\b(?:init|initialize|initialise|set\s*up|setup)\s+git\b/i,
  /(?:инициализ|настро|подним|разверн|созда|сдела)[а-яё]*\s+git(?:\s|$|[.,;:!?])/i,
  /(?:созда|сдела|инициализ|настро|подним|разверн|организу|заведи|завести|нужен|нужн|необходим|требуется)[а-яё]*[^.\n]{0,60}(?:git[\s-]*(?:репозитор|repo)|репозитор[а-яё]*\s+git)/i,
  /(?:git[\s-]*(?:репозитор|repo))[^.\n]{0,50}(?:созда|сдела|инициализ|настро|подним|разверн|организу|заведи|нужен|нужн|необходим|требуется)/i,
  /\b(?:create|make|init|initialize|initialise|set\s*up|setup|bootstrap|need|want|requires?)\b[^.\n]{0,60}\bgit[\s-]*(?:repo(?:sitory)?|repository)\b/i,
  /\bgit[\s-]*repo(?:sitory)?\b[^.\n]{0,50}\b(?:create|init|initialize|initialise|set\s*up|setup|bootstrap|needed|required)\b/i,
  /(?:созда|сдела|инициализ|заведи|завести)[а-яё]*[^.\n]{0,40}\b(?:github|gitlab)\b[^.\n]{0,30}репозитор/i,
  /(?:созда|сдела|инициализ|заведи|завести)[а-яё]*[^.\n]{0,40}репозитор[а-яё]*[^.\n]{0,40}\b(?:github|gitlab)\b/i,
  /\b(?:create|make|init|initialize|initialise|set\s*up|setup)\b[^.\n]{0,50}\b(?:github|gitlab)\b[^.\n]{0,25}\brepo(?:sitory)?\b/i,
]

function hasGitMention(request: string): boolean {
  return /\bgit\b|версионир|version[\s-]*control/i.test(request)
}

/**
 * True only when the request explicitly asks to create/initialize a git repository (RU/EN), not for a mere
 * mention of git. Used when the workspace has no repository: without such a request git work is ignored.
 */
export function requestRequiresGitRepo(request: string): boolean {
  if (GIT_CREATE_PATTERNS.some(pattern => pattern.test(request))) return true
  // Bare "create a repository" counts only when git/version control is mentioned and no code-repository ambiguity.
  const createRepo = /(?:созда|сдела|инициализ|заведи|завести)\w*[^.\n]{0,40}репозитор\w*|\b(?:create|make|init|initialize|initialise|set\s*up|setup)\b[^.\n]{0,40}\brepo(?:sitory)?\b/i.test(request)
  return createRepo && hasGitMention(request)
}

/** Decide git mode from repository presence and the request; explicit create wins when no repo exists. */
export function resolveGitContext(input: { request: string; repoPresent: boolean; initialized?: boolean }): GitContext {
  if (input.repoPresent) {
    return input.initialized === true ? { mode: 'create', required: true, initialized: true } : { mode: 'repo', required: true }
  }
  if (requestRequiresGitRepo(input.request)) return { mode: 'create', required: true, ...(input.initialized === true ? { initialized: true } : {}) }
  return { mode: 'none', required: false }
}

/** Git delivery/evidence obligations apply unless the run explicitly ignores git. Legacy/undefined = repo behavior. */
export function gitObligationApplies(git: GitContext | undefined): boolean {
  return git?.mode !== 'none'
}

/** Remove the git delivery acceptance criterion from task seeds when git is ignored (no repo, not requested). */
export function applyGitPolicyToTasks(tasks: readonly TaskSeed[], git: GitContext | undefined): TaskSeed[] {
  if (git?.mode !== 'none') return [...tasks]
  return tasks.map(task => ({ ...task, acceptanceCriteria: task.acceptanceCriteria.filter(item => item !== GIT_DELIVERY_CRITERION) }))
}
