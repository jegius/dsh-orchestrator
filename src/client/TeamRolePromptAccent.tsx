/** Role card system prompt and accent swatches. */
import type { CSSProperties, ReactElement } from 'react'
import { ACCENTS, accentNameKey } from './model.ts'
import type { RoleDraft } from './role-draft.ts'
import type { Translate } from './strings.ts'

export interface TeamRolePromptAccentProps {
  draft: RoleDraft
  t: Translate
  onEdit: (patch: Partial<RoleDraft>) => void
}

export function TeamRolePromptAccent({ draft, t, onEdit }: TeamRolePromptAccentProps): ReactElement {
  return (
    <>
      <label className="orch-field orch-prompt-field">
        <span className="orch-label">{t('team.systemPrompt')}</span>
        <textarea
          className="orch-textarea"
          rows={5}
          value={draft.systemPrompt}
          onChange={event => { onEdit({ systemPrompt: event.target.value }) }}
          spellCheck={false}
        />
        <span className="orch-hint">{t('team.systemPromptHint')}</span>
      </label>

      <div className="orch-field">
        <span className="orch-label">{t('team.accent')}</span>
        <div className="orch-accent-swatches" role="group" aria-label={t('team.accent')}>
          {ACCENTS.map(entry => {
            const name = t(accentNameKey(entry.id))
            return (
              <button
                key={entry.id}
                type="button"
                className="orch-swatch"
                style={{ '--swatch': entry.color } as CSSProperties}
                aria-pressed={draft.accent === entry.id}
                aria-label={t('team.accentAria', { name })}
                title={name}
                onClick={() => { onEdit({ accent: entry.id }) }}
              />
            )
          })}
        </div>
      </div>
    </>
  )
}
