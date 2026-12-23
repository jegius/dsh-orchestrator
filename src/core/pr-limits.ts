/** Small-PR limit exemptions: lockfiles and deleted files do not count against the per-file changed-lines cap. */
import type { PullRequestFile } from './delivery.ts'

const LOCKFILES: ReadonlySet<string> = new Set([
  'pnpm-lock.yaml', 'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'bun.lock', 'bun.lockb',
  'Cargo.lock', 'poetry.lock', 'Pipfile.lock', 'composer.lock', 'Gemfile.lock', 'go.sum',
])

/** True when a file is exempt from the 300-changed-lines per-file cap (still counted for the 5-file PR cap). */
export function exemptFromPerFileLimit(file: Pick<PullRequestFile, 'path' | 'status'>): boolean {
  if (file.status === 'deleted') return true
  return LOCKFILES.has(file.path.split('/').pop() ?? '')
}

/** Drop only the per-file "changed lines exceeds" errors for exempt files; binary/file-count errors stay. */
export function filterLimitErrors(files: readonly PullRequestFile[], errors: readonly string[]): string[] {
  const exempt = files.filter(exemptFromPerFileLimit).map(file => file.path)
  return errors.filter(error => !(error.includes('changed lines exceeds') && exempt.some(path => error.startsWith(path + ':'))))
}
