/**
 * Pure view derivation for the inspector artifact section: summary, collapsible
 * content, files, external links and evidence rows.
 */
import type { Artifact, EvidenceItem } from '../core/types.ts'
import type { IconName } from './icons.tsx'
import type { StringKey, Translate } from './strings.ts'

const TEXT_PREVIEW_LIMIT = 420
const EXTERNAL_LINK_PATTERN = /^https?:\/\//i

const EVIDENCE_ICON: Record<EvidenceItem['kind'], IconName> = {
  command: 'terminal',
  file: 'file',
  url: 'link',
  quote: 'message',
  note: 'info',
}

export interface EvidenceResultModel {
  tone: 'success' | 'danger'
  icon: IconName
  label: string
}

export interface EvidenceRowModel {
  key: string
  icon: IconName
  label: string
  kindLabel: string
  value: string
  result: EvidenceResultModel | undefined
}

export interface ArtifactContentModel {
  text: string
  expanded: boolean
  toggleLabel: string | undefined
  toggleIcon: IconName
}

export interface ArtifactLinkModel {
  key: string
  text: string
  href: string | undefined
}

export interface ArtifactViewModel {
  demo: boolean
  summary: string
  content: ArtifactContentModel | undefined
  files: string[]
  links: ArtifactLinkModel[]
  evidence: EvidenceRowModel[]
}

function evidenceResult(passed: boolean | undefined, t: Translate): EvidenceResultModel | undefined {
  if (passed === true) return { tone: 'success', icon: 'check', label: t('detail.evidencePassed') }
  if (passed === false) return { tone: 'danger', icon: 'x', label: t('detail.evidenceFailed') }
  return undefined
}

function evidenceRows(evidence: readonly EvidenceItem[], t: Translate): EvidenceRowModel[] {
  return evidence.map((item, index) => ({
    key: `${item.label}-${String(index)}`,
    icon: EVIDENCE_ICON[item.kind],
    label: item.label,
    kindLabel: t(`detail.evidenceKind.${item.kind}` as StringKey),
    value: item.value,
    result: evidenceResult(item.passed, t),
  }))
}

function artifactLinks(links: readonly string[]): ArtifactLinkModel[] {
  return links.map(link => ({
    key: link,
    text: link,
    href: EXTERNAL_LINK_PATTERN.test(link) ? link : undefined,
  }))
}

function artifactContent(content: string, expanded: boolean, t: Translate): ArtifactContentModel | undefined {
  if (content === '') return undefined
  const long = content.length > TEXT_PREVIEW_LIMIT
  const collapsed = long && !expanded
  return {
    text: collapsed ? `${content.slice(0, TEXT_PREVIEW_LIMIT).trimEnd()}…` : content,
    expanded,
    toggleLabel: long ? (expanded ? t('detail.showLess') : t('detail.showMore')) : undefined,
    toggleIcon: expanded ? 'chevronDown' : 'chevronRight',
  }
}

/** Artifact section view; undefined when the task has no artifact yet. */
export function artifactView(artifact: Artifact | undefined, contentExpanded: boolean, t: Translate): ArtifactViewModel | undefined {
  if (artifact === undefined) return undefined
  return {
    demo: artifact.demo === true,
    summary: artifact.summary,
    content: artifactContent(artifact.content ?? '', contentExpanded, t),
    files: artifact.files ?? [],
    links: artifactLinks(artifact.links ?? []),
    evidence: artifact.evidence !== undefined ? evidenceRows(artifact.evidence, t) : [],
  }
}
