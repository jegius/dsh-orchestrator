/**
 * Response shape parsers for the browser transport. Extracted from api.ts so
 * the transport file stays small and new endpoints can add parsers here.
 */
import type { ArtifactTreeNode } from '../core/artifact-tree.ts'
import type { OrchestratorState } from '../core/types.ts'
import {
  type ArtifactOpenResponse,
  type ArtifactReadResponse,
  type ArtifactRevisionResponse,
  type ChatResponse,
  type ChatSessionDeleteResponse,
  type ChatSessionResponse,
  type CreateRunResponse,
  type ImportSkillResponse,
  type JevTestResponse,
  type ModelCatalogResponse,
  type RoleUpdateResponse,
  type SkillScoutResponse,
  type SkillUpsertResponse,
  type SettingsUpdateResponse,
} from '../core/protocol.ts'
import { OrchestratorApiError } from './api-errors.ts'

export function invalidResponse(what: string): OrchestratorApiError {
  return new OrchestratorApiError('invalid_response', `The host returned an unexpected response (${what}).`, 0)
}

export function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw invalidResponse(what)
  return value as Record<string, unknown>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function requireArray(record: Record<string, unknown>, key: string, what: string): unknown[] {
  const value = record[key]
  if (!Array.isArray(value)) throw invalidResponse(what)
  return value
}

function assertRunShapes(runs: unknown[], what: string): void {
  for (const run of runs) {
    const r = asRecord(run, `${what}.runs[]`)
    if (typeof r['id'] !== 'string' || typeof r['status'] !== 'string' || !Array.isArray(r['tasks'])) {
      throw invalidResponse(`${what}.runs[].shape`)
    }
  }
}

export function requireState(value: unknown, what: string): OrchestratorState {
  const record = asRecord(value, what)
  if (typeof record['revision'] !== 'number') throw invalidResponse(`${what}.revision`)
  const runs = requireArray(record, 'runs', `${what}.runs`)
  requireArray(record, 'roles', `${what}.roles`)
  requireArray(record, 'skills', `${what}.skills`)
  requireArray(record, 'playbooks', `${what}.playbooks`)
  if (!isRecord(record['settings'])) throw invalidResponse(`${what}.settings`)
  if (!isRecord(record['jev'])) throw invalidResponse(`${what}.jev`)
  assertRunShapes(runs, what)
  return record as unknown as OrchestratorState
}

export function requireEntity(value: unknown, what: string): void {
  const record = asRecord(value, what)
  if (typeof record['id'] !== 'string') throw invalidResponse(`${what}.id`)
}

/** Validate GET /state. Exported for tests and the preview mock. */
export function parseStateResponse(value: unknown): OrchestratorState {
  return requireState(value, 'state')
}

export function parseRunResponse(value: unknown): CreateRunResponse {
  const record = asRecord(value, 'run response')
  const state = requireState(record['state'], 'run response.state')
  requireEntity(record['run'], 'run response.run')
  return { run: record['run'] as CreateRunResponse['run'], state }
}

export function parseRoleResponse(value: unknown): RoleUpdateResponse {
  const record = asRecord(value, 'role response')
  const state = requireState(record['state'], 'role response.state')
  requireEntity(record['role'], 'role response.role')
  return { role: record['role'] as RoleUpdateResponse['role'], state }
}

export function parseSkillResponse(value: unknown): SkillUpsertResponse {
  const record = asRecord(value, 'skill response')
  const state = requireState(record['state'], 'skill response.state')
  requireEntity(record['skill'], 'skill response.skill')
  return { skill: record['skill'] as SkillUpsertResponse['skill'], state }
}

export function parseImportResponse(value: unknown): ImportSkillResponse {
  const record = asRecord(value, 'import response')
  const state = requireState(record['state'], 'import response.state')
  requireEntity(record['skill'], 'import response.skill')
  if (typeof record['quarantine'] !== 'boolean') throw invalidResponse('import response.quarantine')
  return { skill: record['skill'] as ImportSkillResponse['skill'], quarantine: record['quarantine'], state }
}

export function parseChatResponse(value: unknown): ChatResponse {
  const record = asRecord(value, 'chat response')
  const state = requireState(record['state'], 'chat response.state')
  requireEntity(record['run'], 'chat response.run')
  requireEntity(record['turn'], 'chat response.turn')
  return { turn: record['turn'] as ChatResponse['turn'], run: record['run'] as ChatResponse['run'], state }
}

export function parseChatSessionDeleteResponse(value: unknown): ChatSessionDeleteResponse {
  const record = asRecord(value, 'chat session delete response')
  return { state: requireState(record['state'], 'chat session delete response.state') }
}

export function parseChatSessionResponse(value: unknown): ChatSessionResponse {
  const record = asRecord(value, 'chat session response')
  const state = requireState(record['state'], 'chat session response.state')
  const session = asRecord(record['session'], 'chat session response.session')
  if (typeof session['id'] !== 'string' || typeof session['title'] !== 'string' || typeof session['turnCount'] !== 'number') throw invalidResponse('chat session response.session')
  return { session: session as unknown as ChatSessionResponse['session'], state }
}

function assertArtifactReadShape(record: Record<string, unknown>): void {
  const shapeOk = typeof record['runId'] === 'string' && typeof record['title'] === 'string' && typeof record['content'] === 'string' && typeof record['truncated'] === 'boolean'
  if (!shapeOk) throw invalidResponse('artifact read response.shape')
  if (record['kind'] !== 'readme' && record['kind'] !== 'file' && record['kind'] !== 'artifact-text') throw invalidResponse('artifact read response.kind')
  if (!Array.isArray(record['files']) || !Array.isArray(record['revisions'])) throw invalidResponse('artifact read response.lists')
}

export function parseArtifactReadResponse(value: unknown): ArtifactReadResponse {
  const record = asRecord(value, 'artifact read response')
  assertArtifactReadShape(record)
  return {
    runId: record['runId'] as string,
    title: record['title'] as string,
    kind: record['kind'] as ArtifactReadResponse['kind'],
    ...(typeof record['file'] === 'string' ? { file: record['file'] } : {}),
    content: record['content'] as string,
    truncated: record['truncated'] as boolean,
    files: record['files'] as string[],
    revisions: record['revisions'] as ArtifactReadResponse['revisions'],
    ...(typeof record['root'] === 'string' ? { root: record['root'] } : {}),
    ...(typeof record['rootName'] === 'string' ? { rootName: record['rootName'] } : {}),
    ...(typeof record['mainFile'] === 'string' ? { mainFile: record['mainFile'] } : {}),
    ...(Array.isArray(record['tree']) ? { tree: record['tree'] as ArtifactTreeNode[] } : {}),
  }
}

export function parseArtifactOpenResponse(value: unknown): ArtifactOpenResponse {
  const record = asRecord(value, 'artifact open response')
  if (typeof record['runId'] !== 'string' || typeof record['editor'] !== 'string' || typeof record['app'] !== 'string' || typeof record['path'] !== 'string' || typeof record['opened'] !== 'boolean' || typeof record['materialized'] !== 'boolean') {
    throw invalidResponse('artifact open response.shape')
  }
  return {
    runId: record['runId'],
    editor: record['editor'] as ArtifactOpenResponse['editor'],
    app: record['app'],
    path: record['path'],
    opened: record['opened'],
    materialized: record['materialized'],
  }
}

export function parseArtifactRevisionResponse(value: unknown): ArtifactRevisionResponse {
  const record = asRecord(value, 'artifact revision response')
  const state = requireState(record['state'], 'artifact revision response.state')
  requireEntity(record['run'], 'artifact revision response.run')
  requireEntity(record['sourceRun'], 'artifact revision response.sourceRun')
  requireEntity(record['revision'], 'artifact revision response.revision')
  return {
    revision: record['revision'] as ArtifactRevisionResponse['revision'],
    run: record['run'] as ArtifactRevisionResponse['run'],
    sourceRun: record['sourceRun'] as ArtifactRevisionResponse['sourceRun'],
    state,
  }
}

export function parseScoutResponse(value: unknown): SkillScoutResponse {
  const record = asRecord(value, 'scout response')
  const state = requireState(record['state'], 'scout response.state')
  if (typeof record['query'] !== 'string' || typeof record['report'] !== 'string' || typeof record['imported'] !== 'number') {
    throw invalidResponse('scout response.shape')
  }
  if (record['analysis'] !== 'llm' && record['analysis'] !== 'heuristic') throw invalidResponse('scout response.analysis')
  if (!Array.isArray(record['candidates'])) throw invalidResponse('scout response.candidates')
  return {
    query: record['query'],
    analysis: record['analysis'],
    candidates: record['candidates'] as SkillScoutResponse['candidates'],
    imported: record['imported'],
    report: record['report'],
    state,
  }
}

export function parseSettingsResponse(value: unknown): SettingsUpdateResponse {
  const record = asRecord(value, 'settings response')
  return { state: requireState(record['state'], 'settings response.state') }
}

export function parseJevTestResponse(value: unknown): JevTestResponse {
  const record = asRecord(value, 'jev test response')
  const state = requireState(record['state'], 'jev test response.state')
  const status = asRecord(record['status'], 'jev test response.status')
  if (typeof status['reachable'] !== 'boolean' || typeof status['mode'] !== 'string') {
    throw invalidResponse('jev test response.status.shape')
  }
  return { status: record['status'] as JevTestResponse['status'], state }
}

export function parseModelCatalog(value: unknown): ModelCatalogResponse {
  const record = asRecord(value, 'models response')
  if (!Array.isArray(record['providers'])) throw invalidResponse('models response.providers')
  const providers = record['providers'].map((entry, index) => {
    const provider = asRecord(entry, `models response.providers[${String(index)}]`)
    if (typeof provider['id'] !== 'string' || typeof provider['name'] !== 'string' || !Array.isArray(provider['models'])) {
      throw invalidResponse(`models response.providers[${String(index)}].shape`)
    }
    const models = provider['models'].map((model, modelIndex) => {
      const item = asRecord(model, `models response.providers[${String(index)}].models[${String(modelIndex)}]`)
      if (typeof item['provider'] !== 'string' || typeof item['id'] !== 'string' || typeof item['name'] !== 'string') {
        throw invalidResponse(`models response.providers[${String(index)}].models[${String(modelIndex)}].shape`)
      }
      return item as unknown as ModelCatalogResponse['providers'][number]['models'][number]
    })
    return { ...provider, models } as unknown as ModelCatalogResponse['providers'][number]
  })
  return {
    providers,
    fetchedAt: typeof record['fetchedAt'] === 'string' ? record['fetchedAt'] : new Date().toISOString(),
    ...(typeof record['detail'] === 'string' ? { detail: record['detail'] } : {}),
  }
}

