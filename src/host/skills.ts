/**
 * Built-in skill loading and SKILL.md frontmatter parsing.
 *
 * Built-in skills are curated SKILL.md files under the package's skills/
 * directory. User skills and imported skills live in the orchestrator state
 * directory; they are merged by id in StateStore.
 */
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { RoleId, SkillRecord, SkillTrust } from '../core/types.ts'

export interface ParsedSkillMarkdown {
  meta: Record<string, string | string[]>
  body: string
}

const FRONTMATTER_KEYS = new Set([
  'name', 'description', 'version', 'roles', 'tags', 'source', 'trust',
  'license', 'id', 'author',
])

/** Parse the small YAML subset used by built-in SKILL.md frontmatter. */
export function parseSkillMarkdown(raw: string): ParsedSkillMarkdown {
  const text = raw.replace(/^\uFEFF/, '')
  if (!text.startsWith('---')) return { meta: {}, body: text.trim() }
  const end = text.indexOf('\n---', 3)
  if (end === -1) return { meta: {}, body: text.trim() }
  const header = text.slice(3, end).trim()
  const body = text.slice(end + 4).replace(/^\r?\n/, '').trim()
  const meta: Record<string, string | string[]> = {}
  for (const line of header.split(/\r?\n/)) {
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line.trim())
    if (!match) continue
    const key = match[1]!
    if (!FRONTMATTER_KEYS.has(key)) continue
    let value = match[2]!.trim()
    if (value.startsWith('[') && value.endsWith(']')) {
      meta[key] = value.slice(1, -1).split(',').map(part => unquote(part.trim())).filter(Boolean)
    } else {
      meta[key] = unquote(value)
    }
  }
  return { meta, body }
}

function unquote(value: string): string {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1)
  }
  return value
}

export function skillHash(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

function asString(value: string | string[] | undefined, fallback = ''): string {
  if (Array.isArray(value)) return value[0] ?? fallback
  return value ?? fallback
}

function asList(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value
  if (typeof value === 'string' && value.length > 0) return value.split(',').map(v => v.trim()).filter(Boolean)
  return []
}

function normalizeTrust(raw: string | undefined): SkillTrust {
  return raw === 'curated' || raw === 'community' || raw === 'unverified' || raw === 'quarantined'
    ? raw
    : 'unverified'
}

/** Convert one parsed SKILL.md into a SkillRecord. */
export function skillFromMarkdown(id: string, raw: string, fallback: Partial<SkillRecord> = {}): SkillRecord {
  const { meta, body } = parseSkillMarkdown(raw)
  const name = asString(meta['name'], fallback.name ?? id)
  const description = asString(meta['description'], fallback.description ?? '')
  const version = asString(meta['version'], fallback.version ?? '0.1.0')
  const roles = (asList(meta['roles']).length > 0 ? asList(meta['roles']) : (fallback.roles ?? [])) as RoleId[]
  const tags = asList(meta['tags']).length > 0 ? asList(meta['tags']) : (fallback.tags ?? [])
  const source = asString(meta['source']) === 'builtin' ? 'builtin' : (fallback.source ?? 'user')
  const trust = normalizeTrust(asString(meta['trust']) || fallback.trust || (source === 'builtin' ? 'curated' : 'community'))
  const license = asString(meta['license']) || fallback.license
  return {
    id,
    name,
    description,
    version,
    roles,
    tags,
    source,
    trust,
    ...(license !== undefined ? { license } : {}),
    hash: skillHash(body),
    ...(source === 'builtin' ? { builtin: true } : {}),
    ...(fallback.createdAt !== undefined ? { createdAt: fallback.createdAt } : {}),
    ...(fallback.updatedAt !== undefined ? { updatedAt: fallback.updatedAt } : {}),
    content: body,
  }
}

/** Load every skills/<id>/SKILL.md from the package. Missing directory is fine. */
export async function loadBuiltinSkills(skillsDir: string): Promise<SkillRecord[]> {
  let entries: string[]
  try {
    entries = await readdir(skillsDir)
  } catch {
    return []
  }
  const skills: SkillRecord[] = []
  for (const id of entries.sort()) {
    try {
      const raw = await readFile(join(skillsDir, id, 'SKILL.md'), 'utf8')
      skills.push(skillFromMarkdown(id, raw, { source: 'builtin', trust: 'curated', builtin: true }))
    } catch {
      // A directory without SKILL.md (e.g. README or quarantine) is not a skill.
    }
  }
  return skills
}

export function slugifySkillId(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return slug || 'skill'
}
