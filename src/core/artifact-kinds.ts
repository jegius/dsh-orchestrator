/** Classify artifact bundle files into display modes: standalone code output, project hierarchy+code, or docs/markdown. */
import type { Run, Task } from '../core/types.ts'

export type ArtifactViewMode = 'code' | 'project' | 'docs'

export interface ArtifactKindInfo {
  mode: ArtifactViewMode
  /** All code files in the bundle (without leading files/). */
  codeFiles: string[]
  /** Non-test production/solution code files (the deliverable). */
  deliverableCode: string[]
  /** Test/spec code files. */
  testCode: string[]
  manifestFiles: string[]
  markdownFiles: string[]
  /** Project/source files to show in the hierarchy (code + manifests + tests). */
  projectFiles: string[]
  /** Preferred file to open first for code/project modes. */
  mainCodeFile: string | undefined
}

const CODE_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|kts|cs|cpp|cc|cxx|c|h|hpp|php|swift|scala|sh|bash|sql)$/i
const MANIFEST_NAMES = new Set(['package.json', 'tsconfig.json', 'jsconfig.json', 'pyproject.toml', 'requirements.txt', 'go.mod', 'cargo.toml', 'pom.xml', 'build.gradle', 'composer.json', 'gemfile', 'makefile', 'dockerfile'])
const TEST_DIR_RE = /^(?:test|tests|__tests__|spec|specs|e2e|fixtures)\//i
const TEST_FILE_RE = /(?:^|\/)[^/]+\.(?:test|spec)\.[^/]+$/i
const TOOLING_DIR_RE = /^(?:scripts|tools|ci)\//i
const DOC_STAGES = new Set(['planning', 'analysis', 'architecture', 'lead_review', 'research', 'synthesis', 'review'])

export function normalizeArtifactPath(file: string): string {
  return file.replace(/\\/g, '/').replace(/^\.?\/+/, '').trim()
}

/** Path relative to the bundle's files/ directory (source paths keep their project layout). */
export function sourcePathOf(file: string): string {
  const normalized = normalizeArtifactPath(file)
  return normalized.startsWith('files/') ? normalized.slice('files/'.length) : normalized
}

export function isMarkdownFile(file: string): boolean {
  return /\.(?:md|markdown|mdx)$/i.test(file)
}

export function isCodeFile(file: string): boolean {
  return CODE_RE.test(file) && !isManifestPath(file)
}

export function isManifestPath(file: string): boolean {
  const rel = sourcePathOf(file)
  const name = (rel.split('/').at(-1) ?? '').toLowerCase()
  return MANIFEST_NAMES.has(name) || (/\.(?:gradle|toml|xml|properties|yaml|yml|env|ini|conf)$/i.test(name) && !/\.(?:lock|map)$/i.test(name))
}

/** Code or config/manifest file that gets syntax highlighting and a code-style viewer. */
export function isHighlightedArtifactFile(file: string): boolean {
  return isCodeFile(file) || isManifestPath(file)
}

export function isTestPath(file: string): boolean {
  const rel = sourcePathOf(file)
  return TEST_DIR_RE.test(rel) || TEST_FILE_RE.test(rel)
}

export function isToolingPath(file: string): boolean {
  return TOOLING_DIR_RE.test(sourcePathOf(file))
}

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b))
}

function projectContext(run: Pick<Run, 'playbookId' | 'delivery'> | undefined): boolean {
  if (run === undefined) return false
  if ((run.delivery?.prs.length ?? 0) > 0) return true
  return run.playbookId === 'bugfix' || run.playbookId === 'fullstack'
}

function artifactMode(input: { primary: readonly string[]; manifestFiles: readonly string[]; deliverableCode: readonly string[]; testCode: readonly string[]; run?: Pick<Run, 'playbookId' | 'delivery'> | undefined }): ArtifactViewMode {
  const { primary, manifestFiles, deliverableCode, testCode, run } = input
  if (primary.length === 0 && manifestFiles.length === 0) return 'docs'
  const simple = primary.length === 1 && manifestFiles.length === 0 && !projectContext(run) && !(testCode.length > 0 && deliverableCode.length === 0)
  return simple ? 'code' : 'project'
}

/** Classify bundle files (e.g. ['README.md', 'files/server/solution.js', 'files/test/oracle.js']). */
export function classifyArtifact(files: readonly string[], run?: Pick<Run, 'playbookId' | 'delivery'>): ArtifactKindInfo {
  const sources = uniqueSorted(files.map(sourcePathOf))
  const codeFiles = sources.filter(isCodeFile)
  const manifestFiles = sources.filter(isManifestPath)
  const markdownFiles = sources.filter(isMarkdownFile)
  const deliverableCode = codeFiles.filter(file => !isTestPath(file) && !isToolingPath(file))
  const testCode = codeFiles.filter(isTestPath)
  const projectFiles = uniqueSorted([...codeFiles, ...manifestFiles])
  const primary = deliverableCode.length > 0 ? deliverableCode : codeFiles
  const mode = artifactMode({ primary, manifestFiles, deliverableCode, testCode, ...(run !== undefined ? { run } : {}) })
  const preferred = deliverableCode[0] ?? codeFiles[0] ?? manifestFiles[0]
  return {
    mode,
    codeFiles,
    deliverableCode,
    testCode,
    manifestFiles,
    markdownFiles,
    projectFiles,
    mainCodeFile: preferred,
  }
}

/** Files belonging to a task: explicitly listed artifact files plus bundle files under its write scopes. */
export function taskBundleFiles(bundleFiles: readonly string[], task: Task): string[] {
  const explicit = new Set((task.artifact?.files ?? []).map(sourcePathOf))
  const scopes = task.writeScopes.map(scope => normalizeArtifactPath(scope).replace(/\/+$/, '')).filter(scope => scope !== '' && scope !== '.')
  const matched = bundleFiles.filter(file => {
    const rel = sourcePathOf(file)
    if (explicit.has(rel)) return true
    return scopes.some(scope => rel === scope || rel.startsWith(scope + '/'))
  })
  return uniqueSorted(matched)
}

/** A task with a doc-only role/stage keeps markdown as its primary artifact even if scope files exist. */
export function isDocTask(task: Pick<Task, 'stage' | 'roleId'>): boolean {
  return DOC_STAGES.has(task.stage) || task.roleId === 'teamlead' || task.roleId === 'system-analyst' || task.roleId === 'solution-architect'
}

/** The file to open for a mode: code solution for code, main code file for project, README/artifact doc for docs. */
export function defaultFileFor(mode: ArtifactViewMode, files: readonly string[], kind?: ArtifactKindInfo): string | undefined {
  const info = kind ?? classifyArtifact(files)
  if (mode !== 'docs' && info.mainCodeFile !== undefined) {
    const match = files.find(file => sourcePathOf(file) === info.mainCodeFile)
    if (match !== undefined) return match
    return 'files/' + info.mainCodeFile
  }
  return files.find(file => /^readme\.md$/i.test(sourcePathOf(file))) ?? files.find(isMarkdownFile) ?? files[0]
}

/** Default file to open for the final artifact: main code file for code/project, README for docs. */
export function defaultArtifactFile(files: readonly string[], run?: Pick<Run, 'playbookId' | 'delivery'>): string | undefined {
  const kind = classifyArtifact(files, run)
  return defaultFileFor(kind.mode, files, kind)
}
