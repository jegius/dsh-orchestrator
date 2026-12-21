/** Prior-blocker acknowledgement: a blocker is closed once any later review acknowledges it. */
import type { Finding, Review } from './types.ts'

function tokens(value: string): string[] {
  return value.toLowerCase().split(/[^a-z0-9]+/).filter(token => token.length > 2)
}

function acknowledgedPriorBlocker(prior: Finding, review: Review): boolean {
  const blob = [review.summary, ...review.findings.map(f => f.title + ' ' + f.evidence + ' ' + (f.requiredFix ?? '')), ...review.checks.map(c => c.name + ' ' + (c.evidence ?? '')), ...review.criteria.map(c => c.evidence ?? '')].join(' ').toLowerCase()
  if (blob.includes(prior.id.toLowerCase())) return true
  const priorTokens = tokens(prior.title)
  if (priorTokens.length === 0) return true
  const blobTokens = new Set(tokens(blob))
  const overlap = priorTokens.filter(token => blobTokens.has(token)).length
  return overlap / priorTokens.length >= 0.6
}

/**
 * Prior blockers that no later review has acknowledged. A blocker is closed once any review after its origin
 * acknowledges it; later reviews do not have to re-reference already-closed blockers (prevents whack-a-mole loops).
 */
export function unresolvedPriorBlockers(priorReviews: readonly Review[], current: Review): Finding[] {
  const open: Finding[] = []
  for (let index = 0; index < priorReviews.length; index += 1) {
    const prior = priorReviews[index]
    if (prior === undefined) continue
    for (const finding of prior.findings) {
      if (finding.severity !== 'blocker') continue
      const later = [...priorReviews.slice(index + 1), current]
      if (!later.some(review => acknowledgedPriorBlocker(finding, review))) open.push(finding)
    }
  }
  return open
}
