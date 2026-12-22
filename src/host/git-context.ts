/** Host git context resolution: detect a repository, honor explicit create-repo requests, ignore git otherwise. */
import { resolveGitContext, type GitContext } from '../core/git-policy.ts'
import { gitRepoInfo, initGitRepository } from './git-push.ts'

/**
 * Resolve the run's git mode before execution:
 * - existing repo -> repo;
 * - no repo + explicit create/init request -> initialize the workspace repo and use git delivery;
 * - no repo + no create request -> none (git delivery, prompts and evidence are ignored).
 */
export async function resolveRunGitContext(request: string, cwd: string | undefined): Promise<GitContext> {
  const hasCwd = cwd !== undefined && cwd.trim() !== ''
  const info = hasCwd ? await gitRepoInfo(cwd) : { error: 'no working directory' }
  if (info.root !== undefined) return resolveGitContext({ request, repoPresent: true })
  if (cwd === undefined || !hasCwd) return resolveGitContext({ request, repoPresent: false })
  const initialized = resolveGitContext({ request, repoPresent: false, initialized: false })
  if (initialized.mode !== 'create') return initialized
  const init = await initGitRepository(cwd)
  return resolveGitContext({ request, repoPresent: init.ok, initialized: init.ok })
}
