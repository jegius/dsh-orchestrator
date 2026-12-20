/** Icon maps for review checks/criteria (kept separate so UI modules stay pure and small). */
import type { IconName } from './icons.tsx'
import type { ReviewCheck, ReviewCriterion } from '../core/types.ts'

const CRITERION_ICON: Record<ReviewCriterion['status'], IconName> = {
  met: 'check',
  not_met: 'x',
  unverified: 'alert',
  'n/a': 'block',
}

const CHECK_ICON: Record<ReviewCheck['status'], IconName> = {
  passed: 'check',
  failed: 'x',
  skipped: 'block',
  unverified: 'alert',
}

export function criterionIcon(status: ReviewCriterion['status']): IconName {
  return CRITERION_ICON[status]
}

export function checkIcon(status: ReviewCheck['status']): IconName {
  return CHECK_ICON[status]
}
