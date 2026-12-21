/**
 * Durable state store for DSH Orchestrator.
 *
 * Layout under stateDir:
 *   settings.json      merged settings
 *   roles.json         role overrides (full role snapshots)
 *   user-skills.json   user/imported skill records (overrides built-ins by id)
 *   runs/<runId>/run.json
 *   runs/<runId>/events.ndjson
 *
 * Writes are atomic (temp file + rename). Reads are forgiving: a corrupt run
 * file is skipped with a warning instead of failing plugin startup.
 */
import { createHash } from 'node:crypto'
import { mkdir, readdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type {
  OrchestratorSettings,
  RoleConfig,
  Run,
  RunId,
  SkillRecord,
  SkillTrust,
} from '../core/types.ts'
import { DEFAULT_SETTINGS, mergeSettings, type SettingsMergePatch } from '../core/settings.ts'
import { BUILTIN_ROLES, mergeRoleConfig, migrateRoleOverride } from '../core/roles.ts'
import { repairRunArtifact } from '../core/run-artifact.ts'
import { loadBuiltinSkills, skillFromMarkdown, skillHash, slugifySkillId } from './skills.ts'
import { atomicWrite, readJsonFile } from './store-fs.ts'
export { defaultStateDir, resolveStateDir } from './store-fs.ts'
import { roleSlugId } from '../core/role-design.ts'
import type { ImportedSkillInput, SkillUpsertInput } from './skill-store-types.ts'
export type { ImportedSkillInput, SkillUpsertInput } from './skill-store-types.ts'
export interface StoreOptions {
  rootDir: string
  packageRoot?: string
  builtinSkillsDir?: string
  /** Bootstrap settings used only when settings.json does not exist yet. */
  initialSettings?: Partial<OrchestratorSettings>
  now?: () => Date
  warn?: (message: string) => void
}
export interface StoreSnapshot {
  settings: OrchestratorSettings
  roles: RoleConfig[]
  skills: SkillRecord[]
  runs: Run[]
  activeRunId?: RunId
}
const MAX_RUNS = 24
const MAX_EVENT_FILE_BYTES = 4 * 1024 * 1024
export class StateStore {
  readonly rootDir: string
  readonly packageRoot: string
  readonly runsDir: string
  private readonly builtinSkillsDir: string
  private readonly initialSettings: Partial<OrchestratorSettings>
  private readonly now: () => Date
  private readonly warn: (message: string) => void

  private settings!: OrchestratorSettings
  private roles: RoleConfig[] = []
  private builtinSkills = new Map<string, SkillRecord>()
  private userSkills = new Map<string, SkillRecord>()
  private runs = new Map<RunId, Run>()
  private activeRunId?: RunId | undefined
  private initialized = false

  constructor(options: StoreOptions) {
    this.rootDir = resolve(options.rootDir)
    this.packageRoot = options.packageRoot ?? resolve(this.rootDir)
    this.runsDir = join(this.rootDir, 'runs')
    this.builtinSkillsDir = options.builtinSkillsDir ?? join(this.packageRoot, 'skills')
    this.initialSettings = options.initialSettings ?? {}
    this.now = options.now ?? (() => new Date())
    this.warn = options.warn ?? ((message) => { console.warn(`[dsh-orchestrator] ${message}`) })
  }

  async init(): Promise<void> {
    await mkdir(this.runsDir, { recursive: true })
    const savedSettings = await readJsonFile<Partial<OrchestratorSettings> | undefined>(join(this.rootDir, 'settings.json'), undefined)
    this.settings = mergeSettings(DEFAULT_SETTINGS, savedSettings ?? this.initialSettings)
    await this.loadRoles()
    await this.loadSkills()
    await this.loadRuns()
    await this.restoreActiveRunId()
    this.initialized = true
  }

  private assertInitialized(): void {
    if (!this.initialized) throw new Error('StateStore.init() has not completed')
  }

  private async loadRoles(): Promise<void> {
    const saved = await readJsonFile<RoleConfig[]>(join(this.rootDir, 'roles.json'), [])
    const byId = new Map<string, RoleConfig>()
    for (const role of BUILTIN_ROLES) byId.set(role.id, role)
    if (Array.isArray(saved)) {
      for (const override of saved) {
        if (!override || typeof override.id !== 'string') continue
        const base = byId.get(override.id)
        byId.set(override.id, base ? migrateRoleOverride(base, override) : override)
      }
    }
    this.roles = [...byId.values()]
  }

  private async loadSkills(): Promise<void> {
    this.builtinSkills = new Map()
    for (const skill of await loadBuiltinSkills(this.builtinSkillsDir)) {
      this.builtinSkills.set(skill.id, skill)
    }
    const saved = await readJsonFile<SkillRecord[]>(join(this.rootDir, 'user-skills.json'), [])
    this.userSkills = new Map()
    if (Array.isArray(saved)) {
      for (const skill of saved) {
        if (skill && typeof skill.id === 'string' && typeof skill.content === 'string') {
          this.userSkills.set(skill.id, skill)
        }
      }
    }
  }

  private async loadRuns(): Promise<void> {
    this.runs = new Map()
    let entries: string[]
    try {
      entries = await readdir(this.runsDir)
    } catch {
      return
    }
    const loaded: Run[] = []
    for (const entry of entries) {
      const run = await readJsonFile<Run | undefined>(join(this.runsDir, entry, 'run.json'), undefined)
      if (!run || typeof run.id !== 'string' || !Array.isArray(run.tasks)) {
        this.warn(`skipping unreadable run directory ${entry}`)
        continue
      }
      loaded.push(run)
    }
    loaded.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
    const kept = loaded.slice(0, MAX_RUNS)
    const repaired = kept.filter(run => repairRunArtifact(run))
    for (const run of kept) this.runs.set(run.id, run)
    await Promise.all(repaired.map(run => atomicWrite(join(this.runsDir, run.id, 'run.json'), JSON.stringify(run, null, 2))))
  }

  getSettings(): OrchestratorSettings {
    this.assertInitialized()
    return this.settings
  }

  getRoles(): RoleConfig[] {
    this.assertInitialized()
    return this.roles
  }

  getRole(roleId: string): RoleConfig | undefined {
    return this.roles.find(role => role.id === roleId)
  }

  getSkills(includeQuarantined = true): SkillRecord[] {
    this.assertInitialized()
    const merged = new Map<string, SkillRecord>()
    for (const [id, skill] of this.builtinSkills) merged.set(id, skill)
    for (const [id, skill] of this.userSkills) merged.set(id, skill)
    return [...merged.values()].filter(skill => includeQuarantined || skill.trust !== 'quarantined')
  }

  getSkill(skillId: string): SkillRecord | undefined {
    return this.userSkills.get(skillId) ?? this.builtinSkills.get(skillId)
  }

  getRuns(): Run[] {
    this.assertInitialized()
    return [...this.runs.values()].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
  }

  getRun(runId: string): Run | undefined {
    return this.runs.get(runId)
  }

  getRootDir(): string {
    return this.rootDir
  }

  getActiveRunId(): RunId | undefined {
    return this.activeRunId
  }

  async setActiveRun(runId: RunId | undefined): Promise<void> {
    this.activeRunId = runId
    await atomicWrite(join(this.rootDir, 'active-run.json'), JSON.stringify({ runId: runId ?? null }, null, 2))
  }

  async restoreActiveRunId(): Promise<void> {
    const saved = await readJsonFile<{ runId?: string | null }>(join(this.rootDir, 'active-run.json'), {})
    if (saved.runId && this.runs.has(saved.runId)) this.activeRunId = saved.runId
  }

  async updateSettings(patch: SettingsMergePatch | Partial<OrchestratorSettings>): Promise<OrchestratorSettings> {
    this.assertInitialized()
    this.settings = mergeSettings(this.settings, patch)
    await atomicWrite(join(this.rootDir, 'settings.json'), JSON.stringify(this.settings, null, 2))
    return this.settings
  }

  async updateRole(roleId: string, patch: Partial<RoleConfig>): Promise<RoleConfig> {
    this.assertInitialized()
    const index = this.roles.findIndex(role => role.id === roleId)
    if (index === -1) throw new Error(`Unknown role: ${roleId}`)
    const current = this.roles[index]!
    const next = mergeRoleConfig(current, { ...patch, id: roleId })
    next.updatedAt = this.now().toISOString()
    this.roles[index] = next
    await atomicWrite(join(this.rootDir, 'roles.json'), JSON.stringify(this.roles, null, 2))
    return next
  }

  /** Create a custom role and persist it; ids are slugged and made unique (built-ins are never overwritten). */
  async addRole(input: Omit<RoleConfig, 'id'>): Promise<RoleConfig> {
    this.assertInitialized()
    const base = roleSlugId(input.title)
    const taken = new Set(this.roles.map(role => role.id))
    let id = base
    let suffix = 2
    while (taken.has(id)) {
      id = base + '-' + String(suffix)
      suffix += 1
    }
    const role: RoleConfig = {
      ...input,
      id,
      model: { ...input.model },
      ...(input.fallbackModel !== undefined ? { fallbackModel: { ...input.fallbackModel } } : {}),
      skillIds: [...input.skillIds],
      ...(input.reviewSkillIds !== undefined ? { reviewSkillIds: [...input.reviewSkillIds] } : {}),
      ...(input.competencies !== undefined ? { competencies: [...input.competencies] } : {}),
      updatedAt: this.now().toISOString(),
    }
    this.roles.push(role)
    await atomicWrite(join(this.rootDir, 'roles.json'), JSON.stringify(this.roles, null, 2))
    return role
  }

  private async saveUserSkills(): Promise<void> {
    await atomicWrite(join(this.rootDir, 'user-skills.json'), JSON.stringify([...this.userSkills.values()], null, 2))
  }

  async upsertSkill(input: SkillUpsertInput): Promise<SkillRecord> {
    this.assertInitialized()
    const existing = input.id ? this.getSkill(input.id) : undefined
    const id = input.id ? slugifySkillId(input.id) : this.uniqueSkillId(input.name)
    const now = this.now().toISOString()
    const content = input.content.trim()
    if (content.length === 0) throw new Error('Skill content must not be empty')
    if (content.length > 120_000) throw new Error('Skill content exceeds 120000 characters')
    const current = input.id ? this.userSkills.get(input.id) ?? existing : undefined
    const record: SkillRecord = {
      id,
      name: input.name.trim() || current?.name || id,
      description: input.description.trim() || current?.description || '',
      version: input.version?.trim() || current?.version || '1.0.0',
      roles: (input.roles ?? current?.roles ?? []),
      tags: input.tags ?? current?.tags ?? [],
      source: current?.source === 'imported' ? 'imported' : 'user',
      // A user edit is explicit confirmation; imported skills become community on save.
      trust: current?.trust === 'quarantined' ? 'community' : (current?.trust ?? 'community'),
      ...(current?.sourceUrl ? { sourceUrl: current.sourceUrl } : {}),
      ...(input.license ?? current?.license ? { license: input.license ?? current?.license } : {}),
      hash: skillHash(content),
      builtin: false,
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
      content,
    }
    this.userSkills.set(id, record)
    await this.saveUserSkills()
    return record
  }

  async importSkill(input: ImportedSkillInput): Promise<{ skill: SkillRecord; quarantine: boolean; state?: never }> {
    this.assertInitialized()
    const content = input.raw.trim()
    if (content.length === 0) throw new Error('Imported skill is empty')
    if (content.length > 250_000) throw new Error('Imported skill exceeds 250000 characters')
    const parsed = skillFromMarkdown('pending', content, { source: 'imported', trust: 'unverified' })
    const baseName = input.name?.trim() || parsed.name || 'imported-skill'
    const id = this.uniqueSkillId(slugifySkillId(baseName))
    const now = this.now().toISOString()
    // Every URL import lands in quarantine. Activation requires an explicit
    // user edit/save through upsertSkill (or a future dedicated confirm action);
    // the legacy activate flag on the import request is intentionally ignored.
    const quarantine = true
    const record: SkillRecord = {
      ...parsed,
      id,
      name: baseName,
      description: input.description?.trim() || parsed.description || `Imported from ${input.url}`,
      roles: (input.roleIds && input.roleIds.length > 0 ? input.roleIds : parsed.roles),
      tags: [...new Set([...(input.tags ?? []), ...parsed.tags])],
      source: 'imported',
      sourceUrl: input.url,
      trust: quarantine ? 'quarantined' : 'community',
      builtin: false,
      createdAt: now,
      updatedAt: now,
      content,
    }
    this.userSkills.set(id, record)
    await this.saveUserSkills()
    return { skill: record, quarantine }
  }

  async setSkillTrust(skillId: string, trust: SkillTrust): Promise<SkillRecord> {
    const skill = this.getSkill(skillId)
    if (!skill) throw new Error(`Unknown skill: ${skillId}`)
    const next: SkillRecord = { ...skill, trust, updatedAt: this.now().toISOString() }
    this.userSkills.set(skillId, next)
    await this.saveUserSkills()
    return next
  }

  async removeSkill(skillId: string): Promise<boolean> {
    this.assertInitialized()
    if (!this.userSkills.has(skillId)) return false
    this.userSkills.delete(skillId)
    await this.saveUserSkills()
    return true
  }

  private uniqueSkillId(name: string): string {
    const base = slugifySkillId(name)
    let candidate = base
    let n = 2
    while (this.builtinSkills.has(candidate) || this.userSkills.has(candidate)) {
      candidate = `${base}-${n++}`
    }
    return candidate
  }

  async saveRun(run: Run): Promise<void> {
    this.assertInitialized()
    this.runs.set(run.id, run)
    // Keep memory and disk bounded; drop oldest terminal runs only.
    if (this.runs.size > MAX_RUNS) {
      const terminal = [...this.runs.values()]
        .filter(r => r.status === 'completed' || r.status === 'failed' || r.status === 'cancelled')
        .sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : 1))
      while (this.runs.size > MAX_RUNS && terminal.length > 0) {
        const victim = terminal.shift()!
        this.runs.delete(victim.id)
      }
    }
    const dir = join(this.runsDir, run.id)
    await atomicWrite(join(dir, 'run.json'), JSON.stringify(run, null, 2))
    const events = run.events.map(event => JSON.stringify(event)).join('\n') + (run.events.length > 0 ? '\n' : '')
    if (Buffer.byteLength(events, 'utf8') <= MAX_EVENT_FILE_BYTES) {
      await atomicWrite(join(dir, 'events.ndjson'), events)
    }
    this.activeRunId = run.id
    await this.setActiveRun(run.id)
  }

  /** Purge a run from memory and disk (used by explicit owner deletion). */
  async deleteRun(runId: string): Promise<Run | undefined> {
    this.assertInitialized()
    const run = this.runs.get(runId)
    if (run === undefined) return undefined
    this.runs.delete(runId)
    await rm(join(this.runsDir, runId), { recursive: true, force: true })
    if (this.activeRunId === runId) {
      const next = this.getRuns()[0]
      await this.setActiveRun(next?.id)
    }
    return run
  }

  async removeRun(runId: string): Promise<void> {
    this.runs.delete(runId)
    // Files stay for audit; the run simply leaves the active window.
    if (this.activeRunId === runId) {
      const next = this.getRuns()[0]
      await this.setActiveRun(next?.id)
    }
  }

  snapshot(): StoreSnapshot {
    this.assertInitialized()
    return {
      settings: this.settings,
      roles: this.roles,
      skills: this.getSkills(true),
      runs: this.getRuns(),
      ...(this.activeRunId !== undefined ? { activeRunId: this.activeRunId } : {}),
    }
  }
}
/** Helper to build a deterministic sample skill id for tests. */
export function testSkillId(name: string): string {
  return createHash('sha1').update(name).digest('hex').slice(0, 8)
}