/** Presentational artifact/evidence section: summary, content, files, links and evidence. */
import type { ReactElement } from 'react'
import { agentTraceCopy } from './agent-trace-strings.ts'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'
import { TraceMarkdown } from './TraceMarkdown.tsx'
import type {
  ArtifactContentModel,
  ArtifactLinkModel,
  ArtifactViewModel,
  EvidenceRowModel,
} from './task-artifact-model.ts'

export interface TaskArtifactSectionProps {
  artifact: ArtifactViewModel | undefined
  onToggleContent: () => void
  t: Translate
  lang: Lang
  title?: string
  onOpenFull?: () => void
}

function ArtifactContentBlock({ content, t, lang, onToggleContent }: { content: ArtifactContentModel; t: Translate; lang: Lang; onToggleContent: () => void }): ReactElement {
  return (
    <div className="orch-artifact-block">
      <div className="orch-artifact-label">{t('detail.artifactContent')}</div>
      <div className="orch-artifact-md" data-expanded={content.expanded ? 'true' : undefined}><TraceMarkdown text={content.text} copy={agentTraceCopy(lang)} ariaLabel={t('detail.artifactContent')} /></div>
      {content.toggleLabel !== undefined ? (
        <button type="button" className="orch-toggle-link" onClick={onToggleContent} aria-expanded={content.expanded}>
          <Icon name={content.toggleIcon} size={11} />
          {content.toggleLabel}
        </button>
      ) : null}
    </div>
  )
}

function ArtifactFileList({ files, t }: { files: readonly string[]; t: Translate }): ReactElement {
  return (
    <div className="orch-artifact-block">
      <div className="orch-artifact-label">{t('detail.artifactFiles')}</div>
      <ul className="orch-file-list">
        {files.map(file => (
          <li className="orch-file-item" key={file}><Icon name="file" size={11} /><span>{file}</span></li>
        ))}
      </ul>
    </div>
  )
}

function ArtifactLinkList({ links, t }: { links: readonly ArtifactLinkModel[]; t: Translate }): ReactElement {
  return (
    <div className="orch-artifact-block">
      <div className="orch-artifact-label">{t('detail.artifactLinks')}</div>
      <ul className="orch-link-list">
        {links.map(link => (
          <li className="orch-link-item" key={link.key}>
            <Icon name="link" size={11} />
            {link.href !== undefined ? (
              <a href={link.href} target="_blank" rel="noreferrer noopener">{link.text}</a>
            ) : (
              <span>{link.text}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function ArtifactEvidenceList({ rows, t }: { rows: readonly EvidenceRowModel[]; t: Translate }): ReactElement {
  return (
    <div className="orch-artifact-block">
      <div className="orch-artifact-label">{t('detail.evidence')}</div>
      <div className="orch-evidence">
        {rows.map(item => (
          <div className="orch-evidence-item" key={item.key}>
            <Icon name={item.icon} size={12} />
            <div className="orch-evidence-body">
              <div className="orch-evidence-label">
                <span>{item.label}</span>
                <span className="orch-tag">{item.kindLabel}</span>
                {item.result !== undefined ? (
                  <span className="orch-pill orch-pill-xs" data-tone={item.result.tone}>
                    <Icon name={item.result.icon} size={9} />
                    {item.result.label}
                  </span>
                ) : null}
              </div>
              <div className="orch-evidence-value">{item.value}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ArtifactBody({ artifact, t, lang, onToggleContent }: { artifact: ArtifactViewModel; t: Translate; lang: Lang; onToggleContent: () => void }): ReactElement {
  return (
    <div className="orch-artifact">
      {artifact.summary !== '' ? (
        <div className="orch-artifact-block">
          <div className="orch-artifact-label">{t('detail.artifactSummary')}</div>
          <div className="orch-artifact-md" data-expanded="true"><TraceMarkdown text={artifact.summary} copy={agentTraceCopy(lang)} ariaLabel={t('detail.artifactSummary')} /></div>
        </div>
      ) : null}
      {artifact.content !== undefined ? <ArtifactContentBlock content={artifact.content} t={t} lang={lang} onToggleContent={onToggleContent} /> : null}
      {artifact.files.length > 0 ? <ArtifactFileList files={artifact.files} t={t} /> : null}
      {artifact.links.length > 0 ? <ArtifactLinkList links={artifact.links} t={t} /> : null}
      {artifact.evidence.length > 0 ? <ArtifactEvidenceList rows={artifact.evidence} t={t} /> : null}
    </div>
  )
}

export function TaskArtifactSection({ artifact, onToggleContent, t, lang, title, onOpenFull }: TaskArtifactSectionProps): ReactElement {
  const heading = title ?? t('detail.artifact')
  return (
    <section className="orch-section" aria-label={heading}>
      <div className="orch-section-title">
        <Icon name="file" size={11} />
        {heading}
        {artifact?.demo === true ? (
          <span className="orch-pill orch-pill-xs" data-tone="violet">{t('detail.artifactDemo')}</span>
        ) : null}
      </div>
      {artifact === undefined ? (
        <div className="orch-artifact-empty">{t('detail.artifactEmpty')}</div>
      ) : (
        <>
          <ArtifactBody artifact={artifact} t={t} lang={lang} onToggleContent={onToggleContent} />
          {onOpenFull !== undefined ? (
            <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm orch-artifact-full-btn" onClick={onOpenFull}>
              <Icon name="eye" size={12} />{t('detail.openArtifact')}
            </button>
          ) : null}
        </>
      )}
    </section>
  )
}
