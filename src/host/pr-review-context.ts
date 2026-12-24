/** PR review context for artifact revisions: maps pull-requests/PR-XX-*.md comments to PR files/branches/diff. */
import type { ArtifactComment, Run } from '../core/types.ts'
import { clipText } from './service-helpers.ts'

const PR_DOC_RE = /^pull-requests\/(PR-\d+)(?:-[^/]+)?\.(?:md|diff)$/i

export function reviewedPrs(source: Run, comments: readonly ArtifactComment[]): NonNullable<Run['delivery']>['prs'] {
  const ids = new Set<string>()
  for (const comment of comments) {
    const match = comment.file === undefined ? null : PR_DOC_RE.exec(comment.file)
    if (match?.[1] !== undefined) ids.add(match[1])
  }
  return (source.delivery?.prs ?? []).filter(pr => ids.has(pr.id))
}

/** Context for comments anchored to pull-requests/PR-XX.md docs: which PR/files/diff the rework targets. */
export function prReviewLines(source: Run, comments: readonly ArtifactComment[]): string[] {
  const prs = reviewedPrs(source, comments)
  if (prs.length === 0) return []
  const lines = ['', 'Pull request review context (owner comments target PR diff/doc files under pull-requests/PR-XX-*.diff or .md):']
  for (const pr of prs) {
    lines.push('- ' + pr.id + ' "' + pr.title + '" (task ' + pr.taskKey + ', branch ' + pr.branch + ' → ' + pr.baseBranch + ', status ' + pr.status + ', files: ' + pr.files.map(file => file.path).join(', ') + ')')
    if (pr.diff.trim() !== '') lines.push('PR diff excerpt:', clipText(pr.diff.trim(), 3000))
  }
  const base = prs[0]?.baseBranch ?? 'main'
  const merged = prs.every(pr => pr.status === 'merged')
  lines.push(merged
    ? 'The reviewed PR(s) are already merged into ' + base + '; apply the comments to the current working tree (post-merge state) and deliver the rework as new PR(s)/commit without reverting accepted changes.'
    : 'Apply the comments to the working-tree files covered by these PRs; keep accepted changes intact and report each PR comment as addressed. The host delivers new PR(s)/commits for the rework.')
  return lines
}
