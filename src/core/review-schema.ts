/** JSON Schema for the reviewer's structured output (task reviews and the final gate). */
export const REVIEW_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'summary', 'findings', 'checks', 'criteria'],
  properties: {
    verdict: { type: 'string', enum: ['pass', 'revise', 'reject'], description: 'pass only when the artifact satisfies every criterion and required check; revise for fixable issues or when requesting follow-up dependency tasks; reject when the approach is wrong.' },
    summary: { type: 'string', description: 'Concise explanation of the verdict and what was verified.' },
    confidence: { type: 'number', description: 'Reviewer confidence in this verdict, 0..1.' },
    findings: {
      type: 'array',
      description: 'Concrete defects or gaps. Empty array when none.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['severity', 'category', 'title', 'evidence'],
        properties: {
          severity: { type: 'string', enum: ['blocker', 'major', 'minor', 'nit'] },
          category: { type: 'string', enum: ['correctness', 'requirements', 'tests', 'security', 'architecture', 'facts', 'integration', 'style', 'other'] },
          title: { type: 'string' },
          evidence: { type: 'string', description: 'file:line, command output, quote or URL that proves the finding.' },
          requiredFix: { type: 'string', description: 'What the author must change; required for blocker and major findings.' },
          location: { type: 'string' },
        },
      },
    },
    checks: {
      type: 'array',
      description: 'What the reviewer actually verified or ran. At least one passed check with evidence is required for a pass.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'status', 'required'],
        properties: {
          name: { type: 'string' },
          status: { type: 'string', enum: ['passed', 'failed', 'skipped', 'unverified'] },
          required: { type: 'boolean' },
          command: { type: 'string' },
          evidence: { type: 'string' },
        },
      },
    },
    criteria: {
      type: 'array',
      description: 'Traceability of every acceptance criterion to met/not_met/unverified/n/a with evidence.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['criterion', 'status'],
        properties: {
          criterion: { type: 'string' },
          status: { type: 'string', enum: ['met', 'not_met', 'unverified', 'n/a'] },
          evidence: { type: 'string' },
        },
      },
    },
    followUpTasks: {
      type: 'array',
      description: 'Optional new tasks the reviewer needs as DEPENDENCIES of the reviewed task/final gate (max 3). Use when the gap belongs to another role/stage or should be tracked as its own deliverable instead of overloading the current task; the reviewed task is requeued and re-run after they complete. Requires verdict "revise"; do not pass while follow-ups are pending.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'title', 'description'],
        properties: {
          kind: { type: 'string', enum: ['analysis', 'architecture', 'implementation', 'fix', 'rootcause', 'testing', 'regression', 'reproduce'], description: 'Kind of work → default owner: analysis→system-analyst, architecture→solution-architect, fix/implementation/rootcause→developer, testing/regression/reproduce→tester.' },
          title: { type: 'string', description: '1..120 chars' },
          description: { type: 'string', description: 'What must be done and why (1..3000 chars).' },
          reason: { type: 'string', description: 'Why the reviewed task needs this dependency.' },
          targetRoleId: { type: 'string', description: 'Optional owner role; must be allowed to own the kind stage.' },
          scope: { type: 'string', description: 'Optional relative write scope for the new task.' },
          acceptanceCriteria: { type: 'array', items: { type: 'string' }, description: 'Optional 1..6 verifiable acceptance criteria.' },
          dependsOn: { type: 'array', items: { type: 'string' }, description: 'Optional existing task keys the new task must wait for (never the reviewed task or its dependents).' },
        },
      },
    },
  },
} as const
