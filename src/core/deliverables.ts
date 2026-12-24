/** Lead-chat deliverables: completed-task PRs and code written in task/final artifacts, with in-app review targets. */
import { isCodeFile } from './artifact-kinds.ts'
import { taskArtifactFilePath } from './artifact-paths.ts'
import { prDiffPath } from './pr-docs.ts'
import type { Run } from './types.ts'

export interface DeliverablePullRequest {
  id: string
  title: string
  status: string
  taskKey: string
  branch: string
  baseBranch: string
  files: string[]
  changedLines: number
  /** External PR page (GitHub/GitVerse) when the remote PR was opened. */
  reviewUrl?: string
  /** In-app review diff (pull-requests/PR-XX-*.diff) rendered line-numbered in the artifact viewer with line comments. */
  file: string
}

export interface DeliverableCode {
  key: string
  label: string
  /** Bundle file to open in the artifact viewer; undefined = run artifact default (auto code file). */
  file?: string | undefined
}

export interface RunDeliverables {
  pullRequests: DeliverablePullRequest[]
  code: DeliverableCode[]
}

const FENCE = String.fromCodePoint(96, 96, 96)
const CODE_LANG = /^(?:ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|kts|cs|cpp|cc|c|h|hpp|php|swift|scala|sh|bash|zsh|sql|json|yaml|yml|html|css|vue|svelte|xml|toml)\b/i
const CODE_HINT = /\b(?:function|const|let|class|def|import|export|return|interface|type|struct|func)\b|=>/

/** True when the text contains a fenced code block with a code language or code-like body. */
export function artifactHasCode(text: string | undefined): boolean {
  if (!text?.includes(FENCE)) return false
  const parts = text.split(FENCE)
  for (let index = 1; index < parts.length; index += 2) {
    const block = parts[index] ?? ''
    const newline = block.indexOf('\n')
    const header = (newline === -1 ? block : block.slice(0, newline)).trim()
    const body = newline === -1 ? '' : block.slice(newline + 1)
    if (CODE_LANG.test(header) || CODE_HINT.test(body)) return true
  }
  return false
}

function prIdNumber(id: string): number {
  const value = Number.parseInt(id.replace(/^PR-/, ''), 10)
  return Number.isFinite(value) ? value : 0
}

/** PRs and code deliverables that belong to COMPLETED tasks (stale PRs of stuck/retried tasks are hidden). */
export function runDeliverables(run: Run): RunDeliverables {
  const done = new Set(run.tasks.filter(task => task.status === 'done').map(task => task.id))
  const pullRequests: DeliverablePullRequest[] = (run.delivery?.prs ?? [])
    .filter(pr => done.has(pr.taskId) || pr.status === 'merged')
    .sort((a, b) => prIdNumber(a.id) - prIdNumber(b.id))
    .map(pr => ({
      id: pr.id, title: pr.title, status: pr.status, taskKey: pr.taskKey, branch: pr.branch, baseBranch: pr.baseBranch,
      files: pr.files.map(file => file.path), changedLines: pr.changedLines, file: prDiffPath(pr),
      ...(pr.reviewUrl !== undefined && pr.reviewUrl !== '' ? { reviewUrl: pr.reviewUrl } : {}),
    }))
  const withPr = new Set(pullRequests.map(pr => pr.taskKey))
  const code: DeliverableCode[] = []
  run.tasks.forEach((task, index) => {
    if (task.status !== 'done' || withPr.has(task.key)) return
    const content = task.artifact?.content
    const files = task.artifact?.files ?? []
    if (artifactHasCode(content) || files.some(file => isCodeFile(file))) {
      code.push({ key: task.key, label: task.title, file: taskArtifactFilePath(index, task.key) })
    }
  })
  if (code.length === 0 && run.artifact !== undefined) {
    const content = run.artifact.content
    const files = run.artifact.files ?? []
    if (artifactHasCode(content) || files.some(file => isCodeFile(file))) code.push({ key: 'artifact', label: 'artifact', file: undefined })
  }
  return { pullRequests, code }
}
