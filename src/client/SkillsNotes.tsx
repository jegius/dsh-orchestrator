/** Skills informational notes: import errors/results and the audit reminder. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'
import type { ImportResult } from './useSkillsImport.ts'

export interface SkillsImportNotesProps {
  t: Translate
  error: string | null
  result: ImportResult | null
}

export function SkillsImportNotes({ t, error, result }: SkillsImportNotesProps): ReactElement {
  return (
    <>
      {error !== null ? (
        <div className="orch-note" data-tone="danger" role="alert">
          <Icon name="alert" size={14} />
          <span>{error}</span>
        </div>
      ) : null}
      {result !== null ? (
        <div className="orch-note orch-import-result" data-tone={result.quarantine ? 'warn' : 'success'} role="status">
          <Icon name={result.quarantine ? 'lock' : 'check'} size={14} />
          <span>
            <strong>{t('skills.importSuccessTitle')}: {result.name}.</strong> {t('skills.importSuccessBody')}
          </span>
        </div>
      ) : null}
    </>
  )
}

export function SkillsAuditNote({ t }: { t: Translate }): ReactElement {
  return (
    <div className="orch-note" data-tone="info">
      <Icon name="shield" size={14} />
      <span><strong>{t('skills.auditTitle')}:</strong> {t('skills.audit')}</span>
    </div>
  )
}
