/** Skill authoring operations: upsert, URL import (quarantine), approve and delete. */
import type { SkillRecord } from '../core/types.ts'
import type { SkillUpsertInput } from './skill-store-types.ts'
import type { ImportSkillRequest, UpsertSkillRequest } from '../core/protocol.ts'
import { badRequest, notFound } from './errors.ts'
import { errorMessage } from './service-helpers.ts'
import type { StateStore } from './store.ts'

function assertStringArray(value: unknown, message: string): void {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) throw badRequest(message)
}

function parseSkillUrl(input: ImportSkillRequest): URL {
  if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
  if (typeof input.url !== 'string' || input.url.trim() === '') throw badRequest('URL is required.')
  let url: URL
  try {
    url = new URL(input.url.trim())
  } catch {
    throw badRequest('URL is not valid.')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw badRequest('Only http(s) URLs can be imported.')
  return url
}

async function fetchSkillSource(url: URL): Promise<Response> {
  try {
    return await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: { accept: 'text/markdown, text/plain;q=0.9, */*;q=0.1' },
      signal: AbortSignal.timeout(15_000),
    })
  } catch (error) {
    throw badRequest('Could not fetch skill URL: ' + errorMessage(error))
  }
}

function validateSkillHeaders(response: Response): void {
  if (!response.ok) throw badRequest('Skill URL returned HTTP ' + String(response.status) + '.')
  const declaredLength = Number(response.headers.get('content-length') ?? '')
  if (Number.isFinite(declaredLength) && declaredLength > 250_000) throw badRequest('Imported skill exceeds 250000 bytes (content-length).')
  const contentType = response.headers.get('content-type') ?? ''
  // Many raw-file hosts (including simple static servers) serve .md as
  // application/octet-stream; accept that only if the body is actually text.
  if (contentType !== '' && !/(text\/|markdown|plain|octet-stream)/i.test(contentType)) {
    throw badRequest('URL did not return text (content-type: ' + contentType + '). Use a raw SKILL.md or README URL.')
  }
}

async function readSkillBody(response: Response): Promise<string> {
  let raw: string
  try {
    raw = await response.text()
  } catch (error) {
    throw badRequest('Could not read skill body: ' + errorMessage(error))
  }
  if (raw.length > 250_000) throw badRequest('Imported skill exceeds 250000 characters.')
  if (raw.includes('\u0000')) throw badRequest('URL returned binary data, not a text SKILL.md.')
  if (/<html[\s>]|<!doctype html/i.test(raw.slice(0, 4096))) throw badRequest('URL returned HTML, not a raw SKILL.md/README file. Use the raw file URL.')
  return raw
}

function requireMutableSkill(store: StateStore, skillId: string): SkillRecord {
  if (typeof skillId !== 'string' || skillId.trim() === '') throw badRequest('skillId is required.')
  const skill = store.getSkill(skillId.trim())
  if (!skill) throw notFound('Unknown skill: ' + skillId)
  if (skill.builtin === true || skill.source === 'builtin') throw badRequest('Built-in skills are read-only.')
  return skill
}

function optionalTrimmed(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function validateUpsertText(input: UpsertSkillRequest): void {
  if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
  if (typeof input.name !== 'string' || input.name.trim() === '') throw badRequest('Skill name is required.')
  if (typeof input.content !== 'string' || input.content.trim() === '') throw badRequest('Skill content is required.')
}

function validateUpsertMeta(input: UpsertSkillRequest): void {
  if (input.description !== undefined && typeof input.description !== 'string') throw badRequest('Skill description must be a string.')
  if (input.roles !== undefined) assertStringArray(input.roles, 'Skill roles must be an array of role ids.')
  if (input.tags !== undefined) assertStringArray(input.tags, 'Skill tags must be an array of strings.')
}

function buildUpsertPayload(input: UpsertSkillRequest): SkillUpsertInput {
  const id = optionalTrimmed(input.id)
  const version = optionalTrimmed(input.version)
  const license = optionalTrimmed(input.license)
  return {
    ...(id !== undefined ? { id } : {}),
    name: input.name.trim(),
    description: typeof input.description === 'string' ? input.description.trim() : '',
    content: input.content,
    ...(input.roles !== undefined ? { roles: input.roles } : {}),
    ...(input.tags !== undefined ? { tags: input.tags } : {}),
    ...(version !== undefined ? { version } : {}),
    ...(license !== undefined ? { license } : {}),
  }
}

/** Validate and persist a user skill edit (omitted id creates a new skill). */
export async function upsertSkillOp(store: StateStore, input: UpsertSkillRequest): Promise<SkillRecord> {
  validateUpsertText(input)
  validateUpsertMeta(input)
  return store.upsertSkill(buildUpsertPayload(input))
}

/** Fetch a raw SKILL.md/README URL and import it into quarantine. */
export async function importSkillOp(store: StateStore, input: ImportSkillRequest): Promise<{ skill: SkillRecord; quarantine: boolean }> {
  const url = parseSkillUrl(input)
  const response = await fetchSkillSource(url)
  validateSkillHeaders(response)
  const raw = await readSkillBody(response)
  const imported = await store.importSkill({
    url: url.toString(),
    raw,
    ...(input.roleIds !== undefined ? { roleIds: input.roleIds } : {}),
    ...(input.tags !== undefined ? { tags: input.tags } : {}),
    ...(input.activate !== undefined ? { activate: input.activate } : {}),
  })
  return { skill: imported.skill, quarantine: imported.quarantine }
}

/** Explicit owner approval of a user/imported skill after teamlead review. */
export async function approveSkillOp(store: StateStore, skillId: string): Promise<void> {
  const skill = requireMutableSkill(store, skillId)
  await store.setSkillTrust(skill.id, 'community')
}

/** Delete a user/imported skill; built-in skills are never removable. */
export async function deleteSkillOp(store: StateStore, skillId: string): Promise<void> {
  const skill = requireMutableSkill(store, skillId)
  const removed = await store.removeSkill(skill.id)
  if (!removed) throw notFound('Unknown skill: ' + skillId)
}
