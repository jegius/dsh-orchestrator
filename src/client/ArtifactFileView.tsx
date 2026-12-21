/** Rendered artifact file view: Markdown viewer for .md, highlighted code/config for source/manifest files, plain text fallback. */
import type { ReactElement } from 'react'
import { agentTraceCopy } from './agent-trace-strings.ts'
import { isHighlightedArtifactFile, isMarkdownFile } from './artifact-kinds.ts'
import { artifactLanguageFor } from './artifact-language.ts'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'
import { TraceCodeBlock } from './TraceCodeBlock.tsx'
import { TraceMarkdown } from './TraceMarkdown.tsx'

export interface ArtifactFileViewProps {
  file: string
  content: string
  lang: Lang
  t: Translate
  truncated?: boolean | undefined
}

function fileName(file: string): string {
  return file.split('/').at(-1) ?? file
}

function FileMeta({ icon, label, file, truncated, t }: { icon: 'file' | 'code'; label: string; file: string; truncated?: boolean | undefined; t: Translate }): ReactElement {
  return (
    <div className="orch-artifact-file-meta">
      <Icon name={icon} size={11} />
      <span className="orch-artifact-viewer-label">{label}</span>
      <span className="orch-artifact-file-name" title={file}>{file}</span>
      {truncated === true ? <span className="orch-pill orch-pill-xs" data-tone="warn">{t('artifact.truncated')}</span> : null}
    </div>
  )
}

/** Markdown files render as Markdown (with highlighted fenced code); code files render as highlighted output with copy. */
export function ArtifactFileView({ file, content, lang, t, truncated }: ArtifactFileViewProps): ReactElement {
  const copy = agentTraceCopy(lang)
  if (isMarkdownFile(file)) {
    return (
      <div className="orch-artifact-rendered orch-artifact-markdown" data-file-kind="markdown" data-file={file}>
        <FileMeta icon="file" label={t('artifact.markdownViewer')} file={file} truncated={truncated} t={t} />
        <TraceMarkdown text={content} copy={copy} ariaLabel={t('artifact.markdownAria')} />
      </div>
    )
  }
  if (isHighlightedArtifactFile(file)) {
    return (
      <div className="orch-artifact-rendered orch-artifact-code" data-file-kind="code" data-file={file}>
        <FileMeta icon="code" label={t('artifact.codeOutput')} file={file} truncated={truncated} t={t} />
        <TraceCodeBlock text={content} language={artifactLanguageFor(file)} copy={copy} badge={fileName(file)} />
      </div>
    )
  }
  return (
    <div className="orch-artifact-rendered orch-artifact-plain" data-file-kind="text" data-file={file}>
      <FileMeta icon="file" label={t('artifact.plainViewer')} file={file} truncated={truncated} t={t} />
      <pre className="orch-artifact-plain-text">{content}</pre>
    </div>
  )
}
