/** Skill Scout operations: candidate analysis, quarantine imports and the scout summary report. */
import type { Context } from '@deepseek-ai/cordis'
import type { RoleId } from '../core/types.ts'
import type { ModelCatalogResponse, SkillScoutCandidate, SkillScoutRequest } from '../core/protocol.ts'
import { badRequest } from './errors.ts'
import { createScoutAnalyst } from './llm-analyst.ts'
import { llmDirectoryOf } from './model-catalog.ts'
import { errorMessage } from './service-helpers.ts'
import { runSkillScout, type ScoutCandidate, type ScoutLlm, type ScoutResult } from './scout.ts'
import type { StateStore } from './store.ts'

export interface ScoutDeps {
  store: StateStore
  analyst: () => Promise<ScoutLlm | undefined>
}

export interface ScoutSkillsResult {
  query: string
  analysis: ScoutResult['analysis']
  candidates: SkillScoutCandidate[]
  imported: number
  report: string
}

interface ScoutProgress {
  imported: number
  candidates: SkillScoutCandidate[]
  existingUrls: Set<string>
}

interface ScoutProcessContext {
  store: StateStore
  limit: number
  progress: ScoutProgress
}

interface CandidateOutcome {
  status: SkillScoutCandidate['status']
  skillId?: string
  error?: string
}

function validateScoutInput(input: SkillScoutRequest): void {
  if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
  if (typeof input.query !== 'string' || input.query.trim().length < 3) throw badRequest('query must be at least 3 characters.')
  if (input.query.length > 240) throw badRequest('query must be at most 240 characters.')
}

function resolveScoutRoles(store: StateStore, input: SkillScoutRequest): RoleId[] {
  const knownRoles = new Set(store.getRoles().map(role => role.id))
  return Array.isArray(input.roles)
    ? input.roles.filter((role): role is RoleId => typeof role === 'string' && knownRoles.has(role))
    : []
}

function resolveScoutLimit(input: SkillScoutRequest): number {
  return typeof input.limit === 'number' && Number.isFinite(input.limit) ? Math.min(5, Math.max(1, Math.trunc(input.limit))) : 3
}

function toScoutCandidate(candidate: ScoutCandidate, outcome: CandidateOutcome): SkillScoutCandidate {
  return {
    url: candidate.url,
    repo: candidate.repo,
    name: candidate.name,
    description: candidate.description,
    stars: candidate.stars,
    score: Math.round(candidate.score * 100) / 100,
    why: candidate.why,
    tags: candidate.tags,
    roles: candidate.roles,
    status: outcome.status,
    ...(outcome.skillId !== undefined ? { skillId: outcome.skillId } : {}),
    ...(outcome.error !== undefined ? { error: outcome.error } : {}),
    ...(candidate.risk.length > 0 ? { risk: candidate.risk } : {}),
  }
}

async function classifyScoutCandidate(context: ScoutProcessContext, candidate: ScoutCandidate): Promise<CandidateOutcome> {
  // Import the best safe candidates up to the requested limit. If a top
  // candidate was already imported earlier, backfill from the next safe one.
  if (candidate.risk.length > 0) return { status: 'rejected' }
  if (context.progress.imported >= context.limit) return { status: 'skipped' }
  if (context.progress.existingUrls.has(candidate.url)) return { status: 'skipped', error: 'already imported' }
  try {
    const recorded = await context.store.importSkill({
      url: candidate.url,
      raw: candidate.raw,
      name: candidate.name,
      description: candidate.description,
      roleIds: candidate.roles,
      tags: candidate.tags,
    })
    context.progress.imported += 1
    context.progress.existingUrls.add(candidate.url)
    return { status: 'imported', skillId: recorded.skill.id }
  } catch (err) {
    return { status: 'error', error: errorMessage(err) }
  }
}

async function importScoutCandidates(context: ScoutProcessContext, candidates: readonly ScoutCandidate[], index: number): Promise<void> {
  const candidate = candidates[index]
  if (candidate === undefined) return
  const outcome = await classifyScoutCandidate(context, candidate)
  context.progress.candidates.push(toScoutCandidate(candidate, outcome))
  await importScoutCandidates(context, candidates, index + 1)
}

function scoutReport(result: ScoutResult, candidates: readonly SkillScoutCandidate[], imported: number): string {
  const rejected = candidates.filter(candidate => candidate.status === 'rejected').length
  return 'Skill Scout: ' + String(result.candidates.length) + ' candidate(s) found on GitHub; analysis=' + result.analysis +
    '; imported ' + String(imported) + ' into quarantine' + (rejected > 0 ? '; rejected ' + String(rejected) + ' by safety checks' : '') +
    (result.notes.length > 0 ? ' (' + result.notes.slice(0, 3).join('; ') + ')' : '')
}

/** Search the internet for skills, analyze candidates and import the best into quarantine. */
export async function scoutSkillsOp(deps: ScoutDeps, input: SkillScoutRequest): Promise<ScoutSkillsResult> {
  validateScoutInput(input)
  const roles = resolveScoutRoles(deps.store, input)
  const limit = resolveScoutLimit(input)
  const query = input.query.trim()
  const llm = await deps.analyst()
  const result = await runSkillScout({ query, roles, limit, ...(llm !== undefined ? { llm } : {}) })
  const existingUrls = new Set(deps.store.getSkills(true).map(skill => skill.sourceUrl).filter((url): url is string => typeof url === 'string'))
  const progress: ScoutProgress = { imported: 0, candidates: [], existingUrls }
  await importScoutCandidates({ store: deps.store, limit, progress }, result.candidates, 0)
  const report = scoutReport(result, progress.candidates, progress.imported)
  return { query, analysis: result.analysis, candidates: progress.candidates, imported: progress.imported, report }
}

/** Choose a reachable model for Skill Scout and revision planning (prefers the cheap fallback route). */
export async function scoutAnalystOp(ctx: Context, listModels: () => Promise<ModelCatalogResponse>): Promise<ScoutLlm | undefined> {
  const llm = llmDirectoryOf(ctx)
  const catalog = await listModels().catch(() => undefined)
  return createScoutAnalyst(llm, catalog)
}
