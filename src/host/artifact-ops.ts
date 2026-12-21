/** Final artifact viewer operations: read a bundle file and open it in the configured editor. */
import type { EditorChoice } from '../core/types.ts'
import type { ArtifactOpenRequest, ArtifactOpenResponse, ArtifactReadRequest, ArtifactReadResponse } from '../core/protocol.ts'
import { ensureArtifactBundle, readBundleFile, type ArtifactBundle } from './artifact-bundle.ts'
import { defaultArtifactFile } from '../core/artifact-kinds.ts'
import { OrchestratorError, badRequest, notFound } from './errors.ts'
import { errorMessage, execFileAsync, resolveEditorApp } from './service-helpers.ts'
import type { StateStore } from './store.ts'

function requireOptionalFile(file: unknown): void {
  if (typeof file !== 'string' || file.trim() === '') throw badRequest('file must be a non-empty string.')
}

function requireReadRunId(input: ArtifactReadRequest): string {
  if (input === null || typeof input !== 'object') throw badRequest('runId is required.')
  if (typeof input.runId !== 'string' || input.runId.trim() === '') throw badRequest('runId is required.')
  return input.runId
}

function artifactReadError(reason: 'not_found' | 'outside' | 'binary' | 'invalid', requested: string): OrchestratorError {
  if (reason === 'not_found') return notFound('Artifact file not found: ' + requested)
  if (reason === 'binary') return badRequest('Artifact file is binary, not a text/README file.')
  return badRequest('Invalid artifact file path.')
}

/** Read README or another text file of the final artifact (falls back to artifact text). */
export async function readArtifactOp(store: StateStore, input: ArtifactReadRequest): Promise<ArtifactReadResponse> {
  const runId = requireReadRunId(input)
  const run = store.getRun(runId)
  if (!run) throw notFound('Unknown run: ' + runId)
  if (run.artifact === undefined) throw badRequest('Run has no final artifact yet.')
  if (input.file !== undefined) requireOptionalFile(input.file)
  const bundle = await ensureArtifactBundle(store.getRootDir(), run)
  const requested = input.file ?? defaultArtifactFile(bundle.files, run) ?? bundle.mainFile
  const result = await readBundleFile(bundle, requested)
  if (!result.ok) throw artifactReadError(result.reason, requested)
  const file = result.file
  return {
    runId: run.id, title: file.title, kind: file.kind, file: file.rel, content: file.content, truncated: file.truncated,
    files: bundle.files, revisions: run.artifactRevisions ?? [], root: bundle.root, rootName: bundle.rootName, mainFile: bundle.mainFile, tree: bundle.tree,
  }
}

function requireOpenRunId(input: ArtifactOpenRequest): string {
  if (input === null || typeof input !== 'object') throw badRequest('runId is required.')
  if (typeof input.runId !== 'string' || input.runId.trim() === '') throw badRequest('runId is required.')
  return input.runId
}

function resolveOpenEditor(store: StateStore, input: ArtifactOpenRequest): EditorChoice {
  const editor: EditorChoice = input.editor ?? store.getSettings().editor.default
  if (editor !== 'vscode' && editor !== 'idea') throw badRequest('editor must be vscode or idea.')
  return editor
}

async function resolveOpenTarget(bundle: ArtifactBundle, file: string | undefined): Promise<string> {
  if (file === undefined) return bundle.root
  const result = await readBundleFile(bundle, file)
  if (!result.ok) throw notFound('Artifact file not found: ' + file)
  return result.file.abs
}

async function launchEditor(app: string, target: string): Promise<void> {
  try {
    await execFileAsync('open', ['-a', app, target], { timeout: 5_000 })
  } catch (error) {
    throw new OrchestratorError('internal', 'Could not open ' + app + ': ' + errorMessage(error), 500)
  }
}

/** Open the artifact README/file in VS Code or IntelliJ IDEA (default from settings). */
export async function openArtifactOp(store: StateStore, input: ArtifactOpenRequest): Promise<ArtifactOpenResponse> {
  const runId = requireOpenRunId(input)
  const run = store.getRun(runId)
  if (!run) throw notFound('Unknown run: ' + runId)
  const artifact = run.artifact
  if (!artifact) throw badRequest('Run has no final artifact yet.')
  const editor = resolveOpenEditor(store, input)
  if (input.file !== undefined) requireOptionalFile(input.file)
  const app = resolveEditorApp(editor)
  if (app === undefined) {
    throw badRequest('Editor ' + editor + ' was not found in /Applications or ~/Applications. Install it or choose another default editor in Settings.')
  }
  const bundle = await ensureArtifactBundle(store.getRootDir(), run)
  const target = await resolveOpenTarget(bundle, input.file)
  if (input.dryRun === true) return { runId: run.id, editor, app, path: target, opened: false, materialized: true }
  await launchEditor(app, target)
  return { runId: run.id, editor, app, path: target, opened: true, materialized: true }
}
