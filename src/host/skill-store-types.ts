/** Input types for skill persistence (split out of store.ts to respect the size ratchet). */

export interface SkillUpsertInput {
  id?: string
  name: string
  description: string
  content: string
  roles?: string[]
  tags?: string[]
  version?: string
  license?: string
}

export interface ImportedSkillInput {
  url: string
  raw: string
  name?: string
  description?: string
  roleIds?: string[]
  tags?: string[]
  activate?: boolean
}

