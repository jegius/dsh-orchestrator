/** Skills URL import: form fields, validation, quarantine import call and result note. */
import { useState } from 'react'
import type { OrchestratorState, SkillRecord } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { describeError, parseTags } from './model.ts'
import { isHttpUrl, type SkillsNotify } from './skills-draft.ts'
import type { Translate } from './strings.ts'

export interface ImportResult {
  name: string
  quarantine: boolean
}

export interface SkillsImportInput {
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: SkillsNotify
  onImported: (skill: SkillRecord) => void
}

export interface SkillsImportState {
  importUrl: string
  importTags: string
  importing: boolean
  importError: string | null
  importResult: ImportResult | null
  changeImportUrl: (value: string) => void
  changeImportTags: (value: string) => void
  submitImport: () => Promise<void>
  clearImportResult: () => void
}

export function useSkillsImport({ client, t, onSnapshot, notify, onImported }: SkillsImportInput): SkillsImportState {
  const [importUrl, setImportUrl] = useState('')
  const [importTags, setImportTags] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importResult, setImportResult] = useState<ImportResult | null>(null)

  const changeImportUrl = (value: string): void => {
    setImportUrl(value)
    if (importError !== null) setImportError(null)
  }

  const changeImportTags = (value: string): void => {
    setImportTags(value)
  }

  const clearImportResult = (): void => {
    setImportResult(null)
  }

  const submitImport = async (): Promise<void> => {
    if (importing) return
    const url = importUrl.trim()
    if (!isHttpUrl(url)) {
      setImportError(t('skills.importUrlRequired'))
      return
    }
    setImporting(true)
    setImportError(null)
    setImportResult(null)
    try {
      const tags = parseTags(importTags)
      const result = await client.importSkill({
        url,
        ...(tags.length > 0 ? { tags } : {}),
        // Never auto-activate: imported instructions are untrusted until a human confirms them.
        activate: false,
      })
      onImported(result.skill)
      setImportUrl('')
      setImportTags('')
      setImportResult({ name: result.skill.name, quarantine: result.quarantine })
      setImportError(null)
      onSnapshot(result.state)
      notify(result.quarantine ? 'info' : 'success', t('skills.imported', { name: result.skill.name }))
    } catch (err: unknown) {
      const text = t('skills.importError', { message: describeError(t, err) })
      setImportError(text)
      notify('error', text)
    } finally {
      setImporting(false)
    }
  }

  return {
    importUrl,
    importTags,
    importing,
    importError,
    importResult,
    changeImportUrl,
    changeImportTags,
    submitImport,
    clearImportResult,
  }
}
