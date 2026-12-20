/** Skills intro header, new-skill action and URL import form. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface SkillsToolbarProps {
  t: Translate
  shown: number
  total: number
  importUrl: string
  importTags: string
  importing: boolean
  importError: string | null
  onNew: () => void
  onImportUrl: (value: string) => void
  onImportTags: (value: string) => void
  onImport: () => Promise<void>
}

export function SkillsToolbar(props: SkillsToolbarProps): ReactElement {
  const { t, shown, total, importUrl, importTags, importing, importError, onNew, onImportUrl, onImportTags, onImport } = props
  const urlInvalid = importError !== null
  return (
    <>
      <div className="orch-panel-intro">
        <div>
          <h1 className="orch-h1">{t('skills.title')}</h1>
          <p className="orch-sub">{t('skills.subtitle')}</p>
        </div>
        <div className="orch-panel-intro-actions">
          <span className="orch-chip"><Icon name="book" size={11} />{t('skills.count', { shown, total })}</span>
        </div>
      </div>

      <div className="orch-skills-toolbar">
        <button type="button" className="orch-btn orch-btn-primary" onClick={onNew}>
          <Icon name="plus" size={14} />
          {t('skills.new')}
        </button>
        <form
          className="orch-import-form"
          noValidate
          onSubmit={event => {
            event.preventDefault()
            void onImport()
          }}
        >
          <input
            className="orch-input"
            type="url"
            inputMode="url"
            value={importUrl}
            onChange={event => { onImportUrl(event.target.value) }}
            placeholder={t('skills.importPlaceholder')}
            aria-label={t('skills.importUrlAria')}
            aria-invalid={urlInvalid ? 'true' : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <input
            className="orch-input orch-import-tags"
            value={importTags}
            onChange={event => { onImportTags(event.target.value) }}
            placeholder={t('skills.importTagsPlaceholder')}
            aria-label={t('skills.importTags')}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="orch-btn orch-btn-secondary" disabled={importing}>
            <Icon name={importing ? 'rotate' : 'upload'} size={13} className={importing ? 'orch-spin' : undefined} />
            {importing ? t('skills.importing') : t('skills.importButton')}
          </button>
        </form>
      </div>
    </>
  )
}
