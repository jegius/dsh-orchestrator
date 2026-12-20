/**
 * Small builders for preview review, finding, and artifact fixtures.
 */
import type {
  Artifact,
  CheckStatus,
  CriterionStatus,
  EvidenceItem,
  Finding,
  FindingSeverity,
  Review,
  ReviewCheck,
  ReviewCriterion,
} from '../../src/core/types.ts'
import { REVIEWER_ID, REVIEWER_MODEL } from './shared.ts'

export interface CheckDetails {
  evidence?: string
  command?: string
}

export function check(name: string, status: CheckStatus, required: boolean, details: CheckDetails): ReviewCheck {
  const evidence = details.evidence
  const command = details.command
  return {
    name,
    status,
    required,
    ...(command !== undefined ? { command } : {}),
    ...(evidence !== undefined ? { evidence } : {}),
  }
}

export function crit(criterion: string, status: CriterionStatus, evidence: string): ReviewCriterion {
  return { criterion, status, evidence }
}

export interface FindingSpec {
  id: string
  severity: FindingSeverity
  category: Finding['category']
  title: string
  evidence: string
  requiredFix?: string
  location?: string
}

export function finding(spec: FindingSpec): Finding {
  return {
    id: spec.id,
    severity: spec.severity,
    category: spec.category,
    title: spec.title,
    evidence: spec.evidence,
    ...(spec.requiredFix !== undefined ? { requiredFix: spec.requiredFix } : {}),
    ...(spec.location !== undefined ? { location: spec.location } : {}),
  }
}

export interface ArtifactExtras {
  evidence?: EvidenceItem[]
  links?: string[]
}

export function artifact(summary: string, content: string, files: string[], extras: ArtifactExtras = {}): Artifact {
  const evidence = extras.evidence ?? []
  const links = extras.links ?? []
  return {
    summary,
    content,
    files,
    ...(links.length > 0 ? { links } : {}),
    evidence,
    demo: true,
  }
}

export function evidenceCommand(label: string, value: string, passed = true): EvidenceItem {
  return { kind: 'command', label, value, passed }
}

export function evidenceFile(label: string, value: string): EvidenceItem {
  return { kind: 'file', label, value, passed: true }
}

export interface ReviewSpec {
  id: string
  taskId: string
  round: number
  verdict: Review['verdict']
  summary: string
  findings: Finding[]
  checks: ReviewCheck[]
  criteria: ReviewCriterion[]
  confidence: number
  createdAt: string
}

/** Build a demo-sourced review with the reviewer role/model already bound. */
export function buildReview(spec: ReviewSpec): Review {
  return {
    id: spec.id,
    taskId: spec.taskId,
    round: spec.round,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: spec.verdict,
    summary: spec.summary,
    findings: spec.findings,
    checks: spec.checks,
    criteria: spec.criteria,
    confidence: spec.confidence,
    source: 'demo',
    createdAt: spec.createdAt,
  }
}
