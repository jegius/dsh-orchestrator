/**
 * Shared presentational primitives — public barrel.
 *
 * Split by responsibility: pills (status/role/verdict/severity), review bodies
 * (findings/checks/criteria/full review) and the cancel-run control. Existing
 * imports from './ui.tsx' keep working unchanged.
 */
export { CancelRunButton } from './ui-cancel.tsx'
export { checkIcon, criterionIcon } from './ui-review-icons.ts'
export { CheckList, CriteriaTraceList, FindingList, ReviewBody, type ReviewBodyProps } from './ui-review.tsx'
export { RoleLabel, RunStatusPill, SeverityPill, StatusPill, VerdictPill, roleAccentStyle } from './ui-pills.tsx'
